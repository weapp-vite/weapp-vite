import type { Image2D } from './2d'

export interface MiniGameImage extends Image2D {
  src: string
  onload?: (() => void) | null
  onerror?: ((error: unknown) => void) | null
}

/** 用自己的资源系统提供目标画布可直接绘制的已解码图片。 */
export type MiniGameImageLoader = (src: string) => Image2D | PromiseLike<Image2D>

export interface MiniGameAssets {
  /** 加载游戏包内图片或宿主支持的 URL；返回的图像可直接交给精灵。 */
  loadImage: (src: string) => Promise<Readonly<Image2D>>
  /** 从缓存移除已加载的图片；不传路径时清除所有已加载项。返回移除数量，不取消加载或销毁图片。 */
  clearImageCache: (src?: string) => number
}

interface LoadingImage {
  promise: Promise<Readonly<Image2D>>
  cancel?: () => void
}

function startNativeImage(
  image: MiniGameImage,
  src: string,
  complete: (loaded: boolean) => void,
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
    image.onerror = () => notify?.(false)
  }
  if (notify !== undefined) {
    image.src = src
  }
}

export function createGameImages(createImage: (src: string) => MiniGameImage, loadDecodedImage?: MiniGameImageLoader) {
  let images: Map<string, LoadingImage> | undefined
  let stopped = false

  function loadImage(src: string): Promise<Readonly<Image2D>> {
    if (stopped) {
      return Promise.reject(new Error(`Cannot load image after the game stops: ${src}`))
    }
    if (src.length === 0) {
      return Promise.reject(new TypeError('Game image source must not be empty'))
    }
    const cached = images?.get(src)
    if (cached) {
      return cached.promise
    }

    const cache = images ??= new Map()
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

    try {
      if (loadDecodedImage) {
        void Promise.resolve(loadDecodedImage(src)).then(succeed, fail)
      }
      else {
        const image = createImage(src)
        if (entry.cancel !== undefined) {
          startNativeImage(image, src, (loaded) => {
            if (loaded) {
              succeed(image)
            }
            else {
              fail(new Error(`Failed to load game image: ${src}`))
            }
          }, (dispose) => {
            detach = dispose
          })
        }
      }
    }
    catch (error) {
      fail(error)
    }
    return promise
  }

  function clearImageCache(src?: string): number {
    if (!images) {
      return 0
    }
    if (src !== undefined) {
      const entry = images.get(src)
      return entry && !entry.cancel && images.delete(src) ? 1 : 0
    }
    let cleared = 0
    for (const [path, entry] of images) {
      if (!entry.cancel) {
        images.delete(path)
        cleared++
      }
    }
    return cleared
  }

  function dispose() {
    stopped = true
    if (images) {
      for (const entry of images.values()) {
        entry.cancel?.()
      }
      images.clear()
    }
  }

  return { assets: { loadImage, clearImageCache } satisfies MiniGameAssets, dispose }
}
