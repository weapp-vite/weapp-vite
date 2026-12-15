import type { Image2D } from './2d'
import type { CanvasTarget } from './canvas'
import type { WeappCanvasQuery } from './canvasQuery'
import type { MiniGameReadAssetText } from './gameAssetFiles'
import type { ImageCacheOptions } from './gameImages'
import type { GraphicsSceneAssets } from './pageAssets'
import type { GraphicsPageHost } from './pageCanvasHost'
import type { CanvasPointerPosition, GraphicsTouchBinding, GraphicsTouchOptions } from './pageInput'
import { frameOwnerActive } from './animationClock'
import { queryCanvas, readCanvasLayout } from './canvasQuery'
import { checkImageCacheLimits } from './gameImages'
import { createSceneAssetScope } from './pageAssets'
import { resolveGraphicsPageHost } from './pageCanvasHost'
import { createGraphicsTouchBinding, projectCanvasTouch } from './pageInput'
import { createTimeline } from './timeline'

export interface GraphicsPageHooks {
  onReady: (callback: () => void) => void
  onShow: (callback: () => void) => void
  onHide: (callback: () => void) => void
  onUnload: (callback: () => void) => void
  onResize?: (callback: () => void) => void
}

const pageCanvasQueryOptions = { rect: true, allowZeroSize: true } as const

export interface GraphicsPageOptions extends ImageCacheOptions {
  /** 组件可以提供限定到当前实例的查询。 */
  query?: () => WeappCanvasQuery
  host?: GraphicsPageHost
  /** 自定义宿主可直接提供画布测量；提供时不读取 host 或 query。 */
  resolveCanvas?: (selector: string) => GraphicsCanvasMeasurement | PromiseLike<GraphicsCanvasMeasurement>
  /** 自定义宿主可提供能由目标画布直接绘制的已解码图片。 */
  loadImage?: (canvas: CanvasTarget, source: string) => Image2D | PromiseLike<Image2D>
  /** 替换当前页面的 JSON 文本来源，可接入打包资源、原生文件或自定义 WebView 协议。 */
  readAssetText?: MiniGameReadAssetText
  /** 页面画布的像素倍率上限，须为正有限数，默认 2。 */
  maxPixelRatio?: number
}

export interface SceneSize {
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
}

/** 画布节点、逻辑尺寸、原始像素比和可选的视口原点。 */
export interface GraphicsCanvasMeasurement extends SceneSize {
  readonly node: CanvasTarget
  readonly left?: number
  readonly top?: number
}

export interface PageRenderer {
  resize: (width: number, height: number, pixelRatio: number) => void
  render: () => void
  dispose?: () => void
}

export interface PageSceneLifecycle {
  /** 首次绘制和布局尺寸变化时调用。 */
  layout?: (size: SceneSize) => void
  /** 释放场景的订阅、动画等资源；先于渲染器释放调用。 */
  dispose?: () => void
}

type SceneSetup = void | PageSceneLifecycle | ((size: SceneSize) => void)

function releaseScene(renderer: PageRenderer | undefined, setup: SceneSetup) {
  try {
    if (typeof setup !== 'function') {
      setup?.dispose?.()
    }
  }
  catch (error) {
    try {
      renderer?.dispose?.()
    }
    catch (rendererError) {
      throw new AggregateError([error, rendererError], 'Failed to release the graphics scene')
    }
    throw error
  }
  renderer?.dispose?.()
}

interface PageSurface {
  refresh: () => void
  dispose: (deferred: boolean) => void
  render: () => void
  resetTouch: () => void
}

