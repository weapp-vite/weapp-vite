<script setup lang="ts">
import type { EChartsOption, EChartsType } from 'echarts'
import type { CanvasNodeLike, LegacyCanvasContext } from '../../src/platform/canvas'
import type { EChartsTouchEvent } from '../../src/platform/events'
import type { EChartsPointerEvent } from '../../src/platform/pointer'
import type { EChartsEvents, EChartsImageOptions, EChartsInstance, EChartsProps, EChartsTooltipEvent, ZRenderLayer } from '../../src/types'
import { useEChartsContext } from '@wevu/echarts/injection'
import {
  computed,
  nextTick,
  onHide,
  onMounted,
  onResize,
  onShow,
  onUnmounted,
  shallowRef,
  toRaw,
  toValue,
  useElementIntersectionObserver,
  useNativeInstance,
  useTemplateRef,
  watch,
} from 'wevu'
import { createAppendConfig } from '../../src/append-config'
import { appendPoints, createAppendStats, prepareAppendInput } from '../../src/append-input'
import { createAppendQueue, inspectAppendBatch, sliceRows } from '../../src/append-queue'
import { appendChartData, captureAppendedData, captureAppendLayouts, getAppendSeriesId, prepareAppendWindow, pruneAppendedData, resetAppendedData } from '../../src/appended'
import { fitCanvas, fitImageDestination } from '../../src/platform/budget'
import { canvasDataURL, createCanvasAdapter, createCanvasPreview, createEChartsCanvasId, defaultPreviewPixelLimit, flushLegacyCanvas, imageBase64, needsCanvasPreview, resolveCanvas2D, resolveCanvasPixelRatio } from '../../src/platform/canvas'
import { exportCanvasGroup, exportRotatedChart, installEChartsCanvasPlatform, releaseCanvasImages, resolveHostCanvasApi, resolveLegacyContext, setCanvasGroup, waitForCanvasImages } from '../../src/platform/echarts'
import { bindChartEvents, createTouchHandler, tooltipEvent } from '../../src/platform/events'
import { hasExportMasks, withExportMasksHidden } from '../../src/platform/export-mask'
import { bindGroupState, refreshGroupState } from '../../src/platform/group-state'
import { notifyEChartsInspector } from '../../src/platform/inspector'
import { createCanvasLayerPlan, guardChartAnimation, releaseCanvasLayers } from '../../src/platform/layers'
import { createPointerHandler } from '../../src/platform/pointer'
import { createRenderPressure, enqueueCanvasRestore, recordCanvasCreation, subscribeMemoryWarning } from '../../src/platform/pressure'
import { exportPreviewImage } from '../../src/platform/preview-export'
import { createRecoveryGate, observeContextLoss } from '../../src/platform/recovery'
import { createRotation } from '../../src/platform/rotation'
import { applyChartTheme, createChartInitialization, createChartLoading, createLayoutRequests, pollCanvasSize, prepareChartUpdate, resolveUpdateOptions, restoreChartInteractions, snapshotChartOption } from '../../src/update'

const props = withDefaults(defineProps<EChartsProps>(), {
  manualUpdate: false,
  shallowUpdate: false,
  forwardEvents: 'all',
  lazyInit: false,
  appendBufferLimit: 64,
  appendOwnership: 'copy',
  immutableSources: false,
  backgroundAppend: 'continue',
  initOnVisible: false,
  disposeOnExit: false,
  pauseOnExit: false,
  disposeDelay: 0,
  keepCanvasNode: false,
  disposeOnHide: false,
  autoresize: false,
  loading: false,
  visible: true,
  canvasType: '2d',
  autoRecover: false,
  adaptive: false,
  maxCanvasPixels: 4194304,
  maxCanvasSide: 4096,
  disableScroll: false,
  rotate: 0,
  catchTouchMove: false,
  horizontalLock: false,
  supportHover: false,
  touchLeaveDelay: 1500,
  longPressInspect: false,
  initDelay: 30,
  canvasQueryTimeout: 0,
})

const emit = defineEmits<{
  'click': [event: unknown]
  'itemclick': [event: EChartsEvents['itemclick']]
  'blankclick': [event: EChartsEvents['blankclick']]
  'dblclick': [event: unknown]
  'mouseover': [event: unknown]
  'mouseout': [event: unknown]
  'mousemove': [event: unknown]
  'mousedown': [event: unknown]
  'mouseup': [event: unknown]
  'contextmenu': [event: unknown]
  'highlight': [event: unknown]
  'downplay': [event: unknown]
  'selectchanged': [event: unknown]
  'legendselectchanged': [event: unknown]
  'legendselected': [event: unknown]
  'legendunselected': [event: unknown]
  'legendselectall': [event: unknown]
  'legendinverseselect': [event: unknown]
  'legendscroll': [event: unknown]
  'datazoom': [event: unknown]
  'datarangeselected': [event: unknown]
  'timelinechanged': [event: unknown]
  'timelineplaychanged': [event: unknown]
  'restore': [event: unknown]
  'dataviewchanged': [event: unknown]
  'magictypechanged': [event: unknown]
  'geoselectchanged': [event: unknown]
  'geoselected': [event: unknown]
  'geounselected': [event: unknown]
  'axisareaselected': [event: unknown]
  'axisbreakchanged': [event: EChartsEvents['axisbreakchanged']]
  'graphroam': [event: unknown]
  'georoam': [event: unknown]
  'treeroam': [event: unknown]
  'brush': [event: unknown]
  'brushEnd': [event: unknown]
  'brushselected': [event: unknown]
  'globalout': [event: unknown]
  'globalcursortaken': [event: unknown]
  'rendered': [event: { elapsedTime: number }]
  'finished': []
  'inited': []
  'recovering': [error: Error]
  'qualitychange': [level: 0 | 1 | 2]
  'showtip': [event: EChartsTooltipEvent]
  'hidetip': []
  'error': [error: Error]
  'zr:click': [event: unknown]
  'zr:dblclick': [event: unknown]
  'zr:mousemove': [event: unknown]
  'zr:mousedown': [event: unknown]
  'zr:mouseup': [event: unknown]
  'zr:mousewheel': [event: unknown]
  'zr:contextmenu': [event: unknown]
  'native:tap': [event: unknown]
  'native:touchstart': [event: unknown]
  'native:touchmove': [event: unknown]
  'native:touchend': [event: unknown]
  'native:touchcancel': [event: unknown]
  'native:longpress': [event: unknown]
  'native:longtap': [event: unknown]
  'native:click': [event: unknown]
  'native:dblclick': [event: unknown]
  'native:mousemove': [event: unknown]
  'native:wheel': [event: unknown]
  'native:mousewheel': [event: unknown]
  'native:mousedown': [event: unknown]
  'native:mouseup': [event: unknown]
  'native:contextmenu': [event: unknown]
}>()

defineComponentJson({ component: true, options: { virtualHost: true } })

const canvasId = createEChartsCanvasId()
const interceptMove = computed(() => props.catchTouchMove && !props.horizontalLock)
// 微信瞬跳后新插入的 2D 节点可能要再次滚动才显示；按需保留节点，不提前初始化引擎。
const is2D = shallowRef(props.keepCanvasNode && props.canvasType === '2d')
const renderCanvas = shallowRef(false)
const previewMode = shallowRef(false)
const previewImage = shallowRef('')

function forwardNative(name: string, payload: unknown) {
  const events = props.forwardEvents
  if (events === 'all' || events.includes(name as never)) {
    emit(name as never, payload as never)
  }
}

