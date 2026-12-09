import type { Image2D } from './2d'
import type { MiniGameAssetSource, ReadDownloadedGameAsset } from './gameAssetSource'
import { isHttpsAssetUrl } from './gameAssetSource'

export interface MiniGameImage extends Image2D {
  src: string
  onload?: (() => void) | null
  onerror?: ((error: unknown) => void) | null
}

/** 用自己的资源系统提供目标画布可直接绘制的已解码图片。 */
export type MiniGameImageLoader = (src: string) => Image2D | PromiseLike<Image2D>

export interface MiniGameAssets {
  /** 加载可直接绘制的图片。多个本地或 HTTPS 候选按顺序尝试，返回第一张成功的图片。 */
  loadImage: (source: MiniGameAssetSource | readonly MiniGameAssetSource[]) => Promise<Readonly<Image2D>>
  /** 移除已加载的图片，使用与加载相同的来源；不取消加载或销毁图片。 */
  clearImageCache: (source?: MiniGameAssetSource) => number
}

interface LoadingImage {
  promise: Promise<Readonly<Image2D>>
  cancel?: () => void
}

type ImageCache = Map<string, LoadingImage>

function remoteImageUrl(source: Readonly<{ url: string }>): string {
  const url = source?.url
  if (typeof url !== 'string' || !isHttpsAssetUrl(url)) {
    throw new TypeError('Remote game assets require an absolute HTTPS URL')
  }
  return url
}

function isImageCandidateList(source: MiniGameAssetSource | readonly MiniGameAssetSource[]): source is readonly MiniGameAssetSource[] {
  return Array.isArray(source)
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
  { readDownloadedAsset, loadRemoteImage }: {
    readDownloadedAsset?: ReadDownloadedGameAsset
    loadRemoteImage?: MiniGameImageLoader
  } = {},
) {
  let images: ImageCache | undefined
  let remoteImages: ImageCache | undefined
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

    function finish() {
      if (!entry.cancel) {
        return false
      }
      entry.cancel = undefined
      return true
    }

    function succeed(image: Image2D) {
      if (!stopped && finish()) {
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

  async function loadFirstImage(sources: readonly MiniGameAssetSource[]): Promise<Readonly<Image2D>> {
    if (sources.length === 0) {
      throw new TypeError('Game image candidates must not be empty')
    }
    const candidates = new Set<MiniGameAssetSource>()
    let remoteUrls: Set<string> | undefined
    for (const source of sources) {
      if (typeof source === 'string') {
        if (source.length === 0) {
          throw new TypeError('Game image candidates must be non-empty strings or HTTPS sources')
        }
        candidates.add(source)
      }
      else {
        const url = remoteImageUrl(source)
        const urls = remoteUrls ??= new Set()
        if (!urls.has(url)) {
          urls.add(url)
          candidates.add({ url })
        }
      }
    }

    let failures: unknown[] | undefined
    for (const source of candidates) {
      try {
        return await (typeof source === 'string' ? loadImagePath(source) : loadImagePath(source.url, true))
      }
      catch (error) {
        if (stopped) {
          throw error
        }
        (failures ??= []).push(error)
      }
    }
    const paths = Array.from(candidates, source => typeof source === 'string' ? source : source.url)
    throw Object.assign(new Error(`Failed to load all game image candidates: ${paths.join(', ')}`), { cause: failures })
  }

  function loadImage(source: MiniGameAssetSource | readonly MiniGameAssetSource[]): Promise<Readonly<Image2D>> {
    if (typeof source === 'string') {
      return loadImagePath(source)
    }
    if (isImageCandidateList(source)) {
      return loadFirstImage(source)
    }
    try {
      return loadImagePath(remoteImageUrl(source), true)
    }
    catch (error) {
      return Promise.reject(error)
    }
  }

  function clearImageCache(source?: MiniGameAssetSource): number {
    if (source === undefined) {
      return clearLoadedImages(images) + clearLoadedImages(remoteImages)
    }
    const local = typeof source === 'string'
    const cache = local ? images : remoteImages
    const path = local ? source : source.url
    const entry = cache?.get(path)
    return entry && !entry.cancel && cache?.delete(path) ? 1 : 0
  }

  function dispose() {
    stopped = true
    cancelImages(images)
    cancelImages(remoteImages)
  }

  return { assets: { loadImage, clearImageCache } satisfies MiniGameAssets, dispose }
}
