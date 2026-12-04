interface Motion {
  readonly id: number
  readonly duration: number
  readonly update: (progress: number) => void
  readonly complete?: () => void
  elapsed: number
  previous: number
}

/** 一个页面的有限动画共享时钟，静止或隐藏时不申请下一帧。 */
export function createTimeline(render: () => void) {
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
    const now = Date.now()
    const lastId = nextId
    try {
      for (const motion of motions) {
        if (!active || motion.id > lastId) {
          break
        }
        motion.elapsed += Math.max(0, now - motion.previous)
        motion.previous = now
        const done = motion.elapsed >= motion.duration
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

  return {
    animate(duration: number, update: Motion['update'], complete?: Motion['complete']) {
      if (disposed) {
        return () => {}
      }
      if (!(duration >= 0 && Number.isFinite(duration))) {
        throw new RangeError('Animation duration must be a finite nonnegative number')
      }
      if (duration === 0) {
        update(1)
        complete?.()
        if (active) {
          render()
        }
        return () => {}
      }
      const motion: Motion = { id: ++nextId, duration, elapsed: 0, previous: Date.now(), update, complete }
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
    },
    resume() {
      if (!active && !disposed) {
        active = true
        const now = Date.now()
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
