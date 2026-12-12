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

/** 共用自定义信号的监听生命周期；处理在注册或读取状态时同步取消的宿主。 */
export function watchGameAbort(signal: MiniGameDownloadSignal, onCancel: (reason: unknown) => void, canceledMessage: string): (() => void) | undefined {
  let active = true
  let registered: (() => void) | undefined
  function stop() {
    active = false
    const listener = registered
    registered = undefined
    if (listener) {
      try {
        signal.removeEventListener('abort', listener)
      }
      catch (error) {
        // eslint-disable-next-line no-console -- 解绑异常不改变加载结果。
        console.error('Could not detach mini-game abort listener', error)
      }
    }
  }
  const onAbort = () => {
    if (!active) {
      return
    }
    active = false
    let reason: unknown
    try {
      reason = signal.reason
    }
    catch (error) {
      reason = error
    }
    try {
      onCancel(reason === undefined ? new Error(canceledMessage) : reason)
    }
    finally {
      stop()
    }
  }
  try {
    if (signal.aborted) {
      onAbort()
      return
    }
    try {
      signal.addEventListener('abort', onAbort)
    }
    finally {
      registered = onAbort
      if (!active) {
        stop()
      }
    }
    if (active && signal.aborted) {
      onAbort()
    }
    return active ? stop : undefined
  }
  catch (error) {
    stop()
    throw error
  }
}
