import type { EChartsOption, EChartsType, GeoComponentOption, GraphSeriesOption, List, SeriesModel, SeriesOption, SetOptionOpts, TreeSeriesOption } from 'echarts'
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
  brush?: { id?: string | number }[]
  geo?: GeoComponentOption[]
  dataZoom?: { id?: string | number, start: number, end: number }[]
  legend?: { id?: string | number, selected: Record<string, boolean>, scrollDataIndex?: number }[]
  timeline?: { currentIndex: number, autoPlay: boolean }[]
  visualMap?: { id?: string | number, min?: number, max?: number, range?: number[], selected?: Record<string, boolean> }[]
  xAxis?: AxisState[]
  yAxis?: AxisState[]
  singleAxis?: AxisState[]
}

// getModel 没有公开在实例类型中；只访问已注册并出现在当前配置中的模型。
function modelOf(chart: EChartsType) {
  const engine = chart as unknown as { getModel: () => SeriesModel['ecModel'] }
  return engine.getModel()
}

interface BrushModel {
  areas: { brushStyle?: object, brushType: string }[]
  setAreas: (areas: BrushModel['areas']) => void
}

interface GraphPositions {
  layout: GraphSeriesOption['layout']
  points: Map<string, [number, number]>
}
interface Interactions {
  brushes?: Map<string | number, BrushModel['areas']>
  graphs?: Map<string | number, GraphPositions>
  selection?: boolean
}

// 画刷范围和图节点布局不属于 EChartsOption，随快照一起释放，不持有实例、图元或旧模型。
const interactions = new WeakMap<EChartsOption, Interactions>()

function componentKey(id: string | number | undefined, index: number) {
  return id == null ? index : String(id)
}

function captureGraph(series: GraphSeriesOption, model: SeriesModel) {
  const nodes = series.data ?? series.nodes
  if (!nodes || model.coordinateSystem?.type !== 'view') {
    return
  }
  const data = model.getData()
  let points: GraphPositions['points'] | undefined
  for (let i = 0; i < data.count(); i++) {
    const node = nodes[data.getRawIndex(i)]
    const item = typeof node === 'object' && !Array.isArray(node) && !(node instanceof Date) ? node : undefined
    const point = data.getItemLayout(i)
    if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      continue
    }
    if (series.layout === 'circular') {
      // 环形拖拽只固定被拖动的节点；保留方向而非旧画布半径。
      if (point.fixed) {
        points ??= new Map()
        points.set(data.getId(i), [point[0] - data.getLayout('cx'), point[1] - data.getLayout('cy')])
      }
    }
    else if (series.layout === 'force' || ((item?.draggable ?? series.draggable) && (item?.x !== point[0] || item?.y !== point[1]))) {
      points ??= new Map()
      points.set(data.getId(i), [point[0], point[1]])
    }
  }
  return points && { layout: series.layout, points }
}

function restoreGraph(chart: EChartsType, model: SeriesModel, graph: GraphPositions) {
  const data = model.getData()
  // GraphView 的 drag 处理只读取环形布局的指针坐标，不依赖 DOM 事件。
  interface DragTarget {
    x: number
    y: number
    trigger: (type: 'drag', point?: { offsetX: number, offsetY: number }) => void
  }
  let moved: DragTarget | undefined
  for (let i = 0; i < data.count(); i++) {
    const point = graph.points.get(data.getId(i))
    if (!point) {
      continue
    }
    const element = data.getItemGraphicEl(i) as DragTarget
    if (!element) {
      continue
    }
    // 交给 GraphView 原有的拖拽处理同步边和标签，不改变用于计算视口的原始 x/y 范围。
    if (graph.layout === 'circular') {
      const pixel = chart.convertToPixel({ seriesIndex: model.seriesIndex }, [data.getLayout('cx') + point[0], data.getLayout('cy') + point[1]])
      element.trigger('drag', { offsetX: pixel[0], offsetY: pixel[1] })
    }
    else {
      element.x = point[0]
      element.y = point[1]
      data.setItemLayout(i, [point[0], point[1]])
      moved = element
    }
  }
  // 普通布局每次拖拽会刷新所有边，批量恢复时只刷新一次。
  moved?.trigger('drag')
}

