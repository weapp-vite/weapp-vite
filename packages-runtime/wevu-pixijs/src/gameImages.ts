import type { Image2D } from './2d'
import type { MiniGameAssetSource, ReadDownloadedGameAsset } from './gameAssetSource'
import type { MiniGameDownloadSignal } from './gameDownloads'
import { watchGameAbort } from './gameAbort'
import { collectGameAssetCandidates, failedGameAssetCandidates, isGameAssetCandidateList, remoteGameAssetUrl } from './gameAssetSource'
import { createGamePromiseObservers } from './gamePromiseObservers'
import { sourceImageHeight, sourceImageWidth } from './imageSize'

export interface ImageCacheOptions {
  /** 已解码图片的缓存项数；省略不限，0 只合并在途请求。 */
  maxCachedImages?: number
  /** 已解码图片按源像素估算的缓存字节数；省略不限，0 只合并在途请求。 */
  maxCachedImageBytes?: number
}

export function checkImageCacheLimits(maxCachedImages?: number, maxCachedImageBytes?: number) {
  if (maxCachedImages !== undefined && (!Number.isSafeInteger(maxCachedImages) || maxCachedImages < 0)) {
    throw new RangeError('maxCachedImages must be a non-negative safe integer')
  }
  if (maxCachedImageBytes !== undefined && (!Number.isSafeInteger(maxCachedImageBytes) || maxCachedImageBytes < 0)) {
    throw new RangeError('maxCachedImageBytes must be a non-negative safe integer')
  }
}

function estimateImageBytes(image: Image2D): number {
  try {
    const width = sourceImageWidth(image)
    const height = sourceImageHeight(image)
    if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0) {
      const bytes = width * height * 4
      if (Number.isSafeInteger(bytes)) {
        return bytes
      }
    }
  }
  catch {
    // 获取不到原生尺寸时仍交付已解码图片，但不将未知大小计入有限预算。
  }
  return Infinity
}

export interface MiniGameImage extends Image2D {
  src: string
  onload?: (() => void) | null
  onerror?: ((error: unknown) => void) | null
}

type CanvasImage = MiniGameImage | HTMLImageElement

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
  image: CanvasImage,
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
  image.onload = () => {
    // 先认领原生终止事件；读取尺寸期间的重复通知不得改变解码结果。
    const loaded = notify
    notify = undefined
    loaded?.(true)
  }
  if (notify !== undefined) {
    image.onerror = (error: unknown) => {
      const failed = notify
      notify = undefined
      failed?.(false, error)
    }
  }
  if (notify !== undefined) {
    image.src = src
  }
}

