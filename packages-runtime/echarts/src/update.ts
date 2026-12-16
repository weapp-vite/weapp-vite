import type { EChartsOption, SetOptionOpts } from 'echarts'

const replaceSeries: SetOptionOpts = { replaceMerge: 'series' }

export function resolveUpdateOptions({ series }: EChartsOption, explicit?: SetOptionOpts): SetOptionOpts | undefined {
  if (explicit || !Array.isArray(series)) {
    return explicit
  }
  // 无 id 的系列可能是按下标更新的局部配置，不能替换整个集合。
  return series.every(item => item?.id != null) ? replaceSeries : undefined
}