/** 在新模型首次 setOption 后恢复不在 option 中的交互状态。 */
export function restoreChartInteractions(chart: EChartsType, snapshot: EChartsOption, options?: SetOptionOpts) {
  const saved = interactions.get(snapshot)
  if (!saved) {
    return
  }
  const model = modelOf(chart)
  // lazyUpdate 的首帧还未建立数据处理管线和图元，不能在此之前读取 getData()。
  let refresh = !!options?.lazyUpdate
  if (saved.brushes) {
    model.eachComponent('brush', (brush, index) => {
      const areas = saved.brushes?.get(componentKey(brush.option.id, index))
      if (areas) {
        const brushModel = brush as unknown as BrushModel
        brushModel.setAreas(areas)
        refresh = true
      }
    })
  }
  if (saved.graphs) {
    model.eachRawSeriesByType('graph', (series, index) => {
      const graph = saved.graphs?.get(componentKey(series.option.id, index))
      if (graph?.layout === 'force' && 'layout' in series.option && series.option.layout === 'force') {
        // 力导向会原地修改坐标，不能让它改写快照，也不能永久固定节点。
        const preservedPoints: Record<string, number[]> = Object.create(null)
        for (const [id, point] of graph.points) {
          preservedPoints[id] = [...point]
        }
        Object.assign(series, { preservedPoints })
        refresh = true
      }
    })
  }
  if (refresh) {
    // brush action 会触发经节流的 brushSelected，直接让模型静默重绘。
    chart.setOption({}, { silent: true })
  }
  model.eachRawSeries((series, index) => {
    if (series.subType === 'graph' && 'layout' in series.option && series.option.layout !== 'force') {
      const graph = saved.graphs?.get(componentKey(series.option.id, index))
      if (graph && graph.layout === series.option.layout) {
        restoreGraph(chart, series, graph)
      }
    }
    // selectedMap 足以恢复样式，但 ECharts 不会据此初始化 selectchanged 使用的原始下标。
    const selected = series.option.selectedMap
    if (saved.selection && selected && selected !== 'all') {
      const data = series.getData()
      const indices: number[] = []
      for (let i = 0; i < data.count(); i++) {
        if (selected[data.getName(i) || data.getId(i)] === true) {
          indices.push(i)
        }
      }
      series.select(indices)
    }
  })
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
  const original = config ?? { id: live.id, name: live.name, type: live.type, data: live.data } as SeriesState
  if (config?.type && config.type !== live.type) {
    return original
  }
  const base = live.selectedMap ? { ...original, selectedMap: live.selectedMap } : original
  if (!hasViewport(live)) {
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
  if (state.series && (!next.series || state.series.some(item => hasViewport(item) || item?.selectedMap))) {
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
  const saved: Interactions = {}
  current.brush?.forEach((brush, index) => {
    if (brush) {
      const model = modelOf(chart).getComponent('brush', index) as unknown as BrushModel
      if (model.areas.length) {
        saved.brushes ??= new Map()
        saved.brushes.set(componentKey(brush.id, index), model.areas.map(({ brushStyle: _, ...area }) => area))
      }
    }
  })
  current.series?.forEach((series, index) => {
    if (series?.selectedMap) {
      saved.selection = true
    }
    if (series?.type === 'graph') {
      const points = captureGraph(series, modelOf(chart).getSeriesByIndex(index))
      if (points) {
        saved.graphs ??= new Map()
        saved.graphs.set(componentKey(series.id, index), points)
      }
    }
    if (series?.type === 'tree' && series.data?.length) {
      const model = modelOf(chart).getSeriesByIndex(index)
      const tree = model.coordinateSystem && model.getData().tree
      if (tree) {
        captureTree(series.data, tree.root)
      }
    }
  })
  const snapshot = restoreAppendedData(chart, state, option ? restoreChartOption(current, option) : state)
  if (saved.brushes || saved.graphs || saved.selection) {
    interactions.set(snapshot, saved)
  }
  return snapshot
}

export function applyChartTheme(chart: EChartsType, theme: string | object | undefined, option: EChartsOption = {}) {
  // ECharts 6 换肤时从首次 setOption 的备份重建模型，不能直接回填含旧主题默认值的 getOption()。
  const restored = snapshotChartOption(chart, option)
  if (!restored) {
    return false
  }
  chart.setTheme(theme ?? 'default', { silent: true })
  if (interactions.get(restored)?.selection) {
    // 换肤从初始配置重新选中数据，先清除，以免单选合并后残留两个选中项。
    modelOf(chart).eachRawSeries((series) => {
      if (series.option.selectedMap) {
        const data = series.getData()
        if (series.option.selectedMap !== 'all') {
          series.unselect(series.getSelectedDataIndices().map(index => data.indexOfRawIndex(index)).filter(index => index >= 0))
        }
        series.option.selectedMap = {}
      }
    })
  }
  const options = resolveUpdateOptions(restored)
  chart.setOption(prepareSeriesOverrides(restored, options), { ...options, silent: true })
  restoreChartInteractions(chart, restored)
  resetAppendedData(chart, chart)
  return true
}
