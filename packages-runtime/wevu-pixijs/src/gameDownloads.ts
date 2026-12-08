/** 下载进度保留宿主的百分比和字节计数。 */
export interface MiniGameDownloadProgress {
  readonly progress: number
  readonly totalBytesWritten: number
  readonly totalBytesExpectedToWrite: number
}

type ProgressListener = (progress: MiniGameDownloadProgress) => void

/** 兼容 AbortSignal 的最小接口，不依赖小游戏宿主提供 AbortController。 */
export interface MiniGameDownloadSignal {
  readonly aborted: boolean
  readonly reason?: unknown
  addEventListener: (type: 'abort', listener: () => void) => void
  removeEventListener: (type: 'abort', listener: () => void) => void
}

interface DownloadRequestOptions {
  header?: Record<string, string>
  timeout?: number
  filePath?: string
  enableHttp2?: boolean
  enableQuic?: boolean
}

/** 默认返回宿主临时路径；支持指定目标的宿主可使用 filePath。 */
export interface MiniGameDownloadOptions extends DownloadRequestOptions {
  onProgress?: ProgressListener
  signal?: MiniGameDownloadSignal
}

/** 下载素材并返回本地路径，不自动解码、缓存或重试。 */
export type DownloadMiniGameAsset = (url: string, options?: MiniGameDownloadOptions) => Promise<string>

/** 宿主报告已知的非 2xx HTTP 状态时，用该错误拒绝下载。 */
export class MiniGameDownloadHttpError extends Error {
  constructor(public readonly statusCode: number, cause?: unknown) {
    super(`Mini-game asset download returned HTTP ${statusCode}`)
    if (cause !== undefined) {
      Object.defineProperty(this, 'cause', { value: cause, writable: true, configurable: true })
    }
    this.name = 'MiniGameDownloadHttpError'
  }
}

interface DownloadResult {
  readonly statusCode: number
  readonly filePath?: string
  readonly tempFilePath?: string
}

interface DownloadTask {
  abort?: () => void
  onProgressUpdate?: (listener: ProgressListener) => void
  offProgressUpdate?: (listener: ProgressListener) => void
}

/** 自定义宿主可以只提供成功或失败通知；下载任务的进度解绑方法可省略。 */
export interface MiniGameDownloadHost {
  downloadFile?: (options: DownloadRequestOptions & {
    url: string
    success: (result: DownloadResult) => void
    fail: (error: unknown) => void
  }) => DownloadTask | void
}

function subscribeProgress(task: DownloadTask, emit: ProgressListener, watch: (attach: () => void, detach: () => void) => void) {
  const { onProgressUpdate, offProgressUpdate } = task
  if (!onProgressUpdate) {
    return
  }
  // 抖音和百度的任务未声明 offProgressUpdate，结算时断开玩法回调，迟到的事件不再被派发。
  let deliver: ProgressListener | undefined = emit
  const listener: ProgressListener = progress => deliver?.(progress)
  watch(() => onProgressUpdate.call(task, listener), () => {
    deliver = undefined
    offProgressUpdate?.call(task, listener)
  })
}

function tryNativeCleanup(cleanup: () => void): void {
  try {
    cleanup()
  }
  catch (error) {
    // eslint-disable-next-line no-console -- 清理失败不覆盖已结算的下载结果。
    console.error('Could not clean up mini-game download', error)
  }
}

function abortReason(signal: MiniGameDownloadSignal | undefined): unknown {
  const reason = signal?.reason
  return reason === undefined ? new Error('Mini-game asset download canceled') : reason
}

