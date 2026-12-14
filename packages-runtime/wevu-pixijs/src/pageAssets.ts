import type { Image2D } from './2d'
import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import type { LoadAssetBundle } from './assetBundles'
import type { AssetScope } from './assetScope'
import type { CanvasTarget } from './canvas'
import type { MiniGameAbortController } from './gameAbort'
import type { LoadMiniGameJson, MiniGameAssetReadOptions, MiniGameFileSystemHost, MiniGameReadAssetText } from './gameAssetFiles'
import type { ImageCacheOptions, MiniGameAssets, MiniGameImage, MiniGameImageLoader, MiniGameImageLoadOptions } from './gameImages'
import type { SceneFrameScope } from './timeline'
import { frameOwnerActive } from './animationClock'
import { createAssetBundles } from './assetBundles'
import { assetScopeSignal } from './assetScope'
import { createGameAbortController } from './gameAbort'
import { createGameAssetFiles } from './gameAssetFiles'
import { createGameImages } from './gameImages'

/** 单个画布场景的资源与时钟。替换场景或卸载页面后失效。 */
export interface GraphicsSceneAssets extends SpriteAnimationTicker2D {
  /** 异步回调使用画布前可检查场景是否仍有效；隐藏页面不使场景失效。 */
  readonly active: boolean
  /** 路径交给画布宿主；多个候选依次尝试。同场景同路径共享解码及缓存。 */
  loadImage: (source: string | readonly string[], options?: MiniGameImageLoadOptions) => Promise<Readonly<Image2D>>
  /** 读取并解析 UTF-8 JSON；同场景的并发调用共享读取，不缓存解析结果。 */
  loadJson: LoadMiniGameJson<string>
  /** 并行加载一组素材；场景替换或卸载时结束本次等待。 */
  loadBundle: LoadAssetBundle
  /** 仅移除已解码的缓存；不会取消在途请求或销毁已交付的图片。 */
  clearImageCache: (source?: string | readonly string[]) => number
  /** 绘制前按秒更新；折叠或隐藏时暂停，释放场景时自动取消。 */
  readonly onFrame: SpriteAnimationTicker2D['onFrame']
  /** 场景可绘制时请求页面重绘；不单独创建帧循环。 */
  readonly invalidate: () => void
}

interface SceneAssetScope {
  assets: GraphicsSceneAssets & AssetScope & { readonly [frameOwnerActive]: () => boolean }
  setDrawable: SceneFrameScope['setDrawable']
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

function browserSceneText(canvas: CanvasWithImages): MiniGameReadAssetText | undefined {
  const document = canvas.ownerDocument
  const view = document?.defaultView
  if (document && view && typeof view.fetch === 'function') {
    return async (path) => {
      const response = await view.fetch(new view.URL(path, document.baseURI))
      if (!response.ok) {
        throw new Error(`Could not read scene asset "${path}": HTTP ${response.status}`)
      }
      return response.text()
    }
  }
}

export function createSceneAssetScope(
  canvas: CanvasTarget,
  isCurrent: () => boolean,
  frameScope: SceneFrameScope,
  { loadImage, readAssetText, fileHost, maxCachedImages, maxCachedImageBytes }: ImageCacheOptions & {
    loadImage?: MiniGameImageLoader
    readAssetText?: MiniGameReadAssetText
    fileHost?: MiniGameFileSystemHost
  },
): SceneAssetScope {
  let images: { assets: MiniGameAssets, dispose: () => void } | undefined
  let files: ReturnType<typeof createGameAssetFiles> | undefined
  let bundles: ReturnType<typeof createAssetBundles> | undefined
  let lifetime: MiniGameAbortController | undefined
  const inactive = 'Cannot load image after the scene is released'

  function abortAtlas(controller: MiniGameAbortController) {
    controller.abort(new Error('Scene released before loading sprite atlas'))
  }

  function loadJson(path: string, options?: MiniGameAssetReadOptions): Promise<unknown>
  function loadJson<T>(path: string, decode: (value: unknown) => T, options?: MiniGameAssetReadOptions): Promise<Awaited<T>>
  function loadJson(path: string, decodeOrOptions?: ((value: unknown) => unknown) | MiniGameAssetReadOptions, options?: MiniGameAssetReadOptions) {
    if (!isCurrent()) {
      return Promise.reject(new Error(`Cannot load JSON after the scene is released: ${path}`))
    }
    files ??= createGameAssetFiles(fileHost ?? {}, () => !isCurrent(), undefined, {
      owner: 'scene',
      readAssetText: readAssetText ?? browserSceneText(canvas),
    })
    return typeof decodeOrOptions === 'function'
      ? files.loadJson(path, decodeOrOptions, options)
      : files.loadJson(path, decodeOrOptions)
  }

  return {
    assets: {
      get active() { return isCurrent() },
      [frameOwnerActive]: isCurrent,
      get [assetScopeSignal]() {
        const controller = lifetime ??= createGameAbortController()
        if (!isCurrent() && !controller.signal.aborted) {
          abortAtlas(controller)
        }
        return controller.signal
      },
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
        }, loadImage, {
          owner: 'scene',
          maxCachedImages,
          maxCachedImageBytes,
          // 渲染器和图片解绑可能延后到 setup 或绘制结束，但此时不能再交付旧场景的图片。
          deliveryError: () => isCurrent() ? undefined : new Error('Scene released before delivering image'),
        })
        return images.assets.loadImage(source, options)
      },
      loadJson,
      loadBundle(loaders, options) {
        bundles ??= createAssetBundles(() => !isCurrent(), 'scene')
        return bundles.loadBundle(loaders, options)
      },
      clearImageCache: source => isCurrent() ? images?.assets.clearImageCache(source) ?? 0 : 0,
      onFrame: frameScope.onFrame,
      invalidate: frameScope.invalidate,
    },
    setDrawable: frameScope.setDrawable,
    dispose() {
      frameScope.dispose()
      if (lifetime && !lifetime.signal.aborted) {
        abortAtlas(lifetime)
      }
      bundles?.dispose()
      images?.dispose()
      images = undefined
      files?.dispose()
      files = undefined
    },
  }
}
