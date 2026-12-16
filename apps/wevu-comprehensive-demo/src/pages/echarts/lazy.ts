import { defineEChartsOptions } from '@wevu/echarts/core'

export { canvasEngine } from '@wevu/echarts/core'

export function createVisitorOption(bars: boolean) {
  const data = [
    { name: '搜索', value: 48 },
    { name: '推荐', value: 32 },
    { name: '社群', value: 20 },
  ]
  if (bars) {
    return defineEChartsOptions({
      animation: false,
      grid: { left: 16, right: 44, top: 24, bottom: 24, outerBoundsMode: 'same' },
      xAxis: { type: 'value', show: false },
      yAxis: { type: 'category', inverse: true, data: data.map(item => item.name) },
      series: [{
        type: 'bar',
        colorBy: 'data',
        barMaxWidth: 32,
        label: { show: true, position: 'right', formatter: '{c}%' },
        data,
      }],
    })
  }
  return defineEChartsOptions({
    animation: false,
    series: [{
      type: 'pie',
      radius: ['40%', '66%'],
      label: { formatter: '{b}\n{d}%' },
      data,
    }],
  })
}
