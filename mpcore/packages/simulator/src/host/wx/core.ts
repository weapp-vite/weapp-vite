import type { HeadlessUniEventHandler } from './eventBus'

export interface HeadlessWxCallbackOption<TResult = void> {
  complete?: (result?: TResult) => void
  fail?: (error: Error) => void
  success?: (result: TResult) => void
}

export interface HeadlessWxLoadFontFaceResult {
  errMsg: string
}

export interface HeadlessWxLoadFontFaceOption extends HeadlessWxCallbackOption<HeadlessWxLoadFontFaceResult> {
  descriptors?: Record<string, string>
  family: string
  global?: boolean
  scopes?: string[]
  source: string
}

export interface HeadlessWxNavigateOption extends HeadlessWxCallbackOption {
  // 无结果的导航可忽略回调参数，也保留过去显式接收 void 的写法。
  success?: {
    (): void
    (result: void): void
  }
  url: string
}

export interface HeadlessWxEventChannel {
  emit: (name: string, ...args: unknown[]) => void
  off: (name: string, listener?: HeadlessUniEventHandler) => void
  on: (name: string, listener: HeadlessUniEventHandler) => void
  once: (name: string, listener: HeadlessUniEventHandler) => void
}

export type HeadlessWxEmptyEventChannel = { [K in keyof HeadlessWxEventChannel]?: never }

export interface HeadlessWxNavigateToSuccessResult {
  errMsg: string
  eventChannel: HeadlessWxEventChannel
}

export interface HeadlessWxNavigateToOption extends Omit<HeadlessWxNavigateOption, 'success'> {
  events?: Record<string, HeadlessUniEventHandler>
  success?: (result: HeadlessWxNavigateToSuccessResult) => void
}

export interface HeadlessWxNavigateBackOption extends HeadlessWxCallbackOption {
  delta?: number
}

export interface HeadlessWxPageScrollToOption extends HeadlessWxCallbackOption {
  duration?: number
  scrollTop?: number
  selector?: string
}

export interface HeadlessWxVideoContext {
  exitFullScreen: () => void
  pause: () => void
  play: () => void
  requestFullScreen: () => void
  seek: (position: number) => void
  stop: () => void
}

export interface HeadlessWxAnimationStepOption {
  delay?: number
  duration?: number
  timingFunction?: 'ease' | 'ease-in' | 'ease-in-out' | 'ease-out' | 'linear' | 'step-end' | 'step-start'
  transformOrigin?: string
}

export interface HeadlessWxAnimationAction {
  args: unknown[]
  type: string
}

export interface HeadlessWxAnimationExportResult {
  actions: Array<{
    animates: HeadlessWxAnimationAction[]
    option: Required<HeadlessWxAnimationStepOption>
  }>
}

export interface HeadlessWxAnimation {
  backgroundColor: (value: string) => HeadlessWxAnimation
  bottom: (value: number | string) => HeadlessWxAnimation
  export: () => HeadlessWxAnimationExportResult
  height: (value: number | string) => HeadlessWxAnimation
  left: (value: number | string) => HeadlessWxAnimation
  opacity: (value: number) => HeadlessWxAnimation
  right: (value: number | string) => HeadlessWxAnimation
  rotate: (angle: number) => HeadlessWxAnimation
  scale: (sx: number, sy?: number) => HeadlessWxAnimation
  step: (option?: HeadlessWxAnimationStepOption) => HeadlessWxAnimation
  top: (value: number | string) => HeadlessWxAnimation
  translate: (tx?: number | string, ty?: number | string) => HeadlessWxAnimation
  translate3d: (tx?: number | string, ty?: number | string, tz?: number | string) => HeadlessWxAnimation
  translateX: (translation: number) => HeadlessWxAnimation
  translateY: (translation: number) => HeadlessWxAnimation
  translateZ: (translation: number) => HeadlessWxAnimation
  width: (value: number | string) => HeadlessWxAnimation
}

