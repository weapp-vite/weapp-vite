import type { SpriteAnimationTicker2D } from './2d/spriteAnimation'
import { createElapsedTimeReader, finiteAnimationTime } from './animationClock'

interface Motion {
  id: number
  readonly advance: (milliseconds: number) => false | void
  readonly zeroFirstFrame: boolean
  previous: number | undefined
}

export interface SceneFrameScope extends SpriteAnimationTicker2D {
  setDrawable: (enabled: boolean) => void
  dispose: () => void
}

function ignore() {}

/** 页面上的进度动画和逐帧订阅共用一个渲染时钟。 */
export function createTimeline(render: (cycle: number) => void, enterCallback: () => void, exitCallback: () => void) {
  const readNow = createElapsedTimeReader()
  const motions = new Set<Motion>()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let nextId = 0
  let visibilityCycle = 0
  let active = false
  let disposed = false
  let frameCycle: number | undefined
  let invalidated = false
  let frameErrors: unknown[] | undefined

  function cancelFrame() {
    if (timeout !== undefined) {
      clearTimeout(timeout)
      timeout = undefined
    }
  }

  function remove(motion: Motion) {
    const removed = motions.delete(motion)
    if (!motions.size && !invalidated) {
      cancelFrame()
    }
    return removed
  }

  function invoke<T>(update: (value: number) => T, value: number, complete?: () => void): T {
    enterCallback()
    try {
      const result = update(value)
      complete?.()
      return result
    }
    finally {
      exitCallback()
    }
  }

  function schedule() {
    if (active && frameCycle === undefined && timeout === undefined && (motions.size || invalidated)) {
      // eslint-disable-next-line ts/no-use-before-define -- 只在时间线初始化后异步调用。
      timeout = setTimeout(tick, 16)
    }
  }

  function reportSceneError(error: unknown) {
    // 报错处理器可以在 retire 或重绘时抛错，但不应被记作当前动画回调失败。
    if (frameCycle === undefined) {
      throw error
    }
    (frameErrors ??= []).push(error)
  }

  function tick() {
    timeout = undefined
    const cycle = visibilityCycle
    const now = finiteAnimationTime(readNow())
    const lastId = nextId
    frameCycle = cycle
    try {
      for (const motion of motions) {
        // 同步切到后台再回前台时，旧帧不能推进新一轮的动画或继续绘制。
        if (!active || cycle !== visibilityCycle || motion.id > lastId) {
          break
        }
        const delta = now === undefined || motion.previous === undefined ? 0 : Math.max(0, now - motion.previous)
        motion.previous = now
        try {
          if (invoke(motion.advance, delta) === false) {
            remove(motion)
          }
        }
        catch (error) {
          remove(motion)
          throw error
        }
      }
      if (active && cycle === visibilityCycle) {
        invalidated = false
        render(cycle)
      }
    }
    catch (error) {
      if (!frameErrors) {
        throw error
      }
      frameErrors.unshift(error)
    }
    finally {
      frameCycle = undefined
      schedule()
    }
    if (frameErrors) {
      const errors = frameErrors
      frameErrors = undefined
      throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Failed to report graphics frame errors')
    }
  }

  function add(advance: Motion['advance'], zeroFirstFrame: boolean) {
    const motion: Motion = {
      id: ++nextId,
      advance,
      zeroFirstFrame,
      previous: zeroFirstFrame ? undefined : finiteAnimationTime(readNow()),
    }
    motions.add(motion)
    return motion
  }

  const onFrame: SpriteAnimationTicker2D['onFrame'] = (update) => {
    if (disposed) {
      return () => {}
    }
    const motion = add(milliseconds => update(milliseconds / 1000), true)
    schedule()
    return () => {
      remove(motion)
    }
  }

  function invalidate() {
    if (!disposed) {
      invalidated = true
      schedule()
    }
  }

  function createFrameScope(isCurrent: () => boolean, onError: (error: unknown) => void): SceneFrameScope {
    let owned: Set<Motion> | undefined
    let drawable = false

    function attach(motion: Motion) {
      // 恢复的订阅从零步进，同时不能进入正在遍历的旧帧。
      motion.previous = undefined
      motion.id = ++nextId
      motions.add(motion)
    }

    return {
      onFrame(update) {
        if (!isCurrent()) {
          return ignore
        }
        const group = owned ??= new Set()
        const motion: Motion = {
          id: 0,
          previous: undefined,
          zeroFirstFrame: true,
          advance(milliseconds) {
            try {
              if (isCurrent() && update(milliseconds / 1000) !== false) {
                return
              }
            }
            catch (error) {
              if (isCurrent()) {
                onError(error)
              }
            }
            group.delete(motion)
            return false
          },
        }
        group.add(motion)
        if (drawable) {
          attach(motion)
          schedule()
        }
        return () => {
          if (group.delete(motion)) {
            remove(motion)
          }
        }
      },
      invalidate() {
        if (drawable && isCurrent()) {
          invalidate()
        }
      },
      setDrawable(enabled) {
        if (drawable === enabled) {
          return
        }
        drawable = enabled
        if (enabled) {
          owned?.forEach(attach)
          schedule()
        }
        else {
          owned?.forEach(remove)
        }
      },
      dispose() {
        owned?.forEach(remove)
        owned?.clear()
      },
    }
  }

  function renderNow() {
    // animate/loop 保留同步首绘，但不允许被生命周期废弃的帧绘制。
    if (active && (frameCycle === undefined || frameCycle === visibilityCycle)) {
      render(visibilityCycle)
    }
  }

  function start(duration: number, update: (progress: number) => void, complete?: () => void, repeat = false) {
    if (disposed) {
      return () => {}
    }
    if (!Number.isFinite(duration) || duration < 0 || (repeat && duration === 0)) {
      throw new RangeError(repeat
        ? 'Animation period must be a finite positive number'
        : 'Animation duration must be a finite nonnegative number')
    }
    if (duration === 0) {
      invoke(update, 1, complete)
      renderNow()
      return () => {}
    }
    let elapsed = 0
    const motion = add((delta) => {
      elapsed += delta
      if (repeat) {
        elapsed %= duration
      }
      const done = !repeat && elapsed >= duration
      update(done ? 1 : elapsed / duration)
      if (done && remove(motion)) {
        complete?.()
      }
    }, false)
    try {
      invoke(update, 0)
      renderNow()
      schedule()
    }
    catch (error) {
      remove(motion)
      throw error
    }
    return () => {
      remove(motion)
    }
  }

  return {
    get visibilityCycle() { return visibilityCycle },
    renderNow,
    onFrame,
    invalidate,
    createFrameScope,
    reportSceneError,
    animate(duration: number, update: (progress: number) => void, complete?: () => void) {
      return start(duration, update, complete)
    },
    loop(period: number, update: (progress: number) => void) {
      return start(period, update, undefined, true)
    },
    resume() {
      if (!active && !disposed) {
        active = true
        const now = finiteAnimationTime(readNow())
        for (const motion of motions) {
          motion.previous = motion.zeroFirstFrame ? undefined : now
        }
        schedule()
      }
    },
    pause() {
      active = false
      visibilityCycle++
      cancelFrame()
    },
    dispose() {
      disposed = true
      active = false
      invalidated = false
      cancelFrame()
      motions.clear()
    },
  }
}
