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
    for (const surface of surfaces.values()) {
      surface.dispose()
    }
    surfaces.clear()
  })
  hooks.onResize?.(refresh)

  return {
    /** 初始化场景一次；可返回使用最新布局尺寸的回调。错误以当前画布为单位报告。 */
    mount<T extends PageRenderer>(
      selector: string,
      create: (canvas: CanvasTarget) => T,
      setup: (scene: T) => void | ((size: SceneSize) => void),
      onError?: (error: unknown) => void,
    ) {
      if (disposed || surfaces.has(selector)) {
        throw new Error(`Cannot mount canvas ${selector} twice or after unload`)
      }
      let renderer: T | undefined
      let layout: void | ((size: SceneSize) => void)
      let size: SceneSize | undefined
      let drawable = false
      let left: number | undefined
      let top: number | undefined
      let request = 0

      function dispose() {
        const current = renderer
        renderer = undefined
        size = undefined
        drawable = false
        layout = undefined
        current?.dispose?.()
      }

      function fail(error: unknown) {
        ++request
        surfaces.delete(selector)
        dispose()
        if (onError) {
          onError(error)
        }
        else {
          // eslint-disable-next-line no-console -- 暴露未配置错误回调时的异常。
          console.error(error)
        }
      }

      function draw() {
        if (visible && drawable && size) {
          try {
            renderer?.render()
          }
          catch (error) {
            fail(error)
          }
        }
      }

      async function measure() {
        const current = ++request
        try {
          const host = options.host ?? (typeof wx === 'undefined' ? undefined : wx)
          if (!host) {
            throw new Error('Graphics pages require a WeChat canvas host')
          }
          const query = options.query ? options.query() : host.createSelectorQuery()
          const surface = await queryCanvas(query, selector, pageCanvasQueryOptions)
          if (disposed || !visible || current !== request) {
            return
          }
          const { node, width, height } = surface
          // 折叠不销毁画布；保留上一次应用的尺寸，展开后只在布局变化时重新调整位图。
          drawable = width > 0 && height > 0
          if (!drawable) {
            return
          }
          left = surface.left
          top = surface.top
          const pixelRatio = Math.min(host.getWindowInfo().pixelRatio, maxPixelRatio)
          if (!renderer) {
            renderer = create(node)
            layout = setup(renderer)
          }
          if (size?.width !== width || size.height !== height || size.pixelRatio !== pixelRatio) {
            renderer.resize(width, height, pixelRatio)
            size = { width, height, pixelRatio }
            layout?.(size)
          }
        }
        catch (error) {
          if (disposed || !visible || current !== request) {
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
