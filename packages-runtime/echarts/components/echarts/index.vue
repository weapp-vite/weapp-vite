<script setup lang="ts">
import type { EChartsOption, EChartsType } from 'echarts'
import type { CanvasNodeLike, EChartsCanvasLike, LegacyCanvasContext } from '../../src/platform/canvas'
import type { EChartsLoadingOptions, EChartsProps } from '../../src/types'
import * as echarts from 'echarts/core'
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
  useNativeInstance,
  useTemplateRef,
  watch,
} from 'wevu'
import { useEChartsContext, useEChartsOption } from '../../src/injection'
import { createCanvasAdapter, createEChartsCanvasId, flushLegacyCanvas } from '../../src/platform/canvas'
import { installEChartsCanvasPlatform, resolveHostCanvasApi, resolveLegacyContext } from '../../src/platform/echarts'
import { dispatchMouseEvent, dispatchTouch } from '../../src/platform/events'

const props = withDefaults(defineProps<EChartsProps>(), {
  manualUpdate: false,
  autoresize: false,
  loading: false,
  visible: undefined,
  canvasType: '2d',
  disableScroll: false,
  supportHover: false,
  initDelay: 30,
})

const emit = defineEmits<{
  'click': [event: unknown]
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
  'graphroam': [event: unknown]
  'georoam': [event: unknown]
  'treeroam': [event: unknown]
  'brush': [event: unknown]
  'brushEnd': [event: unknown]
  'brushselected': [event: unknown]
  'rendered': [event: { elapsedTime: number }]
  'finished': []
  'inited': []
  'showtip': []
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
  'native:mousedown': [event: unknown]
  'native:mouseup': [event: unknown]
  'native:contextmenu': [event: unknown]
}>()

defineComponentJson({ component: true, options: { virtualHost: true } })

const canvasRef = useTemplateRef<{ node: () => Promise<{ node?: CanvasNodeLike } | null>, boundingClientRect: () => Promise<{ left?: number, top?: number, width?: number, height?: number } | null> }>('canvas')
const chart = shallowRef<EChartsType | null>(null)
const canvasNode = shallowRef<CanvasNodeLike | null>(null)
const canvasAdapter = shallowRef<EChartsCanvasLike | null>(null)
const legacyContext = shallowRef<LegacyCanvasContext | null>(null)
const nativeInstance = useNativeInstance()
const context = useEChartsContext()
const injectedOption = useEChartsOption(props.optionKey)
const canvasId = createEChartsCanvasId()
const canvasBounds = shallowRef({ left: 0, top: 0 })
const pageVisible = shallowRef(true)
const pendingResize = shallowRef(false)
const pendingOption = shallowRef(false)
let resizeObserver: ResizeObserver | undefined
let resizeFrame = 0
let lastTouch: { x: number, y: number, time: number } | undefined
let lastMoveEvent: unknown
let moveFrame = 0

const active = computed(() => props.visible ?? pageVisible.value)
const currentOption = computed(() => props.option ?? (injectedOption ? toValue(injectedOption) : undefined) ?? (context.option ? toValue(context.option) : undefined))
const currentTheme = computed(() => props.theme ?? (context.theme ? toValue(context.theme) : undefined))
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
  const info = host?.getSystemInfoSync?.()
  return Number(info?.pixelRatio ?? hostGlobals().devicePixelRatio ?? 1) || 1
}

function updateLoading() {
  const instance = chart.value
  if (!instance) {
    return
  }
  if (props.loading) {
    instance.showLoading('default', currentLoadingOptions.value as EChartsLoadingOptions | undefined)
  }
  else {
    instance.hideLoading()
  }
}

function updateOption(option = currentOption.value) {
  if (!active.value) {
    pendingOption.value = true
    return
  }
  if (!chart.value || props.manualUpdate || !option) {
    return
  }
  chart.value.setOption(toRaw(option) as EChartsOption, currentUpdateOptions.value)
  pendingOption.value = false
  updateLoading()
}

