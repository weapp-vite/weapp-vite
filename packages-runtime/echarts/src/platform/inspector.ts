import type { ComponentModel, EChartsType, ElementEvent, SeriesModel } from 'echarts'
import type { graphic } from 'echarts/core'
import type { EChartsTouchEvent } from './events'
import { dispatchMouseEvent } from './events'

interface InspectionOptions {
  /** 限定绘图区；未指定横轴时取该网格的第一条横轴。 */
  gridIndex?: number
  /** 横轴在整个图表中的下标，默认取第一条横轴。 */
  xAxisIndex?: number
  /** 默认使用第一个仅控制目标横轴的缩放器。 */
  dataZoomIndex?: number
  interval?: number
  onPlayingChange?: (playing: boolean) => void
}

interface Plot {
  x: number
  y: number
  width: number
  height: number
}

interface GridModel extends ComponentModel {
  coordinateSystem?: { getRect?: () => Plot }
}

type Model = SeriesModel['ecModel']
type Lifecycle = boolean | 'dispose'
const inspectors = Symbol.for('@wevu/echarts/inspectors')
interface InspectorGroup {
  active: boolean
  listeners?: Set<(state: Lifecycle) => void>
}
interface Host extends EChartsType {
  [inspectors]?: InspectorGroup
}

/** 组件源码和应用分包通过同一图表实例通知控制器，未创建控制器时也记住隐藏状态。 */
export function notifyEChartsInspector(chart: Host, state: Lifecycle) {
  const group = chart[inspectors]
  if (!group) {
    if (state === false) {
      chart[inspectors] = { active: false }
    }
    return
  }
  if (state === 'dispose') {
    delete chart[inspectors]
  }
  else {
    group.active = state
  }
  group.listeners?.forEach(listener => listener(state))
}

function zoomScope(zoom: ComponentModel, xAxisIndex: number) {
  let target = false
  let other = false
  if ('eachTargetAxis' in zoom && typeof zoom.eachTargetAxis === 'function') {
    zoom.eachTargetAxis((dim: string, index: number) => {
      if (dim === 'x' && index === xAxisIndex) {
        target = true
      }
      else {
        other = true
      }
    })
  }
  if (target) {
    return other ? 'shared' : 'exclusive'
  }
}

