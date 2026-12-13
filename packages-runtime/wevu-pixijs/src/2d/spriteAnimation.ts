import type { Plane3D } from '../3d/types'
import type { Image2D, Sprite2D, SpriteFrame2D } from './index'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'

export interface SpriteAnimationFrame2D {
  /** 省略时使用创建动画时的原图或纹理。 */
  readonly image?: Image2D
  readonly frame?: SpriteFrame2D
  /** 该帧停留的秒数；省略时使用 fps。 */
  readonly duration?: number
}

/** 按秒推进的实例帧时钟。订阅在绘制前异步执行；取消只移除该次订阅。 */
export interface SpriteAnimationTicker2D {
  readonly onFrame: (update: (seconds: number) => false | void) => () => void
  readonly invalidate: () => void
}

export interface SpriteAnimationOptions2D {
  readonly fps?: number
  /** 默认使用素材或调用方提供的帧时长；设为 false 时所有帧只按 fps 播放。 */
  readonly useFrameDurations?: boolean
  readonly loop?: boolean
  /** 切换到不同帧后同步通知；不通知初始帧，也不补发跨过的帧。 */
  readonly onFrameChange?: (currentFrame: number) => void
  readonly onComplete?: () => void
  /** 自动播放时使用的时钟，可传页面场景 assets 或小游戏 context。提供后不使用 invalidate 选项。 */
  readonly ticker?: SpriteAnimationTicker2D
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
  /** 手动模式下用现有时钟推进，返回显示帧是否变化；使用 ticker 时无需调用。 */
  update: (seconds: number) => boolean
}

interface FrameSubscription {
  cancel?: () => void
}

/** 将等大的整像素网格切为从左到右、从上到下的帧，不复制图像。 */
export function sliceSpriteSheet(image: Image2D, columns: number, rows = 1): SpriteAnimationFrame2D[] {
  const width = sourceImageWidth(image) / columns
  const height = sourceImageHeight(image) / rows
  if (!Number.isSafeInteger(columns) || columns <= 0 || !Number.isSafeInteger(rows) || rows <= 0
    || !Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) {
    throw new RangeError('Sprite sheet must divide into a grid of whole pixels')
  }
  return Array.from({ length: columns * rows }, (_, index) => ({
    frame: { x: index % columns * width, y: Math.floor(index / columns) * height, width, height },
  }))
}

/** 用同一套序列播放 2D 精灵或 3D 贴片，不创建计时器或修改位置。 */
export function createSpriteAnimation(target: Sprite2D | Plane3D, frames: readonly SpriteAnimationFrame2D[], {
  fps = 12,
  useFrameDurations = true,
  loop = true,
  onFrameChange,
  onComplete,
  ticker,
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
  const originalImage = 'setFrame' in target ? target.texture : target.image
  let elapsed = 0
  let current = -1
  let playing = false
  let requesting = false
  let notifying = false
  let redrawPending = false
  let subscription: FrameSubscription | undefined
  let advancing = false
  const redraw = ticker ? () => ticker.invalidate() : invalidate

  function pause() {
    playing = false
    const previous = subscription
    subscription = undefined
    previous?.cancel?.()
  }

  function connectTicker(driver: SpriteAnimationTicker2D) {
    if (subscription) {
      return
    }
    const registered: FrameSubscription = {}
    subscription = registered
    try {
      const cancel = driver.onFrame((seconds) => {
        if (subscription !== registered) {
          return false
        }
        advancing = true
        try {
          // eslint-disable-next-line ts/no-use-before-define -- 回调在控制器初始化后的宿主帧执行。
          update(seconds)
        }
        catch (error) {
          pause()
          throw error
        }
        finally {
          advancing = false
        }
        if (playing && !subscription) {
          connectTicker(driver)
        }
      })
      if (subscription === registered) {
        registered.cancel = cancel
      }
      else {
        // 自定义宿主在安排首帧时可能已同步暂停或重开。
        cancel()
      }
    }
    catch (error) {
      if (subscription === registered) {
        pause()
      }
      throw error
    }
  }

  function requestFrame(needed: boolean, changed = needed) {
    // 当前更新成功后才允许重播注册，失败时不会留下待运行的下一轮。
    if (advancing) {
      return
    }
    if (ticker && playing && !notifying) {
      redrawPending = false
      connectTicker(ticker)
      return
    }
    if (!redraw || requesting || (!(ticker ? changed : needed) && !redrawPending)) {
      return
    }
    if (notifying) {
      redrawPending = true
      return
    }
    redrawPending = false
    requesting = true
    try {
      redraw()
    }
    finally {
      requesting = false
    }
  }

  function notifyFrameChange(previous: number, complete?: () => void) {
    if (!onFrameChange || current === previous) {
      complete?.()
      return
    }
    const nested = notifying
    notifying = true
    try {
      onFrameChange(current)
      complete?.()
    }
    catch (error) {
      if (!nested) {
        redrawPending = false
        if (ticker && !subscription) {
          playing = false
        }
      }
      throw error
    }
    finally {
      // 允许同步改帧，但宿主重绘须等最外层的通知完成。
      notifying = nested
    }
  }

  function show(index: number) {
    if (current === index) {
      return false
    }
    const frame = frames[index]!
    const image = frame.image ?? originalImage
    if ('setFrame' in target) {
      target.setFrame(frame.frame, image ?? null)
    }
    else {
      target.image = image!
      target.frame = frame.frame
    }
    current = index
    return true
  }

  function seekFrame(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= frames.length) {
      throw new RangeError('Sprite frame index out of range')
    }
    const changed = show(index)
    elapsed = index === 0 ? 0 : ends[index - 1]!
    return changed
  }

  function showElapsedFrame(time: number) {
    if (time >= (current === 0 ? 0 : ends[current - 1]!) && time < ends[current]!) {
      return
    }
    let low = 0
    let high = ends.length - 1
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (time < ends[middle]!) {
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
        show(frames.length - 1)
        elapsed = total
        pause()
        notifyFrameChange(previous, onComplete)
        requestFrame(false, current !== previous)
        return current !== previous
      }
      const step = loop ? delta % total : delta
      const time = step >= total - elapsed ? step - (total - elapsed) : elapsed + step
      showElapsedFrame(time)
      elapsed = time
    }
    // 首帧、回到前台时即使 delta 为 0，仍需续上下一帧。
    notifyFrameChange(previous)
    requestFrame(playing, current !== previous)
    return current !== previous
  }

  show(0)
  return {
    get currentFrame() { return current },
    get playing() { return playing },
    play(frame) {
      const previous = current
      const needsFrame = !playing || frame !== undefined
      if (frame !== undefined || elapsed === total) {
        seekFrame(frame ?? 0)
      }
      playing = true
      notifyFrameChange(previous)
      requestFrame(needsFrame, current !== previous)
    },
    pause,
    seek(frame) {
      const previous = current
      if (seekFrame(frame)) {
        notifyFrameChange(previous)
        requestFrame(true)
      }
    },
    update,
  }
}
