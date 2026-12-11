import type { MiniGameDownloadSignal } from './gameDownloads'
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
  /** 取消本次等待和进度，不中止其他调用共享的原生分包。 */
  signal?: MiniGameDownloadSignal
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

type LoadWaiter = (successful: boolean, error?: unknown) => void

interface LoadEntry {
  promise?: Promise<void>
  finishShared?: LoadWaiter
  waiters?: Set<LoadWaiter>
  listeners?: Set<ProgressListener>
  finish?: LoadWaiter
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

function detachAbort(signal: MiniGameDownloadSignal, listener: () => void) {
  try {
    signal.removeEventListener('abort', listener)
  }
  catch (error) {
    // eslint-disable-next-line no-console -- 解绑异常不改变分包的结果。
    console.error('Could not detach mini-game subpackage abort listener', error)
  }
}

export function createGameSubpackages(host: MiniGameSubpackageHost) {
  let entries: Map<string, LoadEntry> | undefined
  let stopped = false
  function createEntry(name: string): LoadEntry {
    const cache = entries ??= new Map()
    const entry: LoadEntry = {
      finish(successful, error) {
        entry.finish = undefined
        entry.listeners?.clear()
        entry.listeners = undefined
        const finishShared = entry.finishShared
        entry.finishShared = undefined
        const waiters = entry.waiters
        entry.waiters = undefined
        if (!successful) {
          cache.delete(name)
        }
        finishShared?.(successful, error)
        waiters?.forEach(waiter => waiter(successful, error))
      },
    }
    cache.set(name, entry)
    return entry
  }

  function startNativeLoad(name: string, entry: LoadEntry) {
    let task: ReturnType<NonNullable<MiniGameSubpackageHost['loadSubpackage']>>
    try {
      const load = host.loadSubpackage
      if (!entry.finish) {
        return
      }
      if (!load) {
        entry.finish(false, new Error('Mini-game host does not provide loadSubpackage'))
        return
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
      return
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
  }

  function waitWithSignal(name: string, signal: MiniGameDownloadSignal, onProgress?: ProgressListener): Promise<void> {
    return new Promise((resolve, reject) => {
      let entry: LoadEntry | undefined
      let abortListener: (() => void) | undefined
      let settled = false
      const notify: ProgressListener | undefined = onProgress && (progress => settled ? undefined : onProgress(progress))
      const finish: LoadWaiter = (successful, error) => {
        if (settled) {
          return
        }
        settled = true
        entry?.waiters?.delete(finish)
        const listeners = entry?.listeners
        if (notify && listeners) {
          // 进度回调可取消别的订阅者并添加新订阅者。派发结束前只屏蔽回调，不改变遍历边界。
          void Promise.resolve().then(() => listeners.delete(notify))
        }
        if (abortListener) {
          detachAbort(signal, abortListener)
        }
        if (successful) {
          resolve()
        }
        else {
          reject(error)
        }
      }
      const onAbort = () => {
        if (!settled) {
          try {
            const reason = signal.reason
            finish(false, reason === undefined ? new Error(`Mini-game subpackage loading canceled: ${name}`) : reason)
          }
          catch (error) {
            finish(false, error)
          }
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
          if (settled) {
            detachAbort(signal, onAbort)
          }
          else {
            abortListener = onAbort
          }
        }
        if (!settled && signal.aborted) {
          onAbort()
        }
        if (settled) {
          return
        }
        if (stopped) {
          finish(false, new Error(`Cannot load a subpackage after the game stops: ${name}`))
          return
        }
        const existing = entries?.get(name)
        entry = existing ?? createEntry(name)
        if (!entry.finish) {
          finish(true)
          return
        }
        if (notify) {
          (entry.listeners ??= new Set()).add(notify)
        }
        const waiters = entry.waiters ??= new Set()
        waiters.add(finish)
        if (!existing) {
          startNativeLoad(name, entry)
        }
      }
      catch (error) {
        finish(false, error)
      }
    })
  }

  const loadSubpackage: LoadMiniGameSubpackage = (name, { onProgress, signal } = {}) => {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load a subpackage after the game stops: ${name}`))
    }
    if (!name) {
      return Promise.reject(new TypeError('Mini-game subpackage name or root must not be empty'))
    }
    if (signal) {
      return waitWithSignal(name, signal, onProgress)
    }
    const existing = entries?.get(name)
    const entry = existing ?? createEntry(name)
    if (!entry.finish) {
      return entry.promise ??= Promise.resolve()
    }
    if (onProgress) {
      (entry.listeners ??= new Set()).add(onProgress)
    }
    const promise = entry.promise ??= new Promise<void>((resolve, reject) => {
      entry.finishShared = (successful, error) => successful ? resolve() : reject(error)
    })
    if (!existing) {
      startNativeLoad(name, entry)
    }
    return promise
  }

  return {
    loadSubpackage,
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