/** 在指定横轴的当前数据窗口轮播、框选和复位，不复制原始数据或引入工具箱。 */
export function createEChartsInspector(chart: EChartsType, Rect: typeof graphic.Rect, options: InspectionOptions = {}) {
  const interval = options.interval ?? 2000
  if (!Number.isFinite(interval) || interval <= 0 || interval > 2147483647) {
    throw new RangeError('Invalid tooltip interval.')
  }
  const { gridIndex, xAxisIndex, dataZoomIndex } = options
  for (const index of [gridIndex, xAxisIndex, dataZoomIndex]) {
    if (index != null && (!Number.isSafeInteger(index) || index < 0)) {
      throw new RangeError('Invalid grid, xAxis or dataZoom index.')
    }
  }
  const engine = chart as unknown as { getModel: () => Model | undefined }
  const zr = chart.getZr()
  const host: Host = chart
  const group: InspectorGroup = host[inspectors] ??= { active: true }
  const listeners = group.listeners ??= new Set<(state: Lifecycle) => void>()
  let timer: ReturnType<typeof setInterval> | undefined
  let requested = false
  let cursor = 0
  let disposed = false
  let previous: { x: number, y: number, time: number } | undefined
  let drag: { origin: number, grid: Plot, index: number, zoomIndex: number, left: number, rect: InstanceType<typeof Rect> } | undefined

  function target(model: Model) {
    let result: { index: number, grid: Plot } | undefined
    model.eachComponent('xAxis', (axis, index) => {
      if (result || (xAxisIndex != null && index !== xAxisIndex)) {
        return
      }
      const grid: GridModel = axis.getReferringComponents('grid', { useDefault: true }).models[0]
      if (grid?.coordinateSystem?.getRect && (gridIndex == null || grid.componentIndex === gridIndex)) {
        result = { index, grid: grid.coordinateSystem.getRect() }
      }
    })
    return result
  }

  function zoomTarget() {
    const model = !disposed && group.active && !chart.isDisposed() ? engine.getModel() : undefined
    const axis = model && target(model)
    if (!model || !axis) {
      return
    }
    // ECharts 会连带更新所有共用该轴的缩放器。只要有一个跨轴，就不能安全地单轴缩放。
    let zoomIndex: number | undefined
    let shared = false
    model.eachComponent('dataZoom', (zoom, index) => {
      const scope = zoomScope(zoom, axis.index)
      if (scope === 'shared') {
        shared = true
      }
      else if (scope === 'exclusive' && (dataZoomIndex == null || dataZoomIndex === index)) {
        zoomIndex ??= index
      }
    })
    if (!shared && zoomIndex != null) {
      return { ...axis, zoomIndex }
    }
  }

  function contains(grid: Plot, x: number, y: number) {
    return x >= grid.x && x <= grid.x + grid.width && y >= grid.y && y <= grid.y + grid.height
  }

  function pause() {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
      options.onPlayingChange?.(false)
    }
  }

  function stop() {
    requested = false
    pause()
  }

  function step() {
    if (chart.isDisposed()) {
      notifyEChartsInspector(chart, 'dispose')
      return
    }
    if (timer === undefined) {
      return
    }
    const model = engine.getModel()
    const axis = model && target(model)
    // eachSeries 已排除图例隐藏的系列，按实际坐标系匹配，也支持按 id 绑定的横轴。
    let series: SeriesModel | undefined
    if (axis) {
      model?.eachSeries((item) => {
        const coord = item.coordinateSystem
        if (!series && coord?.type === 'cartesian2d' && coord.getAxis?.('x').model.componentIndex === axis.index && item.getData().count()) {
          series = item
        }
      })
    }
    if (!series || !axis) {
      stop()
      return
    }
    const data = series.getData()
    cursor %= data.count()
    const dataIndex = data.getRawIndex(cursor++)
    // 限定本系列的坐标轴对；只传横轴会使 cross 的纵轴读数在轮播期间消失。
    const axesInfo = [{ axisDim: 'x', axisIndex: axis.index }]
    const yAxis = series.coordinateSystem.getAxis?.('y')
    if (yAxis) {
      axesInfo.push({ axisDim: 'y', axisIndex: yAxis.model.componentIndex })
    }
    chart.dispatchAction({ type: 'updateAxisPointer', seriesIndex: series.seriesIndex, dataIndex, axesInfo })
  }

  function play() {
    if (disposed || chart.isDisposed() || timer !== undefined || drag) {
      return
    }
    requested = true
    if (group.active) {
      previous = undefined
      timer = setInterval(step, interval)
      options.onPlayingChange?.(true)
      step()
    }
  }

  function cancel() {
    if (drag && !chart.isDisposed()) {
      zr.remove(drag.rect)
    }
    drag = undefined
    previous = undefined
  }

  function reset() {
    const axis = zoomTarget()
    if (!axis) {
      return
    }
    stop()
    cancel()
    dispatchMouseEvent(chart, 'mouseout', {})
    chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: axis.zoomIndex, start: 0, end: 100 })
  }

  function interrupt({ offsetX: x, offsetY: y }: ElementEvent) {
    const model = timer !== undefined ? engine.getModel() : undefined
    const axis = model && target(model)
    if (axis && contains(axis.grid, x, y)) {
      stop()
    }
  }

  function click({ offsetX: x, offsetY: y }: ElementEvent) {
    const axis = zoomTarget()
    if (!axis || !contains(axis.grid, x, y)) {
      previous = undefined
      return
    }
    const time = Date.now()
    if (previous && time - previous.time <= 300 && Math.hypot(x - previous.x, y - previous.y) <= 16) {
      reset()
    }
    else {
      previous = { x, y, time }
    }
  }

  function rangeChanged(event: unknown) {
    if (!requested && !drag && !previous && !cursor) {
      return
    }
    const model = engine.getModel()
    const axis = model && target(model)
    if (!model || !axis || !event || typeof event !== 'object') {
      return
    }
    // 与引擎使用同一查询规则，兼容滑动产生的 batch 和通过 id、名称派发的缩放。
    const batch = 'batch' in event && Array.isArray(event.batch) ? event.batch : [event]
    for (const query of batch) {
      const zooms = model.findComponents({ mainType: 'dataZoom', query })
      if (zooms.some(zoom => zoomScope(zoom, axis.index))) {
        cursor = 0
        stop()
        cancel()
        return
      }
    }
  }

  function begin(event: EChartsTouchEvent) {
    cancel()
    const axis = zoomTarget()
    if (!axis || event.touches?.length !== 1) {
      return false
    }
    const point = event.touches[0]
    const bounds = chart.getDom()?.getBoundingClientRect()
    const left = bounds?.left ?? 0
    const x = point.x ?? (point.clientX ?? Number.NaN) - left
    const y = point.y ?? (point.clientY ?? Number.NaN) - (bounds?.top ?? 0)
    const { grid } = axis
    if (!contains(grid, x, y)) {
      return false
    }
    stop()
    const rect = new Rect({ silent: true, z: 1000, shape: { x, y: grid.y, width: 0, height: grid.height }, style: { fill: 'rgba(64,91,199,0.16)', stroke: '#405bc7' } })
    drag = { ...axis, origin: x, left, rect }
    zr.add(rect)
    return true
  }

  function move(event: EChartsTouchEvent) {
    if (!drag || chart.isDisposed() || event.touches?.length !== 1) {
      cancel()
      return
    }
    const point = event.touches[0]
    const { grid, origin, left, rect } = drag
    const x = point.x ?? (point.clientX ?? Number.NaN) - left
    if (!Number.isFinite(x)) {
      cancel()
      return
    }
    const end = Math.max(grid.x, Math.min(grid.x + grid.width, x))
    rect.setShape({ x: Math.min(origin, end), width: Math.abs(origin - end) })
  }

  function end(event: EChartsTouchEvent) {
    if (event.touches?.length || chart.isDisposed()) {
      cancel()
      return false
    }
    if (event.changedTouches?.length) {
      move({ touches: event.changedTouches })
    }
    if (!drag) {
      return false
    }
    const { x, width } = drag.rect.shape
    const axis = zoomTarget()
    const { index, zoomIndex } = drag
    cancel()
    if (width < 10 || !axis || axis.index !== index || axis.zoomIndex !== zoomIndex) {
      return false
    }
    const finder = { xAxisIndex: axis.index }
    const a = chart.convertFromPixel(finder, x)
    const b = chart.convertFromPixel(finder, x + width)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) {
      return false
    }
    chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: axis.zoomIndex, startValue: Math.min(a, b), endValue: Math.max(a, b) })
    return true
  }

  function onLifecycle(state: Lifecycle) {
    if (disposed) {
      return
    }
    if (state === 'dispose') {
      disposed = true
      listeners.delete(onLifecycle)
      if (!chart.isDisposed()) {
        zr.off('click', click)
        zr.off('mousedown', interrupt)
        zr.off('mousemove', interrupt)
        chart.off('datazoom', rangeChanged)
      }
      cancel()
      stop()
    }
    else if (!state) {
      cancel()
      pause()
    }
    else if (requested) {
      play()
    }
  }

  listeners.add(onLifecycle)
  zr.on('click', click)
  zr.on('mousedown', interrupt)
  zr.on('mousemove', interrupt)
  chart.on('datazoom', rangeChanged)
  return { play, stop, reset, begin, move, end, cancel, dispose: () => onLifecycle('dispose') }
}
