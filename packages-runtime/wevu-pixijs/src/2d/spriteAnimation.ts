import type { Image2D, Sprite2D, SpriteFrame2D } from './index'

export interface SpriteAnimationFrame2D {
  /** 省略时使用精灵创建动画时的原图。 */
  readonly image?: Image2D
  readonly frame?: SpriteFrame2D
  /** 该帧停留的秒数；省略时使用 fps。 */
  readonly duration?: number
}

export interface SpriteAnimationOptions2D {
  readonly fps?: number
  /** 默认使用素材或调用方提供的帧时长；设为 false 时所有帧只按 fps 播放。 */
  readonly useFrameDurations?: boolean
  readonly loop?: boolean
  readonly onComplete?: () => void
  /** 请求宿主安排下一帧；按需渲染时可传小游戏的 invalidate。动画仍由 update 推进。 */
  readonly invalidate?: () => void
}

export interface SpriteAnimation2D {
  readonly playing: boolean
  readonly currentFrame: number
  /** 恢复播放；指定帧号时从该帧开头开始。 */
  play: (frame?: number) => void
  /** 暂停但不丢失当前进度。 */
  pause: () => void
  /** 跳到指定帧的开头，不改变播放状态。 */
  seek: (frame: number) => void
  /** 用现有时钟推进动画，返回显示帧是否变化。 */
  update: (seconds: number) => boolean
}

/** 将等大的整像素网格切为从左到右、从上到下的帧，不复制图像。 */
export function sliceSpriteSheet(image: Image2D, columns: number, rows = 1): SpriteAnimationFrame2D[] {
  const width = image.width / columns
  const height = image.height / rows
  if (!Number.isSafeInteger(columns) || columns <= 0 || !Number.isSafeInteger(rows) || rows <= 0
    || !Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
    throw new RangeError('Sprite sheet must divide into a grid of whole pixels')
  }
  return Array.from({ length: columns * rows }, (_, index) => ({
    frame: { x: index % columns * width, y: Math.floor(index / columns) * height, width, height },
  }))
}

/** 逐帧切换精灵的原图或裁剪区，不创建计时器或修改位置。 */
export function createSpriteAnimation(sprite: Sprite2D, frames: readonly SpriteAnimationFrame2D[], {
  fps = 12,
  useFrameDurations = true,
  loop = true,
  onComplete,
  invalidate,
}: SpriteAnimationOptions2D = {}): SpriteAnimation2D {
  if (!frames.length || !Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('Sprite animation needs frames and a positive finite fps')
  }
  const ends = new Float64Array(frames.length)
  let total = 0
  const defaultDuration = 1000 / fps
  for (let index = 0; index < frames.length; index++) {
    const duration = useFrameDurations ? frames[index]!.duration : undefined
    const end = total + (duration === undefined ? defaultDuration : duration * 1000)
    if (!Number.isFinite(end) || end <= total) {
      throw new RangeError('Sprite frame duration must be positive and finite')
    }
    ends[index] = total = end
  }
  const originalImage = sprite.image
  let elapsed = 0
  let current = -1
  let playing = false
  let requesting = false
  const requestFrame = invalidate && (() => {
    if (requesting) {
      return
    }
    requesting = true
    try {
      invalidate()
    }
    finally {
      requesting = false
    }
  })

  function show(index: number) {
    if (current === index) {
      return false
    }
    const frame = frames[index]!
    sprite.image = frame.image ?? originalImage
    sprite.frame = frame.frame
    current = index
    return true
  }

  function seekFrame(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
      throw new RangeError('Sprite frame index out of range')
    }
    elapsed = index === 0 ? 0 : ends[index - 1]!
    return show(index)
  }

  function showElapsedFrame() {
    if (elapsed >= (current === 0 ? 0 : ends[current - 1]!) && elapsed < ends[current]!) {
      return
    }
    let low = 0
    let high = ends.length - 1
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (elapsed < ends[middle]!) {
        high = middle
      }
      else {
        low = middle + 1
      }
    }
    show(low)
  }

  function update(seconds: number) {
    const delta = seconds * 1000
    if (!playing || delta < 0 || !Number.isFinite(delta)) {
      return false
    }
    const previous = current
    if (delta > 0) {
      if (!loop && delta >= total - elapsed) {
        elapsed = total
        playing = false
        show(frames.length - 1)
        onComplete?.()
        return current !== previous
      }
      const step = loop ? delta % total : delta
      elapsed = step >= total - elapsed ? step - (total - elapsed) : elapsed + step
      showElapsedFrame()
    }
    // 首帧、回到前台时即使 delta 为 0，仍需续上下一帧。
    requestFrame?.()
    return current !== previous
  }

  show(0)
  return {
    get currentFrame() { return current },
    get playing() { return playing },
    play(frame) {
      const needsFrame = !playing || frame !== undefined
      if (frame !== undefined || elapsed === total) {
        seekFrame(frame ?? 0)
      }
      playing = true
      if (needsFrame) {
        requestFrame?.()
      }
    },
    pause() {
      playing = false
    },
    seek(frame) {
      if (seekFrame(frame)) {
        requestFrame?.()
      }
    },
    update,
  }
}