export function createGameImages(
  createImage: (src: string) => CanvasImage,
  loadDecodedImage?: MiniGameImageLoader,
  { readDownloadedAsset, loadRemoteImage, imageSources, maxCachedImages, maxCachedImageBytes, owner = 'game', deliveryError }: ImageCacheOptions & {
    imageSources?: Readonly<Record<string, string>>
    readDownloadedAsset?: ReadDownloadedGameAsset
    loadRemoteImage?: MiniGameImageLoader
    owner?: 'game' | 'scene'
    deliveryError?: () => Error | undefined
  } = {},
) {
  checkImageCacheLimits(maxCachedImages, maxCachedImageBytes)
  const limit = maxCachedImages ?? Infinity
  const byteLimit = maxCachedImageBytes ?? Infinity
  const retainsDecoded = limit !== 0 && byteLimit !== 0
  const trackBytes = retainsDecoded && byteLimit < Infinity
  const stoppedMessage = `Cannot load image after the ${owner === 'scene' ? 'scene is released' : 'game stops'}`
  // 在途请求不进入淘汰队列；不限容量时不维护访问顺序。
  const recent = retainsDecoded && (limit < Infinity || trackBytes)
    ? new Map<LoadingImage, { cache: ImageCache, src: string, bytes: number }>()
    : undefined
  let retainedBytes = 0
  let images: ImageCache | undefined
  let remoteImages: ImageCache | undefined
  let cacheGeneration = 0
  let observe: ReturnType<typeof createGamePromiseObservers> | undefined
  let stopped = false

  function removeRetained(cache: ImageCache, src: string, entry: LoadingImage) {
    cache.delete(src)
    if (recent) {
      const location = recent.get(entry)
      if (location) {
        retainedBytes -= location.bytes
        recent.delete(entry)
      }
    }
  }

  function loadImagePath(src: string, remote = false): Promise<Readonly<Image2D>> {
    if (stopped) {
      return Promise.reject(new Error(`${stoppedMessage}: ${src}`))
    }
    if (src.length === 0) {
      return Promise.reject(new TypeError(`${owner === 'scene' ? 'Scene' : 'Game'} image source must not be empty`))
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
      // 解码对象的尺寸读取可能触发宿主回调；入缓存前重新检查生命周期和告警代际。
      const bytes = trackBytes && !stopped && entry.cancel && generation === cacheGeneration ? estimateImageBytes(image) : 0
      if (!stopped && finish()) {
        if (!retainsDecoded || generation !== cacheGeneration || bytes > byteLimit) {
          cache.delete(src)
        }
        else if (recent) {
          while (recent.size >= limit || retainedBytes > byteLimit - bytes) {
            const [oldest, location] = recent.entries().next().value!
            removeRetained(location.cache, location.src, oldest)
          }
          recent.set(entry, { cache, src, bytes })
          retainedBytes += bytes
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
    entry.cancel = () => fail(new Error(`${owner === 'scene' ? 'Scene released' : 'Game stopped'} before loading image: ${src}`), true)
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
        const source = !remote && imageSources && Object.prototype.hasOwnProperty.call(imageSources, path) ? imageSources[path] : path
        startNativeImage(image, source, (loaded, error) => {
          if (loaded) {
            succeed(image)
          }
          else {
            const failure = new Error(`Failed to load ${owner} image: ${src}`)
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

  async function loadFirstImage(sources: readonly MiniGameAssetSource[], readPath: ReadImagePath, isAbandoned?: () => boolean): Promise<Readonly<Image2D>> {
    const candidates = collectGameAssetCandidates(sources, 'image', owner)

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
    throw failedGameAssetCandidates('image', candidates, failures, owner)
  }

  function loadImageSource(source: MiniGameAssetSource | readonly MiniGameAssetSource[], readPath: ReadImagePath = loadImagePath, isAbandoned?: () => boolean): Promise<Readonly<Image2D>> {
    if (typeof source === 'string') {
      return readPath(source)
    }
    if (isGameAssetCandidateList(source)) {
      return loadFirstImage(source, readPath, isAbandoned)
    }
    if (owner === 'scene') {
      return Promise.reject(new TypeError('Scene image source must be a string or a list of strings'))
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
      const loading = loadImageSource(source)
      if (!deliveryError) {
        return loading
      }
      return loading.then((image) => {
        const error = deliveryError()
        if (error) {
          throw error
        }
        return image
      })
    }
    if (stopped) {
      return Promise.reject(new Error(stoppedMessage))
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
        const request = loadImagePath(src, remote)
        return new Promise((resolvePath, rejectPath) => {
          const detach = (observe ??= createGamePromiseObservers()).subscribe(request, resolvePath, rejectPath)
          // 图片工厂可以同步触发取消。仍观察底层失败，但不保留已取消的等待。
          if (!waiter) {
            detach()
            rejectPath(canceledReason)
            return
          }
          cancelPathWait = (reason) => {
            detach()
            rejectPath(reason)
          }
        })
      }
      const canceledMessage = `${owner === 'scene' ? 'Scene' : 'Mini-game'} image loading canceled`
      try {
        stopWatching = watchGameAbort(signal, (reason) => {
          canceledReason = reason
          cancelPathWait?.(reason)
          takeWaiter()?.reject(reason)
        }, canceledMessage)
        if (waiter) {
          void loadImageSource(source, readWhileWaiting, () => !waiter).then(
            (image) => {
              const current = takeWaiter()
              if (current) {
                // 与取消监听共用最后一次交付，不为场景增加额外的等待窗口。
                const error = deliveryError?.()
                if (error) {
                  current.reject(error)
                }
                else {
                  current.resolve(image)
                }
              }
            },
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
    if (!cache || !entry || entry.cancel) {
      return 0
    }
    removeRetained(cache, path, entry)
    return 1
  }

  function clearImageCache(source?: MiniGameAssetSource | readonly MiniGameAssetSource[]): number {
    if (source === undefined) {
      recent?.clear()
      retainedBytes = 0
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
    retainedBytes = 0
    cancelImages(images)
    cancelImages(remoteImages)
  }

  return { assets: { loadImage, clearImageCache } satisfies MiniGameAssets, releaseImageCacheOnWarning, dispose }
}