export interface HeadlessWxCanvasDrawCall {
  args: unknown[]
  type: string
}

export interface HeadlessWxCanvasSnapshot {
  canvasId: string
  drawCalls: HeadlessWxCanvasDrawCall[]
  fillStyle: string
  fontSize: number
  globalAlpha: number
  lineCap: string
  lineDash: number[]
  lineDashOffset: number
  lineJoin: string
  miterLimit: number
  lineWidth: number
  reserve: boolean
  shadowBlur: number
  shadowColor: string
  shadowOffsetX: number
  shadowOffsetY: number
  strokeStyle: string
  textAlign: string
  textBaseline: string
}

export interface HeadlessWxCanvasContext {
  __getSnapshot: () => HeadlessWxCanvasSnapshot
  arc: (x: number, y: number, r: number, sAngle: number, eAngle: number, counterclockwise?: boolean) => void
  arcTo: (x1: number, y1: number, x2: number, y2: number, radius: number) => void
  bezierCurveTo: (
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ) => void
  beginPath: () => void
  clearRect: (x: number, y: number, width: number, height: number) => void
  clip: (fillRule?: string) => void
  closePath: () => void
  draw: (reserve?: boolean, callback?: () => void) => void
  drawImage: (image: string, ...args: number[]) => void
  fill: (fillRule?: string) => void
  fillRect: (x: number, y: number, width: number, height: number) => void
  fillText: (text: string, x: number, y: number, maxWidth?: number) => void
  lineTo: (x: number, y: number) => void
  measureText: (text: string) => { width: number }
  moveTo: (x: number, y: number) => void
  quadraticCurveTo: (cpx: number, cpy: number, x: number, y: number) => void
  rect: (x: number, y: number, width: number, height: number) => void
  restore: () => void
  rotate: (rotate: number) => void
  save: () => void
  scale: (scaleWidth: number, scaleHeight: number) => void
  setFillStyle: (value: string) => void
  setFontSize: (fontSize: number) => void
  setGlobalAlpha: (value: number) => void
  setLineCap: (value: string) => void
  setLineDash: (pattern: number[], offset?: number) => void
  setLineJoin: (value: string) => void
  setMiterLimit: (value: number) => void
  setLineWidth: (value: number) => void
  setShadow: (offsetX: number, offsetY: number, blur: number, color: string) => void
  setStrokeStyle: (value: string) => void
  setTextAlign: (value: string) => void
  setTextBaseline: (value: string) => void
  stroke: () => void
  strokeRect: (x: number, y: number, width: number, height: number) => void
  strokeText: (text: string, x: number, y: number, maxWidth?: number) => void
  translate: (x: number, y: number) => void
}

export interface HeadlessWxIntersectionObserverMargins {
  bottom?: number
  left?: number
  right?: number
  top?: number
}

export interface HeadlessWxIntersectionObserverObserveAllResult {
  boundingClientRect: HeadlessWxRect
  dataset: Record<string, unknown>
  id: string
  intersectionRatio: number
  intersectionRect: HeadlessWxRect
  relativeRect: HeadlessWxRect
}

export interface HeadlessWxIntersectionObserver {
  disconnect: () => void
  observe: (selector: string, callback: (result: HeadlessWxIntersectionObserverObserveAllResult) => void) => void
  relativeTo: (selector: string, margins?: HeadlessWxIntersectionObserverMargins) => HeadlessWxIntersectionObserver
  relativeToViewport: (margins?: HeadlessWxIntersectionObserverMargins) => HeadlessWxIntersectionObserver
}

export interface HeadlessWxCreateIntersectionObserverOption {
  thresholds?: number[]
}

export interface HeadlessWxObserveDescriptor {
  height?: number
  maxHeight?: number
  maxWidth?: number
  minHeight?: number
  minWidth?: number
  orientation?: string
  width?: number
}

export interface HeadlessWxMediaQueryObserverObserveCallbackResult {
  matches: boolean
}

