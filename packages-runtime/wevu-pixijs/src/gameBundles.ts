import type { LoadMiniGameSubpackage, MiniGameSubpackageOptions } from './gameSubpackages'

export interface MiniGameBundleOptions {
  /** 素材所在的宿主分包。跨小游戏平台时使用声明的分包名；省略则不加载分包。 */
  subpackage?: string
  /** 只报告宿主提供的分包下载进度，素材是否就绪以 Promise 为准。 */
  onPackageProgress?: MiniGameSubpackageOptions['onProgress']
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

export function createGameBundles(loadSubpackage: LoadMiniGameSubpackage, isStopped: () => boolean) {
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
            const onProgress = options?.onPackageProgress
            if (isStopped()) {
              return
            }
            await loadSubpackage(subpackage, onProgress ? { onProgress } : undefined)
          }
          if (isStopped()) {
            return
          }
          const keys = Reflect.ownKeys(loaders) as (keyof T)[]
          const entries = await Promise.all(keys.map(async (key) => {
            if (isStopped()) {
              return
            }
            const read = loaders[key]
            if (isStopped() || read === undefined) {
              return
            }
            const value = await Reflect.apply(read, loaders, [])
            if (key === 'then' && typeof value === 'function') {
              throw new TypeError('An asset bundle cannot return a callable then property')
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
