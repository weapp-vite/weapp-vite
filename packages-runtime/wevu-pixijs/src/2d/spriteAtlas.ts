import type { Image2D, SpriteFrame2D } from './index'
import type { SpriteAnimationFrame2D } from './spriteAnimation'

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

function unsupportedLayout(name: string): never {
  throw new TypeError(`Sprite atlas frame must be unrotated and untrimmed: ${name}`)
}

function validateUntrimmed(entry: Record<string, unknown>, name: string, width: number, height: number) {
  if ((entry.rotated !== undefined && entry.rotated !== false) || (entry.trimmed !== undefined && entry.trimmed !== false)) {
    unsupportedLayout(name)
  }
  if (entry.sourceSize !== undefined) {
    const { w, h } = readAtlasObject(entry.sourceSize, `source size (${name})`)
    if (w !== width || h !== height) {
      unsupportedLayout(name)
    }
  }
  if (entry.spriteSourceSize !== undefined) {
    const { x, y, w, h } = readAtlasObject(entry.spriteSourceSize, `source offset (${name})`)
    if (x !== 0 || y !== 0 || (w !== undefined && w !== width) || (h !== undefined && h !== height)) {
      unsupportedLayout(name)
    }
  }
}

/** 读取 PixiJS/TexturePacker 的对象格式图集；不旋转、补边、复制原图或访问宿主。 */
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
    const bounds = readAtlasObject(entry.frame, `rectangle (${name})`)
    const { x, y, w: width, h: height } = bounds
    if (!isPixel(x, 0) || !isPixel(y, 0) || !isPixel(width, 1) || !isPixel(height, 1)
      || width > imageWidth - x || height > imageHeight - y) {
      throw new RangeError(`Sprite atlas frame is outside the image or has invalid bounds: ${name}`)
    }
    validateUntrimmed(entry, name, width, height)
    const frame = Object.freeze({ x, y, width, height })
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
