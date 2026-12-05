import type { Image2D } from './2d'

export interface MiniGameImage extends Image2D {
  src: string
  onload?: (() => void) | null
  onerror?: ((error: unknown) => void) | null
}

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

export function createGameImages(createImage: (src: string) => MiniGameImage) {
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

    let image: MiniGameImage
    try {
      image = createImage(src)
    }
    catch (error) {
      return Promise.reject(error)
    }
    const cache = (images ??= new Map())

    let resolveImage!: (image: MiniGameImage) => void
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
      image.onload = null
      image.onerror = null
      return true
    }

    function fail(error: unknown) {
      if (finish()) {
        cache.delete(src)
        rejectImage(error)
      }
    }
    entry.cancel = () => fail(new Error(`Game stopped before loading image: ${src}`))
    cache.set(src, entry)

    image.onload = () => {
      if (finish()) {
        resolveImage(image)
      }
    }
    image.onerror = () => fail(new Error(`Failed to load game image: ${src}`))
    try {
      image.src = src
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