/** 在同步 setup 中注册一组画布；页面负责渲染、尺寸与资源生命周期。 */
export function createGraphicsPage(hooks: GraphicsPageHooks, options: GraphicsPageOptions = {}) {
  const { maxPixelRatio = 2, loadImage, readAssetText, maxCachedImages, maxCachedImageBytes } = options
  if (!Number.isFinite(maxPixelRatio) || maxPixelRatio <= 0) {
    throw new RangeError('maxPixelRatio must be positive and finite')
  }
  checkImageCacheLimits(maxCachedImages, maxCachedImageBytes)
  const surfaces = new Map<string, PageSurface>()
  let host: GraphicsPageHost | undefined

  function readDefaultCanvas(selector: string) {
    host ??= options.host ?? resolveGraphicsPageHost()
    return queryCanvas(options.query ? options.query() : host.createSelectorQuery(), selector, pageCanvasQueryOptions)
  }

  let ready = false
  let visible = true
  let disposed = false
  let callbackDepth = 0
  let pendingReleases: (() => void)[] | undefined

  function releaseAfterCallbacks(release: () => void) {
    if (callbackDepth > 0) {
      (pendingReleases ??= []).push(release)
    }
    else {
      release()
    }
  }

  function finishCallbacks() {
    if (--callbackDepth !== 0 || !pendingReleases) {
      return
    }
    const releases = pendingReleases
    pendingReleases = undefined
    // 清理不在场景回调的异常处理范围内，过时回调不会掩盖清理失败。
    let failures: unknown[] | undefined
    for (const release of releases) {
      try {
        release()
      }
      catch (error) {
        (failures ??= []).push(error)
      }
    }
    if (failures) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Failed to release graphics resources')
    }
  }

  const timeline = createTimeline((cycle) => {
    for (const surface of surfaces.values()) {
      if (!visible || disposed || cycle !== timeline.visibilityCycle) {
        break
      }
      surface.render()
    }
  }, () => {
    ++callbackDepth
  }, finishCallbacks)

  function refresh() {
    if (ready && visible && !disposed) {
      for (const surface of surfaces.values()) {
        surface.refresh()
      }
    }
  }

  hooks.onReady(() => {
    ready = true
    if (visible) {
      timeline.resume()
    }
    refresh()
  })
  hooks.onShow(() => {
    visible = true
    if (ready) {
      timeline.resume()
    }
    refresh()
  })
  hooks.onHide(() => {
    visible = false
    timeline.pause()
    let failures: unknown[] | undefined
    for (const surface of surfaces.values()) {
      try {
        surface.resetTouch()
      }
      catch (error) {
        (failures ??= []).push(error)
      }
    }
    if (failures) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Failed to cancel graphics touches')
    }
  })
  function disposePage(deferred: boolean) {
    let failures: unknown[] | undefined
    for (const surface of surfaces.values()) {
      try {
        surface.dispose(deferred)
      }
      catch (error) {
        (failures ??= []).push(error)
      }
    }
    surfaces.clear()
    if (failures) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Failed to dispose graphics page')
    }
  }

  hooks.onUnload(() => {
    if (disposed) {
      return
    }
    disposed = true
    timeline.dispose()
    if (callbackDepth > 0) {
      releaseAfterCallbacks(() => disposePage(true))
    }
    else {
      disposePage(false)
    }
  })
  hooks.onResize?.(refresh)

  const page = {
    /** 为当前画布创建场景；可以返回布局回调，或布局与清理钩子。 */
    mount<T extends PageRenderer>(
      selector: string,
      create: (canvas: CanvasTarget) => T,
      setup: (scene: T, assets: GraphicsSceneAssets) => SceneSetup,
      onError?: (error: unknown) => void,
    ) {
      if (disposed || surfaces.has(selector)) {
        throw new Error(`Cannot mount canvas ${selector} twice or after unload`)
      }
      let renderer: T | undefined
      let sceneSetup: SceneSetup
      let sceneAssets: ReturnType<typeof createSceneAssetScope> | undefined
      let size: SceneSize | undefined
      let drawable = false
      let left: number | undefined
      let top: number | undefined
      let request = 0
      let generation = 0
      let retiring = false
      let inputCycle = -1
      let inputRequest = -1
      let touchBinding: GraphicsTouchBinding | undefined

      function invalidate() {
        ++request
        ++generation
        drawable = false
        sceneAssets?.setDrawable(false)
        retiring = true
      }

      function dispose(terminal = false) {
        const current = renderer
        const currentSetup = sceneSetup
        const currentAssets = sceneAssets
        renderer = undefined
        sceneSetup = undefined
        sceneAssets = undefined
        size = undefined
        let failures: unknown[] | undefined
        try {
          if (terminal) {
            touchBinding?.dispose()
          }
          else {
            touchBinding?.reset()
          }
        }
        catch (error) {
          failures = [error]
        }
        try {
          currentAssets?.dispose()
          releaseScene(current, currentSetup)
        }
        catch (error) {
          (failures ??= []).push(error)
        }
        if (failures) {
          throw failures.length === 1 ? failures[0] : new AggregateError(failures, `Failed to release canvas ${selector}`)
        }
      }

      function reportError(error: unknown) {
        if (onError) {
          try {
            onError(error)
          }
          catch (reportingError) {
            timeline.reportSceneError(reportingError)
          }
        }
        else {
          // eslint-disable-next-line no-console -- 暴露未配置错误回调时的异常。
          console.error(error)
        }
      }

      function fail(error: unknown) {
        invalidate()
        releaseAfterCallbacks(() => {
          surfaces.delete(selector)
          try {
            dispose(true)
          }
          catch (disposeError) {
            error = new AggregateError([error, disposeError], `Failed to dispose canvas ${selector}`)
          }
          reportError(error)
        })
      }

      function isCurrentMeasurement(current: number) {
        return !disposed && visible && current === request
      }

      function isCurrentScene(activeGeneration: number) {
        return !disposed && activeGeneration === generation
      }

      function draw() {
        if (!disposed && visible && drawable && size) {
          const activeGeneration = generation
          ++callbackDepth
          try {
            renderer?.render()
          }
          catch (error) {
            if (isCurrentScene(activeGeneration)) {
              fail(error)
            }
          }
          finally {
            finishCallbacks()
          }
        }
      }

      async function measure() {
        if (retiring || disposed || !visible) {
          return
        }
        const current = ++request
        const activeGeneration = generation
        let applying = false
        try {
          const resolveCanvas = options.resolveCanvas
          const measurement = await (resolveCanvas ? resolveCanvas(selector) : readDefaultCanvas(selector))
          if (!isCurrentMeasurement(current)) {
            return
          }
          const surface = resolveCanvas ? readCanvasLayout(measurement, selector, true) : measurement
          const { node, width, height } = surface
          // 折叠不销毁画布；保留上一次应用的尺寸，展开后只在布局变化时重新调整位图。
          if (width === 0 || height === 0) {
            drawable = false
            sceneAssets?.setDrawable(false)
            touchBinding?.reset()
            return
          }
          const ratio = resolveCanvas
            ? ('pixelRatio' in measurement ? measurement.pixelRatio : undefined)
            : host?.getWindowInfo?.()?.pixelRatio ?? host?.getSystemInfoSync?.()?.pixelRatio
          if (ratio === undefined || !Number.isFinite(ratio) || ratio <= 0) {
            throw new Error(`Canvas ${selector} requires a positive finite pixel ratio`)
          }
          const pixelRatio = Math.min(ratio, maxPixelRatio)
          if (!isCurrentMeasurement(current)) {
            return
          }
          applying = true
          ++callbackDepth
          if (touchBinding && drawable && (size?.width !== width || size.height !== height || left !== surface.left || top !== surface.top)) {
            drawable = false
            touchBinding.reset()
            if (!isCurrentMeasurement(current)) {
              return
            }
          }
          left = surface.left
          top = surface.top
          if (!renderer) {
            renderer = create(node)
            if (!isCurrentScene(activeGeneration)) {
              return
            }
            const isCurrent = () => isCurrentScene(activeGeneration)
            const scope = createSceneAssetScope(
              node,
              isCurrent,
              timeline.createFrameScope(isCurrent, fail),
              {
                loadImage: loadImage && (src => loadImage(node, src)),
                readAssetText,
                fileHost: host,
                maxCachedImages,
                maxCachedImageBytes,
              },
            )
            sceneAssets = scope
            sceneSetup = setup(renderer, scope.assets)
            if (!isCurrentScene(activeGeneration)) {
              return
            }
          }
          drawable = true
          if (size?.width !== width || size.height !== height || size.pixelRatio !== pixelRatio) {
            renderer.resize(width, height, pixelRatio)
            if (!isCurrentScene(activeGeneration)) {
              return
            }
            size = { width, height, pixelRatio }
            if (typeof sceneSetup === 'function') {
              sceneSetup(size)
            }
            else {
              sceneSetup?.layout?.(size)
            }
          }
          if (isCurrentScene(activeGeneration)) {
            sceneAssets?.setDrawable(true)
            if (isCurrentMeasurement(current)) {
              inputCycle = timeline.visibilityCycle
              inputRequest = current
            }
          }
        }
        catch (error) {
          if (!isCurrentScene(activeGeneration) || (!applying && !isCurrentMeasurement(current))) {
            return
          }
          fail(error)
          return
        }
        finally {
          if (applying) {
            finishCallbacks()
          }
        }
        draw()
      }

      const entry: PageSurface = {
        refresh() {
          void measure()
        },
        render: draw,
        resetTouch() {
          touchBinding?.reset()
        },
        dispose(deferred) {
          try {
            dispose(true)
          }
          catch (error) {
            if (!deferred) {
              throw error
            }
            reportError(error)
          }
        },
      }
      surfaces.set(selector, entry)
      if (ready && visible) {
        entry.refresh()
      }

      return {
        /** 在替换画布节点并提交布局后，释放旧场景并重新测量同一选择器。 */
        remount() {
          if (retiring || disposed || surfaces.get(selector) !== entry) {
            return
          }
          invalidate()
          releaseAfterCallbacks(() => {
            if (disposed) {
              return
            }
            try {
              dispose()
            }
            catch (error) {
              surfaces.delete(selector)
              // reset() 已终止触点；场景清理失败后也不能继续使用旧绑定。
              touchBinding?.dispose()
              reportError(error)
              return
            }
            retiring = false
            if (ready && visible && !disposed) {
              entry.refresh()
            }
          })
        },
        /** 绑定该画布的原生触摸事件，复用小游戏的逻辑坐标和手势回调。 */
        bindTouch(options: GraphicsTouchOptions): GraphicsTouchBinding {
          if (touchBinding || disposed || surfaces.get(selector) !== entry) {
            throw new Error(`Cannot bind touch twice or to a released canvas: ${selector}`)
          }
          touchBinding = createGraphicsTouchBinding(
            options,
            () => !disposed && visible && drawable && inputCycle === timeline.visibilityCycle,
            () => inputRequest === request,
            (touch, out) => projectCanvasTouch(touch, left, top, out),
            (operation) => {
              ++callbackDepth
              try {
                operation()
              }
              finally {
                finishCallbacks()
              }
            },
            () => {
              touchBinding = undefined
            },
          )
          return touchBinding
        },
        /** 将视口触点转换为画布逻辑像素，不乘设备像素比。 */
        point(event: { changedTouches?: ArrayLike<CanvasPointerPosition> }) {
          const pointer = event.changedTouches?.[0]
          if (!disposed && visible && drawable && renderer && pointer) {
            const point = { x: 0, y: 0 }
            if (projectCanvasTouch(pointer, left, top, point)) {
              return point
            }
          }
        },
      }
    },
    /** 变更完成后只绘制一帧，不保持空闲循环。 */
    update(change: () => void) {
      if (!disposed) {
        change()
        timeline.renderNow()
      }
    },
    /** 绘制前按秒更新；返回 false 或调用取消函数结束，页面隐藏时暂停。 */
    onFrame: timeline.onFrame,
    /** 合并重绘请求；不创建持续帧循环。 */
    invalidate: timeline.invalidate,
    /** 以毫秒指定时长，回调收到 0 到 1 的进度；返回取消函数。 */
    animate: timeline.animate,
    /** 重复播放，进度在 0（含）和 1（不含）之间循环；返回停止函数。 */
    loop: timeline.loop,
    refresh,
  }
  Object.defineProperty(page, frameOwnerActive, { value: () => !disposed })
  return page
}
