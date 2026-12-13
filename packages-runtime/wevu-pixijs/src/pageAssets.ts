import type { Image2D } from './2d'
import type { CanvasTarget } from './canvas'
import type { MiniGameAssets, MiniGameImage, MiniGameImageLoader, MiniGameImageLoadOptions } from './gameImages'
import { createGameImages } from './gameImages'

/** 单个画布场景的图片资源和重绘入口。替换场景或卸载页面后失效。 */
export interface GraphicsSceneAssets {
  /** 异步回调使用画布前可检查场景是否仍有效；隐藏页面不使场景失效。 */
  readonly active: boolean
  /** 路径交给画布宿主；多个候选依次尝试。同场景同路径共享解码及缓存。 */
  loadImage: (source: string | readonly string[], options?: MiniGameImageLoadOptions) => Promise<Readonly<Image2D>>
  /** 仅移除已解码的缓存；不会取消在途请求或销毁已交付的图片。 */
  clearImageCache: (source?: string | readonly string[]) => number
  /** 仅在本场景仍有效时请求页面重绘。 */
  invalidate: () => void
}

interface SceneAssetScope {
  assets: GraphicsSceneAssets
  dispose: () => void
}

type CanvasWithImages = CanvasTarget & {
  createImage?: () => MiniGameImage
  ownerDocument?: Document
}

function createCanvasImage(canvas: CanvasWithImages) {
  if (typeof canvas.createImage === 'function') {
    return canvas.createImage()
  }
  const document = canvas.ownerDocument
  if (document) {
    // 同源 iframe 或 App WebView 中的图片路径应以画布所属文档为准。
    const image = document.createElement('img')
    image.crossOrigin = 'anonymous'
    return image
  }
  throw new Error('This scene Canvas does not provide createImage; supply a scene image loader')
}

export function createSceneAssetScope(
  canvas: CanvasTarget,
  isCurrent: () => boolean,
  invalidate: () => void,
  loadDecodedImage?: MiniGameImageLoader,
): SceneAssetScope {
  let images: { assets: MiniGameAssets, dispose: () => void } | undefined
  const inactive = 'Cannot load image after the scene is released'
  return {
    assets: {
      get active() { return isCurrent() },
      loadImage(source, options) {
        if (!isCurrent()) {
          return Promise.reject(new Error(inactive))
        }
        images ??= createGameImages(() => {
          const image = createCanvasImage(canvas)
          if (!isCurrent()) {
            throw new Error(inactive)
          }
          return image
        }, loadDecodedImage, {
          owner: 'scene',
          // 渲染器和图片解绑可能延后到 setup 或绘制结束，但此时不能再交付旧场景的图片。
          deliveryError: () => isCurrent() ? undefined : new Error('Scene released before delivering image'),
        })
        return images.assets.loadImage(source, options)
      },
      clearImageCache: source => isCurrent() ? images?.assets.clearImageCache(source) ?? 0 : 0,
      invalidate() {
        if (isCurrent()) {
          invalidate()
        }
      },
    },
    dispose() {
      images?.dispose()
      images = undefined
    },
  }
}
