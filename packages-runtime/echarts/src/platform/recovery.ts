import type { CanvasNodeLike } from './canvas'

/** 只在加载或宿主绘制失败时调用。共享同一冷却窗口，避免失败的首帧再次触发无限重建。 */
export function createRecoveryGate() {
  let retryAfter = -Infinity
  return (error: unknown) => {
    if (error instanceof RangeError || (error instanceof Error && error.name === 'AbortError')) {
      return false
    }
    const now = Date.now()
    if (now < retryAfter) {
      return false
    }
    retryAfter = now + 10000
    return true
  }
}

/** Web 和部分宿主直接向画布节点派发丢失事件，微信原生组件另有 binderror。 */
export function observeContextLoss(node: CanvasNodeLike, onLoss: (error: Error) => void) {
  if (!('addEventListener' in node) || typeof node.addEventListener !== 'function'
    || !('removeEventListener' in node) || typeof node.removeEventListener !== 'function') {
    return
  }
  const remove = node.removeEventListener.bind(node)
  const lost = () => onLoss(new Error('Canvas 2D context lost.'))
  node.addEventListener('contextlost', lost)
  return () => remove('contextlost', lost)
}
