import type { Image2D } from './index'
import type { SpriteAnimationFrame2D } from './spriteAnimation'
import type { SpriteFrame2D, SpriteFrameTrim2D } from './spriteFrame'
import { fitsSpriteTrim } from './spriteFrame'

/** 共享同一张原图的命名裁剪区和序列；尺寸使用源图像素。 */
export interface SpriteAtlas2D {
  readonly image: Image2D
  readonly frame: (name: string) => SpriteFrame2D
  readonly animation: (name: string) => readonly SpriteAnimationFrame2D[]
}

function readAtlasObject(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Expected a sprite atlas ${label} object`)
  }
  return value as Record<string, unknown>
}

function isPixel(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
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
export function createSpriteAtlas(image: Image2D, data: unknown): SpriteAtlas2D {
  const metadata = readAtlasObject(data, 'metadata')
  const namedFrames = readAtlasObject(metadata.frames, 'frames')
  const { width: imageWidth, height: imageHeight } = image
  if (!isPixel(imageWidth, 1) || !isPixel(imageHeight, 1)) {
    throw new RangeError('Sprite atlas requires a decoded image')
  }
  const frames = new Map<string, { image: Image2D, frame: SpriteFrame2D }>()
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
    const frame = Object.freeze({ x, y, width, height, ...(rotated && { rotated }), ...(trim && { trim }) })
    frames.set(name, Object.freeze({ image, frame }))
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
