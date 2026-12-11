import type { Image2D } from './2d'
import type { MiniGameAssetSource, ReadDownloadedGameAsset } from './gameAssetSource'
import type { MiniGameDownloadSignal } from './gameDownloads'
import { watchGameAbort } from './gameAbort'
import { collectGameAssetCandidates, failedGameAssetCandidates, isGameAssetCandidateList, remoteGameAssetUrl } from './gameAssetSource'

export interface MiniGameImage extends Image2D {
  src: string
  onload?: (() => void) | null
  onerror?: ((error: unknown) => void) | null
}

/** 用自己的资源系统提供目标画布可直接绘制的已解码图片。 */
export type MiniGameImageLoader = (src: string) => Image2D | PromiseLike<Image2D>

/** 可选取消信号只影响当前调用，不会销毁或取消其他调用共用的图片。 */
export interface MiniGameImageLoadOptions {
  readonly signal?: MiniGameDownloadSignal
}

export interface MiniGameAssets {
  /** 加载可直接绘制的图片。多个本地或 HTTPS 候选按顺序尝试，返回第一张成功的图片。 */
  loadImage: (source: MiniGameAssetSource | readonly MiniGameAssetSource[], options?: MiniGameImageLoadOptions) => Promise<Readonly<Image2D>>
  /** 移除已解码的缓存项，可传入加载时的候选列表；不取消加载或销毁图片。 */
  clearImageCache: (source?: MiniGameAssetSource | readonly MiniGameAssetSource[]) => number
}

interface LoadingImage {
  promise: Promise<Readonly<Image2D>>
  cancel?: () => void
}

type ImageCache = Map<string, LoadingImage>

type ReadImagePath = (src: string, remote?: boolean) => Promise<Readonly<Image2D>>
interface ImageWaiter {
  resolve: (image: Readonly<Image2D>) => void
  reject: (error: unknown) => void
}

function clearLoadedImages(cache: ImageCache | undefined): number {
  let cleared = 0
  if (cache) {
    for (const [path, entry] of cache) {
      if (!entry.cancel) {
        cache.delete(path)
        cleared++
      }
    }
  }
  return cleared
}

function cancelImages(cache: ImageCache | undefined) {
  if (cache) {
    for (const entry of cache.values()) {
      entry.cancel?.()
    }
    cache.clear()
  }
}

function startNativeImage(
  image: MiniGameImage,
  src: string,
  complete: (loaded: boolean, error?: unknown) => void,
  setDetach: (detach: () => void) => void,
): void {
  let notify: typeof complete | undefined = complete
  setDetach(() => {
    notify = undefined
    // 宿主可能不接受 null。先断开游戏回调，再分别尝试解绑两个原生回调。
    try {
      image.onload = null
    }
    catch {}
    try {
      image.onerror = null
    }
    catch {}
  })
  image.onload = () => notify?.(true)
  if (notify !== undefined) {
    image.onerror = error => notify?.(false, error)
  }
  if (notify !== undefined) {
    image.src = src
  }
}

