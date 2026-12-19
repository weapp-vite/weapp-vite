import { init } from 'echarts'
import { expect, it } from 'vitest'
import { effectScope } from 'wevu'
import { useEChartsGroup } from './group'

it('links late charts only within the active scope and stops forwarding after disposal', () => {
  const scope = effectScope()
  const other = effectScope()
  const charts = Array.from({ length: 3 }, () => init(null, undefined, { ssr: true, renderer: 'svg', width: 320, height: 160 }))
  const [first, second, isolated] = charts
  try {
    const group = scope.run(useEChartsGroup)!
    first!.group = group
    isolated!.group = other.run(useEChartsGroup)!
    for (const chart of charts) {
      chart.setOption({ animation: false, xAxis: { type: 'category' }, yAxis: {}, dataZoom: [{ type: 'inside' }], series: [{ type: 'line', data: [1, 2, 3, 4, 5] }] })
    }
    second!.group = group
    first!.dispatchAction({ type: 'dataZoom', start: 50, end: 100 })
    expect(second!.getOption().dataZoom).toMatchObject([{ start: 50 }])
    expect(isolated!.getOption().dataZoom).toMatchObject([{ start: 0 }])
    scope.stop()
    first!.dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
    expect(second!.getOption().dataZoom).toMatchObject([{ start: 50 }])
  }
  finally {
    scope.stop()
    other.stop()
    charts.forEach(chart => chart.dispose())
  }
})

it('rejects unscoped groups that cannot be disconnected automatically', () => {
  expect(() => useEChartsGroup()).toThrow('setup')
})
