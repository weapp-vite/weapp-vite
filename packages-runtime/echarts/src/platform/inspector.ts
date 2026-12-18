import type { EChartsType, ElementEvent, SeriesModel } from 'echarts'
import type { graphic } from 'echarts/core'
import type { EChartsTouchEvent } from './events'
import { dispatchMouseEvent } from './events'

interface InspectionOptions {
  interval?: number
  onPlayingChange?: (playing: boolean) => void
}

interface Plot {
  x: number
  y: number
  width: number
  height: number
}

/** 首个直角坐标系的横轴交互。使用当前数据窗口，不复制原始数据或引入工具箱。 */
export function createEChartsInspector(chart: EChartsType, Rect: typeof graphic.Rect, options: InspectionOptions = {}) {
  const interval = options.interval ?? 2000
  if (!Number.isFinite(interval) || interval <= 0 || interval > 2147483647) {
    throw new RangeError('Invalid tooltip interval.')
  }
  // 与换肤快照使用同一引擎模型，读取过滤后的系列，避免每次轮播复制 getOption()。
  const engine = chart as unknown as { getModel: () => SeriesModel['ecModel'] | undefined }
  const zr = chart.getZr()
  let timer: ReturnType<typeof setInterval> | undefined
  let cursor = 0
  let disposed = false
  let previous: { x: number, y: number, time: number } | undefined
  let drag: { origin: number, grid: Plot, left: number, rect: InstanceType<typeof Rect> } | undefined

  function stop() {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
      options.onPlayingChange?.(false)
    }
  }

  function step() {
    const model = !disposed && !chart.isDisposed() ? engine.getModel() : undefined
    const series = model?.getSeries().find(item => item.coordinateSystem?.type === 'cartesian2d'
      && (!('xAxisIndex' in item.option) || item.option.xAxisIndex == null || item.option.xAxisIndex === 0)
      && !model.isSeriesFiltered(item) && item.getData().count() > 0)
    if (!series) {
      stop()
      return
    }
    const data = series.getData()
    cursor %= data.count()
    const dataIndex = data.getRawIndex(cursor++)
    chart.dispatchAction({ type: 'updateAxisPointer', seriesIndex: series.seriesIndex, dataIndex })
  }

  function play() {
    if (disposed || chart.isDisposed() || timer !== undefined || drag) {
      return
    }
    previous = undefined
    timer = setInterval(step, interval)
    options.onPlayingChange?.(true)
    step()
  }

  function cancel() {
    if (drag && !chart.isDisposed()) {
      zr.remove(drag.rect)
    }
    drag = undefined
    previous = undefined
  }

  function reset() {
    if (disposed || chart.isDisposed()) {
      return
    }
    stop()
    cancel()
    dispatchMouseEvent(chart, 'mouseout', {})
    chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: 0, end: 100 })
  }

  function click({ offsetX: x, offsetY: y }: ElementEvent) {
    if (!chart.containPixel({ gridIndex: 0 }, [x, y])) {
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

  function rangeChanged() {
    cursor = 0
    stop()
    cancel()
  }

  function begin(event: EChartsTouchEvent) {
    stop()
    cancel()
    if (disposed || chart.isDisposed() || event.touches?.length !== 1) {
      return false
    }
    const point = event.touches[0]
    const bounds = chart.getDom()?.getBoundingClientRect()
    const left = bounds?.left ?? 0
    const x = point.x ?? (point.clientX ?? Number.NaN) - left
    const y = point.y ?? (point.clientY ?? Number.NaN) - (bounds?.top ?? 0)
    const gridModel = engine.getModel()?.getComponent('grid', 0)
    if (!Number.isFinite(x) || !Number.isFinite(y) || !gridModel || !('coordinateSystem' in gridModel) || !chart.containPixel({ gridIndex: 0 }, [x, y])) {
      return false
    }
    const coord = gridModel.coordinateSystem
    if (!coord || typeof coord !== 'object' || !('getRect' in coord) || typeof coord.getRect !== 'function') {
      return false
    }
    const grid: Plot = coord.getRect()
    const rect = new Rect({ silent: true, z: 1000, shape: { x, y: grid.y, width: 0, height: grid.height }, style: { fill: 'rgba(64,91,199,0.16)', stroke: '#405bc7' } })
    drag = { origin: x, grid, left, rect }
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
    cancel()
    if (width < 10) {
      return false
    }
    const a = chart.convertFromPixel({ xAxisIndex: 0 }, x)
    const b = chart.convertFromPixel({ xAxisIndex: 0 }, x + width)
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) {
      return false
    }
    chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: Math.min(a, b), endValue: Math.max(a, b) })
    return true
  }

  function dispose() {
    disposed = true
    rangeChanged()
    if (!chart.isDisposed()) {
      zr.off('click', click)
      zr.off('mousedown', stop)
      zr.off('mousemove', stop)
      chart.off('datazoom', rangeChanged)
    }
  }

  zr.on('click', click)
  zr.on('mousedown', stop)
  zr.on('mousemove', stop)
  chart.on('datazoom', rangeChanged)
  return { play, stop, reset, begin, move, end, cancel, dispose }
}