export interface HeadlessWxMediaQueryObserver {
  disconnect: () => void
  observe: (
    descriptor: HeadlessWxObserveDescriptor,
    callback: (result: HeadlessWxMediaQueryObserverObserveCallbackResult) => void,
  ) => void
}

export interface HeadlessWxRect {
  bottom: number
  height: number
  left: number
  right: number
  top: number
  width: number
}

interface SelectorQueryNodeInfo {
  id: string
  dataset: Record<string, unknown>
}

export interface HeadlessWxSelectorQueryBoundingClientRectResult extends HeadlessWxRect, SelectorQueryNodeInfo {}

export interface HeadlessWxSelectorQueryScrollOffsetResult extends SelectorQueryNodeInfo {
  scrollLeft: number
  scrollTop: number
}

export interface HeadlessWxSelectorQueryFieldsOption {
  computedStyle?: string[]
  context?: boolean
  dataset?: boolean
  id?: boolean
  mark?: boolean
  node?: boolean
  properties?: string[]
  rect?: boolean
  scrollOffset?: boolean
  size?: boolean
}

export interface HeadlessWxSelectorQueryRequest {
  fields: HeadlessWxSelectorQueryFieldsOption
  selector?: string
  single: boolean
  target: 'selector' | 'viewport'
}

export type HeadlessWxSelectorQuerySelection = 'single' | 'all' | 'viewport'

type SelectorQueryMeasurement<Selection, Result extends SelectorQueryNodeInfo>
  = Selection extends 'all' ? Result[]
    : Selection extends 'single' ? Result | null
      : Omit<Result, keyof SelectorQueryNodeInfo>

export interface HeadlessWxSelectorQueryNode<Selection extends HeadlessWxSelectorQuerySelection = HeadlessWxSelectorQuerySelection> {
  boundingClientRect: (callback?: (result: SelectorQueryMeasurement<Selection, HeadlessWxSelectorQueryBoundingClientRectResult>) => void) => HeadlessWxSelectorQuery
  fields: (
    fields: HeadlessWxSelectorQueryFieldsOption,
    callback?: (result: Record<string, any> | Record<string, any>[] | null) => void,
  ) => HeadlessWxSelectorQuery
  node: (callback?: (result: Record<string, any> | Record<string, any>[] | null) => void) => HeadlessWxSelectorQuery
  scrollOffset: (callback?: (result: SelectorQueryMeasurement<Selection, HeadlessWxSelectorQueryScrollOffsetResult>) => void) => HeadlessWxSelectorQuery
}

export interface HeadlessWxSelectorQuery {
  exec: (callback?: (result: unknown[]) => void) => unknown[]
  in: (component: Record<string, any>) => HeadlessWxSelectorQuery
  select: (selector: string) => HeadlessWxSelectorQueryNode<'single'>
  selectAll: (selector: string) => HeadlessWxSelectorQueryNode<'all'>
  selectViewport: () => HeadlessWxSelectorQueryNode<'viewport'>
}

export interface HeadlessWxStorageResult {
  errMsg: string
}

export interface HeadlessWxGetStorageResult extends HeadlessWxStorageResult {
  data: unknown
}

export interface HeadlessWxStorageInfoResult extends HeadlessWxStorageResult {
  currentSize: number
  keys: string[]
  limitSize: number
}

export type HeadlessWxNetworkType = '2g' | '3g' | '4g' | '5g' | 'none' | 'unknown' | 'wifi'

export interface HeadlessWxGetNetworkTypeResult {
  errMsg: string
  networkType: HeadlessWxNetworkType
}

export interface HeadlessWxGetLocationResult {
  accuracy: number
  altitude: number
  errMsg: string
  horizontalAccuracy: number
  latitude: number
  longitude: number
  speed: number
  verticalAccuracy: number
}

export interface HeadlessWxNetworkStatusChangeResult {
  isConnected: boolean
  networkType: HeadlessWxNetworkType
}

