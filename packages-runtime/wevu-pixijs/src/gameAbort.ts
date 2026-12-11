import type { MiniGameDownloadSignal } from './gameDownloads'
import { notifyGameCallback } from './gameCallbacks'

/** 可供素材加载和下载共享的单次取消控制器。 */
export interface MiniGameAbortController {
  readonly signal: MiniGameDownloadSignal
  /** 立即取消；再次调用不会覆盖首次的取消原因。 */
  abort: (reason?: unknown) => void
}

/** 创建游戏素材的取消信号，不读写宿主的 AbortController。 */
export function createGameAbortController(): MiniGameAbortController {
  let aborted = false
  let reason: unknown
  let listeners: Set<() => void> | undefined
  return {
    signal: {
      get aborted() { return aborted },
      get reason() { return reason },
      addEventListener(type, listener) {
        if (type === 'abort' && !aborted) {
          (listeners ??= new Set()).add(listener)
        }
      },
      removeEventListener(type, listener) {
        if (type === 'abort') {
          listeners?.delete(listener)
        }
      },
    },
    abort(cause) {
      if (aborted) {
        return
      }
      aborted = true
      reason = cause
      // 取消期间仍允许移除未执行的监听；不向新增监听重放取消。
      listeners?.forEach(listener => notifyGameCallback(listener, undefined, 'Mini-game abort listener failed'))
      listeners = undefined
    },
  }
}
