import { notifyGameCallback } from './gameCallbacks'

/** 宿主报告的分包下载百分比（0–100）和字节计数。 */
export interface MiniGameSubpackageProgress {
  progress: number
  totalBytesWritten: number
  totalBytesExpectedToWrite: number
}

type ProgressListener = (progress: Readonly<MiniGameSubpackageProgress>) => void

export interface MiniGameSubpackageOptions {
  /** 只监听调用后发生的原生下载进度；用返回的 Promise 判断分包是否可用。 */
  onProgress?: ProgressListener
}

export type LoadMiniGameSubpackage = (name: string, options?: MiniGameSubpackageOptions) => Promise<void>

/** 可替换的原生分包接口；仅提供加载结果也能使用，不必实现进度。 */
export interface MiniGameSubpackageHost {
  loadSubpackage?: (options: {
    name: string
    success: () => void
    fail: (error: unknown) => void
    complete: (result?: unknown) => void
  }) => { onProgressUpdate?: (listener: ProgressListener) => void } | void
}

interface LoadEntry {
  promise: Promise<void>
  listeners?: Set<ProgressListener>
  finish?: (successful: boolean, error?: unknown) => void
}

function forwardProgress(listeners: Set<ProgressListener> | undefined, progress: MiniGameSubpackageProgress): void {
  if (!listeners) {
    return
  }
  // 新加入的监听者只接收后续事件；停止游戏时 clear() 会中止遍历。
  let remaining = listeners.size
  for (const listener of listeners) {
    if (remaining-- === 0) {
      break
    }
    notifyGameCallback(listener, progress, 'Mini-game subpackage progress listener failed')
  }
}

export function createGameSubpackages(host: MiniGameSubpackageHost) {
  let entries: Map<string, LoadEntry> | undefined
  let stopped = false
  const loadSubpackage: LoadMiniGameSubpackage = (name, { onProgress } = {}) => {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load a subpackage after the game stops: ${name}`))
    }
    if (!name) {
      return Promise.reject(new TypeError('Mini-game subpackage name or root must not be empty'))
    }
    const existing = entries?.get(name)
    if (existing) {
      if (onProgress && existing.finish) {
        (existing.listeners ??= new Set()).add(onProgress)
      }
      return existing.promise
    }
    const cache = entries ??= new Map()
    let resolveLoad!: () => void
    let rejectLoad!: (error: unknown) => void
    const promise = new Promise<void>((resolve, reject) => {
      resolveLoad = resolve
      rejectLoad = reject
    })
    const entry: LoadEntry = {
      promise,
      listeners: onProgress ? new Set([onProgress]) : undefined,
      finish(successful, error) {
        entry.finish = undefined
        entry.listeners?.clear()
        entry.listeners = undefined
        if (successful) {
          resolveLoad()
        }
        else {
          cache.delete(name)
          rejectLoad(error)
        }
      },
    }
    cache.set(name, entry)
    let task: ReturnType<NonNullable<MiniGameSubpackageHost['loadSubpackage']>>
    try {
      const load = host.loadSubpackage
      if (!entry.finish) {
        return promise
      }
      if (!load) {
        entry.finish(false, new Error('Mini-game host does not provide loadSubpackage'))
        return promise
      }
      task = Reflect.apply(load, host, [{
        name,
        success: () => entry.finish?.(true),
        fail: error => entry.finish?.(false, error),
        complete: result => entry.finish?.(false, result ?? new Error(`Subpackage completed without a load result: ${name}`)),
      }])
    }
    catch (error) {
      entry.finish?.(false, error)
      return promise
    }
    try {
      if (entry.finish && task) {
        const subscribe = task.onProgressUpdate
        if (entry.finish !== undefined && subscribe) {
          Reflect.apply(subscribe, task, [progress => forwardProgress(entry.listeners, progress)])
        }
      }
    }
    catch (error) {
      // eslint-disable-next-line no-console -- 无法订阅进度不影响宿主继续下载。
      console.error('Could not subscribe to mini-game subpackage progress', error)
    }
    return promise
  }

  return {
    loadSubpackage,
    removeProgressListener(name: string, listener: ProgressListener) {
      const listeners = entries?.get(name)?.listeners
      if (listeners?.has(listener)) {
        // 回调可能在派发中取消其他监听者并加入新监听者；派发结束后再改动原集合。
        void Promise.resolve().then(() => listeners.delete(listener))
      }
    },
    dispose() {
      stopped = true
      if (entries) {
        for (const [name, entry] of entries) {
          entry.finish?.(false, new Error(`Game stopped before loading subpackage: ${name}`))
        }
        entries.clear()
      }
    },
  }
}