export type HeadlessWxNetworkStatusChangeCallback = (result: HeadlessWxNetworkStatusChangeResult) => void

export interface HeadlessWxSystemInfoResult {
  SDKVersion: string
  brand: string
  language: string
  model: string
  pixelRatio: number
  platform: string
  safeArea: HeadlessWxSafeArea
  safeAreaInsets: HeadlessWxSafeAreaInsets
  screenHeight: number
  screenWidth: number
  system: string
  version: string
  windowHeight: number
  windowWidth: number
}

export interface HeadlessWxSafeArea {
  bottom: number
  height: number
  left: number
  right: number
  top: number
  width: number
}

export interface HeadlessWxSafeAreaInsets {
  bottom: number
  left: number
  right: number
  top: number
}

export interface HeadlessWxAppBaseInfoResult {
  SDKVersion: string
  enableDebug: boolean
  host: {
    env: string
  }
  language: string
  platform: string
  version: string
}

export interface HeadlessWxDeviceInfoResult {
  abi: string
  benchmarkLevel: number
  brand: string
  cpuType: string
  deviceAbi: string
  memorySize: number
  model: string
  platform: string
  system: string
}

export interface HeadlessWxWindowInfoResult {
  pixelRatio: number
  safeArea: HeadlessWxSafeArea
  safeAreaInsets: HeadlessWxSafeAreaInsets
  screenHeight: number
  screenWidth: number
  statusBarHeight: number
  windowHeight: number
  windowWidth: number
}

export interface HeadlessWxLaunchOptions {
  path: string
  query: Record<string, string>
  referrerInfo: {
    appId?: string
    extraData?: Record<string, never>
  }
  scene: number
}

export interface HeadlessWxAppHideOptions {
  reason: 0 | 1 | 2 | 3
}

export type HeadlessWxAppHideCallback = (options: HeadlessWxAppHideOptions) => void

export type HeadlessWxAppShowCallback = (options: HeadlessWxLaunchOptions) => void

export interface HeadlessWxMenuButtonBoundingClientRectResult {
  bottom: number
  height: number
  left: number
  right: number
  top: number
  width: number
}

export interface HeadlessWxSetStorageOption extends HeadlessWxCallbackOption<HeadlessWxStorageResult> {
  data: unknown
  key: string
}

export interface HeadlessWxSetClipboardDataResult {
  errMsg: string
}

export interface HeadlessWxSetClipboardDataOption extends HeadlessWxCallbackOption<HeadlessWxSetClipboardDataResult> {
  data: string
}

export interface HeadlessWxGetClipboardDataResult {
  data: string
  errMsg: string
}

export interface HeadlessWxGetClipboardDataOption extends HeadlessWxCallbackOption<HeadlessWxGetClipboardDataResult> {}

export interface HeadlessWxGetStorageOption extends HeadlessWxCallbackOption<HeadlessWxGetStorageResult> {
  key: string
}

export interface HeadlessWxGetStorageInfoOption extends HeadlessWxCallbackOption<HeadlessWxStorageInfoResult> {}

export interface HeadlessWxGetNetworkTypeOption extends HeadlessWxCallbackOption<HeadlessWxGetNetworkTypeResult> {}

export interface HeadlessWxGetLocationOption extends HeadlessWxCallbackOption<HeadlessWxGetLocationResult> {
  altitude?: boolean
  highAccuracyExpireTime?: number
  isHighAccuracy?: boolean
  type?: 'gcj02' | 'wgs84'
}

export interface HeadlessWxGetSystemInfoOption extends HeadlessWxCallbackOption<HeadlessWxSystemInfoResult> {}

export interface HeadlessWxGetWindowInfoOption extends HeadlessWxCallbackOption<HeadlessWxWindowInfoResult> {}

export interface HeadlessWxGetAppBaseInfoOption extends HeadlessWxCallbackOption<HeadlessWxAppBaseInfoResult> {}