function useChart() {
  const canvasRef = useTemplateRef<{ node: () => Promise<{ node?: CanvasNodeLike } | null>, boundingClientRect: () => Promise<{ left?: number, top?: number, width?: number, height?: number } | null> }>('canvas')
  // 微信 setData 不能传递 Canvas 节点或带循环引用的图表实例。
  let instanceRef: EChartsType | null = null
  let canvasNode: CanvasNodeLike | null = null
  let preview: ReturnType<typeof createCanvasPreview> | undefined
  let previewPixelLimit = defaultPreviewPixelLimit
  let rotation = createRotation(0)
  let pointer: ReturnType<typeof createPointerHandler> | undefined
  let unbindMouse: (() => void) | undefined
  let legacyContext: LegacyCanvasContext | null = null
  const nativeInstance = useNativeInstance()
  const context = useEChartsContext()
  let layer: ZRenderLayer | void
  let reservedLayers = 1
  const layerPlan = createCanvasLayerPlan()
  let animation: ReturnType<typeof guardChartAnimation> | undefined
  let pressure: ReturnType<typeof createRenderPressure> | undefined
  let unsubscribeMemory: (() => void) | undefined
  let quality: 0 | 1 | 2 = 0
  let rebuild: ((width: number, height: number, ratio: number, option?: EChartsOption) => void) | undefined
  const canvasBounds = shallowRef({ left: 0, top: 0 })
  const pageVisible = shallowRef(true)
  type ResizeOptions = NonNullable<Parameters<EChartsType['resize']>[0]>
  let pendingResize: ResizeOptions | undefined
  let reconfigure = false
  const layouts = createLayoutRequests()
  const pendingOption = shallowRef(false)
  let resizeObserver: Pick<ResizeObserver, 'disconnect'> | undefined
  let containerWidth = 0
  let containerHeight = 0
  let resizeFrame = 0
  let touch: ReturnType<typeof createTouchHandler> | undefined

  let requested = false
  let exitTimer: ReturnType<typeof setTimeout> | undefined

  function cancelExit() {
    if (exitTimer !== undefined) {
      clearTimeout(exitTimer)
      exitTimer = undefined
    }
  }

  const recycle = props.disposeOnExit && !props.lazyInit
  const pauseOutside = props.pauseOnExit || (recycle && props.disposeDelay > 0)
  const inViewport = shallowRef(true)
  const inContainer = shallowRef(true)
  const viewport = (props.initOnVisible && !props.lazyInit) || recycle || pauseOutside
    ? useElementIntersectionObserver<{ intersectionRatio: number }>({
        selector: '.wevu-echarts',
        relativeToViewport: props.viewportMargin,
        onObserve({ intersectionRatio }) {
          if (!viewport?.observer) {
            return
          }
          if (pauseOutside) {
            inViewport.value = intersectionRatio > 0
          }
          if (intersectionRatio > 0 && !props.lazyInit) {
            // eslint-disable-next-line ts/no-use-before-define -- 可视区与主动初始化共用入口。
            void init()
          }
          else if (recycle && requested) {
            // 只有已绘制的实例值得保留；分包和节点查询仍应立即取消。
            if (instanceRef && props.disposeDelay > 0) {
              requested = false
              // eslint-disable-next-line ts/no-use-before-define -- 回收时保留观察器。
              exitTimer = setTimeout(releaseCanvas, props.disposeDelay)
            }
            else {
              // eslint-disable-next-line ts/no-use-before-define -- 取消仍在等待的初始化。
              releaseCanvas()
            }
          }
        },
      })
    : undefined
  const loadEngine = context.loadEngine
  const prefetch = viewport && loadEngine && props.preloadMargin
    ? useElementIntersectionObserver<{ intersectionRatio: number }>({
        selector: '.wevu-echarts',
        relativeToViewport: props.preloadMargin,
        onObserve({ intersectionRatio }) {
          if (!prefetch?.observer || intersectionRatio <= 0) {
            return
          }
          prefetch.disconnect()
          if (pageVisible.value && props.visible !== false && !requested) {
            // 预加载失败不阻止首次绘制；正式初始化会重试并通过 error 报告失败。
            void loadEngine().catch(() => undefined)
          }
        },
      })
    : undefined
  let mounted = false
  let initializing: Promise<EChartsType | null> | undefined
  let initialization: ReturnType<typeof createChartInitialization> | undefined
  let removeContextListener: (() => void) | undefined
  const claimRecovery = createRecoveryGate()
  interface Recovery {
    append?: ReturnType<typeof captureAppendedData>
    layouts?: ReturnType<typeof captureAppendLayouts>
    option?: EChartsOption
    key?: string
    drawing?: unknown
  }
  let retained: Recovery | undefined
  let buffered: ReturnType<typeof createAppendQueue> | undefined
  const appendStats = createAppendStats()
  let appendConfig: ReturnType<typeof createAppendConfig> | undefined
  let leaveGroup: (() => void) | undefined
  let cancelRestore: (() => void) | undefined
  let drawingState: unknown

  const active = computed(() => pageVisible.value && props.visible !== false && inViewport.value && inContainer.value)
  // 隐藏期间可能连续选图，恢复时与画布上实际应用的配置比较。
  let appliedKey: string | undefined
  // 自动回收时不切换配置订阅，否则深度监听会把画布卸载误判为业务更新。
  const observeOption = shallowRef(false)
  const currentKey = computed(() => !observeOption.value || props.option != null ? undefined : props.optionKey || undefined)
  const currentOption = computed(() => {
    if (!observeOption.value) {
      return undefined
    }
    if (props.option != null) {
      return props.option
    }
    const selected = currentKey.value ? context.namedOptions?.[currentKey.value] : undefined
    return toValue(selected ?? context.option)
  })
  // 微信将未传入的 String 属性初始化为 ''，此时仍应继承页面主题。
  const currentTheme = computed(() => props.theme || (context.theme ? toValue(context.theme) : undefined))
  const currentInitOptions = computed(() => props.initOptions ?? (context.initOptions ? toValue(context.initOptions) : undefined))
  const currentUpdateOptions = computed(() => props.updateOptions ?? (context.updateOptions ? toValue(context.updateOptions) : undefined))
  const currentLoadingOptions = computed(() => props.loadingOptions ?? (context.loadingOptions ? toValue(context.loadingOptions) : undefined))

  function reportError(value: unknown) {
    const error = value instanceof Error ? value : new Error(String(value))
    emit('error', error)
  }

  function hostGlobals() {
    return globalThis as typeof globalThis & {
      wx?: Record<string, (...args: any[]) => any>
      my?: Record<string, (...args: any[]) => any>
      tt?: Record<string, (...args: any[]) => any>
      swan?: Record<string, (...args: any[]) => any>
      jd?: Record<string, (...args: any[]) => any>
      xhs?: Record<string, (...args: any[]) => any>
      getCurrentPages?: () => { renderer?: string }[]
      devicePixelRatio?: number
      document?: Document
    }
  }

  function resolveHost() {
    const globals = hostGlobals()
    return globals.wx ?? globals.my ?? globals.tt ?? globals.swan ?? globals.jd ?? globals.xhs
  }

  function resolvePixelRatio() {
    const host = resolveHost()
    const info = host?.getWindowInfo?.() ?? host?.getSystemInfoSync?.()
    return Number(info?.pixelRatio ?? hostGlobals().devicePixelRatio ?? 1) || 1
  }

  const loading = createChartLoading()

  function showLoading(name?: string | object, options?: object) {
    loading.set(true, name, options)
    loading.sync(instanceRef, active.value)
  }

  function hideLoading() {
    loading.set(false)
    loading.sync(instanceRef, active.value)
  }

  let pendingTheme = false

  function updateTheme() {
    if (!instanceRef) {
      return
    }
    pendingTheme = !active.value || !applyChartTheme(
      instanceRef,
      toRaw(currentTheme.value),
      props.manualUpdate ? undefined : toRaw(currentOption.value),
    )
  }

  function reserveCanvas(width: number, height: number, ratio: number, legacy: boolean, layers = reservedLayers) {
    if (!legacy && quality === 2) {
      ratio = Math.min(ratio, 1.5)
    }
    // 预览图片需跨 setData，限制单帧原始像素，给 Base64 和事件数据留出空间。
    const maxPixels = previewMode.value ? Math.min(props.maxCanvasPixels || Infinity, previewPixelLimit * layers) : props.maxCanvasPixels
    const request = { width, height, ratio, legacy, layers, maxPixels, maxSide: props.maxCanvasSide }
    return (context.canvasBudget?.reserve(canvasId, request) ?? fitCanvas(request)).ratio
  }

  function captureDrawing() {
    try {
      return layer?.snapshot?.()
    }
    catch (error) {
      reportError(error)
    }
  }

  function applyQuality() {
    if (layer?.setReducedDetail) {
      layer.setReducedDetail(quality > 0)
    }
    animation?.setFrameInterval?.(quality === 2 ? 50 : quality === 1 && !layer?.setReducedDetail ? 1000 / 30 : 0)
  }

  function replaceRenderer(instance: EChartsType, width: number, height: number, ratio: number, option?: EChartsOption) {
    const mount = rebuild
    if (!mount) {
      return
    }
    drawingState = captureDrawing()
    // eslint-disable-next-line ts/no-use-before-define -- 释放旧渲染器，保留原生节点及额度。
    disposeInstance()
    try {
      mount(width, height, ratio, option)
      if (option && instanceRef) {
        resetAppendedData(instanceRef, instance)
      }
    }
    catch (error) {
      // eslint-disable-next-line ts/no-use-before-define -- 重建失败时归还整份额度。
      releaseCanvas()
      throw error
    }
  }

  function ensureLayers(instance: EChartsType, layers: number, replace: boolean) {
    const reset = replace && layerPlan.needsReset()
    if (!rebuild || (layers === reservedLayers && !reset)) {
      return
    }
    const width = instance.getWidth()
    const height = instance.getHeight()
    const previousRatio = instance.getDevicePixelRatio()
    const preferred = replace && layers < reservedLayers
      ? resolveCanvasPixelRatio(!!legacyContext, currentInitOptions.value?.devicePixelRatio, props.maxPixelRatio, resolvePixelRatio)
      : previousRatio
    const ratio = reserveCanvas(width, height, preferred, !!legacyContext, layers)
    if (ratio < previousRatio || reset || layers < reservedLayers) {
      // 渲染器缓存旧离屏层，只有实际重建后才允许归还这部分额度。
      replaceRenderer(instance, width, height, ratio, replace ? undefined : snapshotChartOption(instance))
    }
    reservedLayers = layers
  }

  function joinGroup(instance: EChartsType) {
    if (props.group && !leaveGroup) {
      leaveGroup = bindGroupState(instance, props.group)
    }
  }

  function setOption(option: EChartsOption, options?: boolean | Parameters<EChartsType['setOption']>[1], lazyUpdate?: boolean, reactive = false) {
    const instance = instanceRef
    if (!instance) {
      return
    }
    const raw = toRaw(option)
    const replace = options === true || (typeof options === 'object' && options.notMerge === true)
    ensureLayers(instance, layerPlan.estimate(raw, replace), replace)
    try {
      if (typeof options === 'object') {
        instanceRef?.setOption(raw, options)
      }
      else {
        instanceRef?.setOption(raw, options, lazyUpdate)
      }
    }
    catch (error) {
      if (instanceRef !== instance) {
        // eslint-disable-next-line ts/no-use-before-define -- 不保留配置失败的新实例及其额度。
        releaseCanvas()
      }
      throw error
    }
    layerPlan.commit()
    if (instanceRef) {
      if (leaveGroup && (typeof options === 'object' ? options.silent || options.lazyUpdate : lazyUpdate)) {
        refreshGroupState(instanceRef)
      }
      joinGroup(instanceRef)
    }
    if (!reactive && buffered?.size && appendConfig) {
      buffered.clear(appendConfig.update(raw, options))
    }
    if (replace && instanceRef) {
      resetAppendedData(instanceRef)
    }
    else if (instanceRef && (raw.series || raw.baseOption?.series || (typeof options === 'object' && options.replaceMerge))) {
      pruneAppendedData(instanceRef)
    }
    if (pendingTheme) {
      updateTheme()
    }
    if (instanceRef !== instance) {
      emit('inited')
    }
  }

  type Append = Parameters<EChartsType['appendData']>[0]

  function applyBatch(instance: EChartsType, raw: Append) {
    const window = props.appendWindow
    const plan = window && prepareAppendWindow(instance, raw, window)
    const layers = layerPlan.estimateAppend(raw, getAppendSeriesId(instance, raw.seriesIndex), plan)
    ensureLayers(instance, layers, false)
    if (!instanceRef) {
      throw new Error('The chart was disposed during append.')
    }
    appendChartData(instanceRef, raw, window, instanceRef === instance ? plan : undefined)
    layerPlan.commit()
    if (instanceRef !== instance && !initializing) {
      emit('inited')
    }
  }

  function replayBatch(batch: Append) {
    if (instanceRef) {
      applyBatch(instanceRef, batch)
    }
  }

  function appendData(params: Append) {
    appendStats.received++
    let points = 0
    try {
      const raw = toRaw(params)
      points = appendPoints(raw, instanceRef, retained?.layouts?.[raw.seriesIndex])
      appendStats.receivedPoints += points
      if (!instanceRef && !(requested && retained && props.appendBufferLimit > 0)) {
        throw new Error('Initialize ECharts before appending data.')
      }
      const policy = active.value ? 'continue' : props.backgroundAppend
      if (policy === 'pause') {
        appendStats.dropped++
        appendStats.cancelledPoints += points
        return
      }
      const borrow = props.appendOwnership === 'borrow'
      const large = raw.data.length > sliceRows && props.appendBufferLimit > 0
      if (instanceRef && !buffered?.size && policy === 'continue' && !large) {
        applyBatch(instanceRef, borrow ? raw : { seriesIndex: raw.seriesIndex, data: prepareAppendInput(raw.data, false).data })
        appendStats.consumed++
        appendStats.consumedPoints += points
        return
      }
      if (!raw.data.length) {
        appendStats.consumed++
        return
      }
      buffered ??= createAppendQueue({
        stats: appendStats,
        inspect: batch => inspectAppendBatch(instanceRef!, batch, props.appendWindow),
        onError: reportError,
      })
      const live = !!instanceRef && active.value && !buffered.size
      if (!buffered.size) {
        appendConfig ??= createAppendConfig(props.immutableSources)
        appendConfig.reset(toRaw(currentOption.value))
      }
      buffered.push(raw, props.appendBufferLimit, policy, { live, borrow, points })
      if (live) {
        void buffered.play(replayBatch)
      }
    }
    catch (error) {
      appendStats.dropped++
      appendStats.failedPoints += points
      throw error
    }
  }

  function updateOption(resuming = false) {
    const key = currentKey.value
    const option = currentOption.value
    if (buffered?.size && appendConfig && !resuming) {
      const previousKey = retained ? retained.key : appliedKey
      buffered.clear(key === previousKey && option ? appendConfig.update(toRaw(option), currentUpdateOptions.value, true) : undefined)
    }
    if (!instanceRef || props.manualUpdate) {
      if (!instanceRef && retained) {
        retained = { key, layouts: key === retained.key ? retained.layouts : undefined }
      }
      return
    }
    if (!active.value) {
      pendingOption.value = true
      return
    }
    if (option) {
      const options = resolveUpdateOptions(option, currentUpdateOptions.value, key !== appliedKey)
      try {
        setOption(prepareChartUpdate(instanceRef, toRaw(option), options), options, undefined, true)
      }
      catch (error) {
        reportError(error)
        return
      }
    }
    else if (key || appliedKey) {
      instanceRef.clear()
    }
    appliedKey = key
    pendingOption.value = false
  }

  interface CanvasFields { left?: number, top?: number, width?: number, height?: number, node?: CanvasNodeLike }

  async function measureCanvas(withNode = false): Promise<CanvasFields | null | undefined> {
    const wx = hostGlobals().wx
    if (wx?.createSelectorQuery) {
      return new Promise((resolve) => {
        const query = nativeInstance.createSelectorQuery?.() ?? wx.createSelectorQuery().in(nativeInstance)
        query.select('.wevu-echarts').boundingClientRect()
        if (withNode) {
          const canvas = query.select('.wevu-echarts__canvas')
          if (canvas.node) {
            canvas.node()
          }
          else {
            canvas.fields?.({ node: true, size: true })
          }
        }
        query.exec(([rect, canvas]: CanvasFields[]) => resolve(rect && { ...rect, node: canvas?.node }))
      })
    }
    const rect = await canvasRef.value?.boundingClientRect()
    return rect && withNode ? { ...rect, node: (await canvasRef.value?.node())?.node } : rect
  }

  function handleMouseEvent(type: string, event: EChartsPointerEvent) {
    if (active.value && (import.meta.env.IS_WEB || props.supportHover) && pointer?.dispatch(type, event)) {
      forwardNative(`native:${type}`, event)
    }
  }

  // 微信把 click、dblclick 都编译为 tap，mousedown/up 也会映射成触摸事件。
  // 仅在浏览器直接绑定这些别名，避免覆盖微信原生 tap 和重复派发触摸。
  function bindWebMouse() {
    const node = hostGlobals().document?.getElementById(canvasId)
    if (!node) {
      return
    }
    const types = ['click', 'dblclick', 'mousedown', 'mouseup'] as const
    const dispatch = (event: MouseEvent) => handleMouseEvent(event.type, event)
    for (const type of types) {
      node.addEventListener(type, dispatch)
    }
    return () => {
      for (const type of types) {
        node.removeEventListener(type, dispatch)
      }
    }
  }

  function toChartPoint(x: number, y: number) {
    return instanceRef ? rotation.point(instanceRef.getWidth(), instanceRef.getHeight(), x, y, true) : { x, y }
  }

  function toCanvasPoint(x: number, y: number) {
    return instanceRef ? rotation.point(instanceRef.getWidth(), instanceRef.getHeight(), x, y, false) : { x, y }
  }

  function initDimension(value: number | string | undefined, measured: number) {
    return value == null || value === 'auto' ? measured : Number(value)
  }

  async function resolveCanvas(task: ReturnType<typeof createChartInitialization>, valid: () => boolean) {
    const rect = await task.waitForSize(() => measureCanvas(is2D.value && !previewMode.value), props.canvasQueryTimeout)
    if (!rect || !valid()) {
      return null
    }
    const width = Number(rect.width)
    const height = Number(rect.height)

    const host = resolveHost()
    const source = previewMode.value ? host?.createOffscreenCanvas({ type: '2d', width: 1, height: 1 }) : rect.node
    const context2D = is2D.value ? resolveCanvas2D(source, !previewMode.value && typeof host?.createCanvasContext === 'function') : undefined
    const node = context2D ? source : undefined
    let legacy: LegacyCanvasContext | undefined
    if (!node && host?.createCanvasContext) {
      if (is2D.value) {
        // 微信旧版 API 只能绑定带 canvas-id 的画布，不能复用 type="2d" 节点。
        is2D.value = false
        await nextTick()
        if (!valid()) {
          return null
        }
      }
      legacy = resolveLegacyContext(host.createCanvasContext(canvasId, nativeInstance))
    }
    if (!node && !legacy) {
      throw new Error(`The ${props.canvasType} canvas API is unavailable on this host.`)
    }

    rotation = createRotation(props.rotate)
    const adapter = createCanvasAdapter({
      id: canvasId,
      rotation,
      getLayout: () => ({
        ...canvasBounds.value,
        width: (rotation.swap ? instanceRef?.getHeight() : instanceRef?.getWidth()) ?? width,
        height: (rotation.swap ? instanceRef?.getWidth() : instanceRef?.getHeight()) ?? height,
      }),
      width,
      height,
      node,
      context2D,
      legacyContext: legacy,
      createImage: node?.createImage?.bind(node) ?? resolveHostCanvasApi()?.createImage?.bind(resolveHostCanvasApi()),
    })
    canvasBounds.value = { left: Number(rect?.left ?? 0), top: Number(rect?.top ?? 0) }
    return { adapter, node, legacy, width, height }
  }

  async function createChart(task: ReturnType<typeof createChartInitialization>, retry = false): Promise<EChartsType | null> {
    const valid = () => !task.cancelled && mounted && active.value
    let retryable = true
    try {
      if (retry) {
        await task.delay(250)
      }
      if (!valid()) {
        return null
      }
      const echartsApi = context.loadEngine ? await task.wait(context.loadEngine()) : context.echarts
      // 共享分包加载完成时多个列表项同时唤醒，只有仍然可见的项才排队创建原生节点。
      if (valid() && (retained || recycle)) {
        await task.wait(new Promise<void>((resolve) => {
          cancelRestore = enqueueCanvasRestore(resolve)
        }))
        if (!task.cancelled) {
          cancelRestore = undefined
        }
      }
      if (!valid()) {
        return null
      }
      // 分包加载期间不占用原生画布，也不提前执行配置 getter。
      is2D.value = props.canvasType !== 'legacy'
      const host = hostGlobals()
      const pages = host.wx && host.getCurrentPages?.()
      const renderer = pages?.[pages.length - 1]?.renderer ?? (nativeInstance as { renderer?: string }).renderer
      previewMode.value = is2D.value && (needsCanvasPreview(renderer, host.wx)
        || (props.canvasType === 'preview' && typeof host.wx?.createOffscreenCanvas === 'function'))
      observeOption.value = true
      renderCanvas.value = true
      if (props.initDelay > 0) {
        await task.delay(props.initDelay)
        if (!valid()) {
          return null
        }
      }
      await nextTick()
      if (!valid()) {
        return null
      }
      if (!echartsApi) {
        retryable = false
        throw new Error('Register chart modules with wevuECharts() and defineEChartsOptions(), or provide an ECharts engine before mounting.')
      }
      const canvas = await resolveCanvas(task, valid)
      if (!canvas || !valid()) {
        return null
      }
      retryable = false
      installEChartsCanvasPlatform(echartsApi)
      canvasNode = canvas.node ?? null
      legacyContext = canvas.legacy ?? null
      const options = currentInitOptions.value
      const width = initDimension(options?.width, rotation.swap ? canvas.height : canvas.width)
      const height = initDimension(options?.height, rotation.swap ? canvas.width : canvas.height)
      const preferred = resolveCanvasPixelRatio(!!canvas.legacy, options?.devicePixelRatio, props.maxPixelRatio, resolvePixelRatio)
      const restore = retained?.key === currentKey.value ? retained : undefined
      const initialOption = restore?.option ?? toRaw(currentOption.value)
      drawingState = restore?.drawing
      reservedLayers = layerPlan.estimate(initialOption, true)
      const ratio = reserveCanvas(width, height, preferred, !!canvas.legacy)
      rebuild = (width, height, ratio, option) => {
        retryable = true
        const instance = echartsApi.init(canvas.adapter as never, currentTheme.value as never, {
          renderer: 'canvas',
          ...currentInitOptions.value,
          width,
          height,
          devicePixelRatio: ratio,
        })
        retryable = false
        instanceRef = instance
        // 先退出渲染器调用栈，再重建失败实例，过期回调不能销毁替代实例。
        const fail = (error: unknown) => {
          void Promise.resolve().then(() => {
            if (instance === instanceRef) {
              // eslint-disable-next-line ts/no-use-before-define -- 初始化与运行时故障共用资源释放逻辑。
              handleFailure(error)
            }
          })
        }
        animation = guardChartAnimation(instance, fail)
        if (canvas.node) {
          removeContextListener = observeContextLoss(canvas.node, fail)
        }
        // eslint-disable-next-line ts/no-use-before-define -- 创建后再绑定本实例的资源策略。
        bindPressure()
        const inverse = rotation.angle ? toChartPoint : undefined
        touch = createTouchHandler(instance, canvas.adapter, canvasBounds, () => props.horizontalLock, inverse, (x, y) => pointer?.touchClick(x, y))
        pointer = createPointerHandler(instance, canvasBounds, touch, inverse)
        if (import.meta.env.IS_WEB) {
          unbindMouse = bindWebMouse()
        }
        if (props.group) {
          setCanvasGroup(instance, props.group, () => active.value)
        }
        if (previewMode.value && canvas.node) {
          preview = createCanvasPreview(canvas.node, (url) => {
            previewImage.value = url
          }, fail, (pixels) => {
            if (instance === instanceRef && pixels !== previewPixelLimit) {
              previewPixelLimit = pixels
              reconfigure = true
              // eslint-disable-next-line ts/no-use-before-define -- 编码结束后按当前容器重新申请额度。
              void refreshLayout()
            }
          }, previewPixelLimit)
          instance.on('rendered', preview.schedule)
        }
        if (canvas.legacy) {
          // 旧版画布必须在每一帧提交绘制，与页面是否监听 rendered 无关。
          instance.on('rendered', () => flushLegacyCanvas(canvas.legacy))
        }
        // eslint-disable-next-line ts/no-use-before-define -- 绑定当前实例的事件。
        bindEvents(instance)
        if (option) {
          instance.setOption(option, currentUpdateOptions.value)
          restoreChartInteractions(instance, option, currentUpdateOptions.value)
          joinGroup(instance)
        }
        appliedKey = currentKey.value
        pendingOption.value = false
        layer = context.setupZRender?.(instance.getZr(), instance, drawingState)
        if (quality) {
          applyQuality()
        }
        drawingState = undefined
        loading.sync(instance, active.value)
        if (!active.value) {
          notifyEChartsInspector(instance, false)
          animation.suspend()
          preview?.suspend()
        }
      }
      const start = Date.now()
      rebuild(width, height, ratio, initialOption)
      recordCanvasCreation(Date.now() - start)
      if (instanceRef) {
        restore?.append?.(instanceRef)
      }
      retained = undefined
      layerPlan.commit()
      const replay = buffered?.play(replayBatch)
      if (replay) {
        await task.wait(replay)
        if (task.cancelled || !instanceRef) {
          return null
        }
      }
      // eslint-disable-next-line ts/no-use-before-define -- 初始化后才观察容器。
      observeResize(canvas.width, canvas.height)
      emit('inited')
      return instanceRef
    }
    catch (error) {
      if (valid()) {
        if (retryable && !retry && props.autoRecover && claimRecovery(error)) {
          // 只重试引擎和节点阶段，不重复执行错误配置或业务 setup。
          // eslint-disable-next-line ts/no-use-before-define -- 保留同一初始化任务和等待它的调用者。
          discardCanvas()
          is2D.value = false
          emit('recovering', error instanceof Error ? error : new Error(String(error)))
          return valid() ? createChart(task, true) : null
        }
        // eslint-disable-next-line ts/no-use-before-define -- 释放配置失败的实例，允许重试。
        releaseCanvas()
        reportError(error)
      }
      return null
    }
  }

  function initialize(retry = false) {
    if (!mounted || !active.value || instanceRef || !requested) {
      return initializing ?? Promise.resolve(instanceRef)
    }
    if (!initializing) {
      const task = createChartInitialization()
      initialization = task
      initializing = createChart(task, retry).finally(() => {
        if (initialization === task) {
          initialization = undefined
          initializing = undefined
        }
      })
    }
    return initializing
  }

  function init() {
    cancelExit()
    prefetch?.disconnect()
    if (!recycle && !pauseOutside) {
      viewport?.disconnect()
    }
    else if (mounted && !viewport?.observer) {
      viewport?.observe()
    }
    requested = true
    return initialize()
  }

  let unbindEvents: (() => void) | undefined
  function bindEvents(instance: EChartsType) {
    unbindEvents?.()
    unbindEvents = bindChartEvents(instance, props.forwardEvents, (name, payload) => {
      if (name === 'finished' || name === 'hidetip') {
        emit(name)
      }
      else if (name === 'showtip') {
        emit('showtip', tooltipEvent(payload as EChartsTooltipEvent))
      }
      else {
        emit(name as never, payload as never)
      }
    })
  }

  type Clip = Parameters<EChartsInstance['refreshLayout']>[0]

  async function resizeCanvas(options: ResizeOptions = {}, automatic = false, refresh?: { clip: Clip }) {
    const instance = instanceRef
    if (!instance && !refresh) {
      return
    }
    const ticket = layouts.begin(automatic && !refresh)
    if (ticket == null) {
      return
    }
    try {
      if (refresh) {
        await nextTick()
        if (!mounted || !layouts.current(ticket) || instance !== instanceRef) {
          return
        }
        if (refresh.clip === null) {
          inContainer.value = true
        }
      }
      else if (!automatic) {
        pendingResize = options
      }
      const clip = pauseOutside && refresh?.clip
      if (!active.value && !clip) {
        return
      }
      let { width, height } = options
      if (clip || typeof width !== 'number' || typeof height !== 'number') {
        const rect = await measureCanvas()
        if (!layouts.current(ticket) || instance !== instanceRef || !mounted) {
          return
        }
        width = typeof width === 'number' ? width : rotation.swap ? rect?.height : rect?.width
        height = typeof height === 'number' ? height : rotation.swap ? rect?.width : rect?.height
        if (rect) {
          const left = rect.left ?? canvasBounds.value.left
          const top = rect.top ?? canvasBounds.value.top
          if (left !== canvasBounds.value.left || top !== canvasBounds.value.top) {
            canvasBounds.value = { left, top }
          }
          if (clip) {
            const right = Math.min(left + (rect.width ?? 0), clip.left + clip.width)
            const bottom = Math.min(top + (rect.height ?? 0), clip.top + clip.height)
            inContainer.value = right > Math.max(left, clip.left) && bottom > Math.max(top, clip.top)
          }
          if (!instance || !active.value || (refresh && !props.autoresize && !pendingResize && !reconfigure)) {
            return
          }
          if (automatic && !reconfigure && rect.width === containerWidth && rect.height === containerHeight) {
            return
          }
          containerWidth = rect.width ?? 0
          containerHeight = rect.height ?? 0
        }
      }
      if (!instance || !active.value) {
        return
      }
      pendingResize = undefined
      if (!width || !height) {
        return
      }
      const previousRatio = instance.getDevicePixelRatio()
      const preferred = reconfigure
        ? resolveCanvasPixelRatio(!!legacyContext, currentInitOptions.value?.devicePixelRatio, props.maxPixelRatio, resolvePixelRatio)
        : previousRatio
      if (reconfigure) {
        width = initDimension(currentInitOptions.value?.width, width)
        height = initDimension(currentInitOptions.value?.height, height)
      }
      const ratio = reserveCanvas(width, height, preferred, !!legacyContext)
      if ((reconfigure || ratio < previousRatio) && rebuild) {
        const option = snapshotChartOption(instance, props.manualUpdate ? undefined : toRaw(currentOption.value))
        reconfigure = false
        try {
          replaceRenderer(instance, width, height, ratio, option)
        }
        catch (error) {
          // 重建失败会注销布局请求，但当前错误仍需上报。
          reportError(error)
          return
        }
        emit('inited')
      }
      else {
        // ZRender 先写宽再写高，横竖切换时避免出现新宽乘旧高的瞬时大缓冲区。
        if (canvasNode && width > instance.getWidth() && height < instance.getHeight()) {
          canvasNode[rotation.swap ? 'width' : 'height'] = 1
        }
        instance.resize({ ...options, width, height })
        layer?.resize?.(instance.getWidth(), instance.getHeight())
      }
      if (automatic && typeof props.autoresize === 'object') {
        props.autoresize.onResize?.()
      }
    }
    catch (error) {
      if (layouts.current(ticket)) {
        pendingResize = undefined
        reconfigure = false
        reportError(error)
      }
    }
    finally {
      layouts.finish(ticket)
    }
  }

  function refreshLayout(clip?: Clip) {
    return resizeCanvas(pendingResize, !pendingResize, { clip })
  }

  function resize(options?: ResizeOptions) {
    if (resizeFrame) {
      clearTimeout(resizeFrame)
      resizeFrame = 0
    }
    void resizeCanvas(options)
  }

  function scheduleResize() {
    if (!props.autoresize || !instanceRef || !active.value) {
      return
    }
    if (resizeFrame) {
      clearTimeout(resizeFrame)
    }
    const delay = typeof props.autoresize === 'object' ? props.autoresize.throttle ?? 100 : 100
    resizeFrame = globalThis.setTimeout(() => {
      resizeFrame = 0
      if (props.autoresize && active.value) {
        void resizeCanvas(undefined, true)
      }
    }, delay) as unknown as number
  }

  function stopResize() {
    resizeObserver?.disconnect()
    resizeObserver = undefined
    if (resizeFrame) {
      clearTimeout(resizeFrame)
      resizeFrame = 0
    }
  }

  function observeResize(width: number, height: number) {
    stopResize()
    containerWidth = width
    containerHeight = height
    if (!props.autoresize || !instanceRef || !active.value) {
      return
    }
    if (import.meta.env.IS_MINIPROGRAM) {
      const interval = typeof props.autoresize === 'object' ? props.autoresize.pollInterval ?? 300 : 300
      if (interval > 0) {
        resizeObserver = pollCanvasSize(async () => {
          if (!pendingResize) {
            await resizeCanvas(undefined, true)
          }
        }, Math.max(100, interval))
      }
      return
    }
    const globals = globalThis as typeof globalThis & { document?: Document, ResizeObserver?: typeof ResizeObserver }
    if (!import.meta.env.IS_WEB || !globals.document || !globals.ResizeObserver) {
      return
    }
    const root = globals.document.getElementById(canvasId)?.parentElement
    if (!root) {
      return
    }
    const observer = new globals.ResizeObserver((entries) => {
      const next = entries[0]?.contentRect
      if (next && next.width > 0 && next.height > 0 && (next.width !== containerWidth || next.height !== containerHeight)) {
        scheduleResize()
      }
    })
    observer.observe(root)
    resizeObserver = observer
  }

  function changeQuality(level: 0 | 1 | 2) {
    const wasLimited = quality === 2
    quality = level
    applyQuality()
    if (instanceRef && !legacyContext && wasLimited !== (level === 2)
      && (level !== 2 || instanceRef.getDevicePixelRatio() > 1.5)) {
      // rendered 回调内不能直接 dispose。等本帧退出，再按当前布局和预算重建。
      reconfigure = true
      if (active.value) {
        void refreshLayout()
      }
    }
    emit('qualitychange', level)
  }

  function retainState(instance: EChartsType) {
    const state: Recovery = { key: appliedKey, layouts: captureAppendLayouts(instance) }
    if (!pendingOption.value) {
      state.drawing = captureDrawing()
      try {
        state.option = snapshotChartOption(instance, props.manualUpdate ? undefined : toRaw(currentOption.value))
        state.append = captureAppendedData(instance)
      }
      catch (error) {
        reportError(error)
      }
    }
    retained = state
  }

  function bindPressure() {
    if (!props.adaptive || !instanceRef) {
      return
    }
    pressure ??= createRenderPressure(changeQuality)
    if (active.value) {
      pressure.bind(instanceRef.getZr())
    }
    unsubscribeMemory ??= subscribeMemoryWarning({
      isVisible: () => active.value,
      release() {
        if (!active.value && instanceRef) {
          retainState(instanceRef)
          // eslint-disable-next-line ts/no-use-before-define -- 仅在内存告警时提前回收隐藏实例。
          releaseCanvas(requested)
        }
      },
      degrade: () => pressure?.memoryWarning(),
    })
  }

  function unbindPressure() {
    pressure?.bind()
    unsubscribeMemory?.()
    unsubscribeMemory = undefined
  }

  function disposeInstance() {
    leaveGroup?.()
    leaveGroup = undefined
    unbindPressure()
    if (instanceRef) {
      notifyEChartsInspector(instanceRef, 'dispose')
    }
    removeContextListener?.()
    removeContextListener = undefined
    preview?.dispose()
    preview = undefined
    previewImage.value = ''
    animation?.dispose()
    animation = undefined
    unbindMouse?.()
    unbindMouse = undefined
    pointer?.clear()
    pointer = undefined
    touch?.clear()
    touch = undefined
    unbindEvents?.()
    unbindEvents = undefined
    const currentLayer = layer
    layer = undefined
    try {
      currentLayer?.dispose?.()
    }
    catch (error) {
      reportError(error)
    }
    if (instanceRef) {
      setCanvasGroup(instanceRef)
      if (!instanceRef.isDisposed()) {
        releaseCanvasImages(instanceRef)
        releaseCanvasLayers(instanceRef)
        instanceRef.dispose()
      }
    }
    instanceRef = null
    loading.sync(null, false)
    if (canvasNode) {
      canvasNode.width = 1
      canvasNode.height = 1
    }
  }

  function discardCanvas() {
    try {
      disposeInstance()
    }
    finally {
      context.canvasBudget?.release(canvasId)
      layerPlan.reset()
      rebuild = undefined
      canvasNode = null
      legacyContext = null
      if (!retained) {
        observeOption.value = false
      }
      renderCanvas.value = false
      loading.set(props.loading, 'default', currentLoadingOptions.value)
    }
  }

  function releaseCanvas(resume = false) {
    previewPixelLimit = defaultPreviewPixelLimit
    cancelRestore?.()
    cancelRestore = undefined
    drawingState = undefined
    if (resume) {
      buffered?.pause()
    }
    else {
      retained = undefined
      buffered?.clear()
      buffered = undefined
      appendConfig = undefined
    }
    layouts.cancel()
    cancelExit()
    initialization?.cancel()
    initialization = undefined
    appliedKey = undefined
    pendingOption.value = false
    pendingResize = undefined
    reconfigure = false
    stopResize()
    pendingTheme = false
    initializing = undefined
    requested = resume
    discardCanvas()
  }

  function handleFailure(value: unknown) {
    if (!mounted || !renderCanvas.value) {
      return
    }
    const error = value instanceof Error ? value : new Error(String(value))
    const previous = instanceRef ?? undefined
    const retry = props.autoRecover && active.value && requested && claimRecovery(error)
    if (retry && previous && !previous.isDisposed()) {
      retainState(previous)
    }
    releaseCanvas(retry)
    // 即使启用 keepCanvasNode，也不能再次绑定丢失上下文的节点。
    is2D.value = false
    if (retry) {
      emit('recovering', error)
      void initialize(true)
    }
    else {
      reportError(error)
    }
  }

  function handleCanvasError(event: { detail?: { errMsg?: string } }) {
    if (!previewMode.value || previewImage.value) {
      handleFailure(new Error(event.detail?.errMsg || 'Canvas rendering failed.'))
    }
  }

  function dispose() {
    inContainer.value = true
    prefetch?.disconnect()
    viewport?.disconnect()
    releaseCanvas()
    inViewport.value = true
  }

  function handleCanvasTap(event: EChartsPointerEvent) {
    if (import.meta.env.IS_MINIPROGRAM && active.value) {
      pointer?.tap(event, props.touchLeaveDelay)
    }
  }

  function handleTouchStart(event: EChartsTouchEvent) {
    if (touch && active.value) {
      touch.start(event, props.longPressInspect)
      forwardNative('native:touchstart', event)
    }
  }

  function handleTouchMove(event: EChartsTouchEvent) {
    if (active.value && touch?.move(event)) {
      forwardNative('native:touchmove', event)
    }
  }

  function handleTouchEnd(event: EChartsTouchEvent) {
    if (touch && active.value) {
      touch.end(event, false, props.touchLeaveDelay)
      forwardNative('native:touchend', event)
    }
  }

  function handleTouchCancel(event: EChartsTouchEvent) {
    if (touch) {
      touch.end(event, true)
      forwardNative('native:touchcancel', event)
    }
  }

  function encodeDataURL(instance: EChartsType, options?: Parameters<EChartsType['getDataURL']>[0]) {
    // 无系列的 ZRender 画布没有 ECharts 模型，直接编码当前像素。
    if (!canvasNode?.toDataURL || (!options?.excludeComponents?.length && options?.pixelRatio == null && options?.backgroundColor == null)) {
      return canvasDataURL(canvasNode, options?.type === 'jpeg' ? 'image/jpeg' : 'image/png')
    }
    const { ratio } = fitCanvas({
      width: instance.getWidth(),
      height: instance.getHeight(),
      ratio: options.pixelRatio ?? instance.getDevicePixelRatio(),
      maxPixels: props.maxCanvasPixels,
      maxSide: props.maxCanvasSide,
      legacy: false,
    })
    if (rotation.angle) {
      return exportRotatedChart(instance, options, ratio)
    }
    // ECharts 的导出默认从模型读取背景色和组件；纯 ZRender 没有模型。
    if (!currentOption.value && !instance.getOption()) {
      return instance.getDataURL({ type: options.type, pixelRatio: ratio, backgroundColor: options.backgroundColor || 'transparent' })
    }
    return instance.getDataURL({ ...options, pixelRatio: ratio })
  }

  function getDataURL(options?: Parameters<EChartsType['getDataURL']>[0]) {
    const instance = instanceRef
    if (!instance) {
      throw new Error('Initialize ECharts before exporting the canvas.')
    }
    instance.getZr().flush()
    return withExportMasksHidden(instance, () => encodeDataURL(instance, options))
  }

  async function toTempFilePath({ imageTimeout, strictImages, ...options }: NonNullable<Parameters<EChartsInstance['toTempFilePath']>[0]> = {}): Promise<{ tempFilePath: string }> {
    const instance = instanceRef
    if (!instance) {
      throw new Error('Initialize ECharts before exporting the canvas.')
    }
    await waitForCanvasImages(instance, imageTimeout, strictImages)
    if (instance !== instanceRef) {
      throw new Error('The chart was disposed before export.')
    }
    const host = resolveHost()
    const node = canvasNode
    if (node && (previewMode.value || (hasExportMasks(instance) && host === hostGlobals().wx && host?.getFileSystemManager))) {
      // 异步截图不能长时间撤下屏幕遮罩。先同步编码，再由文件系统异步落盘。
      return withExportMasksHidden(instance, () => exportPreviewImage(node, options, props.maxCanvasPixels, props.maxCanvasSide, () => instance === instanceRef))
    }
    const toFile = host?.canvasToTempFilePath
    if (!toFile) {
      const type = options.fileType === 'jpg' ? 'image/jpeg' : 'image/png'
      const quality = typeof options.quality === 'number' ? options.quality : undefined
      return { tempFilePath: withExportMasksHidden(instance, () => canvasDataURL(node, type, quality)) }
    }
    const context = legacyContext
    if (host === hostGlobals().wx && context?.draw) {
      // 旧版微信画布的绘图命令异步提交，等待上一帧落到画布再截图。
      await new Promise<void>(resolve => context.draw!(true, resolve))
      if (instance !== instanceRef) {
        throw new Error('The chart was disposed before export.')
      }
    }
    const destination = fitImageDestination(
      options,
      canvasNode ?? { width: rotation.swap ? instance.getHeight() : instance.getWidth(), height: rotation.swap ? instance.getWidth() : instance.getHeight() },
      props.maxCanvasPixels,
      props.maxCanvasSide,
    )
    const result = await new Promise<{ tempFilePath: string }>((resolve, reject) => {
      toFile.call(host, {
        ...destination,
        ...(canvasNode ? { canvas: canvasNode } : { canvasId }),
        success: resolve,
        fail: reject,
      }, nativeInstance)
    })
    if (instance !== instanceRef) {
      throw new Error('The chart was disposed during export.')
    }
    if (!result.tempFilePath) {
      throw new Error('Canvas export returned no temporary file.')
    }
    return { tempFilePath: result.tempFilePath }
  }

  async function toBase64({ fileType = 'png', quality, imageTimeout, strictImages }: EChartsImageOptions = {}) {
    const instance = instanceRef
    if (!instance) {
      throw new Error('Initialize ECharts before exporting the canvas.')
    }
    if (canvasNode?.toDataURL) {
      await waitForCanvasImages(instance, imageTimeout, strictImages)
      if (instance !== instanceRef) {
        throw new Error('The chart was disposed before export.')
      }
      return imageBase64(withExportMasksHidden(instance, () => canvasDataURL(canvasNode, fileType === 'jpg' ? 'image/jpeg' : 'image/png', quality)))
    }
    const { tempFilePath } = await toTempFilePath({ fileType, quality, imageTimeout, strictImages })
    const data = await imageBase64(tempFilePath, resolveHost()?.getFileSystemManager?.())
    if (instance !== instanceRef) {
      throw new Error('The chart was disposed during export.')
    }
    return data
  }

  watch(active, (visible) => {
    if (!visible && ((!instanceRef && initializing) || (props.disposeOnHide && renderCanvas.value))) {
      // 保留加载请求，不保留实例；离屏回收或手动销毁仍可取消恢复。
      if (instanceRef) {
        retainState(instanceRef)
      }
      releaseCanvas(requested)
      return
    }
    if (instanceRef) {
      notifyEChartsInspector(instanceRef, visible)
      pressure?.bind(visible ? instanceRef.getZr() : undefined)
    }
    if (!visible) {
      buffered?.pause()
      pointer?.clear()
      layouts.cancel()
      stopResize()
      touch?.hide()
      animation?.suspend()
      preview?.suspend()
    }
    else {
      animation?.resume()
      preview?.resume()
    }
    loading.sync(instanceRef, visible)
    if (visible) {
      void initialize()
      if (pendingOption.value) {
        updateOption(true)
      }
      if (pendingTheme) {
        updateTheme()
      }
      if (instanceRef) {
        void buffered?.play(replayBatch)
        observeResize(containerWidth, containerHeight)
        void refreshLayout()
      }
    }
  })
  // 不订阅尚未挂载的图表配置，避免提前执行注入的 getter 和遍历大数据集。
  watch(
    [() => props.manualUpdate ? undefined : currentOption.value, currentKey],
    () => updateOption(),
    { deep: !props.shallowUpdate },
  )
  watch(currentTheme, updateTheme, { deep: true })
  watch([() => props.rotate, interceptMove, () => props.canvasType], () => {
    if (instanceRef) {
      retainState(instanceRef)
    }
    else if (!renderCanvas.value || !initializing) {
      return
    }
    releaseCanvas(requested)
    void initialize()
  })
  watch(() => props.autoresize, () => {
    if (instanceRef) {
      observeResize(instanceRef.getWidth(), instanceRef.getHeight())
      scheduleResize()
    }
  }, { deep: true })
  watch([currentInitOptions, () => props.maxPixelRatio, () => props.maxCanvasPixels, () => props.maxCanvasSide], () => {
    if (instanceRef) {
      reconfigure = true
      void refreshLayout()
    }
  })
  watch([() => props.loading, currentLoadingOptions], () => {
    loading.set(props.loading, 'default', currentLoadingOptions.value)
    loading.sync(instanceRef, active.value)
  }, { immediate: true, deep: true })
  watch(() => props.adaptive, (enabled) => {
    if (enabled) {
      bindPressure()
    }
    else {
      unbindPressure()
      pressure?.reset()
      pressure = undefined
    }
  })
  watch(() => props.forwardEvents, () => {
    if (instanceRef) {
      bindEvents(instanceRef)
    }
  }, { deep: true })
  watch(() => props.group, (group) => {
    if (instanceRef) {
      leaveGroup?.()
      leaveGroup = undefined
      setCanvasGroup(instanceRef, group, () => active.value)
      if (group && instanceRef.getOption()) {
        joinGroup(instanceRef)
      }
    }
  })

  onMounted(() => {
    mounted = true
    // 仅在挂载时默认请求一次，显式销毁后不随页面显示重新加载。
    if (!props.lazyInit && !viewport?.observer) {
      requested = true
    }
    void initialize()
  })
  onResize(() => {
    // 横竖屏切换会改变相对坐标，即使容器宽高恰好不变也必须重新测量。
    touch?.hide()
    scheduleResize()
  })
  onShow(() => {
    pageVisible.value = true
  })
  onHide(() => {
    pageVisible.value = false
  })
  onUnmounted(() => {
    mounted = false
    dispose()
  })

  const exposeChart = () => ({
    get chart() { return instanceRef },
    getZr: () => instanceRef?.getZr() ?? null,
    init,
    showLoading,
    hideLoading,
    canvasId,
    setOption,
    appendData,
    resize,
    dispatchAction: (payload: Parameters<EChartsType['dispatchAction']>[0], options?: Parameters<EChartsType['dispatchAction']>[1]) => instanceRef?.dispatchAction(payload, options),
    getCanvasType: () => instanceRef ? (canvasNode ? '2d' : 'legacy') : null,
    toChartPoint,
    toCanvasPoint,
    getQualityLevel: () => quality,
    getPendingAppendCount: () => buffered?.size ?? 0,
    getAppendStats: () => ({ ...appendStats, currentWaitMs: buffered?.currentWaitMs ?? 0 }),
    resetQuality: () => pressure?.reset(),
    refreshLayout,
    getWidth: () => instanceRef?.getWidth() ?? 0,
    getHeight: () => instanceRef?.getHeight() ?? 0,
    getDom: () => instanceRef?.getDom() ?? null,
    getOption: () => instanceRef?.getOption() ?? null,
    convertToPixel: (...args: Parameters<EChartsType['convertToPixel']>) => instanceRef?.convertToPixel(...args),
    convertFromPixel: (...args: Parameters<EChartsType['convertFromPixel']>) => instanceRef?.convertFromPixel(...args),
    containPixel: (...args: Parameters<EChartsType['containPixel']>) => instanceRef?.containPixel(...args),
    getDataURL,
    toBase64,
    getConnectedDataURL: (options: Parameters<EChartsType['getConnectedDataURL']>[0] = {}) => {
      if (!instanceRef) {
        throw new Error('Initialize ECharts before exporting the canvas.')
      }
      if (!instanceRef.group) {
        return getDataURL(options)
      }
      return import.meta.env.IS_MINIPROGRAM
        ? exportCanvasGroup(instanceRef, options, props.maxCanvasPixels, props.maxCanvasSide)
        : instanceRef.getConnectedDataURL(options)
    },
    clear: () => {
      buffered?.clear()
      if (retained) {
        retained = { key: currentKey.value }
      }
      if (instanceRef) {
        leaveGroup?.()
        leaveGroup = undefined
        instanceRef.clear()
        resetAppendedData(instanceRef)
      }
    },
    dispose,
    toTempFilePath,
  })
  return {
    handleCanvasError,
    handleCanvasTap,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    handleMouseEvent,
    exposeChart,
  }
}

