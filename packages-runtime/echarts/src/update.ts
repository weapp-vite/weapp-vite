import type { EChartsOption, EChartsType, GeoComponentOption, List, SeriesModel, SeriesOption, SetOptionOpts, TreeSeriesOption } from 'echarts'
import type { ExpandAxisBreakPayload } from 'echarts/core'
import { preserveReorderedData, resetAppendedData, restoreAppendedData } from './appended'

/** 一次画布初始化的等待边界。取消只结束本实例的等待，不中止共享引擎下载。 */
export function createChartInitialization() {
  let cancelWait: (() => void) | undefined
  let cancelled = false

  function timeoutError(ms: number) {
    const error = new Error(`ECharts canvas query timed out after ${ms} ms.`)
    error.name = 'TimeoutError'
    return error
  }

  // 初始化按顺序等待引擎、布局和节点查询，同一时刻只有一个等待项。
  function wait<T>(operation: Promise<T>, canvasTimeout = 0, budget = canvasTimeout): Promise<T | null> {
    return new Promise((resolve, reject) => {
      if (canvasTimeout > 0 && canvasTimeout <= 2147483647) {
        let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
          timer = undefined
          reject(timeoutError(budget))
        }, canvasTimeout)
        const stop = () => {
          if (timer !== undefined) {
            clearTimeout(timer)
            timer = undefined
          }
        }
        cancelWait = () => {
          stop()
          resolve(null)
        }
        operation.then(resolve, reject).finally(stop)
      }
      else {
        cancelWait = () => resolve(null)
        operation.then(resolve, reject)
      }
    })
  }

  function delay(ms: number) {
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        cancelWait = undefined
        resolve()
      }, ms)
      cancelWait = () => {
        clearTimeout(timer)
        resolve()
      }
    })
  }

  /** 布局尚未完成时退避查询，所有查询和间隔共用一次超时预算。 */
  async function waitForSize<T extends { width?: number, height?: number }>(
    measure: () => Promise<T | null | undefined>,
    timeout = 0,
  ): Promise<T | null> {
    const deadline = timeout > 0 && timeout <= 2147483647 ? Date.now() + timeout : Infinity
    let interval = 40
    for (;;) {
      if (cancelled) {
        return null
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        throw timeoutError(timeout)
      }
      const rect = await wait(measure(), remaining, timeout)
      if (cancelled) {
        return null
      }
      if (rect && Number(rect.width) > 0 && Number(rect.height) > 0) {
        return rect
      }
      await delay(Math.min(interval, Math.max(0, deadline - Date.now())))
      interval = Math.min(interval * 2, 500)
    }
  }

  function cancel() {
    cancelled = true
    cancelWait?.()
    cancelWait = undefined
  }

  return {
    wait,
    waitForSize,
    delay,
    cancel,
    get cancelled() {
      return cancelled
    },
  }
}

/** 位置、尺寸和裁剪共享一个提交顺序。自动轮询不能抢占显式请求或叠加查询。 */
export function createLayoutRequests() {
  let revision = 0
  let pending = false
  return {
    begin(automatic: boolean) {
      if (automatic && pending) {
        return
      }
      pending = true
      return ++revision
    },
    current(ticket: number) {
      return pending && ticket === revision
    },
    finish(ticket: number) {
      if (ticket === revision) {
        pending = false
      }
    },
    cancel() {
      pending = false
    },
  }
}

/** 小程序没有 DOM ResizeObserver，串行测量以免慢查询堆积。 */
export function pollCanvasSize(check: () => Promise<void>, interval: number) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout>
  async function tick() {
    await check()
    if (!stopped) {
      timer = setTimeout(tick, interval)
    }
  }
  timer = setTimeout(tick, interval)
  return {
    disconnect() {
      stopped = true
      clearTimeout(timer)
    },
  }
}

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
const replaceOption: SetOptionOpts = { notMerge: true }

export function resolveUpdateOptions(option: EChartsOption, explicit?: SetOptionOpts, switched = false): SetOptionOpts | undefined {
  if (switched) {
    return explicit ?? replaceOption
  }
  const { series } = option.baseOption ?? option
  if (explicit || !Array.isArray(series)) {
    return explicit
  }
  // 无 id 的系列可能是按下标更新的局部配置，不能替换整个集合。
  return series.every(item => item?.id != null) ? replaceSeries : undefined
}

