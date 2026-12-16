import type { EChartsOption, EChartsType, SetOptionOpts } from 'echarts'

export function createChartLoading() {
  let requested: { name: string, options?: object } | undefined
  let shown: typeof requested

  function sync(instance: EChartsType | null, active: boolean) {
    if (!instance) {
      shown = undefined
      return
    }
    const next = active ? requested : undefined
    if (shown === next) {
      return
    }
    if (next) {
      // ECharts 会把默认值写回配置对象，不能直接传入响应式属性。
      instance.showLoading(next.name, next.options && { ...next.options })
    }
    else {
      instance.hideLoading()
    }
    shown = next
  }

  function set(enabled: boolean, name: string | object = 'default', options?: object) {
    requested = enabled
      ? typeof name === 'string' ? { name, options } : { name: 'default', options: name }
      : undefined
  }

  return { set, sync }
}

const replaceSeries: SetOptionOpts = { replaceMerge: 'series' }

export function resolveUpdateOptions({ series }: EChartsOption, explicit?: SetOptionOpts): SetOptionOpts | undefined {
  if (explicit || !Array.isArray(series)) {
    return explicit
  }
  // 无 id 的系列可能是按下标更新的局部配置，不能替换整个集合。
  return series.every(item => item?.id != null) ? replaceSeries : undefined
}
