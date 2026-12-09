import type { MiniGameDownloadSignal } from './gameDownloads'
import type { createGameSubpackages, MiniGameSubpackageOptions } from './gameSubpackages'
import { notifyGameProgress } from './gameProgress'

export interface MiniGameBundleOptions {
  /** 原生小游戏先加载此分包；H5／App WebView 直接按各加载器指定的 URL 读取。 */
  subpackage?: string
  /** 只报告宿主提供的分包下载进度，素材是否就绪以 Promise 为准。 */
  onPackageProgress?: MiniGameSubpackageOptions['onProgress']
  /** 每完成一项素材报告一次项数，不含分包；仅成功且未停止的加载项会推进进度。 */
  onProgress?: (progress: Readonly<{ loaded: number, total: number }>) => void
  /** 取消本次组合等待和进度，不取消其他调用共用的素材或原生分包。 */
  signal?: MiniGameDownloadSignal
}

type BundleLoaders<T> = { [K in keyof T]: () => T[K] }
type BundleAssets<T> = { -readonly [K in keyof T]: Awaited<T[K]> }

/** 按键加载一组素材；可先等待分包，在分包就绪后并行执行自定义加载器。 */
export type LoadMiniGameBundle = <T extends object>(
  loaders: BundleLoaders<T> & (T extends readonly unknown[] ? never : unknown),
  options?: MiniGameBundleOptions,
) => Promise<BundleAssets<T>>

function isLoaderRecord(loaders: object): boolean {
  const prototype: object | null = Object.getPrototypeOf(loaders)
  if (prototype === null || prototype === Object.prototype) {
    return true
  }
  const constructor: unknown = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value
  return typeof constructor === 'function'
    && Object.getOwnPropertyDescriptor(constructor, 'prototype')?.value === prototype
    && Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object)
}

let webBundleHosts: WeakSet<object> | undefined

/** Web 的素材已部署在 URL 上，无需原生分包执行门槛。 */
export function withWebBundleAssets<T extends object>(host: T): T {
  (webBundleHosts ??= new WeakSet()).add(host)
  return host
}

function bundleAbortReason(signal: MiniGameDownloadSignal): unknown {
  const reason = signal.reason
  return reason === undefined ? new Error('Mini-game asset bundle canceled') : reason
}

function removeAbortListener(signal: MiniGameDownloadSignal, listener: () => void) {
  try {
    signal.removeEventListener('abort', listener)
  }
  catch (error) {
    // eslint-disable-next-line no-console -- 监听解绑失败不覆盖已结算的加载结果。
    console.error('Could not detach mini-game bundle abort listener', error)
  }
}

