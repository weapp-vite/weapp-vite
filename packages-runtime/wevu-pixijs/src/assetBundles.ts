import type { MiniGameDownloadSignal } from './gameDownloads'
import { createGameAbortController, watchGameAbort } from './gameAbort'
import { notifyGameCallback } from './gameCallbacks'

export interface AssetBundleOptions {
  /** 每完成一项素材报告一次项数，不含分包；仅成功且未停止的加载项会推进进度。 */
  onProgress?: (progress: Readonly<{ loaded: number, total: number }>) => void
  /** 取消本次组合等待和进度，不取消其他调用共用的素材或原生分包。 */
  signal?: MiniGameDownloadSignal
}

type BundleLoaders<T> = { [K in keyof T]: () => T[K] }
type BundleAssets<T> = { -readonly [K in keyof T]: Awaited<T[K]> }

/** 并行加载有名字的素材，保留每个键对应的结果类型。 */
export type LoadAssetBundle<Options extends AssetBundleOptions = AssetBundleOptions> = <T extends object>(
  loaders: BundleLoaders<T> & (T extends readonly unknown[] ? never : unknown),
  options?: Options,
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

type PrepareBundle = (start: (signal?: MiniGameDownloadSignal) => Promise<void>) => Promise<void> | undefined

/** 页面场景与小游戏共用一套组合、进度和等待取消；分包由小游戏入口准备。 */
export function createAssetBundles<Options extends AssetBundleOptions>(
  isReleased: () => boolean,
  owner: 'game' | 'scene',
  beforeLoad?: (options: Options, prepare: PrepareBundle) => Promise<void> | undefined,
) {
  const inactiveMessage = owner === 'game'
    ? 'Cannot load an asset bundle after the game stops'
    : 'Cannot load an asset bundle after the scene is released'
  const releasedMessage = owner === 'game'
    ? 'Game stopped before loading an asset bundle'
    : 'Scene released before loading an asset bundle'
  const progressError = owner === 'game' ? 'Mini-game bundle progress listener failed' : 'Scene bundle progress listener failed'
  const abortMessage = owner === 'game' ? 'Mini-game asset bundle canceled' : 'Scene asset bundle canceled'
  let pending: Set<() => void> | undefined

  function loadBundle<T extends object>(loaders: BundleLoaders<T>, options?: Options): Promise<BundleAssets<T>> {
    if (isReleased()) {
      return Promise.reject(new Error(inactiveMessage))
    }
    return new Promise<BundleAssets<T>>((resolve, reject) => {
      const signal = options?.signal
      if (isReleased()) {
        reject(new Error(inactiveMessage))
        return
      }
      const requests = pending ??= new Set()
      let cancelOnStop: (() => void) | undefined
      let stopWatching: (() => void) | undefined
      let cancelPreparation: (() => void) | undefined
      let values: Map<keyof T, unknown> | undefined
      const isPending = () => !isReleased() && cancelOnStop !== undefined

      function finish() {
        const cancel = cancelOnStop
        if (!cancel) {
          return false
        }
        cancelOnStop = undefined
        requests.delete(cancel)
        // 仍在运行的自定义加载器可以长期等待，但不能继续持有已结束组合的素材。
        values = undefined
        cancelPreparation?.()
        const detach = stopWatching
        stopWatching = undefined
        detach?.()
        return true
      }

      function fail(error: unknown) {
        if (finish()) {
          reject(error)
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
          if (beforeLoad && options) {
            const preparation = beforeLoad(options, (start) => {
              if (!isPending()) {
                return
              }
              if (!signal) {
                return start()
              }
              // 取消本组从预备任务解绑，但不取消其他组合的共享资源。
              const controller = createGameAbortController()
              cancelPreparation = controller.abort
              return start(controller.signal)
            })
            if (preparation) {
              try {
                await preparation
              }
              finally {
                cancelPreparation = undefined
              }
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
          await Promise.all(keys.map(async (key) => {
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
            const completed = values ??= new Map()
            completed.set(key, value)
            if (onProgress) {
              // 每个加载器都经过 await；所有有效加载器已计入 total，分母不会继续增长。
              notifyGameCallback(onProgress, { loaded: ++loaded, total }, progressError)
            }
          }))
          if (isPending()) {
            const assets: Record<PropertyKey, unknown> = {}
            for (const key of keys) {
              if (!values?.has(key)) {
                continue
              }
              const value = values.get(key)
              if (key === '__proto__') {
                Object.defineProperty(assets, key, { value, enumerable: true, configurable: true, writable: true })
              }
              else {
                assets[key] = value
              }
            }
            if (finish()) {
              // 解绑调用方信号可能同步卸载或替换场景，清理结束后再次核对所有权。
              if (isReleased()) {
                reject(new Error(releasedMessage))
              }
              else {
                resolve(assets as BundleAssets<T>)
              }
            }
          }
        }
        catch (error) {
          fail(error)
        }
      }
      cancelOnStop = () => fail(new Error(releasedMessage))
      requests.add(cancelOnStop)
      try {
        if (signal && isPending()) {
          const detach = watchGameAbort(signal, fail, abortMessage)
          if (isPending()) {
            stopWatching = detach
          }
          else {
            detach?.()
          }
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