const {
  handleCanvasError,
  handleCanvasTap,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
  handleTouchCancel,
  handleMouseEvent,
  exposeChart,
} = useChart()

defineExpose(exposeChart())
</script>

<template>
  <view
    class="wevu-echarts" :class="[props.customClass]"
    :style="props.customStyle"
    @tap="forwardNative('native:tap', $event)"
    @longpress="forwardNative('native:longpress', $event)"
    @longtap="forwardNative('native:longtap', $event)"
    @mousemove="handleMouseEvent('mousemove', $event)"
    @mouseleave="handleMouseEvent('mouseout', $event)"
    @contextmenu="handleMouseEvent('contextmenu', $event)"
    @wheel="handleMouseEvent('wheel', $event)"
    @mousewheel="handleMouseEvent('mousewheel', $event)"
  >
    <!-- 微信事件传播由 WXML 静态决定，不能在 JS 回调内切换 bind/catch。 -->
    <image
      v-if="interceptMove && previewMode && renderCanvas"
      :id="canvasId"
      class="wevu-echarts__canvas wevu-echarts__preview"
      :src="previewImage"
      mode="scaleToFill"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove.stop="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <image
      v-else-if="previewMode && renderCanvas"
      :id="canvasId"
      class="wevu-echarts__canvas wevu-echarts__preview"
      :src="previewImage"
      mode="scaleToFill"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <canvas
      v-else-if="interceptMove && is2D && (renderCanvas || props.keepCanvasNode)"
      :id="canvasId"
      ref="canvas"
      class="wevu-echarts__canvas"
      type="2d"
      :disable-scroll="renderCanvas && props.disableScroll"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove.stop="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <canvas
      v-else-if="is2D && (renderCanvas || props.keepCanvasNode)"
      :id="canvasId"
      ref="canvas"
      class="wevu-echarts__canvas"
      type="2d"
      :disable-scroll="renderCanvas && props.disableScroll"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <canvas
      v-else-if="interceptMove && renderCanvas"
      :id="canvasId"
      ref="canvas"
      class="wevu-echarts__canvas"
      :canvas-id="canvasId"
      :disable-scroll="props.disableScroll"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove.stop="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <canvas
      v-else-if="renderCanvas"
      :id="canvasId"
      ref="canvas"
      class="wevu-echarts__canvas"
      :canvas-id="canvasId"
      :disable-scroll="props.disableScroll"
      @error="handleCanvasError"
      @tap="handleCanvasTap"
      @touchstart="handleTouchStart"
      @touchmove="handleTouchMove"
      @touchend="handleTouchEnd"
      @touchcancel="handleTouchCancel"
    />
    <slot />
  </view>
</template>

<style scoped>
.wevu-echarts {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
}

.wevu-echarts__canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