export function createGameImages(
  createImage: (src: string) => MiniGameImage,
  loadDecodedImage?: MiniGameImageLoader,
  { readDownloadedAsset, loadRemoteImage, maxCachedImages }: {
    readDownloadedAsset?: ReadDownloadedGameAsset
    loadRemoteImage?: MiniGameImageLoader
    maxCachedImages?: number
  } = {},
) {
  if (maxCachedImages !== undefined && (!Number.isSafeInteger(maxCachedImages) || maxCachedImages < 0)) {
    throw new RangeError('maxCachedImages must be a non-negative safe integer')
  }
  const limit = maxCachedImages ?? Infinity
  // 在途请求不进入淘汰队列；不限容量时不维护访问顺序。
  const recent = limit > 0 && limit < Infinity ? new Map<LoadingImage, { cache: ImageCache, src: string }>() : undefined
  let images: ImageCache | undefined
  let remoteImages: ImageCache | undefined
  let cacheGeneration = 0
  let imageObservers: WeakMap<Promise<Readonly<Image2D>>, Set<ImageWaiter>> | undefined
  let stopped = false

  function loadImagePath(src: string, remote = false): Promise<Readonly<Image2D>> {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load image after the game stops: ${src}`))
    }
    if (src.length === 0) {
      return Promise.reject(new TypeError('Game image source must not be empty'))
    }
    const cache = remote ? (remoteImages ??= new Map()) : (images ??= new Map())
    const cached = cache.get(src)
    if (cached) {
      const location = recent?.get(cached)
      if (recent && location) {
        recent.delete(cached)
        recent.set(cached, location)
      }
      return cached.promise
    }

    let detach: (() => void) | undefined
    let resolveImage!: (image: Image2D) => void
    let rejectImage!: (error: unknown) => void
    const promise = new Promise<Readonly<Image2D>>((resolve, reject) => {
      resolveImage = resolve
      rejectImage = reject
    })
    const entry: LoadingImage = { promise }
    const generation = cacheGeneration

    function finish() {
      if (!entry.cancel) {
        return false
      }
      entry.cancel = undefined
      return true
    }

    function succeed(image: Image2D) {
      if (!stopped && finish()) {
        if (limit === 0 || generation !== cacheGeneration) {
          cache.delete(src)
        }
        else if (recent) {
          recent.set(entry, { cache, src })
          if (recent.size > limit) {
            const [oldest, location] = recent.entries().next().value!
            location.cache.delete(location.src)
            recent.delete(oldest)
          }
        }
        resolveImage(image)
        detach?.()
      }
    }

    function fail(error: unknown, fromStop = false) {
      if ((!stopped || fromStop) && finish()) {
        cache.delete(src)
        rejectImage(error)
        detach?.()
      }
    }
    entry.cancel = () => fail(new Error(`Game stopped before loading image: ${src}`), true)
    cache.set(src, entry)

    function startLocal(path: string) {
      if (entry.cancel === undefined) {
        return
      }
      if (loadDecodedImage) {
        void Promise.resolve(loadDecodedImage(path)).then(succeed, fail)
        return
      }
      const image = createImage(path)
      if (entry.cancel !== undefined) {
        startNativeImage(image, path, (loaded, error) => {
          if (loaded) {
            succeed(image)
          }
          else {
            const failure = new Error(`Failed to load game image: ${src}`)
            fail(error === undefined ? failure : Object.assign(failure, { cause: error }))
          }
        }, (dispose) => {
          detach = dispose
        })
      }
    }

    try {
      if (!remote) {
        startLocal(src)
      }
      else if (loadRemoteImage) {
        void Promise.resolve(loadRemoteImage(src)).then(succeed, fail)
      }
      else if (readDownloadedAsset) {
        void readDownloadedAsset(src, startLocal).catch(fail)
      }
      else {
        fail(new Error('Mini-game host does not provide a remote image loader'))
      }
    }
    catch (error) {
      fail(error)
    }
    return promise
  }

  function imageWaitersFor(request: Promise<Readonly<Image2D>>): Set<ImageWaiter> {
    const observers = imageObservers ??= new WeakMap()
    const existing = observers.get(request)
    if (existing) {
      return existing
    }
    const waiters = new Set<ImageWaiter>()
    observers.set(request, waiters)
    // 同一底层解码只保留一组可移除订阅，不为每次等待在共享 Promise 上挂一条链。
    void request.then((image) => {
      observers.delete(request)
      waiters.forEach(waiter => waiter.resolve(image))
      waiters.clear()
    }, (error) => {
      observers.delete(request)
      waiters.forEach(waiter => waiter.reject(error))
      waiters.clear()
    })
    return waiters
  }

  async function loadFirstImage(sources: readonly MiniGameAssetSource[], readPath: ReadImagePath, isAbandoned?: () => boolean): Promise<Readonly<Image2D>> {
    const candidates = collectGameAssetCandidates(sources, 'image')

    let failures: unknown[] | undefined
    for (const source of candidates) {
      try {
        return await (typeof source === 'string' ? readPath(source) : readPath(source.url, true))
      }
      catch (error) {
        if (stopped || isAbandoned?.()) {
          throw error
        }
        (failures ??= []).push(error)
      }
    }
    throw failedGameAssetCandidates('image', candidates, failures)
  }

  function loadImageSource(source: MiniGameAssetSource | readonly MiniGameAssetSource[], readPath: ReadImagePath = loadImagePath, isAbandoned?: () => boolean): Promise<Readonly<Image2D>> {
    if (typeof source === 'string') {
      return readPath(source)
    }
    if (isGameAssetCandidateList(source)) {
      return loadFirstImage(source, readPath, isAbandoned)
    }
    try {
      return readPath(remoteGameAssetUrl(source), true)
    }
    catch (error) {
      return Promise.reject(error)
    }
  }

  const loadImage: MiniGameAssets['loadImage'] = (source, options) => {
    const signal = options?.signal
    if (!signal) {
      return loadImageSource(source)
    }
    if (stopped) {
      return Promise.reject(new Error('Cannot load image after the game stops'))
    }
    return new Promise((resolve, reject) => {
      let waiter: ImageWaiter | undefined = { resolve, reject }
      let stopWatching: (() => void) | undefined
      let cancelPathWait: ((reason: unknown) => void) | undefined
      let canceledReason: unknown
      function takeWaiter() {
        const current = waiter
        waiter = undefined
        stopWatching?.()
        stopWatching = undefined
        cancelPathWait = undefined
        return current
      }
      const readWhileWaiting: ReadImagePath = (src, remote) => {
        if (!waiter) {
          return Promise.reject(canceledReason)
        }
        const waiters = imageWaitersFor(loadImagePath(src, remote))
        // 图片工厂可以同步触发取消。仍观察底层失败，但不登记已取消的等待。
        if (!waiter) {
          return Promise.reject(canceledReason)
        }
        return new Promise((resolvePath, rejectPath) => {
          const pathWaiter: ImageWaiter = { resolve: resolvePath, reject: rejectPath }
          waiters.add(pathWaiter)
          cancelPathWait = (reason) => {
            if (waiters.delete(pathWaiter)) {
              rejectPath(reason)
            }
          }
        })
      }
      const canceledMessage = 'Mini-game image loading canceled'
      try {
        stopWatching = watchGameAbort(signal, (reason) => {
          canceledReason = reason
          cancelPathWait?.(reason)
          takeWaiter()?.reject(reason)
        }, canceledMessage)
        if (waiter) {
          void loadImageSource(source, readWhileWaiting, () => !waiter).then(
            image => takeWaiter()?.resolve(image),
            error => takeWaiter()?.reject(error),
          )
        }
      }
      catch (error) {
        takeWaiter()?.reject(error)
      }
    })
  }

  function clearLoadedImage(source: MiniGameAssetSource): number {
    const local = typeof source === 'string'
    const cache = local ? images : remoteImages
    const path = local ? source : source.url
    const entry = cache?.get(path)
    if (!entry || entry.cancel || !cache?.delete(path)) {
      return 0
    }
    recent?.delete(entry)
    return 1
  }

  function clearImageCache(source?: MiniGameAssetSource | readonly MiniGameAssetSource[]): number {
    if (source === undefined) {
      recent?.clear()
      return clearLoadedImages(images) + clearLoadedImages(remoteImages)
    }
    if (!isGameAssetCandidateList(source)) {
      return clearLoadedImage(source)
    }
    let cleared = 0
    for (const candidate of source) {
      cleared += clearLoadedImage(candidate)
    }
    return cleared
  }

  function releaseImageCacheOnWarning() {
    // 未完成的请求仍可共享和交付，但不能在告警后重新把旧图片留在缓存。
    cacheGeneration++
    clearImageCache()
  }

  function dispose() {
    stopped = true
    recent?.clear()
    cancelImages(images)
    cancelImages(remoteImages)
  }

  return { assets: { loadImage, clearImageCache } satisfies MiniGameAssets, releaseImageCacheOnWarning, dispose }
}
