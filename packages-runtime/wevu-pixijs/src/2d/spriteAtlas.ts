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

function isIntegerAtLeast(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
}

function isArrayIndexName(name: string): boolean {
  const index = Number(name)
  return Number.isInteger(index) && index >= 0 && index < 0xFFFFFFFF && String(index) === name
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

function readTrim(entry: Record<string, unknown>, name: string, width: number, height: number, rotated: boolean): SpriteFrameTrim2D | undefined {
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
    if (!isIntegerAtLeast(w, 1) || !isIntegerAtLeast(h, 1)) {
      throw new TypeError(`Invalid original size in sprite atlas: ${name}`)
    }
    originalWidth = w
    originalHeight = h
  }
  if (spriteSourceSize !== undefined) {
    const { x, y, w, h } = readAtlasObject(spriteSourceSize, `source offset (${name})`)
    // PixiJS 从 frame 取裁剪尺寸；仅校验导出器提供的冗余宽高是否为同一种方向。
    const sizeMatches = ((w === undefined || w === width) && (h === undefined || h === height))
      || (rotated && (w === undefined || w === height) && (h === undefined || h === width))
    if (!isIntegerAtLeast(x, 0) || !isIntegerAtLeast(y, 0) || !sizeMatches) {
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

type AtlasAnimations = Map<string, readonly SpriteAnimationFrame2D[]>

function addTaggedAnimations(
  tags: readonly unknown[],
  frames: ReadonlyMap<string, SpriteAnimationFrame2D>,
  animations: AtlasAnimations | undefined,
): AtlasAnimations | undefined {
  let orderedFrames: SpriteAnimationFrame2D[] | undefined
  for (const tag of tags) {
    if (tag === null || typeof tag !== 'object' || Array.isArray(tag)) {
      continue
    }
    const { name, from, to, direction = 'forward' } = tag as Record<string, unknown>
    if (typeof name !== 'string' || !name.trim() || animations?.has(name)
      || !isIntegerAtLeast(from, 0) || !isIntegerAtLeast(to, from) || to >= frames.size
      || (direction !== 'forward' && direction !== 'reverse' && direction !== 'pingpong' && direction !== 'pingpong_reverse')) {
      continue
    }
    orderedFrames ??= [...frames.values()]
    const reverse = direction === 'reverse' || direction === 'pingpong_reverse'
    const start = reverse ? to : from
    const end = reverse ? from : to
    const step = reverse ? -1 : 1
    const sequence: SpriteAnimationFrame2D[] = []
    for (let index = start; index !== end + step; index += step) {
      sequence.push(orderedFrames[index]!)
    }
    if (direction === 'pingpong' || direction === 'pingpong_reverse') {
      // 折返只加入中间帧；下一轮由播放器接回起点。
      for (let index = end - step; (index - start) * step > 0; index -= step) {
        sequence.push(orderedFrames[index]!)
      }
    }
    animations ??= new Map()
    animations.set(name, Object.freeze(sequence))
  }
  return animations
}

/** 读取对象或 filename 数组格式图集，不复制图片或访问宿主。 */
export function createSpriteAtlas(image: Image2D, data: unknown, options?: SpriteAtlasOptions): SpriteAtlas2D {
  const { frames: rawFrames, meta, animations: namedAnimations } = readAtlasObject(data, 'metadata')
  const { width: imageWidth, height: imageHeight } = image
  if (!isIntegerAtLeast(imageWidth, 1) || !isIntegerAtLeast(imageHeight, 1)) {
    throw new RangeError('Sprite atlas requires a decoded image')
  }
  const resolution = atlasResolution(meta, options?.resolution)
  const frames = new Map<string, SpriteAnimationFrame2D & { frame: SpriteFrame2D }>()

  function addFrame(name: string, entry: Record<string, unknown>) {
    const { rotated } = entry
    if (rotated !== undefined && typeof rotated !== 'boolean') {
      throw new TypeError(`Invalid rotated flag in sprite atlas: ${name}`)
    }
    const bounds = readAtlasObject(entry.frame, `rectangle (${name})`)
    const { x, y, w, h } = bounds
    if (!isIntegerAtLeast(x, 0) || !isIntegerAtLeast(y, 0) || !isIntegerAtLeast(w, 1) || !isIntegerAtLeast(h, 1)) {
      throw new RangeError(`Sprite atlas frame has invalid bounds: ${name}`)
    }
    // PixiJS 元数据的 w/h 是转正后的尺寸；源矩形取打包后在图片中的宽高。
    const width = rotated ? h : w
    const height = rotated ? w : h
    if (width > imageWidth - x || height > imageHeight - y) {
      throw new RangeError(`Sprite atlas frame is outside the image or has invalid bounds: ${name}`)
    }
    const trim = readTrim(entry, name, w, h, rotated === true)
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

  if (Array.isArray(rawFrames)) {
    for (const value of rawFrames as readonly unknown[]) {
      const entry = readAtlasObject(value, 'frame array entry')
      const { filename } = entry
      if (typeof filename !== 'string' || !filename.trim()) {
        throw new TypeError('Sprite atlas array frame needs a filename')
      }
      if (frames.has(filename)) {
        throw new RangeError(`Duplicate sprite atlas filename: ${filename}`)
      }
      addFrame(filename, entry)
    }
  }
  else {
    const namedFrames = readAtlasObject(rawFrames, 'frames')
    for (const name of Object.keys(namedFrames)) {
      addFrame(name, readAtlasObject(namedFrames[name], `frame (${name})`))
    }
  }

  let animations: AtlasAnimations | undefined
  if (namedAnimations !== undefined) {
    animations = new Map()
    for (const [name, names] of Object.entries(readAtlasObject(namedAnimations, 'animations'))) {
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
  const tags = meta && typeof meta === 'object' && 'frameTags' in meta ? meta.frameTags : undefined
  const hasTags = Array.isArray(tags) && tags.length > 0
  // 对象的索引型键会被 JavaScript 提到最前，解析后无法找回导出顺序。
  const ambiguousTagOrder = hasTags && !Array.isArray(rawFrames) && isArrayIndexName(frames.keys().next().value ?? '')
  if (hasTags && !ambiguousTagOrder) {
    animations = addTaggedAnimations(tags, frames, animations)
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
        const hint = ambiguousTagOrder ? '; use JSON Array or explicit animations when a JSON Hash has array-index frame names' : ''
        throw new RangeError(`Unknown sprite atlas animation: ${name}${hint}`)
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
