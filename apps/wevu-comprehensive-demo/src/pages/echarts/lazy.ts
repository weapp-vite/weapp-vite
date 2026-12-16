import { defineEChartsOptions } from '@wevu/echarts/core'

export { canvasEngine } from '@wevu/echarts/core'

export function createVisitorOption(bars: boolean) {
  const data = [
    { name: '搜索', value: 48 },
    { name: '推荐', value: 32 },
    { name: '社群', value: 20 },
  ]
  return defineEChartsOptions({
    animation: false,
    ...(bars && {
      grid: { left: 16, right: 44, top: 24, bottom: 24, outerBoundsMode: 'same' as const },
      xAxis: { type: 'value' as const, show: false },
      yAxis: { type: 'category' as const, inverse: true, data: data.map(item => item.name) },
    }),
    series: [{
      data,
      ...(bars
        ? {
            type: 'bar' as const,
            colorBy: 'data' as const,
            barMaxWidth: 32,
            label: { show: true, position: 'right' as const, formatter: '{c}%' },
          }
        : {
            type: 'pie' as const,
            radius: ['40%', '66%'],
            label: { formatter: '{b}\n{d}%' },
          }),
    }],
  })
}
