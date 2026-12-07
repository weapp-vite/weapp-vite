interface Motion {
  readonly id: number
  readonly duration: number
  readonly repeat: boolean
  readonly update: (progress: number) => void
  readonly complete?: () => void
  elapsed: number
  previous: number
}

/** 一个页面的动画共享时钟，静止或隐藏时不申请下一帧。 */
export function createTimeline(render: () => void) {
  // eslint-disable-next-line mini-program/no-implicit-runtime-polyfill -- 仅探测标准毫秒时钟；不存在时沿用 Date.now。
  const clock = globalThis.performance
  const readNow = typeof clock?.now === 'function' ? clock.now.bind(clock) : Date.now
  const motions = new Set<Motion>()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let nextId = 0
  let active = false
  let disposed = false

  function cancelFrame() {
    if (timeout !== undefined) {
      clearTimeout(timeout)
      timeout = undefined
    }
  }

  function schedule(callback: () => void) {
    if (active && motions.size && timeout === undefined) {
      timeout = setTimeout(callback, 16)
    }
  }

  function tick() {
    timeout = undefined
    const now = readNow()
    const lastId = nextId
    try {
      for (const motion of motions) {
        if (!active || motion.id > lastId) {
          break
        }
        motion.elapsed += Math.max(0, now - motion.previous)
        motion.previous = now
        if (motion.repeat) {
          motion.elapsed %= motion.duration
        }
        const done = !motion.repeat && motion.elapsed >= motion.duration
        try {
          motion.update(done ? 1 : motion.elapsed / motion.duration)
        }
        catch (error) {
          motions.delete(motion)
          throw error
        }
        if (done && motions.delete(motion)) {
          motion.complete?.()
        }
      }
      if (active) {
        render()
      }
    }
    finally {
      schedule(tick)
    }
  }

  function start(duration: number, update: Motion['update'], complete?: Motion['complete'], repeat = false) {
    if (disposed) {
      return () => {}
    }
    if (!Number.isFinite(duration) || duration < 0 || (repeat && duration === 0)) {
      throw new RangeError(repeat
        ? 'Animation period must be a finite positive number'
        : 'Animation duration must be a finite nonnegative number')
    }
    if (duration === 0) {
      update(1)
      complete?.()
      if (active) {
        render()
      }
      return () => {}
    }
    const motion: Motion = { id: ++nextId, duration, repeat, elapsed: 0, previous: readNow(), update, complete }
    motions.add(motion)
    try {
      update(0)
    }
    catch (error) {
      motions.delete(motion)
      throw error
    }
    if (active) {
      render()
      schedule(tick)
    }
    return () => {
      motions.delete(motion)
      if (!motions.size) {
        cancelFrame()
      }
    }
  }

  return {
    animate(duration: number, update: Motion['update'], complete?: Motion['complete']) {
      return start(duration, update, complete)
    },
    loop(period: number, update: Motion['update']) {
      return start(period, update, undefined, true)
    },
    resume() {
      if (!active && !disposed) {
        active = true
        const now = readNow()
        for (const motion of motions) {
          motion.previous = now
        }
        schedule(tick)
      }
    },
    pause() {
      active = false
      cancelFrame()
    },
    dispose() {
      disposed = true
      active = false
      cancelFrame()
      motions.clear()
    },
  }
}
