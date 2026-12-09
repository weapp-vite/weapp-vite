import type { LoadMiniGameSubpackage, MiniGameSubpackageOptions } from './gameSubpackages'
import { notifyGameProgress } from './gameProgress'

export interface MiniGameBundleOptions {
  /** 原生小游戏先加载此分包；H5／App WebView 直接按各加载器指定的 URL 读取。 */
  subpackage?: string
  /** 只报告宿主提供的分包下载进度，素材是否就绪以 Promise 为准。 */
  onPackageProgress?: MiniGameSubpackageOptions['onProgress']
  /** 每完成一项素材报告一次项数，不含分包；仅成功且未停止的加载项会推进进度。 */
  onProgress?: (progress: Readonly<{ loaded: number, total: number }>) => void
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

export function createGameBundles(host: object, loadSubpackage: LoadMiniGameSubpackage, isStopped: () => boolean) {
  const usesNativeSubpackages = !webBundleHosts?.has(host)
  let pending: Set<() => void> | undefined

  function loadBundle<T extends object>(loaders: BundleLoaders<T>, options?: MiniGameBundleOptions): Promise<BundleAssets<T>> {
    if (isStopped()) {
      return Promise.reject(new Error('Cannot load an asset bundle after the game stops'))
    }
    const requests = pending ??= new Set()
    return new Promise<BundleAssets<T>>((resolve, reject) => {
      const cancel = () => reject(new Error('Game stopped before loading an asset bundle'))
      requests.add(cancel)
      async function load() {
        try {
          if (!isLoaderRecord(loaders)) {
            throw new TypeError('Asset bundle loaders must be a plain object of own properties')
          }
          if (isStopped()) {
            return
          }
          const subpackage = options?.subpackage
          if (subpackage !== undefined) {
            if (usesNativeSubpackages) {
              const onProgress = options?.onPackageProgress
              if (isStopped()) {
                return
              }
              await loadSubpackage(subpackage, onProgress ? { onProgress } : undefined)
            }
            else if (!subpackage) {
              throw new TypeError('Mini-game subpackage name or root must not be empty')
            }
          }
          if (isStopped()) {
            return
          }
          const onProgress = options?.onProgress
          if (isStopped()) {
            return
          }
          let total = 0
          let loaded = 0
          const keys = Reflect.ownKeys(loaders) as (keyof T)[]
          const entries = await Promise.all(keys.map(async (key) => {
            if (isStopped()) {
              return
            }
            const read = loaders[key]
            if (isStopped() || read === undefined) {
              return
            }
            if (onProgress) {
              total++
            }
            const value = await Reflect.apply(read, loaders, [])
            if (key === 'then' && typeof value === 'function') {
              throw new TypeError('An asset bundle cannot return a callable then property')
            }
            if (onProgress && requests.has(cancel)) {
              // 每个加载器都经过 await；所有有效加载器已计入 total，分母不会继续增长。
              notifyGameProgress(onProgress, { loaded: ++loaded, total }, 'Mini-game bundle progress listener failed')
            }
            return [key, value] as const
          }))
          if (requests.has(cancel)) {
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
            resolve(assets as BundleAssets<T>)
          }
        }
        catch (error) {
          reject(error)
        }
        finally {
          requests.delete(cancel)
        }
      }
      void load()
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
