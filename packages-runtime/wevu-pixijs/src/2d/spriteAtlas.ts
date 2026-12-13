import type { AssetScope } from '../assetScope'
import type { MiniGameAssetReadOptions } from '../gameAssetFiles'
import type { MiniGameAssetSource } from '../gameAssetSource'
import type { MiniGameDownloadSignal } from '../gameDownloads'
import type { Image2D } from './index'
import type { SpriteAnimationFrame2D } from './spriteAnimation'
import type { SpriteFrame2D } from './spriteFrame'
import { assetScopeSignal } from '../assetScope'
import { watchGameAbort } from '../gameAbort'
import { collectGameAssetCandidates, failedGameAssetCandidates, isGameAssetCandidateList, remoteGameAssetUrl } from '../gameAssetSource'
import { createGamePromiseObservers } from '../gamePromiseObservers'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'
import { isSpriteAnchor, isSpriteResolution } from './spriteFrame'

/** 共享同一张原图的命名裁剪区及动画；源矩形始终使用源图像素。 */
export interface SpriteAtlas2D {
  readonly image: Image2D
  readonly frame: (name: string) => SpriteFrame2D
  readonly animation: (name: string) => readonly SpriteAnimationFrame2D[]
}

/** 可使用小游戏上下文、预加载器或自定义资源系统，不依赖 DOM 或微信全局对象。 */
export interface SpriteAtlasLoaders<Source extends MiniGameAssetSource = string> {
  loadJson: (path: Source, options?: MiniGameAssetReadOptions) => unknown
  loadImage: (path: Source, options?: MiniGameAssetReadOptions) => Image2D | PromiseLike<Image2D>
}

export interface SpriteAtlasOptions {
  /** 覆盖 meta.scale；必须是有限正数，且不能让逻辑尺寸溢出。 */
  resolution?: number
}

export interface SpriteAtlasLoadOptions extends SpriteAtlasOptions, MiniGameAssetReadOptions {
  /** 包内图集原样使用图片路径；远程图集按 JSON URL 解析。也可传入已解码图片或加载 Promise。 */
  image?: string | Image2D | PromiseLike<Image2D>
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

function readAtlasFrame(
  entry: Record<string, unknown>,
  name: string,
  imageWidth: number,
  imageHeight: number,
  resolution: number,
): SpriteFrame2D {
  const { rotated, trimmed, sourceSize, spriteSourceSize } = entry
  if (rotated !== undefined && typeof rotated !== 'boolean') {
    throw new TypeError(`Invalid rotated flag in sprite atlas: ${name}`)
  }
  const { x, y, w, h } = readAtlasObject(entry.frame, `rectangle (${name})`)
  if (!isIntegerAtLeast(x, 0) || !isIntegerAtLeast(y, 0) || !isIntegerAtLeast(w, 1) || !isIntegerAtLeast(h, 1)) {
    throw new RangeError(`Sprite atlas frame has invalid bounds: ${name}`)
  }
  if (trimmed !== undefined && typeof trimmed !== 'boolean') {
    throw new TypeError(`Invalid trimmed flag in sprite atlas: ${name}`)
  }
  if (trimmed === true && sourceSize === undefined) {
    throw new TypeError(`Trimmed sprite atlas frame needs its original size: ${name}`)
  }

  let originalWidth = w
  let originalHeight = h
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
    const { x, y, w: trimWidth, h: trimHeight } = readAtlasObject(spriteSourceSize, `source offset (${name})`)
    // 冗余的裁边宽高可用任一方向，但两项不能混写。
    const sizeMatches = ((trimWidth === undefined || trimWidth === w) && (trimHeight === undefined || trimHeight === h))
      || (rotated && (trimWidth === undefined || trimWidth === h) && (trimHeight === undefined || trimHeight === w))
    if (!isIntegerAtLeast(x, 0) || !isIntegerAtLeast(y, 0) || !sizeMatches) {
      throw new TypeError(`Invalid trim rectangle in sprite atlas: ${name}`)
    }
    offsetX = x
    offsetY = y
  }
  const availableWidth = imageWidth - x
  const availableHeight = imageHeight - y
  const cropWidth = originalWidth - offsetX
  const cropHeight = originalHeight - offsetY
  // PixiJS 默认以转正宽高记录 frame；仅当它越界且另一种解释合法时使用打包宽高。
  const packed = rotated && trimmed !== false && sourceSize !== undefined && w !== h
    && (h > availableWidth || w > availableHeight || w > cropWidth || h > cropHeight)
    && w <= availableWidth && h <= availableHeight && h <= cropWidth && w <= cropHeight
  const width = rotated && !packed ? h : w
  const height = rotated && !packed ? w : h
  if (width > availableWidth || height > availableHeight) {
    throw new RangeError(`Sprite atlas frame is outside the image or has invalid bounds: ${name}`)
  }
  const uprightWidth = rotated ? height : width
  const uprightHeight = rotated ? width : height
  const hasTrim = offsetX !== 0 || offsetY !== 0 || originalWidth !== uprightWidth || originalHeight !== uprightHeight
  if ((trimmed === false && hasTrim) || uprightWidth > cropWidth || uprightHeight > cropHeight) {
    throw new RangeError(`Sprite atlas trim does not fit its original frame: ${name}`)
  }
  const anchor = isSpriteAnchor(entry.anchor) ? Object.freeze({ x: entry.anchor.x, y: entry.anchor.y }) : undefined
  return Object.freeze({
    x,
    y,
    width,
    height,
    ...(rotated && { rotated }),
    ...(hasTrim && { trim: Object.freeze({ offsetX, offsetY, originalWidth, originalHeight }) }),
    ...(resolution !== 1 && { resolution }),
    ...(anchor && { anchor }),
  })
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
  const imageWidth = sourceImageWidth(image)
  const imageHeight = sourceImageHeight(image)
  if (!isIntegerAtLeast(imageWidth, 1) || !isIntegerAtLeast(imageHeight, 1)) {
    throw new RangeError('Sprite atlas requires a decoded image')
  }
  const resolution = atlasResolution(meta, options?.resolution)
  const frames = new Map<string, SpriteAnimationFrame2D & { frame: SpriteFrame2D }>()

