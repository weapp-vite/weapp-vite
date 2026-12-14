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
  /** 带方向的倍率，默认 1；负数倒放，0 定格并停止续帧。 */
  readonly animationSpeed?: number
  /** 默认使用素材或调用方提供的帧时长；设为 false 时所有帧只按 fps 播放。 */
  readonly useFrameDurations?: boolean
  readonly loop?: boolean
  /** 帧号或序列切换后同步通知；不通知创建时的初始帧，也不补发跨过的帧。 */
  readonly onFrameChange?: (currentFrame: number) => void
  /** 播放跨过循环边界时同步通知；每次更新最多一次，即使仍显示同一帧。 */
  readonly onLoop?: () => void
  readonly onComplete?: () => void
  /** 自动播放时使用的时钟，可传页面场景 assets 或小游戏 context。提供后不使用 invalidate 选项。 */
  readonly ticker?: SpriteAnimationTicker2D
  /** 请求宿主安排下一帧；按需渲染时可传小游戏的 invalidate。动画仍由 update 推进。 */
  readonly invalidate?: () => void
}

export interface SpriteAnimation2D {
  readonly playing: boolean
  readonly currentFrame: number
  /** 可在播放中改变倍率；定格时保留 playing 与当前进度。 */
  animationSpeed: number
  /** 恢复播放；首次播放或播放完成后从当前方向的起点开始。 */
  play: (frame?: number) => void
  /** 换序列后直接播放选定帧；省略帧号则从当前方向的起点播放。 */
  playFrames: (frames: readonly SpriteAnimationFrame2D[], frame?: number) => void
  /** 暂停但不丢失当前进度。 */
  pause: () => void
  /** 跳到指定帧的播放起点，不改变播放状态。 */
  seek: (frame: number) => void
  /** 按当前方向的总时长定位 [0, 1] 进度，保留帧内时间，不改变播放状态。 */
  seekProgress: (progress: number) => void
  /** 替换帧序列并停在第 0 帧，保留速率和时钟；同一帧数组可复用，不修改其内容。 */
  setFrames: (frames: readonly SpriteAnimationFrame2D[]) => void
  /** 手动模式下用现有时钟推进，返回显示帧是否变化；使用 ticker 时无需调用。 */
  update: (seconds: number) => boolean
}

interface FrameSubscription {
  cancel?: () => void
}

function validateSpeed(speed: number) {
  if (!Number.isFinite(speed)) {
    throw new RangeError('Sprite animation speed must be finite')
  }
}

function validateReverseTimeline(usable: boolean) {
  if (!usable) {
    throw new RangeError('Sprite frame duration must be positive and finite in reverse order')
  }
}

function addModulo(left: number, right: number, modulus: number) {
  return left >= modulus - right ? left - (modulus - right) : left + right
}

function largeLoopStep(delta: number, rate: number, total: number) {
  // 大乘积会丢掉低位或溢出。分离一个因子的二进制指数与整数尾数，再逐位求余。
  const larger = Math.max(delta, rate)
  const shift = Math.min(1023, Math.floor(Math.log2(larger))) - 53
  let factor = larger / 2 ** shift
  let term = (Math.min(delta, rate) * (shift < 0 ? 2 ** shift : 1)) % total
  for (let bit = 0; bit < shift; bit++) {
    term = addModulo(term, term, total)
  }
  let result = 0
  while (factor > 0) {
    if (factor % 2 !== 0) {
      result = addModulo(result, term, total)
    }
    factor = Math.floor(factor / 2)
    term = addModulo(term, term, total)
  }
  return result
}

