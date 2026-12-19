import type { EChartsAutoResize, EChartsInstance, EChartsProps, EChartsType, ZRenderInstance } from '@wevu/echarts'
import type { Plugin } from 'vite'
import { canvasEngine, createEChartsStream, defineEChartsOptions, ECharts, provideECharts, provideEChartsOption, useEChartsGroup } from '@wevu/echarts'
import { registerEChartsModules } from '@wevu/echarts/core'
import { createEChartsDiagnostics, createEChartsDiagnosticsHistory } from '@wevu/echarts/diagnostics'
import { provideEChartsBundle, provideEChartsCanvasBudget, provideEChartsLoader, provideZRender } from '@wevu/echarts/injection'
import { wevuECharts } from '@wevu/echarts/vite'
import * as echarts from 'echarts/core'
import { expectAssignable, expectError, expectNotAssignable, expectType } from 'tsd'

const option = defineEChartsOptions({
  series: [{ type: 'line', data: [1, 2, 3] }],
})

expectType<typeof option>(option)
expectAssignable<EChartsProps>({ maxCanvasPixels: 2000000, maxCanvasSide: 4096 })
expectNotAssignable<EChartsProps>({ maxCanvasPixels: '2000000' })
const usage = provideEChartsCanvasBudget({ maxPixels: 3000000, maxInstances: 4 })
expectType<number>(usage.activeCount)
expectType<number>(usage.usedPixels)
expectError(usage.usedPixels = 0)
expectError(provideEChartsCanvasBudget({ maxInstances: 4 }))
expectAssignable<EChartsAutoResize>({ throttle: 50 })
expectAssignable<EChartsAutoResize>({ pollInterval: 0 })
expectNotAssignable<EChartsAutoResize>({ pollInterval: '300' })
expectAssignable<EChartsProps>({ shallowUpdate: true, optionKey: 'samples' })
expectAssignable<EChartsProps>({ canvasQueryTimeout: 5000 })
expectAssignable<EChartsProps>({ touchLeaveDelay: 0 })
expectAssignable<EChartsProps>({ longPressInspect: true })
expectAssignable<EChartsProps>({ horizontalLock: true })
expectAssignable<EChartsProps>({ rotate: -90, canvasType: 'preview', catchTouchMove: true, supportHover: true })
expectNotAssignable<EChartsProps>({ rotate: '90deg' })
expectAssignable<EChartsProps>({ autoRecover: true, adaptive: true })
expectNotAssignable<EChartsProps>({ autoRecover: 2 })
expectNotAssignable<EChartsProps>({ adaptive: 'true' })
expectNotAssignable<EChartsProps>({ horizontalLock: 'true' })
expectNotAssignable<EChartsProps>({ longPressInspect: 'true' })
expectNotAssignable<EChartsProps>({ touchLeaveDelay: '1500' })
expectNotAssignable<EChartsProps>({ canvasQueryTimeout: '5s' })
expectNotAssignable<EChartsProps>({ shallowUpdate: 'true' })
expectAssignable<EChartsProps>({ initOnVisible: true, viewportMargin: { top: 24, bottom: 96 } })
expectAssignable<EChartsProps>({ disposeOnExit: true, disposeDelay: 800, preloadMargin: { bottom: 160 } })
expectNotAssignable<EChartsProps>({ disposeDelay: '800ms' })
expectAssignable<EChartsProps>({ keepCanvasNode: true, disposeOnExit: true })
expectAssignable<EChartsProps>({ pauseOnExit: true })
expectNotAssignable<EChartsProps>({ pauseOnExit: 'true' })
expectNotAssignable<EChartsProps>({ keepCanvasNode: 'true' })
expectNotAssignable<EChartsProps>({ preloadMargin: { bottom: '160px' } })
expectNotAssignable<EChartsProps>({ viewportMargin: { bottom: '96rpx' } })
expectAssignable<EChartsProps>({ forwardEvents: ['click', 'zr:click', 'native:touchmove'] })
expectAssignable<EChartsProps>({ forwardEvents: ['itemclick', 'blankclick'] })
expectNotAssignable<EChartsProps>({ forwardEvents: ['unknown'] })
expectType<typeof ECharts>(ECharts)
expectType<void>(registerEChartsModules([]))
expectType<void>(provideECharts(canvasEngine))
expectType<() => Promise<typeof canvasEngine>>(provideEChartsLoader(async () => canvasEngine))
const loadBundle = async () => ({ canvasEngine, option })
const preload = provideEChartsBundle(loadBundle, bundle => bundle.option)
expectType<Promise<typeof canvasEngine>>(preload())
expectType<Awaited<ReturnType<typeof loadBundle>> | undefined>(preload.getBundle())
expectError(preload.getBundle()?.unknown)
expectAssignable<() => Promise<typeof canvasEngine>>(provideEChartsBundle(loadBundle, { visits: bundle => bundle.option }))
expectAssignable<() => Promise<typeof canvasEngine>>(provideEChartsBundle(loadBundle, bundle => bundle.option, { timeout: 15000 }))
expectError(provideEChartsLoader(async () => canvasEngine, { timeout: '15s' }))
expectError(provideEChartsBundle(async () => ({ option }), () => option))
expectError(provideEChartsBundle(loadBundle, bundle => bundle.unknown))
expectError(provideEChartsLoader(async () => ({ init: echarts.init })))
expectType<void>(provideECharts(echarts))
expectError(provideECharts({ init: echarts.init }))
expectType<void>(provideEChartsOption(option))
expectType<string>(useEChartsGroup())
expectType<Plugin>(wevuECharts())
expectType<Plugin>(wevuECharts({
  modules: filename => filename.endsWith('/sales.vue') ? ['BarChart', 'GridComponent'] : [],
}))

