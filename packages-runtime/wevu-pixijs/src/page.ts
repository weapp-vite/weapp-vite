import type { CanvasTarget } from './canvas'
import type { WeappCanvasQuery } from './canvasQuery'
import { queryCanvas } from './canvasQuery'
import { createTimeline } from './timeline'

export interface GraphicsPageHooks {
  onReady: (callback: () => void) => void
  onShow: (callback: () => void) => void
  onHide: (callback: () => void) => void
  onUnload: (callback: () => void) => void
  onResize?: (callback: () => void) => void
}

interface GraphicsPageHost {
  createSelectorQuery: () => WeappCanvasQuery
  getWindowInfo: () => { pixelRatio: number }
}

declare const wx: GraphicsPageHost

const pageCanvasQueryOptions = { rect: true, allowZeroSize: true } as const

export interface GraphicsPageOptions {
  /** 组件可以提供限定到当前实例的查询。 */
  query?: () => WeappCanvasQuery
  host?: GraphicsPageHost
  maxPixelRatio?: number
}

export interface SceneSize {
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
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

interface PointerPosition {
  clientX?: number
  clientY?: number
  x?: number
  y?: number
}

interface PageSurface {
  refresh: () => void
  dispose: () => void
  render: () => void
}

/** 在同步 setup 中注册一组画布；页面负责渲染、尺寸与资源生命周期。 */
export function createGraphicsPage(hooks: GraphicsPageHooks, options: GraphicsPageOptions = {}) {
  const surfaces = new Map<string, PageSurface>()
  const maxPixelRatio = options.maxPixelRatio ?? 2
  let ready = false
  let visible = true
  let disposed = false

  function render() {
    if (visible && !disposed) {
      for (const surface of surfaces.values()) {
        surface.render()
      }
    }
  }

  const timeline = createTimeline(render)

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
  })
  hooks.onUnload(() => {
    disposed = true
    timeline.dispose()
    let failures: unknown[] | undefined
    for (const surface of surfaces.values()) {
      try {
        surface.dispose()
      }
      catch (error) {
        (failures ??= []).push(error)
      }
    }
    surfaces.clear()
    if (failures) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Failed to dispose graphics page')
    }
  })
  hooks.onResize?.(refresh)

  return {
    /** 为当前画布创建场景；可以返回布局回调，或布局与清理钩子。 */
    mount<T extends PageRenderer>(
      selector: string,
      create: (canvas: CanvasTarget) => T,
      setup: (scene: T) => SceneSetup,
      onError?: (error: unknown) => void,
    ) {
      if (disposed || surfaces.has(selector)) {
        throw new Error(`Cannot mount canvas ${selector} twice or after unload`)
      }
      let renderer: T | undefined
      let sceneSetup: SceneSetup
      let size: SceneSize | undefined
      let drawable = false
      let left: number | undefined
      let top: number | undefined
      let request = 0
      let generation = 0
      let remounting = false
      let initializing = false
      let remountRequested = false

      function dispose() {
        const current = renderer
        const currentSetup = sceneSetup
        ++request
        ++generation
        renderer = undefined
        size = undefined
        drawable = false
        sceneSetup = undefined
        remountRequested = false
        releaseScene(current, currentSetup)
      }

      function fail(error: unknown) {
        surfaces.delete(selector)
        try {
          dispose()
        }
        catch (disposeError) {
          error = new AggregateError([error, disposeError], `Failed to dispose canvas ${selector}`)
        }
        if (onError) {
          onError(error)
        }
        else {
          // eslint-disable-next-line no-console -- 暴露未配置错误回调时的异常。
          console.error(error)
        }
      }

      function isCurrentMeasurement(current: number) {
        return !disposed && visible && current === request
      }

      function initialize(node: CanvasTarget, activeGeneration: number) {
        initializing = true
        try {
          let created: T | undefined
          let configured: SceneSetup
          try {
            created = create(node)
            configured = !remountRequested && activeGeneration === generation ? setup(created) : undefined
          }
          catch (error) {
            if (!remountRequested && activeGeneration === generation) {
              try {
                releaseScene(created, undefined)
              }
              catch (disposeError) {
                throw new AggregateError([error, disposeError], `Failed to initialize canvas ${selector}`)
              }
              throw error
            }
            configured = undefined
          }
          if (remountRequested || activeGeneration !== generation) {
            releaseScene(created, configured)
            return
          }
          renderer = created
          sceneSetup = configured
        }
        finally {
          initializing = false
        }
      }

      function draw() {
        if (visible && drawable && size) {
          const activeGeneration = generation
          try {
            renderer?.render()
          }
          catch (error) {
            if (activeGeneration === generation) {
              fail(error)
            }
          }
        }
      }

      async function measure() {
        if (remounting || remountRequested) {
          return
        }
        const current = ++request
        const activeGeneration = generation
        let applying = false
        try {
          const host = options.host ?? (typeof wx === 'undefined' ? undefined : wx)
          if (!host) {
            throw new Error('Graphics pages require a WeChat canvas host')
          }
          const query = options.query ? options.query() : host.createSelectorQuery()
          const surface = await queryCanvas(query, selector, pageCanvasQueryOptions)
          if (!isCurrentMeasurement(current)) {
            return
          }
          const { node, width, height } = surface
          // 折叠不销毁画布；保留上一次应用的尺寸，展开后只在布局变化时重新调整位图。
          if (width === 0 || height === 0) {
            drawable = false
            return
          }
          const pixelRatio = Math.min(host.getWindowInfo().pixelRatio, maxPixelRatio)
          if (!isCurrentMeasurement(current)) {
            return
          }
          applying = true
          drawable = true
          left = surface.left
          top = surface.top
          if (!renderer) {
            initialize(node, activeGeneration)
            if (remountRequested) {
              remountRequested = false
              if (visible && !disposed) {
                void measure()
              }
              return
            }
            if (!renderer) {
              return
            }
          }
          if (size?.width !== width || size.height !== height || size.pixelRatio !== pixelRatio) {
            renderer.resize(width, height, pixelRatio)
            if (activeGeneration !== generation) {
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
        }
        catch (error) {
          if (disposed || activeGeneration !== generation || (!applying && !isCurrentMeasurement(current))) {
            return
          }
          fail(error)
          return
        }
        draw()
      }

      const entry: PageSurface = {
        refresh() {
          void measure()
        },
        render: draw,
        dispose,
      }
      surfaces.set(selector, entry)
      if (ready && visible) {
        entry.refresh()
      }

      return {
        /** 在替换画布节点并提交布局后，释放旧场景并重新测量同一选择器。 */
        remount() {
          if (remounting || disposed || surfaces.get(selector) !== entry) {
            return
          }
          if (initializing) {
            // 初始化仍持有旧资源，等它释放后再测量新节点。
            remountRequested = true
            drawable = false
            ++request
            return
          }
          remounting = true
          try {
            dispose()
          }
          catch (error) {
            fail(error)
            return
          }
          finally {
            remounting = false
          }
          if (ready && visible && !disposed) {
            entry.refresh()
          }
        },
        /** 将视口触点转换为画布逻辑像素，不乘设备像素比。 */
        point(event: { changedTouches?: readonly PointerPosition[] }) {
          const pointer = event.changedTouches?.[0]
          if (visible && drawable && renderer && pointer) {
            if (typeof pointer.x === 'number' && typeof pointer.y === 'number') {
              return { x: pointer.x, y: pointer.y }
            }
            if (typeof pointer.clientX === 'number' && typeof pointer.clientY === 'number' && left !== undefined && top !== undefined) {
              return { x: pointer.clientX - left, y: pointer.clientY - top }
            }
          }
        },
      }
    },
    /** 变更完成后只绘制一帧，不保持空闲循环。 */
    update(change: () => void) {
      if (!disposed) {
        change()
        render()
      }
    },
    /** 以毫秒指定时长，回调收到 0 到 1 的进度；返回取消函数。 */
    animate: timeline.animate,
    /** 重复播放，进度在 0（含）和 1（不含）之间循环；返回停止函数。 */
    loop: timeline.loop,
    refresh,
  }
}
