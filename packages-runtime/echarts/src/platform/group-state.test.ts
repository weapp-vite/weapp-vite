import type { DataZoomComponentOption, EChartsType } from 'echarts'
import { connect, disconnect, init } from 'echarts'
import { afterEach, expect, it, vi } from 'vitest'
import { bindGroupState, refreshGroupState } from './group-state'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()!()
  }
})

function createChart(dataZoom: DataZoomComponentOption[] = [{ type: 'inside', xAxisIndex: 0 }], axisId?: string) {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 360, height: 220 })
  cleanups.push(() => chart.dispose())
  chart.setOption({
    animation: false,
    legend: {},
    xAxis: { id: axisId, type: 'category', data: ['a', 'b', 'c', 'd', 'e'] },
    yAxis: { type: 'value', min: 0, max: 10 },
    dataZoom,
    series: [
      { type: 'line', name: 'A', data: [1, 2, 3, 4, 5] },
      { type: 'line', name: 'B', data: [5, 4, 3, 2, 1] },
    ],
  })
  return chart
}

function join(chart: EChartsType, group: string) {
  chart.group = group
  const leave = bindGroupState(chart, group)
  cleanups.push(leave)
  return leave
}

it('replays the latest zoom and legend silently, then follows live changes across rebuilds', () => {
  const group = connect([])
  cleanups.push(() => disconnect(group))
  const first = createChart()
  join(first, group)
  first.dispatchAction({ type: 'dataZoom', start: 25, end: 100 })
  first.dispatchAction({ type: 'dataZoom', startValue: 2, endValue: 3 })
  first.dispatchAction({ type: 'legendToggleSelect', name: 'A' })

  const late = createChart()
  const event = vi.fn()
  for (const chart of [late, first]) {
    chart.on('datazoom', event)
    chart.on('legendunselected', event)
  }
  const leave = join(late, group)
  expect(late.getOption().dataZoom).toMatchObject([{ start: 50, end: 75 }])
  expect(late.getOption().legend).toMatchObject([{ selected: { A: false } }])
  expect(event).not.toHaveBeenCalled()
  first.dispatchAction({ type: 'legendInverseSelect' })
  expect(late.getOption().legend).toMatchObject([{ selected: { A: true, B: false } }])
  leave()
  late.group = ''
  first.dispatchAction({ type: 'dataZoom', start: 0, end: 50 })
  const rebuilt = createChart()
  join(rebuilt, group)
  expect(rebuilt.getOption().dataZoom).toMatchObject([{ start: 0, end: 50 }])
  expect(rebuilt.getOption().legend).toMatchObject([{ selected: { B: false } }])
})