async function resolveCanvas() {
  const rect = await canvasRef.value?.boundingClientRect()
  const width = Number(rect?.width ?? 0)
  const height = Number(rect?.height ?? 0)
  if (!width || !height) {
    throw new Error('ECharts canvas must have a non-zero width and height.')
  }

  const host = resolveHost()
  let node: CanvasNodeLike | undefined
  let legacy: LegacyCanvasContext | undefined
  if (props.canvasType === '2d') {
    node = (await canvasRef.value?.node())?.node
  }
  if (!node) {
    const contextValue = host?.createCanvasContext?.(canvasId, nativeInstance)
    legacy = resolveLegacyContext(contextValue)
  }
  if (!node && !legacy) {
    throw new Error(`The ${props.canvasType} canvas API is unavailable on this host.`)
  }

  const ratio = props.canvasType === 'legacy' && import.meta.env.IS_WEB ? 1 : resolvePixelRatio()
  const adapter = createCanvasAdapter({
    id: canvasId,
    width: width * ratio,
    height: height * ratio,
    node,
    legacyContext: legacy,
    createImage: node?.createImage?.bind(node) ?? resolveHostCanvasApi()?.createImage?.bind(resolveHostCanvasApi()),
  })
  canvasBounds.value = { left: Number(rect?.left ?? 0), top: Number(rect?.top ?? 0) }
  return { adapter, node, legacy, rect: { left: Number(rect?.left ?? 0), top: Number(rect?.top ?? 0), width, height }, ratio }
}

async function initialize() {
  if (!active.value || chart.value) {
    return
  }
  try {
    if (props.initDelay > 0) {
      await new Promise(resolve => setTimeout(resolve, props.initDelay))
    }
    await nextTick()
    const canvas = await resolveCanvas()
    if (!active.value) {
      return
    }
    const echartsApi = context.echarts ?? echarts
    installEChartsCanvasPlatform(echartsApi)
    canvasNode.value = canvas.node ?? null
    legacyContext.value = canvas.legacy ?? null
    canvasAdapter.value = canvas.adapter
    const instance = echartsApi.init(canvas.adapter as never, currentTheme.value as never, {
      renderer: 'canvas',
      width: canvas.rect.width,
      height: canvas.rect.height,
      devicePixelRatio: canvas.ratio,
      ...(currentInitOptions.value ?? {}),
    })
    chart.value = instance
    if (props.group) {
      instance.group = props.group
    }
    // eslint-disable-next-line ts/no-use-before-define -- Function declarations are intentionally shared below.
    bindEvents(instance)
    if (currentOption.value && !props.manualUpdate) {
      instance.setOption(toRaw(currentOption.value) as EChartsOption, currentUpdateOptions.value)
    }
    pendingOption.value = false
    updateLoading()
    emit('inited')
    // eslint-disable-next-line ts/no-use-before-define -- Function declarations are intentionally shared below.
    observeResize(canvas.rect.width, canvas.rect.height)
  }
  catch (error) {
    reportError(error)
  }
}

function bindEvents(instance: EChartsType) {
  const names = [
    'highlight',
    'downplay',
    'selectchanged',
    'legendselectchanged',
    'legendselected',
    'legendunselected',
    'legendselectall',
    'legendinverseselect',
    'legendscroll',
    'datazoom',
    'datarangeselected',
    'timelinechanged',
    'timelineplaychanged',
    'restore',
    'dataviewchanged',
    'magictypechanged',
    'geoselectchanged',
    'geoselected',
    'geounselected',
    'axisareaselected',
    'brush',
    'brushEnd',
    'brushselected',
    'globalcursortaken',
    'rendered',
    'finished',
    'showtip',
    'hidetip',
    'click',
    'dblclick',
    'mouseover',
    'mouseout',
    'mousemove',
    'mousedown',
    'mouseup',
    'globalout',
    'contextmenu',
  ]
  for (const name of names) {
    instance.on(name as never, ((payload: unknown) => {
      if (name === 'rendered') {
        emit('rendered', payload as { elapsedTime: number })
        flushLegacyCanvas(legacyContext.value ?? undefined)
      }
      else if (name === 'finished') {
        emit('finished')
      }
      else if (name === 'showtip' || name === 'hidetip') {
        if (name === 'showtip') {
          emit('showtip')
        }
        else {
          emit('hidetip')
        }
      }
      else {
        emit(name as never, payload as never)
      }
    }) as never)
  }
  const zrEvents = ['click', 'dblclick', 'mousemove', 'mousedown', 'mouseup', 'mousewheel', 'contextmenu']
  for (const name of zrEvents) {
    instance.getZr().on(name as never, ((payload: unknown) => emit(`zr:${name}` as never, payload as never)) as never)
  }
}

async function resizeCanvas(width?: number, height?: number) {
  if (!chart.value || !active.value) {
    pendingResize.value = true
    return
  }
  try {
    const rect = await canvasRef.value?.boundingClientRect()
    const nextWidth = width ?? Number(rect?.width ?? 0)
    const nextHeight = height ?? Number(rect?.height ?? 0)
    if (!nextWidth || !nextHeight) {
      pendingResize.value = true
      return
    }
    canvasBounds.value = { left: Number(rect?.left ?? canvasBounds.value.left), top: Number(rect?.top ?? canvasBounds.value.top) }
    chart.value.resize({ width: nextWidth, height: nextHeight, devicePixelRatio: resolvePixelRatio() })
    pendingResize.value = false
  }
  catch (error) {
    reportError(error)
  }
}