export function createGameBundles(
  host: object,
  { loadSubpackage, removeProgressListener }: Pick<ReturnType<typeof createGameSubpackages>, 'loadSubpackage' | 'removeProgressListener'>,
  isStopped: () => boolean,
) {
  const usesNativeSubpackages = !webBundleHosts?.has(host)
  let pending: Set<() => void> | undefined

  function loadBundle<T extends object>(loaders: BundleLoaders<T>, options?: MiniGameBundleOptions): Promise<BundleAssets<T>> {
    if (isStopped()) {
      return Promise.reject(new Error('Cannot load an asset bundle after the game stops'))
    }
    return new Promise<BundleAssets<T>>((resolve, reject) => {
      const signal = options?.signal
      const alreadyAborted = signal?.aborted
      if (isStopped()) {
        reject(new Error('Cannot load an asset bundle after the game stops'))
        return
      }
      if (signal && alreadyAborted) {
        reject(bundleAbortReason(signal))
        return
      }
      const requests = pending ??= new Set()
      let cancelOnStop: (() => void) | undefined
      let abortListener: (() => void) | undefined
      let detachPackageProgress: (() => void) | undefined
      const isPending = () => !isStopped() && cancelOnStop !== undefined

      function releasePackageProgress() {
        const detach = detachPackageProgress
        detachPackageProgress = undefined
        detach?.()
      }

      function finish() {
        const cancel = cancelOnStop
        if (!cancel) {
          return false
        }
        cancelOnStop = undefined
        requests.delete(cancel)
        releasePackageProgress()
        if (signal && abortListener) {
          const listener = abortListener
          abortListener = undefined
          removeAbortListener(signal, listener)
        }
        return true
      }

      function fail(error: unknown) {
        if (finish()) {
          reject(error)
        }
      }

      function watchAbort(source: MiniGameDownloadSignal) {
        const onAbort = () => {
          if (!isPending()) {
            return
          }
          let reason: unknown
          try {
            reason = bundleAbortReason(source)
          }
          catch (error) {
            reason = error
          }
          fail(reason)
        }
        try {
          source.addEventListener('abort', onAbort)
        }
        finally {
          if (cancelOnStop) {
            abortListener = onAbort
          }
          else {
            // 自定义信号可能在注册函数返回前触发取消。
            removeAbortListener(source, onAbort)
          }
        }
        if (source.aborted) {
          onAbort()
        }
      }

      async function load() {
        try {
          if (!isLoaderRecord(loaders)) {
            throw new TypeError('Asset bundle loaders must be a plain object of own properties')
          }
          if (!isPending()) {
            return
          }
          const subpackage = options?.subpackage
          if (subpackage !== undefined) {
            if (usesNativeSubpackages) {
              const onProgress = options?.onPackageProgress
              if (!isPending()) {
                return
              }
              if (signal && onProgress) {
                const notify: NonNullable<MiniGameSubpackageOptions['onProgress']> = progress => isPending() ? onProgress(progress) : undefined
                detachPackageProgress = () => removeProgressListener(subpackage, notify)
                try {
                  await loadSubpackage(subpackage, { onProgress: notify })
                }
                finally {
                  releasePackageProgress()
                }
              }
              else {
                await loadSubpackage(subpackage, onProgress ? { onProgress } : undefined)
              }
            }
            else if (!subpackage) {
              throw new TypeError('Mini-game subpackage name or root must not be empty')
            }
          }
          if (!isPending()) {
            return
          }
          const onProgress = options?.onProgress
          if (!isPending()) {
            return
          }
          let total = 0
          let loaded = 0
          const keys = Reflect.ownKeys(loaders) as (keyof T)[]
          const entries = await Promise.all(keys.map(async (key) => {
            if (!isPending()) {
              return
            }
            const read = loaders[key]
            if (!isPending() || read === undefined) {
              return
            }
            if (onProgress) {
              total++
            }
            const value = await Reflect.apply(read, loaders, [])
            if (!isPending()) {
              return
            }
            if (key === 'then' && typeof value === 'function') {
              throw new TypeError('An asset bundle cannot return a callable then property')
            }
            if (onProgress) {
              // 每个加载器都经过 await；所有有效加载器已计入 total，分母不会继续增长。
              notifyGameProgress(onProgress, { loaded: ++loaded, total }, 'Mini-game bundle progress listener failed')
            }
            return [key, value] as const
          }))
          if (isPending()) {
            const assets: Record<PropertyKey, unknown> = {}
            for (const entry of entries) {
              if (!entry) {
                continue
              }
              const [key, value] = entry
              if (key === '__proto__') {
                Object.defineProperty(assets, key, { value, enumerable: true, configurable: true, writable: true })
              }
              else {
                assets[key] = value
              }
            }
            if (finish()) {
              resolve(assets as BundleAssets<T>)
            }
          }
        }
        catch (error) {
          fail(error)
        }
      }
      cancelOnStop = () => fail(new Error('Game stopped before loading an asset bundle'))
      requests.add(cancelOnStop)
      try {
        if (signal && isPending()) {
          watchAbort(signal)
        }
        if (isPending()) {
          void load()
        }
      }
      catch (error) {
        fail(error)
      }
    })
  }

  return {
    loadBundle,
    dispose() {
      pending?.forEach(cancel => cancel())
      pending?.clear()
      pending = undefined
    },
  }
}
