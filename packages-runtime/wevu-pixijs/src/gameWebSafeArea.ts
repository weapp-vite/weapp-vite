import type { MiniGameLayout } from './gameViewport'
import type { WebCanvasBounds } from './gameWebGeometry'
import { toWebLayoutOffset } from './gameWebGeometry'

function createProbe(document: Document, horizontal: 'left' | 'right', vertical: 'top' | 'bottom') {
  const probe = document.createElement('div')
  probe.setAttribute('aria-hidden', 'true')
  Object.assign(probe.style, {
    all: 'initial',
    display: 'block',
    position: 'fixed',
    top: '0',
    left: '0',
    visibility: 'hidden',
    pointerEvents: 'none',
    width: `env(safe-area-inset-${horizontal}, 0px)`,
    height: `env(safe-area-inset-${vertical}, 0px)`,
  })
  return probe
}

function projectInset(overlap: number, displaySize: number, layoutSize: number) {
  return toWebLayoutOffset(Math.max(0, Math.min(displaySize, overlap)), displaySize, layoutSize)
}

/** 读取画布所属文档的安全区，不修改页面布局或输入坐标。 */
export function createWebSafeArea(document: Document, view: Window, observer: ResizeObserver, notifyResize: () => void, signal: AbortSignal) {
  const viewport = document.head?.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (!/(?:^|[,\s])viewport-fit\s*=\s*cover(?=$|[,\s])/i.test(viewport?.content ?? '')) {
    return
  }

  // 分别观察两对边；左右互换且总宽相同也能触发重新测量。
  const start = createProbe(document, 'left', 'top')
  const end = createProbe(document, 'right', 'bottom')
  signal.addEventListener('abort', () => {
    start.remove()
    end.remove()
  }, { once: true })
  const root = document.documentElement
  root.append(start, end)
  observer.observe(start)
  observer.observe(end)

  const layout: MiniGameLayout = { scale: 1, topInset: 0, bottomInset: 0 }
  let watchingScroll = false
  return {
    layout,
    measure(bounds: WebCanvasBounds, width: number, height: number) {
      const near = view.getComputedStyle(start)
      const far = view.getComputedStyle(end)
      const left = Number.parseFloat(near.width) || 0
      const top = Number.parseFloat(near.height) || 0
      const right = Number.parseFloat(far.width) || 0
      const bottom = Number.parseFloat(far.height) || 0
      const hasInset = Boolean(left || top || right || bottom)
      if (hasInset !== watchingScroll) {
        watchingScroll = hasInset
        if (hasInset) {
          view.addEventListener('scroll', notifyResize, { capture: true, passive: true, signal })
        }
        else {
          view.removeEventListener('scroll', notifyResize, true)
        }
      }
      // 已由 HTML 或 App 容器留出的空间不再重复计入画布留白。
      layout.topInset = top ? projectInset(top - bounds.top, bounds.height, height) : 0
      layout.bottomInset = bottom ? projectInset(bounds.bottom + bottom - root.clientHeight, bounds.height, height) : 0
      layout.leftInset = left ? projectInset(left - bounds.left, bounds.width, width) || undefined : undefined
      layout.rightInset = right ? projectInset(bounds.right + right - root.clientWidth, bounds.width, width) || undefined : undefined
    },
  }
}