function resize() {
  void resizeCanvas()
}

function observeResize(width: number, height: number) {
  const globals = globalThis as typeof globalThis & { document?: Document, ResizeObserver?: typeof ResizeObserver }
  if (!import.meta.env.IS_WEB || props.autoresize === false || !globals.document || !globals.ResizeObserver) {
    return
  }
  const root = globals.document.getElementById(canvasId)?.parentElement
  if (!root) {
    return
  }
  let lastWidth = width
  let lastHeight = height
  const delay = typeof props.autoresize === 'object' ? props.autoresize.throttle ?? 100 : 100
  resizeObserver = new globals.ResizeObserver((entries) => {
    const next = entries[0]?.contentRect
    if (!next || next.width === 0 || next.height === 0 || (next.width === lastWidth && next.height === lastHeight)) {
      return
    }
    lastWidth = next.width
    lastHeight = next.height
    if (resizeFrame) {
      clearTimeout(resizeFrame)
    }
    resizeFrame = globalThis.setTimeout(() => {
      resizeFrame = 0
      void resizeCanvas(next.width, next.height)
      if (typeof props.autoresize === 'object') {
        props.autoresize.onResize?.()
      }
    }, delay) as unknown as number
  })
  resizeObserver.observe(root)
}

function dispose() {
  resizeObserver?.disconnect()
  resizeObserver = undefined
  if (resizeFrame) {
    clearTimeout(resizeFrame)
    resizeFrame = 0
  }
  if (moveFrame) {
    globalThis.clearTimeout(moveFrame)
    moveFrame = 0
  }
  chart.value?.dispose()
  chart.value = null
  canvasNode.value = null
  canvasAdapter.value = null
  legacyContext.value = null
}

function canvasRect() {
  return {
    left: canvasBounds.value.left,
    top: canvasBounds.value.top,
  }
}

function handleTouchStart(event: unknown) {
  if (!chart.value) {
    return
  }
  const value = event as Parameters<typeof dispatchTouch>[1]
  const position = dispatchTouch(chart.value, value, 'start', canvasRect())
  lastTouch = { ...position, time: Date.now() }
  emit('native:touchstart', event)
}

function handleTouchMove(event: unknown) {
  if (!chart.value) {
    return
  }
  lastMoveEvent = event
  if (moveFrame) {
    return
  }
  const canvas = canvasNode.value
  const callback = () => {
    moveFrame = 0
    if (lastMoveEvent && chart.value) {
      dispatchTouch(chart.value, lastMoveEvent as Parameters<typeof dispatchTouch>[1], 'move', canvasRect())
    }
  }
  moveFrame = canvas?.requestAnimationFrame?.(callback) ?? globalThis.setTimeout(callback, 16) as unknown as number
  emit('native:touchmove', event)
}

function handleTouchEnd(event: unknown) {
  if (chart.value) {
    const position = dispatchTouch(chart.value, event as Parameters<typeof dispatchTouch>[1], 'end', canvasRect())
    if (lastTouch && Math.abs(lastTouch.x - position.x) < 10 && Math.abs(lastTouch.y - position.y) < 10 && Date.now() - lastTouch.time < 300) {
      dispatchMouseEvent(chart.value, 'click', position.event)
    }
  }
  lastTouch = undefined
  emit('native:touchend', event)
}

function handleTouchCancel(event: unknown) {
  if (chart.value) {
    dispatchTouch(chart.value, event as Parameters<typeof dispatchTouch>[1], 'end', canvasRect())
  }
  lastTouch = undefined
  lastMoveEvent = undefined
  emit('native:touchcancel', event)
}

function handleMousewheel(event: { deltaY?: number, wheelDelta?: number, clientX?: number, clientY?: number }) {
  if (!chart.value || (!import.meta.env.IS_WEB && !props.supportHover)) {
    return
  }
  dispatchMouseEvent(chart.value, 'mousewheel', {
    zrX: Math.max(0, (event.clientX ?? 0) - canvasBounds.value.left),
    zrY: Math.max(0, (event.clientY ?? 0) - canvasBounds.value.top),
    zrDelta: event.wheelDelta ?? -(event.deltaY ?? 0),
    preventDefault: () => {},
    stopPropagation: () => {},
    stopImmediatePropagation: () => {},
  })
}

