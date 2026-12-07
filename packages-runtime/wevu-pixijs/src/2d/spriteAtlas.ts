import type { Image2D } from './index'
import type { SpriteAnimationFrame2D } from './spriteAnimation'
import type { SpriteFrame2D, SpriteFrameTrim2D } from './spriteFrame'
import { fitsSpriteTrim, isSpriteAnchor, isSpriteResolution } from './spriteFrame'

/** 共享同一张原图的命名裁剪区及动画；源矩形始终使用源图像素。 */
export interface SpriteAtlas2D {
  readonly image: Image2D
  readonly frame: (name: string) => SpriteFrame2D
  readonly animation: (name: string) => readonly SpriteAnimationFrame2D[]
}

/** 可使用小游戏上下文、预加载器或自定义资源系统，不依赖 DOM 或微信全局对象。 */
export interface SpriteAtlasLoaders {
  loadJson: (path: string) => unknown
  loadImage: (path: string) => Image2D | PromiseLike<Image2D>
}

export interface SpriteAtlasOptions {
  /** 覆盖 meta.scale；必须是有限正数，且不能让逻辑尺寸溢出。 */
  resolution?: number
}

export interface SpriteAtlasLoadOptions extends SpriteAtlasOptions {
  /** 已知的图片路径原样传给加载器并与 JSON 并行读取；也可直接传入已加载图片。 */
  image?: string | Image2D
}

