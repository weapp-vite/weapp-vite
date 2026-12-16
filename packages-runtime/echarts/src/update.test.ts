import type { EChartsOption, SetOptionOpts } from 'echarts'
import { init } from 'echarts'
import { expect, it } from 'vitest'
import { createChartLoading, resolveUpdateOptions } from './update'

it('restores a deferred loading mask without modifying the caller options', () => {
  const loading = createChartLoading()
  const options = Object.freeze({ text: 'Loading visits', showSpinner: false })
  loading.set(true, options)
  loading.sync(null, true)
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  try {
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).toContain(options.text)
    loading.sync(chart, false)
    expect(chart.renderToSVGString()).not.toContain(options.text)
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).toContain(options.text)
    loading.set(false)
    loading.sync(chart, true)
    expect(chart.renderToSVGString()).not.toContain(options.text)
  }
  finally {
    chart.dispose()
  }
})

it('removes stale keyed series without discarding the axes or overriding explicit merges', () => {
  const chart = init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 200 })
  const update = (option: EChartsOption, explicit?: SetOptionOpts) => {
    chart.setOption(option, resolveUpdateOptions(option, explicit))
  }
  const current = { type: 'line' as const, id: 'current', data: [1, 2] }
  const previous = { type: 'line' as const, id: 'previous', data: [3, 4] }
  try {
    chart.setOption({ animation: false, xAxis: {}, yAxis: {}, series: [current, previous] })
    update({ series: [current] }, { lazyUpdate: false })
    update({ series: [{ data: [5, 6] }] })
    expect(chart.getOption().series).toMatchObject([{ data: [5, 6] }, { id: 'previous' }])
    update({ series: [current] })
    expect(chart.getOption().series).toMatchObject([{ id: 'current' }])
    update({ series: [] })
    expect(chart.getOption().series).toEqual([])
    expect(chart.getOption().xAxis).toHaveLength(1)
  }
  finally {
    chart.dispose()
  }
})