/** ECharts 会把 replaceMerge 同时应用到媒体规则和时间轴帧，局部覆盖必须保留未提及的基础系列。 */
export function prepareSeriesOverrides(option: EChartsOption, options?: SetOptionOpts): EChartsOption {
  if (options !== replaceSeries || (!option.media?.length && !option.options?.length)) {
    return option
  }
  const series = (option.baseOption ?? option).series
  if (!Array.isArray(series) || !series.length) {
    return option
  }
  const ids = series.map(item => ({ id: item.id }))
  function complete<T extends NonNullable<EChartsOption['media']>[number]['option']>(unit: T) {
    if (unit.series == null) {
      return { ...unit, series: ids }
    }
    const overrides = Array.isArray(unit.series) ? unit.series : [unit.series]
    const covered = new Set<string>()
    for (const item of overrides) {
      if (item?.id != null) {
        covered.add(String(item.id))
      }
    }
    const pending = ids.filter(item => !covered.has(String(item.id)))
    if (!pending.length) {
      return unit
    }
    let index = 0
    const patches = overrides.map(item => item?.id == null && index < pending.length ? { ...item, ...pending[index++] } : item)
    for (; index < pending.length; index++) {
      patches.push(pending[index])
    }
    return { ...unit, series: patches }
  }
  return {
    ...option,
    media: option.media?.map(rule => ({ ...rule, option: complete(rule.option) })),
    options: option.options?.map(complete),
  }
}

/** 仅对组件自动选择的按 ID 合并保留追加值，显式合并策略交给 ECharts。 */
export function prepareChartUpdate(chart: EChartsType, option: EChartsOption, options?: SetOptionOpts) {
  return options === replaceSeries ? prepareSeriesOverrides(preserveReorderedData(chart, option), options) : option
}

type AxisBreak = ExpandAxisBreakPayload['breaks'][number] & { isExpanded?: boolean }
interface AxisState {
  id?: string | number
  breaks?: AxisBreak[]
}

function restoreAxisBreaks(option: AxisState | AxisState[] | undefined, axes: AxisState[] | undefined) {
  if (!axes?.some(axis => axis?.breaks?.some(item => item.isExpanded != null))) {
    return option
  }
  // 手动模式没有原配置，只回填区间，避免复制旧主题的轴样式。
  if (!option) {
    return axes.map(axis => axis && ({ id: axis.id, breaks: axis.breaks }))
  }
  function restore(axis: AxisState, index: number) {
    if (!axis?.breaks?.length) {
      return axis
    }
    const previous = (axis.id == null ? axes?.[index] : axes?.find(item => item?.id === axis.id))?.breaks
    if (!previous?.length) {
      return axis
    }
    const breaks = axis.breaks.map((item) => {
      const match = previous.find(old => String(old.start) === String(item.start) && String(old.end) === String(item.end))
      return match?.isExpanded == null ? item : { ...item, isExpanded: match.isExpanded }
    })
    return { ...axis, breaks }
  }
  return Array.isArray(option) ? option.map(restore) : restore(option, 0)
}

type SeriesState = SeriesOption & { data?: unknown }
type TreeNode = NonNullable<List['tree']>['root']

interface ChartState {
  series?: SeriesState[]
  geo?: GeoComponentOption[]
  dataZoom?: { id?: string | number, start: number, end: number }[]
  legend?: { id?: string | number, selected: Record<string, boolean>, scrollDataIndex?: number }[]
  timeline?: { currentIndex: number, autoPlay: boolean }[]
  visualMap?: { id?: string | number, min?: number, max?: number, range?: number[], selected?: Record<string, boolean> }[]
  xAxis?: AxisState[]
  yAxis?: AxisState[]
  singleAxis?: AxisState[]
}

// ECharts 6.1 的展开动作只修改 TreeNode，不写回配置。按虚拟根下的原始层级同步到 getOption 的副本。
function captureTree(data: NonNullable<TreeSeriesOption['data']>, root: TreeNode) {
  for (let index = 0; index < data.length; index++) {
    const item = data[index]
    const node = root.children[index]
    if (node && item.children?.length) {
      item.collapsed = !node.isExpand
      captureTree(item.children, node)
    }
  }
}

// 有 id 时按 id 匹配，避免 replaceMerge 留下的空位或声明顺序变化导致视口串到其他组件。
function restoreComponents<T extends { id?: string | number }, S extends { id?: string | number }>(
  option: T | T[] | undefined,
  current: S[],
  restore: (live: S, config?: T) => T,
) {
  if (!option) {
    return current.map(item => item && restore(item))
  }
  function match(item: T, index: number) {
    if (!item) {
      return item
    }
    const live = item.id == null || current[index]?.id === item.id
      ? current[index]
      : current.find(other => other?.id != null && String(other.id) === String(item.id))
    return live ? restore(live, item) : item
  }
  return Array.isArray(option) ? option.map(match) : match(option, 0)
}