function readAtlasObject(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Expected a sprite atlas ${label} object`)
  }
  return value as Record<string, unknown>
}

function atlasImageReference(data: unknown): string {
  const { meta } = readAtlasObject(data, 'metadata')
  if (meta !== undefined) {
    const { image } = readAtlasObject(meta, 'meta')
    if (typeof image === 'string' && image.trim()) {
      return image
    }
  }
  throw new TypeError('Sprite atlas needs meta.image or an explicit image option')
}

const uriScheme = /^[a-z][a-z\d+.-]*:/i

function resolveAtlasImage(source: string, image: string): string {
  if (image.startsWith('//') || uriScheme.test(image)) {
    return image
  }
  const end = source.search(/[?#]/)
  const asset = end === -1 ? source : source.slice(0, end)
  const origin = /^(?:[a-z][a-z\d+.-]*:)?\/\/[^/]+/i.exec(asset)?.[0] ?? ''
  const path = asset.slice(origin.length)
  const suffixIndex = image.search(/[?#]/)
  const name = suffixIndex === -1 ? image : image.slice(0, suffixIndex)
  const suffix = suffixIndex === -1 ? '' : image.slice(suffixIndex)
  if (!name) {
    throw new TypeError('Sprite atlas meta.image must include an image path')
  }
  const relative = name.startsWith('/') ? name : path.slice(0, path.lastIndexOf('/') + 1) + name
  const rooted = origin !== '' || relative.startsWith('/')
  if (!/(?:^|\/)\.{1,2}(?:\/|$)/.test(relative)) {
    return origin + (origin && !relative.startsWith('/') ? '/' : '') + relative + suffix
  }
  // 解析代码包路径中的点段，但不要把 URL 中可能有意义的空段折叠掉。
  const segments: string[] = []
  for (const segment of relative.replace(/^\//, '').split('/')) {
    if (segment === '..') {
      const previous = segments[segments.length - 1]
      if (previous !== undefined && previous !== '..') {
        segments.pop()
      }
      else if (!rooted) {
        segments.push(segment)
      }
      else if (!origin) {
        throw new RangeError(`Sprite atlas image path escapes its root: ${image}`)
      }
    }
    else if (segment !== '.') {
      segments.push(segment)
    }
  }
  if (/(?:^|\/)\.{1,2}$/.test(relative)) {
    segments.push('')
  }
  const normalized = segments.join('/')
  if (!origin && (normalized.startsWith('/') || (!rooted && uriScheme.test(normalized)))) {
    throw new TypeError(`Sprite atlas image path changes its root after normalization; pass an explicit image: ${image}`)
  }
  return origin + (rooted ? '/' : '') + normalized + suffix
}

function isPixel(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
}

function atlasResolution(meta: unknown, override: number | undefined): number {
  if (override !== undefined) {
    if (!isSpriteResolution(override)) {
      throw new RangeError('Sprite atlas resolution must produce finite sizes from source pixels')
    }
    return override
  }
  const scale = meta && typeof meta === 'object' && 'scale' in meta ? meta.scale : undefined
  const resolution = typeof scale === 'string' ? Number(scale) : scale
  return isSpriteResolution(resolution) ? resolution : 1
}

function readTrim(entry: Record<string, unknown>, name: string, width: number, height: number): SpriteFrameTrim2D | undefined {
  const { trimmed, sourceSize, spriteSourceSize } = entry
  if (trimmed !== undefined && typeof trimmed !== 'boolean') {
    throw new TypeError(`Invalid trimmed flag in sprite atlas: ${name}`)
  }
  if (trimmed === true && sourceSize === undefined) {
    throw new TypeError(`Trimmed sprite atlas frame needs its original size: ${name}`)
  }

  let originalWidth = width
  let originalHeight = height
  let offsetX = 0
  let offsetY = 0
  if (sourceSize !== undefined) {
    const { w, h } = readAtlasObject(sourceSize, `source size (${name})`)
    if (!isPixel(w, 1) || !isPixel(h, 1)) {
      throw new TypeError(`Invalid original size in sprite atlas: ${name}`)
    }
    originalWidth = w
    originalHeight = h
  }
  if (spriteSourceSize !== undefined) {
    const { x, y, w, h } = readAtlasObject(spriteSourceSize, `source offset (${name})`)
    if (!isPixel(x, 0) || !isPixel(y, 0) || (w !== undefined && w !== width) || (h !== undefined && h !== height)) {
      throw new TypeError(`Invalid trim rectangle in sprite atlas: ${name}`)
    }
    offsetX = x
    offsetY = y
  }
  if (offsetX === 0 && offsetY === 0 && originalWidth === width && originalHeight === height) {
    return undefined
  }
  const trim = { offsetX, offsetY, originalWidth, originalHeight }
  if (trimmed === false || !fitsSpriteTrim(width, height, trim)) {
    throw new RangeError(`Sprite atlas trim does not fit its original frame: ${name}`)
  }
  return Object.freeze(trim)
}

/** 读取 PixiJS/TexturePacker 对象格式图集，不复制图片或访问宿主。 */
export function createSpriteAtlas(image: Image2D, data: unknown, options?: SpriteAtlasOptions): SpriteAtlas2D {
  const metadata = readAtlasObject(data, 'metadata')
  const namedFrames = readAtlasObject(metadata.frames, 'frames')
  const { width: imageWidth, height: imageHeight } = image
  if (!isPixel(imageWidth, 1) || !isPixel(imageHeight, 1)) {
    throw new RangeError('Sprite atlas requires a decoded image')
  }
  const resolution = atlasResolution(metadata.meta, options?.resolution)
  const frames = new Map<string, SpriteAnimationFrame2D & { frame: SpriteFrame2D }>()
  for (const name of Object.keys(namedFrames)) {
    const entry = readAtlasObject(namedFrames[name], `frame (${name})`)
    const { rotated } = entry
    if (rotated !== undefined && typeof rotated !== 'boolean') {
      throw new TypeError(`Invalid rotated flag in sprite atlas: ${name}`)
    }
    const bounds = readAtlasObject(entry.frame, `rectangle (${name})`)
    const { x, y, w, h } = bounds
    if (!isPixel(x, 0) || !isPixel(y, 0) || !isPixel(w, 1) || !isPixel(h, 1)) {
      throw new RangeError(`Sprite atlas frame has invalid bounds: ${name}`)
    }
    // PixiJS 元数据的 w/h 是转正后的尺寸；源矩形取打包后在图片中的宽高。
    const width = rotated ? h : w
    const height = rotated ? w : h
    if (width > imageWidth - x || height > imageHeight - y) {
      throw new RangeError(`Sprite atlas frame is outside the image or has invalid bounds: ${name}`)
    }
    const trim = readTrim(entry, name, w, h)
    const anchor = isSpriteAnchor(entry.anchor) ? Object.freeze({ x: entry.anchor.x, y: entry.anchor.y }) : undefined
    const frame = Object.freeze({
      x,
      y,
      width,
      height,
      ...(rotated && { rotated }),
      ...(trim && { trim }),
      ...(resolution !== 1 && { resolution }),
      ...(anchor && { anchor }),
    })
    const milliseconds = entry.duration
    // 素材导出的时长使用整数毫秒范围；也允许 62.5 等自定义小数。
    const duration = typeof milliseconds === 'number' && milliseconds >= 1 && milliseconds <= 0x7FFFFFFF
      ? milliseconds / 1000
      : undefined
    frames.set(name, Object.freeze({ image, frame, ...(duration !== undefined && { duration }) }))
  }

  let animations: Map<string, readonly SpriteAnimationFrame2D[]> | undefined
  if (metadata.animations !== undefined) {
    animations = new Map()
    for (const [name, names] of Object.entries(readAtlasObject(metadata.animations, 'animations'))) {
      if (!Array.isArray(names) || !names.length) {
        throw new TypeError(`Sprite atlas animation needs a sequence of frame names: ${name}`)
      }
      const sequence: SpriteAnimationFrame2D[] = []
      for (const key of names) {
        const frame = typeof key === 'string' ? frames.get(key) : undefined
        if (!frame) {
          throw new TypeError(`Invalid frame reference in sprite atlas animation: ${name}`)
        }
        sequence.push(frame)
      }
      animations.set(name, Object.freeze(sequence))
    }
  }

  return Object.freeze<SpriteAtlas2D>({
    image,
    frame(name) {
      const entry = frames.get(name)
      if (!entry) {
        throw new RangeError(`Unknown sprite atlas frame: ${name}`)
      }
      return entry.frame
    },
    animation(name) {
      const sequence = animations?.get(name)
      if (!sequence) {
        throw new RangeError(`Unknown sprite atlas animation: ${name}`)
      }
      return sequence
    },
  })
}

/** 读取图集及图片，并复用 createSpriteAtlas 的帧校验；不创建全局资源缓存。 */
export function loadSpriteAtlas(source: string, loaders: Pick<SpriteAtlasLoaders, 'loadJson'>, options: SpriteAtlasOptions & { image: Image2D }): Promise<SpriteAtlas2D>
export function loadSpriteAtlas(source: string, loaders: SpriteAtlasLoaders, options?: SpriteAtlasLoadOptions): Promise<SpriteAtlas2D>
export async function loadSpriteAtlas(source: string, loaders: Pick<SpriteAtlasLoaders, 'loadJson'> & Partial<SpriteAtlasLoaders>, options?: SpriteAtlasLoadOptions): Promise<SpriteAtlas2D> {
  const image = options?.image
  if (image !== undefined && typeof image !== 'string') {
    return createSpriteAtlas(image, await loaders.loadJson(source), options)
  }
  const { loadImage } = loaders
  if (!loadImage) {
    throw new TypeError('Sprite atlas needs an image loader or an already loaded image')
  }
  if (typeof image === 'string') {
    // 将同步异常也交给 Promise.all，另一项加载出现错误时不会泄露未处理的拒绝。
    const loadMetadata = async () => loaders.loadJson(source)
    const loadBitmap = async () => loadImage.call(loaders, image)
    const [data, bitmap] = await Promise.all([loadMetadata(), loadBitmap()])
    return createSpriteAtlas(bitmap, data, options)
  }
  const data = await loaders.loadJson(source)
  const bitmap = await loadImage.call(loaders, resolveAtlasImage(source, atlasImageReference(data)))
  return createSpriteAtlas(bitmap, data, options)
}
