import type { CanvasTarget, OffscreenCanvasOptions } from './canvas'
import type { WeappCanvasQuery } from './canvasQuery'
import { sizeOffscreenCanvas, validBackingSize } from './canvas'
import { queryCanvas } from './canvasQuery'

export { createAnimationSlot } from './animationSlot'
export type { AnimationSlot } from './animationSlot'
export type { AssetBundleOptions, LoadAssetBundle } from './assetBundles'
export type { CanvasTarget, OffscreenCanvasOptions } from './canvas'

export type { WeappCanvasQuery } from './canvasQuery'
export { createCubicBezierEasing } from './cubicBezierEasing'
export type { ImageCacheOptions } from './gameImages'
export { createSwipeGesture } from './gameSwipe'
export type { SwipeDirection, SwipeGesture, SwipeGestureOptions } from './gameSwipe'
export { createKeyframeTrack, createVectorKeyframeTrack } from './keyframeTrack'
export type { NumberKeyframe, VectorKeyframe } from './keyframeTrack'
export { createGraphicsPage } from './page'
export type { GraphicsCanvasMeasurement, GraphicsPageHooks, GraphicsPageOptions, PageRenderer, PageSceneLifecycle, SceneSize } from './page'
export type { GraphicsSceneAssets } from './pageAssets'
export type { CanvasPointerPosition, GraphicsCanvasTouch, GraphicsTouchBinding, GraphicsTouchEvent, GraphicsTouchOptions } from './pageInput'
export { animateProgress, loopProgress } from './progressAnimation'
export type { ProgressAnimationCue, ProgressAnimationOptions, ProgressLoopOptions } from './progressAnimation'
export { createStepsEasing } from './stepsEasing'
export type { StepsPosition } from './stepsEasing'
export { getViewportContent } from './viewportContent'
export type { ViewportContentRect, ViewportContentSource } from './viewportContent'
export { useGraphicsPage } from './wevu'

export interface WeappCanvasImage {
  width: number
  height: number
  src: string
  onload?: () => void
  onerror?: (error: unknown) => void
}

export interface WeappCanvasNode extends CanvasTarget {
  createImage: () => WeappCanvasImage
}

export interface WeappOffscreenCanvasOptions extends OffscreenCanvasOptions {
  /** 在自定义组件中传入当前组件实例，由微信关联该实例。 */
  compInst?: object
}

declare const wx: {
  createOffscreenCanvas?: (options: WeappOffscreenCanvasOptions) => WeappCanvasNode | undefined
  canIUse?: (schema: string) => boolean
} | undefined

/** 使用普通微信小程序的专用工厂（默认 2D）；不可用时不创建屏幕画布或探测上下文。 */
export function createWeappOffscreenCanvas(options?: WeappOffscreenCanvasOptions): WeappCanvasNode | undefined {
  const width = options?.width
  const height = options?.height
  if (!validBackingSize(width, height) || typeof wx === 'undefined' || !wx.createOffscreenCanvas) {
    return
  }
  try {
    // 旧基础库的同名方法只接受位置参数，并且只能创建 WebGL。
    if (wx.canIUse?.('createOffscreenCanvas.object.type') === false) {
      return
    }
    const canvas = wx.createOffscreenCanvas(options?.type === undefined ? { ...options, type: '2d' } : options)
    return canvas ? sizeOffscreenCanvas(canvas, width, height) : undefined
  }
  catch {
    return undefined
  }
}

export interface WeappCanvasSurface {
  node: WeappCanvasNode
  width: number
  height: number
}

/** 在页面 ready 后查询带有微信图片接口的画布；组件应传入已限定作用域的查询。 */
export async function getWeappCanvas(query: WeappCanvasQuery, selector: string): Promise<WeappCanvasSurface> {
  const { node, width, height } = await queryCanvas(query, selector)
  if (!('createImage' in node && typeof node.createImage === 'function')) {
    throw new Error(`Canvas ${selector} does not provide WeChat image creation`)
  }
  return { node: node as WeappCanvasNode, width, height }
}