function hasViewport(series: SeriesState): series is SeriesState & { type: 'tree' | 'map' | 'graph' } {
  return series?.type === 'tree' || series?.type === 'map' || series?.type === 'graph'
}

function restoreSeries(live: SeriesState, config?: SeriesState): SeriesState {
  const base = config ?? { id: live.id, name: live.name, type: live.type, data: live.data } as SeriesState
  if (!hasViewport(live) || (config?.type && config.type !== live.type)) {
    return base
  }
  return {
    ...base,
    center: live.center,
    zoom: live.zoom,
    ...(live.type === 'tree' && { data: live.data }),
  } as SeriesState
}

/** 重建模型时仅从旧图表提取交互状态，不覆盖新布局的默认值。 */
function restoreChartOption(state: ChartState, option: EChartsOption) {
  const next: EChartsOption = { ...(option.baseOption ?? option) }
  if (state.geo?.length) {
    next.geo = restoreComponents(next.geo, state.geo, (live, config) => ({
      ...(config ?? { id: live.id }),
      center: live.center,
      zoom: live.zoom,
    }))
  }
  if (state.series && (!next.series || state.series.some(hasViewport))) {
    next.series = restoreComponents(next.series, state.series, restoreSeries)
  }
  const timeline = state.timeline?.[0]
  if (timeline) {
    // 与 options 一起恢复当前帧，避免换肤后先显示首帧或重新启动已暂停的播放。
    next.timeline = { ...next.timeline, currentIndex: timeline.currentIndex, autoPlay: timeline.autoPlay }
  }
  if (state.dataZoom?.length) {
    next.dataZoom = restoreComponents(next.dataZoom, state.dataZoom, (item, config) => ({
      ...(config ?? { id: item.id }),
      start: item.start,
      end: item.end,
    }))
  }
  if (state.visualMap?.length) {
    next.visualMap = restoreComponents(next.visualMap, state.visualMap, (item, original) => {
      const config = original ?? { id: item.id }
      if (item.range) {
        // 全选时保留自动范围，避免后续更新 min/max 后仍锁定旧边界。
        const full = item.range[0] === item.min && item.range[1] === item.max
        return { ...config, range: full ? undefined : item.range }
      }
      return { ...config, selected: item.selected }
    })
  }
  if (state.legend?.length) {
    next.legend = restoreComponents(next.legend, state.legend, (item, config) => ({
      ...(config ?? { id: item.id }),
      selected: item.selected,
      ...(item.scrollDataIndex != null && { scrollDataIndex: item.scrollDataIndex }),
    }))
  }
  for (const key of ['xAxis', 'yAxis', 'singleAxis'] as const) {
    const axes = restoreAxisBreaks(next[key], state[key])
    if (axes && axes !== next[key]) {
      Object.assign(next, { [key]: axes })
    }
  }
  return option.baseOption ? { ...option, baseOption: next } : next
}

/** 手动重建没有声明式配置，须保留完整模型；换肤则只在原配置上补回交互和追加数据。 */
export function snapshotChartOption(chart: EChartsType, option?: EChartsOption): EChartsOption | undefined {
  const state = chart.getOption() as EChartsOption | undefined
  if (!state) {
    return
  }
  const current = state as ChartState
  current.series?.forEach((series, index) => {
    if (series?.type === 'tree' && series.data?.length) {
      // getModel 不在实例公开类型中，只在树图需要读取展开状态时访问。
      const engine = chart as unknown as { getModel: () => SeriesModel['ecModel'] }
      const tree = engine.getModel().getSeriesByIndex(index).getData().tree
      if (tree) {
        captureTree(series.data, tree.root)
      }
    }
  })
  return restoreAppendedData(chart, state, option ? restoreChartOption(current, option) : state)
}

export function applyChartTheme(chart: EChartsType, theme: string | object | undefined, option: EChartsOption = {}) {
  // ECharts 6 换肤时从首次 setOption 的备份重建模型，不能直接回填含旧主题默认值的 getOption()。
  const restored = snapshotChartOption(chart, option)
  if (!restored) {
    return false
  }
  chart.setTheme(theme ?? 'default', { silent: true })
  const options = resolveUpdateOptions(restored)
  chart.setOption(prepareSeriesOverrides(restored, options), { ...options, silent: true })
  resetAppendedData(chart, chart)
  return true
}