function handleMouseEvent(type: string, event: { clientX?: number, clientY?: number, preventDefault?: () => void, stopPropagation?: () => void }) {
  if (!chart.value || (!import.meta.env.IS_WEB && !props.supportHover)) {
    return
  }
  dispatchMouseEvent(chart.value, type, {
    zrX: Math.max(0, (event.clientX ?? 0) - canvasBounds.value.left),
    zrY: Math.max(0, (event.clientY ?? 0) - canvasBounds.value.top),
    preventDefault: event.preventDefault ?? (() => {}),
    stopPropagation: event.stopPropagation ?? (() => {}),
    stopImmediatePropagation: () => {},
  })
  emit(`native:${type}` as never, event as never)
}

function toTempFilePath(options: Record<string, unknown> = {}): Promise<{ tempFilePath: string }> {
  const host = resolveHost()
  const toFile = host?.canvasToTempFilePath
  if (!toFile) {
    return Promise.resolve({ tempFilePath: chart.value?.getDataURL() ?? '' })
  }
  return new Promise((resolve, reject) => {
    toFile({
      ...options,
      ...(canvasNode.value ? { canvas: canvasNode.value } : { canvasId }),
      success: resolve,
      fail: reject,
    }, nativeInstance)
  })
}

watch(active, (visible) => {
  if (visible) {
    void initialize()
    if (pendingOption.value) {
      updateOption()
    }
    if (pendingResize.value) {
      resize()
    }
  }
})
watch(currentOption, option => updateOption(option), { deep: !props.manualUpdate })
watch([currentTheme, currentInitOptions], () => {
  if (chart.value) {
    dispose()
    void initialize()
  }
})
watch(() => props.loading, updateLoading)
watch(currentLoadingOptions, updateLoading)
watch(() => props.group, (group) => {
  if (chart.value) {
    chart.value.group = group ?? ''
  }
})

onMounted(() => void initialize())
onResize(() => resize())
onShow(() => {
  pageVisible.value = true
  if (pendingOption.value) {
    updateOption()
  }
  if (pendingResize.value) {
    resize()
  }
})
onHide(() => {
  pageVisible.value = false
})
onUnmounted(dispose)

defineExpose({
  get chart() { return chart.value },
  canvasId,
  setOption: (option: EChartsOption, updateOptions?: Parameters<EChartsType['setOption']>[1]) => chart.value?.setOption(toRaw(option), updateOptions),
  resize,
  dispatchAction: (payload: Parameters<EChartsType['dispatchAction']>[0]) => chart.value?.dispatchAction(payload),
  getWidth: () => chart.value?.getWidth() ?? 0,
  getHeight: () => chart.value?.getHeight() ?? 0,
  getDom: () => chart.value?.getDom() ?? null,
  getOption: () => chart.value?.getOption() ?? null,
  convertToPixel: (...args: Parameters<EChartsType['convertToPixel']>) => chart.value?.convertToPixel(...args),
  convertFromPixel: (...args: Parameters<EChartsType['convertFromPixel']>) => chart.value?.convertFromPixel(...args),
  containPixel: (...args: Parameters<EChartsType['containPixel']>) => chart.value?.containPixel(...args),
  getDataURL: (options?: Parameters<EChartsType['getDataURL']>[0]) => chart.value?.getDataURL(options),
  getConnectedDataURL: (options?: Parameters<EChartsType['getConnectedDataURL']>[0]) => chart.value?.getConnectedDataURL(options),
  clear: () => chart.value?.clear(),
  dispose,
  toTempFilePath,
})
</script>

<template>
  <view
    class="wevu-echarts" :class="[props.customClass]"
    :style="props.customStyle"
    @tap="emit('native:tap', $event)"
    @longpress="emit('native:longpress', $event)"
    @longtap="emit('native:longtap', $event)"
    @click="handleMouseEvent('click', $event)"
    @dblclick="handleMouseEvent('dblclick', $event)"
    @mousemove="handleMouseEvent('mousemove', $event)"
    @mousedown="handleMouseEvent('mousedown', $event)"
    @mouseup="handleMouseEvent('mouseup', $event)"
    @contextmenu="handleMouseEvent('contextmenu', $event)"
    @mousewheel="handleMousewheel"
  >
    <canvas
      :id="canvasId"
      ref="canvas"
      class="wevu-echarts__canvas"
      :type="props.canvasType === '2d' ? '2d' : undefined"
      :canvas-id="props.canvasType === 'legacy' ? canvasId : undefined"
      :disable-scroll="props.disableScroll"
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