declare const chart: EChartsInstance
expectType<ZRenderInstance | null>(chart.getZr())
expectType<string>(chart.getDataURL({ type: 'png' }))
expectType<Promise<string>>(chart.toBase64())
expectType<Promise<string>>(chart.toBase64({ imageTimeout: 1500, strictImages: true }))
expectError(chart.toBase64({ imageTimeout: 'fast' }))
expectError(chart.toTempFilePath({ strictImages: 1 }))
expectAssignable<EChartsProps>({ appendBufferLimit: 32 })
expectNotAssignable<EChartsProps>({ appendBufferLimit: '32' })
expectType<Promise<string>>(chart.toBase64({ fileType: 'jpg', quality: 0.8 }))
expectError(chart.toBase64({ fileType: 'svg' }))
expectError(chart.toBase64({ quality: '1' }))
expectType<void>(provideZRender((zr, instance) => {
  expectType<EChartsType>(instance)
  expectType<ZRenderInstance>(zr)
  const history = createEChartsDiagnosticsHistory(30)
  const diagnostics = createEChartsDiagnostics(instance, {
    budget: usage,
    getAppendStats: () => chart.getAppendStats(),
    longFrameMs: 50,
    idleGapMs: 1500,
    onReport(report) {
      expectType<number>(report.fps)
      expectType<number | null>(report.frameP95Ms)
      expectType<number>(report.longFrames)
      expectType<number | undefined>(report.append?.consumedPerSecond)
      expectType<number | undefined>(report.append?.maxWaitMs)
      expectType<void>(history.onReport(report))
      expectType<number | undefined>(report.budget?.usedPixels)
    },
  })
  expectType<void>(history.recordError(new Error('render failed')))
  expectType<string>(history.exportJSON())
  expectType<number>(history.snapshot().reports[0]!.longFrames)
  expectError(history.snapshot().errors[0]!.message)
  expectError(createEChartsDiagnosticsHistory('30'))
  expectError(createEChartsDiagnostics(instance, { onReport: history.onReport, idleGapMs: '1s' }))
  expectType<void>(diagnostics.pause())
  expectType<void>(diagnostics.resume())
  expectType<void>(diagnostics.dispose())
  expectError(createEChartsDiagnostics(instance, { interval: 1000 }))
  const stream = createEChartsStream(zr, {
    capacity: 4001,
    windowMs: 4000,
    onFrame(view) {
      expectType<number | undefined>(view.previousValue)
      view.forEach((time, value) => expectType<number>(time + value), 174)
    },
  })
  expectType<boolean>(stream.push(1, 55))
  expectType<void>(stream.dispose())
  const circle = new echarts.graphic.Circle({ shape: { cx: 10, cy: 20, r: 5 } })
  zr.add(circle)
  return {
    resize(width, height) {
      circle.attr({ x: width / 2, y: height / 2 })
    },
    dispose() {
      zr.remove(circle)
    },
  }
}))
expectError(provideZRender(() => ({ resize: (width: string) => width })))
expectType<void>(provideZRender(() => ({ setReducedDetail: reduced => expectType<boolean>(reduced) })))
expectError(provideZRender(() => ({ setReducedDetail: (value: number) => value })))
expectType<'2d' | 'legacy' | null>(chart.getCanvasType())
expectType<Promise<void>>(chart.refreshLayout())
expectType<0 | 1 | 2>(chart.getQualityLevel())
expectType<number>(chart.getPendingAppendCount())
expectType<{ x: number, y: number }>(chart.toChartPoint(3, 4))
expectType<{ x: number, y: number }>(chart.toCanvasPoint(4, 3))
expectAssignable<EChartsProps>({ appendOwnership: 'borrow', immutableSources: true })
expectAssignable<EChartsProps>({ appendOwnership: 'copy' })
expectNotAssignable<EChartsProps>({ appendOwnership: 'shared' })
expectType<number>(chart.getAppendStats().currentWaitMs)
expectType<number>(chart.getAppendStats().partial)
expectAssignable<EChartsProps>({ backgroundAppend: 'latest', appendWindow: { maxPoints: 512, maxAgeMs: 30000 } })
expectNotAssignable<EChartsProps>({ backgroundAppend: 'discard' })
expectNotAssignable<EChartsProps>({ appendWindow: { maxAgeMs: '30s' } })
expectType<void>(chart.resetQuality())
expectType<Promise<void>>(chart.refreshLayout({ left: 0, top: 32, width: 360, height: 400 }))
expectType<Promise<void>>(chart.refreshLayout(null))
expectType<void>(chart.appendData({ seriesIndex: 0, data: [[12, 4]] }))
expectError(chart.appendData({ data: [[12, 4]] }))
expectType<void>(chart.setOption(option, true, false))
expectType<void>(chart.dispatchAction({ type: 'dataZoom', start: 0, end: 100 }, { silent: true }))
expectType<void>(chart.showLoading({ text: '加载中' }))
expectType<void>(chart.showLoading('default', { showSpinner: false }))
expectType<void>(chart.hideLoading())
expectType<void>(chart.dispose())
expectAssignable<EChartsInstance['setOption']>(chart.setOption)
