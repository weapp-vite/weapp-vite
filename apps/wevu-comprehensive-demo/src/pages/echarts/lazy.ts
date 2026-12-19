import { defineEChartsOptions } from '@wevu/echarts/core'

export { canvasEngine } from '@wevu/echarts/core'

const channels = [
  { name: '搜索', current: 48, previous: 36 },
  { name: '推荐', current: 32, previous: 39 },
  { name: '社群', current: 20, previous: 25 },
]

export function findVisitorChannel(name: string) {
  return channels.find(channel => channel.name === name)
}

export function createVisitorOption(bars: boolean, week: 'current' | 'previous' = 'current', selected?: string) {
  const data = channels.map(channel => ({
    name: channel.name,
    value: channel[week],
    itemStyle: { opacity: !selected || selected === channel.name ? 1 : 0.3 },
  }))
  return defineEChartsOptions({
    animation: false,
    ...(bars && {
      grid: { left: 16, right: 44, top: 24, bottom: 24, outerBoundsMode: 'same' as const },
      xAxis: { type: 'value' as const, show: false, max: 50 },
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