export function createGameDownloads(host: MiniGameDownloadHost, isGameStopped?: () => boolean) {
  let active: Set<() => void> | undefined
  let stopped = false
  const isStopped = () => stopped || isGameStopped?.() === true
  const downloadAsset: DownloadMiniGameAsset = (url, { onProgress, signal, ...options } = {}) => {
    if (isStopped()) {
      return Promise.reject(new Error('Cannot download an asset after the game stops'))
    }
    if (signal?.aborted) {
      return Promise.reject(abortReason(signal))
    }
    if (!url) {
      return Promise.reject(new TypeError('Mini-game asset URL must not be empty'))
    }
    return new Promise((resolve, reject) => {
      const download = host.downloadFile
      if (isStopped()) {
        reject(new Error('Cannot download an asset after the game stops'))
        return
      }
      if (!download) {
        reject(new Error('Mini-game host does not provide downloadFile'))
        return
      }
      let cancelOnStop: (() => void) | undefined
      let canceled = false
      let task: ReturnType<typeof download>
      let cleanup: (() => void)[] | undefined
      const requests = active ??= new Set()

      function abortTask() {
        const native = task
        task = undefined
        if (native) {
          tryNativeCleanup(() => native.abort?.())
        }
      }

      function settle(path: string | undefined, error?: unknown, abort = false) {
        const cancel = cancelOnStop
        if (!cancel || (isStopped() && !abort)) {
          return
        }
        cancelOnStop = undefined
        canceled = abort
        requests.delete(cancel)
        if (path === undefined) {
          reject(error)
        }
        else {
          resolve(path)
        }
        const owned = cleanup
        cleanup = undefined
        owned?.forEach(tryNativeCleanup)
        if (abort) {
          abortTask()
        }
        else {
          task = undefined
        }
      }

      function cancelOnSignal() {
        if (!isStopped()) {
          settle(undefined, abortReason(signal), true)
        }
      }

      const isPending = () => cancelOnStop !== undefined

      function watch(attach: () => void, detach: () => void) {
        if (!isPending()) {
          return
        }
        try {
          attach()
        }
        finally {
          if (isPending()) {
            const owned = cleanup ??= []
            owned.push(detach)
          }
          else {
            tryNativeCleanup(detach)
          }
        }
      }

      cancelOnStop = () => settle(undefined, new Error('Game stopped before finishing the asset download'), true)
      requests.add(cancelOnStop)
      try {
        if (signal) {
          watch(() => signal.addEventListener('abort', cancelOnSignal), () => signal.removeEventListener('abort', cancelOnSignal))
          if (signal.aborted) {
            cancelOnSignal()
          }
        }
        if (cancelOnStop === undefined) {
          return
        }
        task = download.call(host, {
          ...options,
          url,
          success({ statusCode, filePath, tempFilePath }) {
            if (!cancelOnStop || isStopped()) {
              return
            }
            if (!(statusCode >= 200 && statusCode < 300)) {
              settle(undefined, new MiniGameDownloadHttpError(statusCode))
              return
            }
            const path = filePath || tempFilePath
            settle(path || undefined, path ? undefined : new Error('Mini-game asset download returned no local path'))
          },
          fail: error => settle(undefined, error),
        })
      }
      catch (error) {
        settle(undefined, error)
        return
      }
      if (cancelOnStop === undefined) {
        // 自定义宿主可能在返回任务前同步完成，或触发游戏停止。
        if (canceled) {
          abortTask()
        }
        task = undefined
        return
      }
      if (onProgress && task) {
        try {
          subscribeProgress(task, (progress) => {
            if (cancelOnStop && !isStopped()) {
              try {
                onProgress(progress)
              }
              catch (error) {
                // eslint-disable-next-line no-console -- 观察者错误不属于下载失败。
                console.error('Mini-game download progress listener failed', error)
              }
            }
          }, watch)
        }
        catch (error) {
          // eslint-disable-next-line no-console -- 没有进度不影响结果或取消。
          console.error('Could not subscribe to mini-game download progress', error)
        }
      }
    })
  }
  return {
    downloadAsset,
    dispose() {
      stopped = true
      const pending = active
      active = undefined
      pending?.forEach(cancel => cancel())
    },
  }
}