function validateFrameIndex(index: number, last: number) {
  if (!Number.isInteger(index) || index < 0 || index > last) {
    throw new RangeError('Sprite frame index out of range')
  }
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

function compileTimeline(frames: readonly SpriteAnimationFrame2D[], fps: number, useFrameDurations: boolean) {
  if (!frames.length || !Number.isFinite(fps) || fps <= 0) {
    throw new RangeError('Sprite animation needs frames and a positive finite fps')
  }
  const forwardEnds = new Float64Array(frames.length)
  const reverseEnds = new Float64Array(frames.length)
  const last = frames.length - 1
  let forwardTotal = 0
  const defaultDuration = 1000 / fps
  for (let index = 0; index < frames.length; index++) {
    const duration = useFrameDurations ? frames[index]!.duration : undefined
    const milliseconds = duration === undefined ? defaultDuration : duration * 1000
    const end = forwardTotal + milliseconds
    if (!Number.isFinite(end) || end <= forwardTotal) {
      throw new RangeError('Sprite frame duration must be positive and finite')
    }
    forwardEnds[index] = forwardTotal = end
    reverseEnds[last - index] = milliseconds
  }
  // 分别按播放顺序累加，倒放不会从正放的累计总时长中相减。
  let reverseTotal = 0
  let reverseUsable = true
  for (let index = 0; index <= last; index++) {
    const end = reverseTotal + reverseEnds[index]!
    reverseUsable &&= Number.isFinite(end) && end > reverseTotal
    reverseEnds[index] = reverseTotal = end
  }
  return { frames, last, forwardEnds, reverseEnds, reverseUsable }
}

/** 用同一套序列播放 2D 精灵或 3D 贴片，不创建计时器或修改位置。 */
export function createSpriteAnimation(target: Sprite2D | Plane3D, frames: readonly SpriteAnimationFrame2D[], {
  fps = 12,
  animationSpeed = 1,
  useFrameDurations = true,
  loop = true,
  onFrameChange,
  onLoop,
  onComplete,
  ticker,
  invalidate,
}: SpriteAnimationOptions2D = {}): SpriteAnimation2D {
  validateSpeed(animationSpeed)
  let timeline = compileTimeline(frames, fps, useFrameDurations)
  let timelines: WeakMap<readonly SpriteAnimationFrame2D[], typeof timeline> | undefined
  if (animationSpeed < 0) {
    validateReverseTimeline(timeline.reverseUsable)
  }
  let ends = animationSpeed < 0 ? timeline.reverseEnds : timeline.forwardEnds
  let revision = 0
  let cursorRevision = 0
  // 宿主取消回调可能重入；视觉改动由实际交付帧通知的一方清除。
  let frameChangePending = false
  const originalImage = 'setFrame' in target ? target.texture : target.image
  let elapsed: number | undefined
  let speed = animationSpeed
  let current = -1
  let playing = false
  let requesting = false
  let notifying = false
  let redrawPending = false
  let subscription: FrameSubscription | undefined
  let advancing = false
  let resetTick = animationSpeed === 0
  const redraw = ticker ? () => ticker.invalidate() : invalidate

  function disconnectTicker() {
    const previous = subscription
    subscription = undefined
    previous?.cancel?.()
  }

  function pause() {
    cursorRevision++
    playing = false
    disconnectTicker()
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
        // 游戏可能仍在绘制其他场景；解冻的动画不消费共享时钟上一个间隔。
        const step = resetTick ? 0 : seconds
        resetTick = false
        advancing = true
        try {
          // eslint-disable-next-line ts/no-use-before-define -- 回调在控制器初始化后的宿主帧执行。
          update(step)
        }
        catch (error) {
          pause()
          throw error
        }
        finally {
          advancing = false
        }
        if (playing && speed !== 0 && !subscription) {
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
    if (ticker && playing && speed !== 0 && !notifying) {
      redrawPending = false
      connectTicker(ticker)
      return
    }
    const needsRedraw = ticker || speed === 0 ? changed : needed
    if (!redraw || requesting || (!needsRedraw && !redrawPending)) {
      return
    }
    if (notifying) {
      redrawPending = true
      return
    }
    requesting = true
    try {
      do {
        redrawPending = false
        redraw()
      } while (redrawPending)
    }
    finally {
      requesting = false
      redrawPending = false
    }
  }

  function notifyFrameChange(previous: number, after?: () => void, afterLoop = false) {
    const changed = current !== previous
    const change = changed ? onFrameChange : undefined
    if (changed) {
      frameChangePending = false
    }
    if (!change && !afterLoop) {
      // 仅有完成回调时维持同步重绘，哪怕回调随后抛出错误。
      after?.()
      return
    }
    const nested = notifying
    const before = revision
    const cursor = cursorRevision
    notifying = true
    try {
      change?.(current)
      if (revision === before && (!afterLoop || (cursor === cursorRevision && playing && speed !== 0))) {
        after?.()
      }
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

  function applyFrame(frame: SpriteAnimationFrame2D) {
    const image = frame.image ?? originalImage
    if ('setFrame' in target) {
      target.setFrame(frame.frame, image ?? null)
    }
    else {
      target.image = image!
      target.frame = frame.frame
    }
  }

  function show(index: number) {
    if (current === index) {
      return false
    }
    applyFrame(timeline.frames[index]!)
    current = index
    return true
  }

  // 逻辑帧号与当前播放方向中的序号互为反转。
  function orderedFrame(index: number) {
    return ends === timeline.reverseEnds ? timeline.last - index : index
  }

  function seekFrame(index: number) {
    validateFrameIndex(index, timeline.last)
    const changed = show(index)
    const slot = orderedFrame(index)
    elapsed = slot === 0 ? 0 : ends[slot - 1]!
    cursorRevision++
    return changed
  }

  function showElapsedFrame(time: number) {
    const slot = orderedFrame(current)
    const start = slot === 0 ? 0 : ends[slot - 1]!
    if (time >= start && time < ends[slot]!) {
      return false
    }
    let low = 0
    let high = timeline.last
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (time < ends[middle]!) {
        high = middle
      }
      else {
        low = middle + 1
      }
    }
    return show(orderedFrame(low))
  }

  function notifySeek(previous: number) {
    notifyFrameChange(previous)
    if (requesting) {
      // 自定义绘制可能已提交旧帧，显式换帧后补画一次。
      redrawPending = true
    }
    else {
      requestFrame(true)
    }
  }

  function update(seconds: number) {
    const delta = seconds * 1000
    if (!playing || speed === 0 || elapsed === undefined || delta < 0 || !Number.isFinite(delta)) {
      return false
    }
    const previous = current
    const previousTimeline = timeline
    const before = revision
    const { last, reverseEnds, forwardEnds } = timeline
    let wrapped = false
    if (delta > 0) {
      const total = ends[last]!
      // 倒放走到末帧起点时直接使用原始时长，避免两个累计时刻相减产生误差。
      const remaining = ends === reverseEnds && last > 0 && elapsed === ends[last - 1]
        ? forwardEnds[0]!
        : total - elapsed
      const rate = Math.abs(speed)
      const distance = delta * rate
      if (!loop && distance >= remaining) {
        if (show(orderedFrame(last))) {
          frameChangePending = true
        }
        elapsed = undefined
        try {
          pause()
        }
        catch (error) {
          if (revision === before) {
            frameChangePending = false
          }
          throw error
        }
        if (revision === before) {
          // 取消期间重新定位会替代已完成的时间，但并不一定已经通知了选中的帧。
          const complete = !playing && elapsed === undefined ? onComplete : undefined
          notifyFrameChange(frameChangePending ? -1 : current, complete)
        }
        requestFrame(false, current !== previous || timeline !== previousTimeline)
        return current !== previous || timeline !== previousTimeline
      }
      const step = loop
        ? distance > Number.MAX_SAFE_INTEGER ? largeLoopStep(delta, rate, total) : distance % total
        : distance
      // 长帧可能恰好回到同一帧，不能只比较新旧帧号来判断是否循环。
      wrapped = onLoop !== undefined && loop && distance >= remaining
      const time = step >= remaining ? step - remaining : elapsed + step
      showElapsedFrame(time)
      elapsed = time
    }
    // 首帧、回到前台时即使 delta 为 0，仍需续上下一帧。
    notifyFrameChange(previous, wrapped ? onLoop : undefined, wrapped)
    requestFrame(playing, current !== previous || timeline !== previousTimeline)
    return current !== previous || timeline !== previousTimeline
  }

  function replaceFrames(nextFrames: readonly SpriteAnimationFrame2D[], startPlayback: boolean, frame?: number) {
    let next = timeline
    if (nextFrames !== timeline.frames) {
      if (!timelines) {
        timelines = new WeakMap()
        timelines.set(timeline.frames, timeline)
      }
      const cached = timelines.get(nextFrames)
      next = cached ?? compileTimeline(nextFrames, fps, useFrameDurations)
      if (!cached) {
        timelines.set(nextFrames, next)
      }
    }
    const reversed = ends === timeline.reverseEnds
    if (reversed) {
      validateReverseTimeline(next.reverseUsable)
    }

    const index = frame ?? (startPlayback && reversed ? next.last : 0)
    validateFrameIndex(index, next.last)
    const changed = next !== timeline || current !== index
    if (changed) {
      // 先确认目标能显示所选帧；失败不取消旧播放，也不显示过渡帧。
      applyFrame(next.frames[index]!)
      frameChangePending = true
    }
    const before = ++revision
    const retired = subscription
    subscription = undefined
    playing = startPlayback
    timeline = next
    ends = reversed ? next.reverseEnds : next.forwardEnds
    current = index
    const slot = startPlayback ? orderedFrame(index) : 0
    elapsed = startPlayback ? (slot === 0 ? 0 : ends[slot - 1]!) : undefined
    try {
      retired?.cancel?.()
    }
    catch (error) {
      if (revision === before) {
        frameChangePending = false
        if (!subscription) {
          playing = false
        }
      }
      throw error
    }
    if (revision !== before || current !== index) {
      return
    }
    const notifyReplacement = frameChangePending
    if (notifyReplacement) {
      notifyFrameChange(-1)
      if (requesting) {
        // 同步绘制可能已交付旧图；换片段的重绘等外层绘制返回后补上。
        redrawPending = true
      }
    }
    if (notifyReplacement || startPlayback) {
      requestFrame(true, notifyReplacement)
    }
  }

  show(0)
  return {
    get currentFrame() { return current },
    get playing() { return playing },
    get animationSpeed() { return speed },
    set animationSpeed(value) {
      validateSpeed(value)
      const wasFrozen = speed === 0
      const { forwardEnds, reverseEnds, reverseUsable, last } = timeline
      const next = value < 0 ? reverseEnds : value > 0 ? forwardEnds : ends
      if (next !== ends) {
        if (next === reverseEnds) {
          validateReverseTimeline(reverseUsable)
        }
        if (elapsed !== undefined) {
          const slot = orderedFrame(current)
          const oldStart = slot === 0 ? 0 : ends[slot - 1]!
          const newSlot = last - slot
          const newStart = newSlot === 0 ? 0 : next[newSlot - 1]!
          const newEnd = next[newSlot]!
          elapsed = elapsed === oldStart ? newEnd : Math.min(newEnd, newStart + (ends[slot]! - elapsed))
        }
        ends = next
      }
      speed = value
      if (value === 0) {
        cursorRevision++
        resetTick = true
        disconnectTicker()
      }
      else if (wasFrozen && playing) {
        requestFrame(true, false)
      }
    },
    play(frame) {
      const previous = current
      const needsFrame = !playing || frame !== undefined
      if (frame !== undefined || elapsed === undefined) {
        seekFrame(frame ?? orderedFrame(0))
      }
      playing = true
      notifyFrameChange(previous)
      requestFrame(needsFrame, current !== previous)
    },
    pause,
    seek(frame) {
      const previous = current
      if (seekFrame(frame)) {
        notifySeek(previous)
      }
    },
    seekProgress(progress) {
      if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
        throw new RangeError('Sprite animation progress must be finite and within [0, 1]')
      }
      const previous = current
      const time = progress * ends[timeline.last]!
      const changed = showElapsedFrame(time)
      elapsed = time
      cursorRevision++
      if (changed) {
        notifySeek(previous)
      }
    },
    setFrames(nextFrames) { replaceFrames(nextFrames, false) },
    playFrames(nextFrames, frame) { replaceFrames(nextFrames, true, frame) },
    update,
  }
}