it('matches batch updates by axis, without changing unrelated or transitively linked axes', () => {
  const first = createChart([
    { type: 'inside', xAxisIndex: 0, id: 'dates' },
    { type: 'inside', yAxisIndex: 0, id: 'values' },
  ], 'time')
  join(first, 'scope')
  first.dispatchAction({ type: 'dataZoom', batch: [{ dataZoomId: 'dates', start: 25, end: 75 }] })
  const late = createChart([
    { type: 'inside', yAxisIndex: 0, start: 10, end: 90 },
    { type: 'inside', xAxisIndex: 0 },
  ], 'time')
  join(late, 'scope')
  expect(late.getOption().dataZoom).toMatchObject([{ start: 10, end: 90 }, { start: 25, end: 75 }])
  const unrelated = createChart(undefined, 'price')
  join(unrelated, 'scope')
  expect(unrelated.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  const linked = createChart([
    { type: 'inside', xAxisIndex: 0 },
    { type: 'inside', xAxisIndex: 0, yAxisIndex: 0 },
    { type: 'inside', yAxisIndex: 0 },
  ], 'time')
  join(linked, 'scope')
  expect(linked.getOption().dataZoom).toMatchObject([{ start: 0 }, { start: 0 }, { start: 0 }])
})

it.each([false, true])('forgets obsolete axes and legend names after option replacement (silent: %s)', (silent) => {
  const source = createChart(undefined, 'original')
  join(source, 'dynamic')
  source.dispatchAction({ type: 'dataZoom', start: 25, end: 75 })
  source.dispatchAction({ type: 'legendUnSelect', name: 'A' })
  source.dispatchAction({ type: 'legendUnSelect', name: 'B' })
  source.setOption({
    xAxis: { id: 'current', type: 'category', data: ['a', 'b', 'c', 'd', 'e'] },
    series: [{ type: 'line', name: 'B', data: [5, 4, 3, 2, 1] }],
  }, { replaceMerge: ['xAxis', 'series'], silent })
  if (silent) {
    refreshGroupState(source)
  }
  source.dispatchAction({ type: 'dataZoom', start: 0, end: 50 })

  const previous = createChart(undefined, 'original')
  join(previous, 'dynamic')
  expect(previous.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  expect(previous.getOption().legend).toMatchObject([{ selected: { A: true, B: false } }])
  const current = createChart(undefined, 'current')
  join(current, 'dynamic')
  expect(current.getOption().dataZoom).toMatchObject([{ start: 0, end: 50 }])
})

it('prunes stale keys when the next zoom flushes a deferred model replacement', () => {
  const source = createChart(undefined, 'old')
  join(source, 'deferred')
  source.dispatchAction({ type: 'dataZoom', start: 25, end: 75 })
  source.dispatchAction({ type: 'legendUnSelect', name: 'A' })
  source.setOption({
    xAxis: { id: 'new', type: 'category', data: ['a', 'b', 'c', 'd', 'e'] },
    legend: { data: ['B'] },
  }, { replaceMerge: 'xAxis', lazyUpdate: true })
  source.dispatchAction({ type: 'dataZoom', start: 0, end: 50 })
  const previous = createChart(undefined, 'old')
  join(previous, 'deferred')
  expect(previous.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  expect(previous.getOption()).not.toHaveProperty('legend.0.selected.A')
  const current = createChart(undefined, 'new')
  join(current, 'deferred')
  expect(current.getOption().dataZoom).toMatchObject([{ start: 0, end: 50 }])
})

it('retains only keys that another member still uses after a departure or clear', () => {
  const source = createChart(undefined, 'dates')
  const leave = join(source, 'owners')
  source.dispatchAction({ type: 'dataZoom', start: 25, end: 75 })
  source.dispatchAction({ type: 'legendUnSelect', name: 'A' })
  source.dispatchAction({ type: 'legendUnSelect', name: 'B' })
  const peer = createChart(undefined, 'dates')
  peer.setOption({ legend: { data: ['B'] } })
  join(peer, 'owners')
  leave()

  const late = createChart(undefined, 'dates')
  const release = join(late, 'owners')
  expect(late.getOption().dataZoom).toMatchObject([{ start: 25, end: 75 }])
  expect(late.getOption().legend).toMatchObject([{ selected: { A: true, B: false } }])
  release()
  peer.clear()
  const fresh = createChart(undefined, 'dates')
  join(fresh, 'owners')
  expect(fresh.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  expect(fresh.getOption()).not.toHaveProperty('legend.0.selected.B')
})

it('drops a departing member’s unrelated zoom while the group remains live', () => {
  const first = createChart(undefined, 'dates')
  const leave = join(first, 'axes')
  const peer = createChart(undefined, 'prices')
  join(peer, 'axes')
  first.dispatchAction({ type: 'dataZoom', start: 25, end: 75 })
  peer.dispatchAction({ type: 'dataZoom', start: 0, end: 50 })
  leave()
  const dates = createChart(undefined, 'dates')
  join(dates, 'axes')
  expect(dates.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  const prices = createChart(undefined, 'prices')
  join(prices, 'axes')
  expect(prices.getOption().dataZoom).toMatchObject([{ start: 0, end: 50 }])
})

it('isolates groups, detaches leavers and forgets state only when the last member leaves', () => {
  const first = createChart()
  const leave = join(first, 'prices')
  first.dispatchAction({ type: 'legendUnSelect', name: 'B' })
  const peer = createChart()
  const release = join(peer, 'prices')
  leave()
  leave()
  join(first, 'sales')
  first.dispatchAction({ type: 'legendSelect', name: 'B' })
  first.dispatchAction({ type: 'dataZoom', start: 25, end: 75 })
  const late = createChart()
  const stop = join(late, 'prices')
  expect(late.getOption().dataZoom).toMatchObject([{ start: 0, end: 100 }])
  expect(late.getOption().legend).toMatchObject([{ selected: { B: false } }])
  release()
  stop()
  const fresh = createChart()
  join(fresh, 'prices')
  expect(fresh.getOption()).not.toHaveProperty('legend.0.selected.B')
})