  function addFrame(name: string, entry: Record<string, unknown>) {
    const frame = readAtlasFrame(entry, name, imageWidth, imageHeight, resolution)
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

type AtlasLoaderPath<Source extends MiniGameAssetSource> = Source extends string ? string : Exclude<MiniGameAssetSource, string>
type AtlasLoaders<Source extends MiniGameAssetSource> = SpriteAtlasLoaders<NoInfer<AtlasLoaderPath<Source>>>

function atlasLoaderPath<Source extends MiniGameAssetSource>(source: Source, image?: string): AtlasLoaderPath<Source> {
  if (typeof source === 'string') {
    return (image ?? source) as AtlasLoaderPath<Source>
  }
  if (image === undefined) {
    return { url: remoteGameAssetUrl(source) } as AtlasLoaderPath<Source>
  }
  const reference = { url: image.startsWith('//') ? `https:${image}` : image }
  remoteGameAssetUrl(reference)
  return reference as AtlasLoaderPath<Source>
}

let observeAtlas: ReturnType<typeof createGamePromiseObservers> | undefined

function createAtlasWait(signal: MiniGameDownloadSignal | undefined, scopeSignal: MiniGameDownloadSignal | undefined) {
  const pending = new Set<(error: unknown) => void>()
  let canceled: { reason: unknown } | undefined
  function cancel(reason: unknown) {
    if (!canceled) {
      canceled = { reason }
      pending.forEach(fail => fail(reason))
    }
  }
  const detachSignal = signal && watchGameAbort(signal, cancel, 'Sprite atlas loading canceled')
  const detachScope = scopeSignal && !canceled
    ? watchGameAbort(scopeSignal, cancel, 'Sprite atlas scope released')
    : undefined
  return {
    options: signal && { signal },
    check() {
      if (canceled) {
        throw canceled.reason
      }
    },
    wait<T>(value: T | PromiseLike<T>): Promise<Awaited<T>> {
      return new Promise((resolve, reject) => {
        let detach: () => void
        function fail(error: unknown) {
          if (pending.delete(fail)) {
            detach()
            reject(error)
          }
        }
        detach = (observeAtlas ??= createGamePromiseObservers()).subscribe(Promise.resolve(value), (result) => {
          if (pending.delete(fail)) {
            resolve(result)
          }
        }, fail)
        pending.add(fail)
        // 加载器（或其 thenable）可以在返回前同步触发取消。
        if (canceled) {
          fail(canceled.reason)
        }
      })
    },
    close() {
      detachSignal?.()
      detachScope?.()
      // 并行任务中一项失败后，解除另一项的等待，但不影响底层资源。
      if (pending.size) {
        const error = new Error('Sprite atlas loading ended')
        pending.forEach(fail => fail(error))
      }
    },
  }
}

type AtlasWait = ReturnType<typeof createAtlasWait>

async function loadOneAtlas<Source extends MiniGameAssetSource>(
  source: Source,
  loaders: Pick<AtlasLoaders<Source>, 'loadJson'> & Partial<AtlasLoaders<Source>>,
  options: SpriteAtlasOptions | undefined,
  image: SpriteAtlasLoadOptions['image'],
  waiting?: AtlasWait,
): Promise<SpriteAtlas2D> {
  function readMetadata(manifest: AtlasLoaderPath<Source>) {
    waiting?.check()
    return waiting ? waiting.wait(loaders.loadJson(manifest, waiting.options)) : loaders.loadJson(manifest)
  }
  function create(bitmap: Image2D, data: unknown) {
    waiting?.check()
    return createSpriteAtlas(bitmap, data, options)
  }
  if (image !== undefined && typeof image !== 'string') {
    // JSON 读取即使同步抛错，也要订阅图片加载可能发生的拒绝。
    const loadMetadata = async () => {
      waiting?.check()
      return readMetadata(atlasLoaderPath(source))
    }
    const [data, bitmap] = await Promise.all([loadMetadata(), waiting ? waiting.wait(image) : image])
    return create(bitmap, data)
  }
  waiting?.check()
  const { loadImage } = loaders
  if (!loadImage) {
    throw new TypeError('Sprite atlas needs an image loader or an already loaded image')
  }
  const readBitmap = (path: AtlasLoaderPath<Source>) => {
    waiting?.check()
    return waiting ? waiting.wait(loadImage.call(loaders, path, waiting.options)) : loadImage.call(loaders, path)
  }
  const manifest = atlasLoaderPath(source)
  const path = typeof manifest === 'string' ? manifest : manifest.url
  if (typeof image === 'string') {
    // 将同步异常也交给 Promise.all，另一项加载出现错误时不会泄露未处理的拒绝。
    const imagePath = atlasLoaderPath(source, typeof manifest === 'string' ? image : resolveAtlasImage(path, image))
    const loadMetadata = async () => readMetadata(manifest)
    const loadBitmap = async () => readBitmap(imagePath)
    const [data, bitmap] = await Promise.all([loadMetadata(), loadBitmap()])
    return create(bitmap, data)
  }
  const data = await readMetadata(manifest)
  waiting?.check()
  const bitmap = await readBitmap(atlasLoaderPath(source, resolveAtlasImage(path, atlasImageReference(data))))
  return create(bitmap, data)
}

/** 读取图集及图片，并复用 createSpriteAtlas 的帧校验；不创建全局资源缓存。 */
export function loadSpriteAtlas<Source extends MiniGameAssetSource>(source: Source, loaders: Pick<AtlasLoaders<Source>, 'loadJson'>, options: SpriteAtlasLoadOptions & { image: Image2D | PromiseLike<Image2D> }): Promise<SpriteAtlas2D>
export function loadSpriteAtlas<Source extends MiniGameAssetSource>(source: Source, loaders: AtlasLoaders<Source>, options?: SpriteAtlasLoadOptions): Promise<SpriteAtlas2D>
export function loadSpriteAtlas<Source extends MiniGameAssetSource>(source: readonly Source[], loaders: AtlasLoaders<Source>, options?: SpriteAtlasLoadOptions & { image?: never }): Promise<SpriteAtlas2D>
export async function loadSpriteAtlas<Source extends MiniGameAssetSource>(source: Source | readonly Source[], loaders: Pick<AtlasLoaders<Source>, 'loadJson'> & Partial<AtlasLoaders<Source>>, options?: SpriteAtlasLoadOptions): Promise<SpriteAtlas2D> {
  const signal = options?.signal
  const scopeSignal = (loaders as AssetScope)[assetScopeSignal]
  const waiting = (signal || scopeSignal) && createAtlasWait(signal, scopeSignal)
  try {
    const image = options?.image
    if (!isGameAssetCandidateList(source)) {
      const atlas = await loadOneAtlas(source, loaders, options, image, waiting)
      waiting?.check()
      return atlas
    }
    waiting?.check()
    if (image !== undefined) {
      throw new TypeError('Sprite atlas candidates must each declare meta.image; use a single source to override the image')
    }
    const candidates = collectGameAssetCandidates(source, 'sprite atlas')
    const resolution = options?.resolution
    const candidateOptions = resolution === undefined ? undefined : { resolution: atlasResolution(undefined, resolution) }
    // 去重与快照只复制来源，不改变加载器接受的路径类别。
    const candidateLoaders = loaders as AtlasLoaders<MiniGameAssetSource>
    let failures: unknown[] | undefined
    for (const candidate of candidates) {
      try {
        const atlas = await loadOneAtlas(candidate, candidateLoaders, candidateOptions, undefined, waiting)
        waiting?.check()
        return atlas
      }
      catch (error) {
        waiting?.check()
        const errors = failures ??= []
        errors.push(error)
      }
    }
    throw failedGameAssetCandidates('sprite atlas', candidates, failures)
  }
  catch (error) {
    waiting?.check()
    throw error
  }
  finally {
    waiting?.close()
    // 自定义信号解绑时也可能同步替换场景，须在清理后检查最终交付。
    if (scopeSignal?.aborted) {
      waiting?.check()
    }
  }
}
