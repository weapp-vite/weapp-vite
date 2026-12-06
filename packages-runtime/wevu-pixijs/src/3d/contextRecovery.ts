import type { CanvasTarget } from '../canvas'

export function watchCanvasContext(canvas: CanvasTarget, lost: () => void, restored: () => void): (() => void) | undefined {
  const target = canvas as CanvasTarget & Partial<Pick<EventTarget, 'addEventListener' | 'removeEventListener'>>
  const { addEventListener, removeEventListener } = target
  if (typeof addEventListener !== 'function' || typeof removeEventListener !== 'function') {
    return undefined
  }
  const onLost = (event: Event) => {
    event.preventDefault()
    lost()
  }
  const detach = () => {
    try {
      removeEventListener.call(target, 'webglcontextlost', onLost)
    }
    finally {
      removeEventListener.call(target, 'webglcontextrestored', restored)
    }
  }
  try {
    addEventListener.call(target, 'webglcontextlost', onLost)
    addEventListener.call(target, 'webglcontextrestored', restored)
  }
  catch (error) {
    try {
      detach()
    }
    catch {
      // 保留宿主的注册异常。
    }
    throw error
  }
  return detach
}
