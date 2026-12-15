import type { CanvasTarget } from './canvas'
import type { MiniGame, MiniGameAcceleration, MiniGameAudio, MiniGameContext, MiniGameEntry, MiniGameGamepads, MiniGameHost, MiniGameImage, MiniGameInputPhase, MiniGameKeyEvent, MiniGameKeyPhase, MiniGameMemoryWarning, MiniGameMouseButtonEvent, MiniGameMouseInput, MiniGameMouseMoveEvent, MiniGameNativeKeyEvent, MiniGameNativeShareCard, MiniGameOptions, MiniGameTouchDetails, MiniGameTouchFrame, MiniGameViewport, MiniGameWheelEvent } from './game'
import { describe, expect, it, vi } from 'vitest'
import { createSpriteAnimation, sliceSpriteSheet, Sprite2D } from './2d'
import { createTapGesture, startMiniGame } from './game'
import { createGameAbortController } from './gameAbort'
import { animateProgress, loopProgress } from './progressAnimation'

function fixture(
  options: Pick<MiniGameOptions, 'canvas' | 'clock' | 'createOffscreenCanvas' | 'layout' | 'loadFont' | 'loadRemoteFont' | 'loadImage' | 'manageAudioInterruption' | 'maxFrameDelta' | 'offscreenCanvasFactory' | 'preferredFrameRate' | 'readAssetBytes' | 'readAssetText' | 'readGamepads' | 'minContentHeight' | 'maxPixelRatio' | 'storage'> & {
    frameHandle?: (sequence: number) => number
    onCancelFrame?: () => void
    onCreate?: (assets: MiniGameContext) => void
    onRequestFrame?: (id: number) => void
  } = {},
  onFrame?: () => void,
  beforeStart?: (host: MiniGameHost, game: MiniGame, listenerCount: () => number) => void,
) {
  const frames = new Map<number, () => void>()
  const viewports: MiniGameViewport[] = []
  const seconds: number[] = []
  const touches: [MiniGameInputPhase, number, number, number][] = []
  const listeners = {
    show: new Set<Parameters<MiniGameHost['onShow']>[0]>(),
    hide: new Set<() => void>(),
    start: new Set<Parameters<MiniGameHost['onTouchStart']>[0]>(),
    move: new Set<Parameters<MiniGameHost['onTouchMove']>[0]>(),
    end: new Set<Parameters<MiniGameHost['onTouchEnd']>[0]>(),
    cancel: new Set<Parameters<MiniGameHost['onTouchCancel']>[0]>(),
    resize: new Set<() => void>(),
  }
  let width = 360
  let sequence = 0
  let now = 0
  let height = 720
  let disposed = 0
  const game: MiniGame = {
    resize: viewport => viewports.push(viewport),
    input: (kind, x, y, id) => touches.push([kind, x, y, id]),
    frame: (elapsed) => {
      seconds.push(elapsed)
      onFrame?.()
    },
    dispose: () => { disposed++ },
  }
  const host: MiniGameHost = {
    createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
    getWindowInfo: () => ({ windowWidth: width, windowHeight: height, pixelRatio: 3, screenTop: 16, safeArea: { top: 42, bottom: height + 2 } }),
    getMenuButtonBoundingClientRect: () => ({ bottom: 74 }),
    onTouchStart: handler => listeners.start.add(handler),
    offTouchStart: handler => listeners.start.delete(handler),
    onTouchMove: handler => listeners.move.add(handler),
    offTouchMove: handler => listeners.move.delete(handler),
    onTouchEnd: handler => listeners.end.add(handler),
    offTouchEnd: handler => listeners.end.delete(handler),
    onTouchCancel: handler => listeners.cancel.add(handler),
    offTouchCancel: handler => listeners.cancel.delete(handler),
    onShow: handler => listeners.show.add(handler),
    offShow: handler => listeners.show.delete(handler),
    onHide: handler => listeners.hide.add(handler),
    offHide: handler => listeners.hide.delete(handler),
    onWindowResize: handler => listeners.resize.add(handler),
    offWindowResize: handler => listeners.resize.delete(handler),
  }
  const listenerCount = () => Object.values(listeners).reduce((total, handlers) => total + handlers.size, 0)
  beforeStart?.(host, game, listenerCount)
  let assets!: MiniGameContext
  let screen!: NonNullable<MiniGameOptions['canvas']>
  const stop = startMiniGame((canvas, gameAssets) => {
    screen = canvas
    assets = gameAssets
    options.onCreate?.(gameAssets)
    return game
  }, {
    host,
    clock: {
      now: () => now,
      request: (callback) => {
        const next = ++sequence
        const id = options.frameHandle ? options.frameHandle(next) : next
        frames.set(id, callback)
        options.onRequestFrame?.(next)
        return id
      },
      cancel(id) {
        frames.delete(id)
        options.onCancelFrame?.()
      },
    },
    ...options,
  })

  function nativeTouch(kind: MiniGameInputPhase, event: Parameters<Parameters<MiniGameHost['onTouchStart']>[0]>[0]) {
    listeners[kind].forEach(handler => handler(event))
  }

  function dispatch(kind: MiniGameInputPhase, ...changedTouches: Parameters<Parameters<MiniGameHost['onTouchStart']>[0]>[0]['changedTouches']) {
    const event = { touches: [{ identifier: 99, clientX: 310, clientY: 300 }, ...changedTouches], changedTouches }
    nativeTouch(kind, event)
  }

  function touch(kind: MiniGameInputPhase, x: number, y: number, identifier = 1) {
    dispatch(kind, { identifier, clientX: x, clientY: y })
  }

  return {
    assets,
    screen,
    viewports,
    seconds,
    touches,
    draw(time: number) {
      now = time
      for (const [id, frame] of [...frames]) {
        if (frames.delete(id)) {
          frame()
        }
      }
    },
    changeWidth(next: number) {
      width = next
      listeners.resize.forEach(handler => handler())
    },
    changeHeight(next: number) {
      height = next
      listeners.resize.forEach(handler => handler())
    },
    tap: (x = 45, y = 625) => touch('start', x, y),
    move: (x: number, y: number) => touch('move', x, y),
    touch,
    dispatch,
    nativeTouch,
    hide: () => listeners.hide.forEach(handler => handler()),
    show: (entry?: MiniGameEntry) => listeners.show.forEach(handler => handler(entry)),
    stop,
    disposed: () => disposed,
    pendingFrames: () => frames.size,
    dequeueFrame() {
      const [id, frame] = frames.entries().next().value!
      frames.delete(id)
      return frame
    },
    activeListeners: listenerCount,
  }
}

it.each([
  ['input', 'hide'],
  ['touchInput', 'hide'],
  ['input', 'stop'],
  ['touchInput', 'stop'],
  ['input', 'native cancel'],
  ['touchInput', 'native cancel'],
] as const)('does not confirm a finishing tap in %s when release feedback calls %s', (channel, interrupt) => {
  const onTap = vi.fn()
  const events: MiniGameInputPhase[] = []
  const batches: MiniGameInputPhase[] = []
  let first = true
  let interruptRelease: () => void
  const input = createTapGesture({
    pick: () => 'button',
    onPressChange(_, pressed) {
      if (!pressed && first) {
        first = false
        interruptRelease()
      }
    },
    onTap,
  })
  function track(kind: MiniGameInputPhase, x: number, y: number, id: number, source?: MiniGameTouchDetails | MiniGameTouchFrame) {
    events.push(kind)
    input(kind, x, y, id, source)
  }
  const session = fixture({}, undefined, (_, game) => {
    if (channel === 'input') {
      game.input = track
    }
    game.touchInput = (frame) => {
      const { kind, changedTouches } = frame
      batches.push(kind)
      if (channel === 'touchInput') {
        for (const { x, y, pointerId } of changedTouches) {
          track(kind, x, y, pointerId, frame)
        }
      }
    }
  })
  interruptRelease = () => {
    if (interrupt === 'stop') {
      session.stop()
    }
    else if (interrupt === 'hide') {
      session.hide()
      session.show()
    }
    else {
      session.touch('cancel', 30, 40, 1)
      session.touch('start', 32, 41, 1)
      session.touch('end', 32, 41, 1)
    }
  }
  try {
    session.touch('start', 30, 40, 1)
    session.touch('end', 30, 40, 1)
    if (interrupt === 'native cancel') {
      expect(events).toEqual(['start', 'end', 'start', 'end'])
      expect(batches).toEqual(['start', 'end', 'start', 'end'])
      expect(onTap).toHaveBeenCalledExactlyOnceWith('button', 32, 41, 1)
      return
    }
    expect(events).toEqual(['start', 'end'])
    expect(batches).toEqual(channel === 'input' && interrupt === 'hide'
      ? ['start', 'cancel']
      : channel === 'input' && interrupt === 'stop' ? ['start'] : ['start', 'end'])
    expect(onTap).not.toHaveBeenCalled()
    if (interrupt === 'stop') {
      expect(session.disposed()).toBe(1)
      return
    }
    session.touch('start', 31, 41, 1)
    session.touch('end', 31, 41, 1)
    expect(onTap).toHaveBeenCalledExactlyOnceWith('button', 31, 41, 1)
  }
  finally {
    session.stop()
  }
})

describe('mini-game frame subscriptions', () => {
  function onDemand(onDraw?: () => void) {
    return fixture({}, onDraw, (_, game) => {
      game.frameMode = 'on-demand'
    })
  }

  it('advances an on-demand animation before drawing and sleeps after its final frame', () => {
    let position = 0
    const drawn: number[] = []
    const session = onDemand(() => drawn.push(position))
    session.draw(0)
    session.assets.onFrame((seconds) => {
      position += seconds * 100
      return position >= 4 ? false : undefined
    })
    expect(session.pendingFrames()).toBe(1)
    session.draw(1000)
    session.draw(1020)
    session.draw(1040)
    expect(drawn).toEqual([0, 0, 2, 4])
    expect(session.pendingFrames()).toBe(0)
    session.stop()
  })

  it('pauses a loop while hidden, resumes the same phase, and sleeps when the loop is canceled', () => {
    let phase = 0
    const drawn: number[] = []
    const session = onDemand(() => drawn.push(phase))
    try {
      const stop = loopProgress(session.assets, 0.0625, (progress) => {
        phase = progress
      }, { startAt: 0.75 })
      session.draw(0)
      session.draw(31.25)
      expect(drawn).toEqual([0.75, 0.25])
      session.hide()
      expect(session.pendingFrames()).toBe(0)
      session.draw(1000)
      expect(drawn).toHaveLength(2)
      session.show()
      session.draw(2000)
      session.draw(2031.25)
      expect(drawn).toEqual([0.75, 0.25, 0.25, 0.75])
      stop()
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it.each(['invalidate', 'layout', 'subscriber'] as const)('preserves a frame still needed by %s after canceling a loop', (reason) => {
    const draw = vi.fn()
    const update = vi.fn()
    const other = vi.fn(() => false as const)
    const session = onDemand(draw)
    try {
      session.draw(0)
      const stop = loopProgress(session.assets, 1, update)
      if (reason === 'invalidate') {
        session.assets.invalidate()
      }
      else if (reason === 'layout') {
        session.assets.invalidateLayout()
      }
      else {
        session.assets.onFrame(other)
      }
      stop()
      expect(session.pendingFrames()).toBe(1)
      session.draw(20)
      expect(draw).toHaveBeenCalledTimes(2)
      expect(update).not.toHaveBeenCalled()
      expect(other).toHaveBeenCalledTimes(reason === 'subscriber' ? 1 : 0)
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it('retains an explicit redraw through a throttled tick and cancellation of the last loop', () => {
    const draw = vi.fn()
    const update = vi.fn()
    let mode: MiniGame['frameMode'] = 'continuous'
    const session = fixture({}, draw, (_, game) => {
      game.maxFrameRate = 10
      Object.defineProperty(game, 'frameMode', { get: () => mode })
    })
    try {
      session.draw(0)
      const stop = loopProgress(session.assets, 1, update)
      session.assets.invalidate()
      session.draw(10)
      expect(draw).toHaveBeenCalledOnce()
      expect(update).not.toHaveBeenCalled()
      mode = 'on-demand'
      stop()
      session.draw(20)
      expect(draw).toHaveBeenCalledTimes(2)
      expect(update).not.toHaveBeenCalled()
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it('retains the frame for a replacement subscriber registered while reading frame mode', () => {
    const replacement = vi.fn(() => false as const)
    let register: (() => void) | undefined
    const session = fixture({}, undefined, (_, game) => {
      Object.defineProperty(game, 'frameMode', {
        get() {
          const pending = register
          register = undefined
          pending?.()
          return 'on-demand'
        },
      })
    })
    try {
      session.draw(0)
      const stop = loopProgress(session.assets, 1, vi.fn())
      register = () => {
        session.assets.onFrame(replacement)
      }
      stop()
      session.draw(20)
      expect(replacement).toHaveBeenCalledOnce()
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it('skips later cues and completion when a terminal cue stops the real mini-game scope', () => {
    const session = onDemand()
    const events: string[] = []
    animateProgress(session.assets, 0.02, () => {}, {
      cues: [
        {
          at: 0.5,
          run() {
            events.push('exit')
            session.stop()
          },
        },
        { at: 1, run() { events.push('late') } },
      ],
      onComplete: () => events.push('done'),
    })
    session.draw(0)
    session.draw(20)
    expect(events).toEqual(['exit'])
    expect(session.disposed()).toBe(1)
    expect(session.pendingFrames()).toBe(0)
  })

  it('wakes again after an automatic animation requests replay and then throws', () => {
    const sprite = new Sprite2D({ width: 8, height: 4 })
    const drawn: (number | undefined)[] = []
    const session = onDemand(() => drawn.push(sprite.frame?.x))
    const failure = new Error('replay handler failed')
    const clip = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
      ticker: session.assets,
      fps: 25,
      loop: false,
      onComplete() {
        clip.play(0)
        throw failure
      },
    })
    clip.play()
    session.draw(0)
    session.draw(40)
    expect(() => session.draw(80)).toThrow(failure)
    expect(session.pendingFrames()).toBe(0)
    clip.play(0)
    session.draw(100)
    expect(drawn).toEqual([0, 4, 0])
    session.stop()
  })

  it('ignores cancelled updates and waits until the next frame to run a newly subscribed update', () => {
    const events: string[] = []
    const session = onDemand(() => events.push('draw'))
    const later = () => {
      events.push('later')
      return false as const
    }
    let cancel!: () => void
    session.assets.onFrame(() => {
      events.push('first')
      cancel()
      session.assets.onFrame(later)
      return false
    })
    cancel = session.assets.onFrame(() => {
      events.push('cancelled')
    })
    session.draw(0)
    expect(events).toEqual(['first', 'draw'])
    session.draw(20)
    expect(events).toEqual(['first', 'draw', 'later', 'draw'])
    expect(session.pendingFrames()).toBe(0)
    session.stop()
  })

  it.each([false, true])('only draws again after in-frame subscribe and cancel if explicitly invalidated (%s)', (explicit) => {
    const session = onDemand()
    const cancelled = vi.fn()
    session.assets.onFrame(() => {
      session.assets.onFrame(cancelled)()
      if (explicit) {
        session.assets.invalidate()
      }
      return false
    })
    session.draw(0)
    expect(session.pendingFrames()).toBe(explicit ? 1 : 0)
    session.draw(20)
    expect(session.seconds).toEqual(explicit ? [0, 0.02] : [0])
    expect(cancelled).not.toHaveBeenCalled()
    session.stop()
  })

  it('keeps published time in sync with rendering across reentrant hide, resume and stop', () => {
    const events: string[] = []
    const session = onDemand(() => events.push('draw'))
    let hideOnNextUpdate = true
    session.assets.onFrame((seconds) => {
      events.push(`first:${seconds}`)
      if (hideOnNextUpdate) {
        hideOnNextUpdate = false
        session.hide()
        session.show()
      }
    })
    session.assets.onFrame((seconds) => {
      events.push(`second:${seconds}`)
    })
    session.draw(20)
    expect(events).toEqual(['first:0'])
    session.draw(1000)
    session.draw(1020)
    expect(events).toEqual(['first:0', 'first:0', 'second:0', 'draw', 'first:0.02', 'second:0.02', 'draw'])
    session.hide()
    session.assets.onFrame(() => {
      events.push('never')
    })
    expect(session.pendingFrames()).toBe(0)
    session.stop()
    session.assets.onFrame(() => {
      events.push('never')
    })
    session.show()
    session.draw(5000)
    expect(events).toHaveLength(7)
    expect(session.pendingFrames()).toBe(0)
  })

  it('does not replay a throwing update when the game next invalidates', () => {
    const session = onDemand()
    const failure = new Error('update failed')
    session.assets.onFrame(() => {
      throw failure
    })
    expect(() => session.draw(10)).toThrow(failure)
    expect(session.seconds).toEqual([])
    expect(session.pendingFrames()).toBe(0)
    session.assets.invalidate()
    session.draw(500)
    expect(session.seconds).toEqual([0])
    session.stop()
  })
})

function sensorFixture(optIn = true, canDetach = true, duringRegistration?: (listener: (sample: MiniGameAcceleration) => void) => void) {
  const starts: Parameters<NonNullable<MiniGameHost['startAccelerometer']>>[0][] = []
  const stops: Parameters<NonNullable<MiniGameHost['stopAccelerometer']>>[0][] = []
  const listeners = new Set<Parameters<NonNullable<MiniGameHost['onAccelerometerChange']>>[0]>()
  const samples: MiniGameAcceleration[] = []
  const game = fixture({}, undefined, (host, game) => {
    host.startAccelerometer = options => starts.push(options)
    host.stopAccelerometer = options => stops.push(options)
    host.onAccelerometerChange = (listener) => {
      listeners.add(listener)
      duringRegistration?.(listener)
    }
    if (canDetach) {
      host.offAccelerometerChange = listener => listeners.delete(listener)
    }
    if (optIn) {
      game.accelerometer = { interval: 'ui', onSample: sample => samples.push(sample) }
    }
  })
  return { ...game, starts, stops, listeners, samples }
}

describe('mini-game accelerometer input', () => {
  it.each([[false, true], [true, false]])('leaves touch active without opt-in and a complete host (%s, %s)', (optIn, canDetach) => {
    const session = sensorFixture(optIn, canDetach)
    session.tap()
    session.hide()
    session.show()
    session.stop()
    expect(session.touches[0]?.[0]).toBe('start')
    expect(session.starts).toHaveLength(0)
    expect(session.stops).toHaveLength(0)
    expect(session.listeners.size).toBe(0)
  })

  it('preserves the three axes and ignores queued samples across pause, resume and stop', async () => {
    const session = sensorFixture()
    expect(session.starts.map(({ interval }) => interval)).toEqual(['ui'])
    session.starts[0]!.success()
    await Promise.resolve()
    const first = [...session.listeners][0]!
    const reused = { x: 0.2, y: -0.7, z: 1.3 }
    first(reused)
    reused.x = 0.9
    session.hide()
    first(reused)
    expect(session.listeners.size).toBe(0)
    expect(session.samples).toEqual([{ x: 0.2, y: -0.7, z: 1.3 }])
    session.show()
    expect(session.starts).toHaveLength(1)
    session.stops[0]!.success()
    await Promise.resolve()
    session.starts[1]!.success()
    await Promise.resolve()
    const resumed = [...session.listeners][0]!
    first({ x: 2, y: 2, z: 2 })
    resumed(reused)
    session.stop()
    resumed({ x: 3, y: 3, z: 3 })
    expect(session.samples).toEqual([{ x: 0.2, y: -0.7, z: 1.3 }, reused])
    expect(session.listeners.size).toBe(0)
    expect(session.stops).toHaveLength(2)
    session.stops[1]!.success()
    await Promise.resolve()
    expect(session.starts).toHaveLength(2)
  })

  it('stops a late hardware start without subscribing after disposal', async () => {
    const session = sensorFixture()
    session.stop()
    session.starts[0]!.success()
    await Promise.resolve()
    expect(session.disposed()).toBe(1)
    expect(session.listeners.size).toBe(0)
    expect(session.stops).toHaveLength(1)
    session.stops[0]!.success()
    await Promise.resolve()
    expect(session.starts).toHaveLength(1)
  })

  it('leaves the game playable after a rejected start and retries only on the next foreground entry', async () => {
    const session = sensorFixture()
    session.starts[0]!.fail()
    await Promise.resolve()
    session.tap()
    session.draw(0)
    expect(session.touches[0]?.[0]).toBe('start')
    expect(session.seconds).toEqual([0])
    expect(session.listeners.size).toBe(0)
    expect(session.starts).toHaveLength(1)
    session.hide()
    expect(session.stops).toHaveLength(0)
    session.show()
    expect(session.starts).toHaveLength(2)
    session.stop()
    session.starts[1]!.fail()
  })

  it('gives a new foreground entry one start attempt when failure settles on the same turn', async () => {
    const session = sensorFixture()
    session.hide()
    session.starts[0]!.fail()
    session.show()
    expect(session.starts).toHaveLength(1)
    await Promise.resolve()
    expect(session.starts).toHaveLength(2)
    session.starts[1]!.fail()
    await Promise.resolve()
    expect(session.starts).toHaveLength(2)
    expect(session.listeners.size).toBe(0)
    session.stop()
  })

  it.each([true, false])('makes one serialized final stop after the pause stop failed (dispose first: %s)', async (disposeFirst) => {
    const session = sensorFixture()
    session.starts[0]!.success()
    await Promise.resolve()
    session.hide()
    if (disposeFirst) {
      session.stop()
      expect(session.stops).toHaveLength(1)
    }
    session.stops[0]!.fail()
    await Promise.resolve()
    if (!disposeFirst) {
      expect(session.stops).toHaveLength(1)
      session.stop()
    }
    expect(session.listeners.size).toBe(0)
    expect(session.stops).toHaveLength(2)
    session.stops[1]!.fail()
    await Promise.resolve()
    expect(session.stops).toHaveLength(2)
  })

  it('delivers a synchronous initial sample and respects a pause triggered during registration', async () => {
    const initial = { x: 0.74, y: 0, z: 1 }
    const session = sensorFixture(true, true, (listener) => {
      listener(initial)
      session.hide()
      listener({ x: 9, y: 8, z: 7 })
    })
    session.starts[0]!.success()
    await Promise.resolve()
    expect(session.samples).toEqual([initial])
    expect(session.listeners.size).toBe(0)
    expect(session.stops).toHaveLength(1)
    session.stops[0]!.success()
    session.stop()
  })
})

describe('startMiniGame', () => {
  it('caps game pixel density without changing logical coordinates or forcing a low-DPR display to upscale', () => {
    let pixelRatio = 3
    const batches: MiniGameTouchFrame[] = []
    const game = fixture({}, undefined, (host, descriptor) => {
      const getWindowInfo = host.getWindowInfo
      host.getWindowInfo = () => ({ ...getWindowInfo(), pixelRatio })
      descriptor.maxPixelRatio = 1.25
      descriptor.touchInput = frame => batches.push(frame)
    })
    try {
      expect(game.viewports[0]).toEqual({ width: 360, height: 720, pixelRatio: 1.25, topInset: 66, bottomInset: 14 })
      game.tap(40, 70)
      expect(game.touches.at(-1)).toEqual(['start', 40, 70, 1])
      pixelRatio = 4
      game.assets.invalidateLayout()
      game.draw(16)
      expect(game.viewports).toHaveLength(1)
      pixelRatio = 1
      game.assets.invalidateLayout()
      game.draw(32)
      expect(game.viewports.at(-1)).toEqual({ ...game.viewports[0], pixelRatio: 1 })
      game.touch('move', 44, 72)
      game.touch('end', 44, 72)
      expect(game.touches).toEqual([['start', 40, 70, 1], ['move', 44, 72, 1], ['end', 44, 72, 1]])
      expect(batches.map(batch => batch.kind)).toEqual(['start', 'move', 'end'])
      pixelRatio = 3
      game.hide()
      game.show()
      expect(game.viewports.at(-1)).toEqual(game.viewports[0])
    }
    finally {
      game.stop()
    }
  })

  it.each(['scale', 'safe-area'] as const)('still cancels touches when %s and pixel density change together', (change) => {
    let pixelRatio = 1
    let scale = 1
    let topInset = 0
    const game = fixture({ layout: () => ({ pixelRatio, scale, topInset }) })
    try {
      game.touch('start', 40, 60, 2)
      pixelRatio = 2
      if (change === 'scale') {
        scale = 0.5
      }
      else {
        topInset = 24
      }
      game.assets.invalidateLayout()
      game.draw(16)
      game.touch('end', 40, 60, 2)
      expect(game.touches).toEqual([['start', 40, 60, 2], ['cancel', 40, 60, 2]])
      expect(game.viewports.at(-1)).toMatchObject({ topInset: topInset / scale, pixelRatio: pixelRatio * scale })
    }
    finally {
      game.stop()
    }
  })

  it.each([
    { hostLimit: 1, configured: undefined, expected: 1 },
    { hostLimit: 0.75, configured: 1.125, expected: 1.125 },
    { hostLimit: undefined, configured: 3, expected: 1.25 },
  ])('combines the game cap with host layout and startup options ($expected)', ({ hostLimit, configured, expected }) => {
    const game = fixture({
      maxPixelRatio: hostLimit,
      layout: () => ({ scale: 0.5, pixelRatio: configured }),
    }, undefined, (_host, descriptor) => {
      descriptor.maxPixelRatio = 1.25
    })
    try {
      expect(game.viewports[0]).toMatchObject({ width: 720, height: 1440, pixelRatio: expected * 0.5 })
    }
    finally {
      game.stop()
    }
  })

  it.each([0, -1, Infinity, NaN])('rejects startup maxPixelRatio %s before creating the game', (maxPixelRatio) => {
    const onCreate = vi.fn()
    expect(() => fixture({ maxPixelRatio, onCreate })).toThrow(new RangeError('maxPixelRatio must be positive and finite'))
    expect(onCreate).not.toHaveBeenCalled()
  })

  it.each([0, -1, Infinity, NaN])('rejects invalid game pixel density %s before sizing or requesting frames', (maxPixelRatio) => {
    const onRequestFrame = vi.fn()
    const resize = vi.fn()
    const dispose = vi.fn()
    expect(() => fixture({ onRequestFrame }, undefined, (_host, descriptor) => {
      Object.assign(descriptor, { maxPixelRatio, resize, dispose })
    })).toThrow('maxPixelRatio must be positive and finite')
    expect(resize).not.toHaveBeenCalled()
    expect(onRequestFrame).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it.each(['modern', 'legacy'] as const)('reads fresh %s WeChat window metrics on start, resize and resume', (api) => {
    let width = 360
    const onShow = new Set<Parameters<MiniGameHost['onShow']>[0]>()
    const onHide = new Set<() => void>()
    const onResize = new Set<() => void>()
    const screen = { width, height: 720, getContext: () => null }
    function readWindow(this: unknown) {
      expect(this).toBe(Reflect.get(globalThis, 'wx'))
      return { windowWidth: width, windowHeight: 720, screenWidth: width, screenHeight: 720, pixelRatio: 3, safeArea: { top: 64, bottom: 700, left: 18, right: width - 12 } }
    }
    const wx = {
      createCanvas: () => screen,
      getWindowInfo: api === 'modern' ? vi.fn(readWindow) : undefined,
      getSystemInfoSync: vi.fn(readWindow),
      onShow: (listener: Parameters<MiniGameHost['onShow']>[0]) => onShow.add(listener),
      offShow: (listener: Parameters<MiniGameHost['offShow']>[0]) => onShow.delete(listener),
      onHide: (listener: () => void) => onHide.add(listener),
      offHide: (listener: () => void) => onHide.delete(listener),
      onWindowResize: (listener: () => void) => onResize.add(listener),
      offWindowResize: (listener: () => void) => onResize.delete(listener),
    }
    const resize = vi.fn<(view: MiniGameViewport) => void>()
    vi.stubGlobal('wx', wx)
    try {
      const stop = startMiniGame((canvas) => {
        expect(canvas).toBe(screen)
        return { resize, frame() {} }
      }, { clock: { now: () => 0, request: () => 1, cancel() {} } })
      try {
        width = 400
        onResize.forEach(listener => listener())
        onHide.forEach(listener => listener())
        width = 420
        onShow.forEach(listener => listener())
        expect(resize.mock.calls.map(([view]) => view)).toEqual([360, 400, 420].map(width => ({
          width,
          height: 720,
          pixelRatio: 2,
          topInset: 64,
          bottomInset: 20,
          leftInset: 18,
          rightInset: 12,
        })))
        if (api === 'modern') {
          expect(wx.getSystemInfoSync).not.toHaveBeenCalled()
        }
      }
      finally {
        stop()
      }
      expect([onShow.size, onHide.size, onResize.size]).toEqual([0, 0, 0])
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([
    { name: 'narrower window', width: 360, height: 720, screenWidth: 400, screenHeight: 720, left: 18, right: 348 },
    { name: 'portrait bounds on a landscape screen', width: 720, height: 360, screenWidth: 720, screenHeight: 360, left: 18, right: 348 },
    { name: 'reversed edges', width: 360, height: 720, screenWidth: 360, screenHeight: 720, left: 40, right: 20 },
    { name: 'missing screen dimensions', width: 360, height: 720, screenWidth: undefined, screenHeight: undefined, left: 18, right: 348 },
    { name: 'unobstructed sides', width: 360, height: 720, screenWidth: 360, screenHeight: 720, left: 0, right: 360 },
  ])('does not invent horizontal insets for $name', ({ width, height, screenWidth, screenHeight, left, right }) => {
    const game = fixture({}, undefined, (host) => {
      host.getWindowInfo = () => ({ windowWidth: width, windowHeight: height, screenWidth, screenHeight, pixelRatio: 2, safeArea: { top: 44, bottom: 708, left, right } })
    })
    try {
      expect(game.viewports[0]).not.toHaveProperty('leftInset')
      expect(game.viewports[0]).not.toHaveProperty('rightInset')
    }
    finally {
      game.stop()
    }
  })

  it('applies a zero override on one side and updates only the other side on layout invalidation', () => {
    let right = 348
    const game = fixture({ layout: () => ({ leftInset: 0, scale: 0.5 }) }, undefined, (host) => {
      host.getWindowInfo = () => ({
        windowWidth: 360,
        windowHeight: 720,
        screenWidth: 360,
        screenHeight: 720,
        pixelRatio: 2,
        safeArea: { top: 44, bottom: 708, left: 18, right },
      })
    })
    try {
      game.tap(45, 70)
      right = 332
      game.assets.invalidateLayout()
      game.assets.invalidateLayout()
      game.draw(16)
      expect(game.viewports.map(({ width, leftInset, rightInset }) => [width, leftInset, rightInset])).toEqual([
        [720, 0, 24],
        [720, 0, 56],
      ])
      expect(game.touches).toEqual([['start', 90, 140, 1], ['cancel', 90, 140, 1]])
    }
    finally {
      game.stop()
    }
  })

  it.each(['supported', 'missing-on', 'missing-off', 'disabled', 'custom'] as const)('handles a %s WeChat fold API without changing the game layout callback', (capability) => {
    let width = 360
    let safeTop = 44
    let nextFrame: (() => void) | undefined
    let show: (() => void) | undefined
    let hide: (() => void) | undefined
    const otherListener = vi.fn()
    const listeners = new Set<() => void>([otherListener])
    const on = vi.fn((listener: () => void) => listeners.add(listener))
    const off = vi.fn((listener: () => void) => listeners.delete(listener))
    const updates: (MiniGameViewport | 'frame')[] = []
    const getWindowInfo = vi.fn(() => ({ windowWidth: width, windowHeight: 720, pixelRatio: 2, safeArea: { top: safeTop, bottom: 700 } }))
    const sdk = {
      createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
      getWindowInfo,
      onTouchStart() {},
      offTouchStart() {},
      onTouchMove() {},
      offTouchMove() {},
      onTouchEnd() {},
      offTouchEnd() {},
      onTouchCancel() {},
      offTouchCancel() {},
      onShow: (listener: () => void) => { show = listener },
      onHide: (listener: () => void) => { hide = listener },
      offShow() {},
      offHide() {},
      onFoldStateChange: capability === 'missing-on' ? undefined : on,
      offFoldStateChange: capability === 'missing-off' ? undefined : off,
      canIUse: (schema: string) => schema === 'onFoldStateChange' && capability !== 'disabled',
    }
    vi.stubGlobal('wx', sdk)
    function draw() {
      const callback = nextFrame
      nextFrame = undefined
      callback?.()
    }
    function fold() {
      listeners.forEach(listener => listener())
    }
    try {
      const stop = startMiniGame(() => ({
        frameMode: 'on-demand',
        resize: view => updates.push(view),
        frame: () => updates.push('frame'),
      }), {
        ...(capability === 'custom' && { host: sdk }),
        clock: {
          now: () => 0,
          request(callback) {
            nextFrame = callback
            return 1
          },
          cancel: () => { nextFrame = undefined },
        },
      })
      try {
        draw()
        expect(updates).toEqual([{ width: 360, height: 720, pixelRatio: 2, topInset: 44, bottomInset: 20 }, 'frame'])
        if (capability !== 'supported') {
          expect(on).not.toHaveBeenCalled()
          expect(off).not.toHaveBeenCalled()
          fold()
          expect(nextFrame).toBeUndefined()
          expect(getWindowInfo).toHaveBeenCalledOnce()
          return
        }

        fold()
        width = 680
        safeTop = 58
        fold()
        expect(getWindowInfo).toHaveBeenCalledOnce()
        draw()
        expect(getWindowInfo).toHaveBeenCalledTimes(2)
        expect(updates.slice(2)).toEqual([{ width: 680, height: 720, pixelRatio: 2, topInset: 58, bottomInset: 20 }, 'frame'])
        expect(nextFrame).toBeUndefined()

        hide?.()
        width = 400
        fold()
        expect(nextFrame).toBeUndefined()
        expect(getWindowInfo).toHaveBeenCalledTimes(2)
        show?.()
        draw()
        expect(updates.at(-2)).toMatchObject({ width: 400 })
        const stale = on.mock.calls[0]![0]
        stop()
        expect(off).toHaveBeenCalledExactlyOnceWith(stale)
        expect(on.mock.contexts[0]).toBe(sdk)
        expect(off.mock.contexts[0]).toBe(sdk)
        expect([...listeners]).toEqual([otherListener])
        stale()
        expect(nextFrame).toBeUndefined()
      }
      finally {
        stop()
      }
      expect(off).toHaveBeenCalledTimes(1)
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('explains a wrong Web entry without creating a game and leaves injected hosts usable', () => {
    const create = vi.fn()
    vi.stubGlobal('wx', undefined)
    try {
      expect(() => startMiniGame(create)).toThrow(/startWebGame/)
      expect(create).not.toHaveBeenCalled()
      const custom = fixture()
      expect(custom.viewports[0]?.width).toBe(360)
      custom.stop()
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps rendering when the native path factory fails during startup', () => {
    const allocate = vi.fn(() => {
      throw new TypeError('Path2D is not a constructor')
    })
    const { assets, draw, seconds, stop } = fixture({
      onCreate(context) {
        expect(context.createPath2D()).toBeUndefined()
      },
    }, undefined, (host) => {
      host.createPath2D = allocate
    })
    draw(16)
    expect(seconds).toEqual([0])
    stop()
    expect(assets.createPath2D()).toBeUndefined()
    expect(allocate).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('aborts pending downloads when the game stops or initialization fails (%s)', async (failStart) => {
    const startupError = new Error('Game creation failed')
    const abort = vi.fn()
    let asset!: Promise<string>
    const start = () => fixture({
      onCreate(assets) {
        asset = assets.downloadAsset('https://assets.example/tile.png')
        if (failStart) {
          throw startupError
        }
      },
    }, undefined, (host) => {
      host.downloadFile = () => ({ abort })
    })
    if (failStart) {
      expect(start).toThrow(startupError)
    }
    else {
      const game = start()
      game.hide()
      expect(abort).not.toHaveBeenCalled()
      game.stop()
    }
    await expect(asset).rejects.toThrow('Game stopped before finishing the asset download')
    expect(abort).toHaveBeenCalledTimes(1)
  })

  it('rejects native completion from another asset disposer once the game has stopped', async () => {
    type Request = Parameters<NonNullable<MiniGameHost['downloadFile']>>[0]
    let succeed!: Request['success']
    let lateDownload!: Promise<string>
    const abort = vi.fn()
    const game = fixture({}, undefined, (host) => {
      host.downloadFile = ({ success }) => {
        succeed = success
        return { abort }
      }
      host.createImage = () => ({
        width: 1,
        height: 1,
        src: '',
        get onload() {
          return null
        },
        set onload(listener: MiniGameImage['onload']) {
          if (listener === null) {
            succeed({ statusCode: 200, tempFilePath: 'wxfile://tmp/late' })
            lateDownload = game.assets.downloadAsset('https://assets.example/after-stop.png')
          }
        },
      })
    })
    const download = game.assets.downloadAsset('https://assets.example/tile.png')
    const image = game.assets.loadImage('assets/queued.png')
    game.stop()
    await expect(download).rejects.toThrow('Game stopped before finishing the asset download')
    await expect(image).rejects.toThrow('Game stopped before loading image')
    await expect(lateDownload).rejects.toThrow('after the game stops')
    expect(abort).toHaveBeenCalledTimes(1)
  })

  it('reads native gamepads only on demand while running and preserves raw connected and empty slots', () => {
    const raw: MiniGameGamepads = [
      null,
      { id: 'pad', index: '4', connected: true, axes: [-0.125, 0.75], buttons: [{ pressed: true, value: 0.4 }], timestamp: 12.5 },
      undefined,
    ]
    let reads = 0
    const session = fixture({
      onCreate(context) {
        expect(context.getGamepads()).toEqual([])
      },
    }, undefined, (host, game) => {
      game.frameMode = 'on-demand'
      host.getGamepads = function () {
        expect(this).toBe(host)
        reads++
        return raw
      }
    })
    session.draw(0)
    expect(reads).toBe(0)
    expect(session.assets.getGamepads()).toBe(raw)
    expect(session.pendingFrames()).toBe(0)
    session.hide()
    expect(session.assets.getGamepads()).toEqual([])
    expect(reads).toBe(1)
    session.show()
    expect(session.assets.getGamepads()).toBe(raw)
    session.stop()
    expect(session.assets.getGamepads()).toEqual([])
    expect(reads).toBe(2)
  })

  it('uses only the supplied gamepad source and drops a read interrupted by a lifecycle change', () => {
    const raw: MiniGameGamepads = [{ id: 'custom', index: 2, connected: true, axes: [0.7], buttons: [] }]
    const readGamepads = vi.fn((): MiniGameGamepads | undefined => raw)
    const session = fixture({ readGamepads }, undefined, (host) => {
      host.getGamepads = () => {
        throw new Error('default source should not be called')
      }
    })
    expect(session.assets.getGamepads()).toBe(raw)
    readGamepads.mockReturnValueOnce(undefined)
    expect(session.assets.getGamepads()).toEqual([])
    readGamepads.mockImplementationOnce(() => {
      session.hide()
      return raw
    })
    expect(session.assets.getGamepads()).toEqual([])
    expect(session.pendingFrames()).toBe(0)
    session.show()
    expect(session.assets.getGamepads()).toBe(raw)
    session.stop()

    const unavailable = fixture()
    expect(unavailable.assets.getGamepads()).toEqual([])
    unavailable.stop()
  })

  it('settles pending assets and releases audio even if a native image refuses to detach', async () => {
    const failure = new Error('image cleanup failed')
    let finishRead!: (text: string) => void
    const text = new Promise<string>((resolve) => {
      finishRead = resolve
    })
    let reads = 0
    const interruption = new Set<() => void>()
    let destroyedAudio = 0
    const session = fixture({
      readAssetText() {
        reads++
        return text
      },
    }, undefined, (host) => {
      host.createInnerAudioContext = () => ({
        src: '',
        loop: false,
        volume: 1,
        play: () => {},
        stop: () => {},
        destroy: () => { destroyedAudio++ },
        onEnded: () => {},
        onError: () => {},
      })
      host.onAudioInterruptionBegin = listener => interruption.add(listener)
      host.offAudioInterruptionBegin = listener => interruption.delete(listener)
      host.onAudioInterruptionEnd = listener => interruption.add(listener)
      host.offAudioInterruptionEnd = listener => interruption.delete(listener)
      host.createImage = () => ({
        width: 1,
        height: 1,
        src: '',
        get onload() {
          return null
        },
        set onload(listener: MiniGameImage['onload']) {
          if (listener === null) {
            throw failure
          }
        },
      })
    })
    session.assets.playSound('active.wav')
    expect(interruption.size).toBe(2)
    const pendingImage = expect(session.assets.loadImage('queued.png')).rejects.toThrow('Game stopped before loading image: queued.png')
    const stopped = expect(session.assets.loadJson('queued.json')).rejects.toThrow('Game stopped before loading JSON: queued.json')
    session.stop()
    expect(interruption.size).toBe(0)
    expect(destroyedAudio).toBe(1)
    finishRead('42')
    await stopped
    await pendingImage
    await expect(session.assets.loadJson('after-stop.json')).rejects.toThrow('after the game stops')
    expect(reads).toBe(1)
  })

  it('reads packaged JSON as UTF-8 without touching the filesystem for unused assets or caching editable data', async () => {
    const reads: [string, string][] = []
    let managers = 0
    const session = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => {
        managers++
        return {
          readFile({ filePath, encoding, success }) {
            reads.push([filePath, encoding])
            success({ data: reads.length === 1 ? '\uFEFF{"name":"潮珠"}' : 'false' })
          },
        }
      }
    })
    expect(managers).toBe(0)
    await expect(session.assets.loadJson('assets/market.json')).resolves.toEqual({ name: '潮珠' })
    await expect(session.assets.loadJson('assets/market.json', async value => value === false)).resolves.toBe(true)
    expect(reads).toEqual([['assets/market.json', 'utf8'], ['assets/market.json', 'utf8']])
    session.stop()
  })

  it('shares a native read across text and JSON without sharing decoded objects or stale contents', async () => {
    type Read = ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']
    const replies: Parameters<Read>[0]['success'][] = []
    const read = vi.fn<Read>(({ success }) => {
      replies.push(success)
    })
    const session = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({ readFile: read })
    })
    const path = 'assets/market.json'
    try {
      const edited = session.assets.loadJson(path, (value) => {
        Object.assign(value as object, { stock: 0 })
        return value
      })
      const unchanged = session.assets.loadJson(path)
      const text = session.assets.loadText(path)
      for (const reply of replies.splice(0)) {
        reply({ data: '{"stock":3}' })
      }
      await expect(edited).resolves.toEqual({ stock: 0 })
      await expect(unchanged).resolves.toEqual({ stock: 3 })
      await expect(text).resolves.toBe('{"stock":3}')
      expect(read).toHaveBeenCalledTimes(1)

      const next = session.assets.loadJson(path)
      for (const reply of replies.splice(0)) {
        reply({ data: '{"stock":7}' })
      }
      await expect(next).resolves.toEqual({ stock: 7 })
      expect(read).toHaveBeenCalledTimes(2)
    }
    finally {
      session.stop()
    }
  })

  it('reads fresh UTF-8 text without parsing content or dropping layout whitespace', async () => {
    const request = vi.fn<ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']>()
    const scene = '  起点🌱\r\n   终点\n'
    request.mockImplementationOnce(({ success }) => success({ data: `\uFEFF\uFEFF${scene}` }))
      .mockImplementationOnce(({ success }) => success({ data: '' }))
      .mockImplementationOnce(({ success }) => success({ data: new ArrayBuffer(2) }))
    const session = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({ readFile: request })
    })
    await expect(session.assets.loadText('assets/scene.txt')).resolves.toBe(scene)
    await expect(session.assets.loadText('assets/scene.txt')).resolves.toBe('')
    await expect(session.assets.loadText('assets/scene.txt')).rejects.toThrow('Expected UTF-8 text for game asset: assets/scene.txt')
    expect(request.mock.calls.map(([{ filePath, encoding }]) => [filePath, encoding])).toEqual([
      ['assets/scene.txt', 'utf8'],
      ['assets/scene.txt', 'utf8'],
      ['assets/scene.txt', 'utf8'],
    ])
    session.stop()
  })

  it('decodes native remote text and rejects invalid HTTPS authorities before downloading', async () => {
    const downloads: string[] = []
    const localReads: string[] = []
    const jsonUrl = 'https://assets.example:8443/maps/level%201.json?signature=a%2Fb&lang=zh'
    const textUrl = 'https://assets.example/maps/intro.txt'
    const session = fixture({
      readAssetText(path) {
        localReads.push(path)
        if (path === 'http://tmp/level.json') {
          return '\uFEFF{"level":3}'
        }
        return '\uFEFF  关卡开始\n'
      },
    }, undefined, (host) => {
      host.downloadFile = ({ url, success }) => {
        downloads.push(url)
        if (url === jsonUrl) {
          success({ statusCode: 200, tempFilePath: 'http://tmp/level.json' })
        }
        else if (url === textUrl) {
          success({ statusCode: 200, tempFilePath: 'wxfile://tmp/intro.txt' })
        }
        else {
          success({ statusCode: 404, tempFilePath: 'wxfile://tmp/not-found.txt' })
        }
      }
    })
    try {
      const pendingLevel = session.assets.loadJson({ url: jsonUrl }, async (value) => {
        if (value && typeof value === 'object' && 'level' in value && typeof value.level === 'number') {
          return value.level
        }
        throw new TypeError('expected a numeric level')
      })
      const pendingBody = session.assets.loadText({ url: jsonUrl })
      const nativePath = session.assets.loadText(jsonUrl)
      await expect(pendingLevel).resolves.toBe(3)
      await expect(pendingBody).resolves.toBe('{"level":3}')
      await expect(nativePath).resolves.toBe('  关卡开始\n')
      await expect(session.assets.loadText({ url: textUrl })).resolves.toBe('  关卡开始\n')
      await expect(session.assets.loadText(textUrl)).resolves.toBe('  关卡开始\n')
      await expect(session.assets.loadJson({ url: 'https://assets.example/missing.json' })).rejects.toMatchObject({ statusCode: 404 })
      await expect(session.assets.loadText({ url: 'http://assets.example/intro.txt' })).rejects.toThrow('absolute HTTPS URL')
      await expect(session.assets.loadText({ url: 'https://[::1/assets/intro.txt' })).rejects.toThrow('absolute HTTPS URL')
      await expect(session.assets.loadJson({ url: 'https://assets.example:65536/level.json' })).rejects.toThrow('absolute HTTPS URL')
      await expect(session.assets.loadText({ url: 'https://127.0.0.256/intro.txt' })).rejects.toThrow('absolute HTTPS URL')
      expect(downloads).toEqual([jsonUrl, textUrl, 'https://assets.example/missing.json'])
      expect(localReads).toEqual([jsonUrl, 'http://tmp/level.json', 'wxfile://tmp/intro.txt', textUrl])
    }
    finally {
      session.stop()
    }
  })

  it.each([false, true])('never starts reading a downloaded file after stopping (download had completed: %s)', async (completed) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let finish!: Parameters<Download>[0]['success']
    const abort = vi.fn()
    const read = vi.fn(() => '{}')
    const decode = vi.fn()
    const session = fixture({ readAssetText: read }, undefined, (host) => {
      host.downloadFile = ({ success }) => {
        finish = success
        return { abort }
      }
    })
    const source = { url: 'https://assets.example/maps/level.json' }
    const rejection = expect(session.assets.loadJson(source, decode)).rejects.toThrow('Game stopped before loading JSON')
    const response = { statusCode: 200, tempFilePath: 'wxfile://tmp/level.json' }
    if (completed) {
      finish(response)
    }
    session.stop()
    if (!completed) {
      finish(response)
    }
    await rejection
    expect(abort).toHaveBeenCalledTimes(completed ? 0 : 1)
    expect(read).not.toHaveBeenCalled()
    expect(decode).not.toHaveBeenCalled()
  })

  it('rejects a pending custom text read when stopped and ignores late results', async () => {
    let complete!: (text: string) => void
    const session = fixture({
      readAssetText: () => new Promise((resolve) => {
        complete = resolve
      }),
    })
    const reading = session.assets.loadText('virtual:dialogue')
    const decode = vi.fn()
    const sameRead = expect(session.assets.loadJson('virtual:dialogue', decode)).rejects.toThrow('Game stopped before loading JSON: virtual:dialogue')
    const rejected = expect(reading).rejects.toThrow('Game stopped before loading text: virtual:dialogue')
    session.stop()
    await rejected
    await sameRead
    complete('旧对白')
    await Promise.resolve()
    expect(decode).not.toHaveBeenCalled()
    await expect(session.assets.loadText('virtual:new-dialogue')).rejects.toThrow('Cannot load text after the game stops')
  })

  it('cancels one JSON reader without parsing the shared native file for it', async () => {
    let complete!: (result: { data: string }) => void
    const readFile = vi.fn<ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']>(({ success }) => {
      complete = success
    })
    const game = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({ readFile })
    })
    const controller = createGameAbortController()
    const decoder = vi.fn()
    const path = 'assets/market.json'
    try {
      const abandoned = expect(game.assets.loadJson(path, decoder, { signal: controller.signal })).rejects.toBe('left market')
      const text = game.assets.loadText(path)
      const result = game.assets.loadJson(path)
      controller.abort('left market')
      await abandoned
      complete({ data: '{"price":7}' })
      await expect(text).resolves.toBe('{"price":7}')
      await expect(result).resolves.toEqual({ price: 7 })
      expect(decoder).not.toHaveBeenCalled()
      expect(readFile).toHaveBeenCalledTimes(1)
    }
    finally {
      game.stop()
    }
  })

  it.each(['text', 'JSON'] as const)('does not open a downloaded native file for a sole canceled %s caller', async (kind) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    type ReadFile = ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']
    const abort = vi.fn()
    const downloadFile = vi.fn<Download>(() => ({ abort }))
    const readFile = vi.fn<ReadFile>(({ success }) => success({ data: '7' }))
    const game = fixture({}, undefined, (host) => {
      host.downloadFile = downloadFile
      host.getFileSystemManager = () => ({ readFile })
    })
    const controller = createGameAbortController()
    const source = { url: 'https://assets.example/market.json' }
    try {
      const load = kind === 'text' ? game.assets.loadText : game.assets.loadJson
      const abandoned = expect(load(source, { signal: controller.signal })).rejects.toBe('left')
      expect(downloadFile).toHaveBeenCalledTimes(1)
      controller.abort('left')
      await abandoned
      downloadFile.mock.calls[0][0].success({ statusCode: 200, tempFilePath: 'wxfile://tmp/market.json' })
      await Promise.resolve()
      expect(readFile).not.toHaveBeenCalled()
      expect(abort).not.toHaveBeenCalled()
    }
    finally {
      game.stop()
    }
  })

  it.each(['none', 'surviving', 'rejoined'] as const)('reads the downloaded text only for current readers (%s)', async (reader) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let complete!: Parameters<Download>[0]['success']
    const downloadFile = vi.fn<Download>(({ success }) => {
      complete = success
    })
    const readAssetText = vi.fn(() => '{"price":7}')
    const game = fixture({ readAssetText }, undefined, (host) => {
      host.downloadFile = downloadFile
    })
    const controller = createGameAbortController()
    const source = { url: 'https://assets.example/market.json' }
    const response = { statusCode: 200, tempFilePath: 'wxfile://tmp/level.json' }
    try {
      const waitingText = expect(game.assets.loadText(source, { signal: controller.signal })).rejects.toBe('left')
      const waitingJson = expect(game.assets.loadJson(source, { signal: controller.signal })).rejects.toBe('left')
      const surviving = reader === 'surviving' ? game.assets.loadJson(source) : undefined
      controller.abort('left')
      await Promise.all([waitingText, waitingJson])
      const live = reader === 'rejoined' ? game.assets.loadJson(source) : surviving
      complete(response)
      if (live) {
        await expect(live).resolves.toEqual({ price: 7 })
      }
      else {
        await Promise.resolve()
        expect(readAssetText).not.toHaveBeenCalled()
      }
      // 没有接手的下载在发现等待者为空后即离开共享表；不等拒绝逐层传递。
      const fresh = expect(game.assets.loadText(source)).resolves.toBe('{"price":7}')
      await new Promise<void>(resolve => setTimeout(resolve, 0))
      const alsoFresh = expect(game.assets.loadJson(source)).resolves.toEqual({ price: 7 })
      for (const [request] of downloadFile.mock.calls.slice(1)) {
        request.success(response)
      }
      await Promise.all([fresh, alsoFresh])
      expect(downloadFile).toHaveBeenCalledTimes(2)
      expect(readAssetText.mock.calls).toEqual(live ? [[response.tempFilePath], [response.tempFilePath]] : [[response.tempFilePath]])
    }
    finally {
      game.stop()
    }
  })

  it('ignores a rejected async decoder after a canceled JSON wait without poisoning another read', async () => {
    const controller = new AbortController()
    const game = fixture({ readAssetText: () => '7' })
    let fail!: (error: Error) => void
    const decoding = new Promise<number>((_, reject) => {
      fail = reject
    })
    try {
      const decoder = vi.fn(() => decoding)
      const abandoned = expect(game.assets.loadJson('assets/market.json', decoder, { signal: controller.signal })).rejects.toBe('back')
      await Promise.resolve()
      expect(decoder).toHaveBeenCalledExactlyOnceWith(7)
      controller.abort('back')
      await abandoned
      fail(new Error('late decode error'))
      await expect(game.assets.loadJson('assets/market.json')).resolves.toBe(7)
    }
    finally {
      game.stop()
    }
  })

  it('does not start a pre-canceled download or read a temporary byte file after cancellation', async () => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let complete!: Parameters<Download>[0]['success']
    const readAssetBytes = vi.fn(() => Uint8Array.of(42).buffer)
    const downloadFile = vi.fn<Download>(({ success }) => {
      complete = success
    })
    const game = fixture({ readAssetBytes }, undefined, (host) => {
      host.downloadFile = downloadFile
    })
    const source = { url: 'https://assets.example/mesh.bin' }
    try {
      const before = createGameAbortController()
      before.abort('not needed')
      await expect(game.assets.loadText(source, { signal: before.signal })).rejects.toBe('not needed')
      await expect(game.assets.loadJson(source, { signal: before.signal })).rejects.toBe('not needed')
      await expect(game.assets.loadBytes(source, { position: 1, length: 1, signal: before.signal })).rejects.toBe('not needed')
      expect(downloadFile).not.toHaveBeenCalled()

      const during = createGameAbortController()
      const abandoned = expect(game.assets.loadBytes(source, { position: 1, length: 1, signal: during.signal })).rejects.toBeNull()
      during.abort(null)
      await abandoned
      complete({ statusCode: 200, tempFilePath: 'wxfile://tmp/mesh.bin' })
      await Promise.resolve()
      expect(readAssetBytes).not.toHaveBeenCalled()
      expect(downloadFile).toHaveBeenCalledTimes(1)
    }
    finally {
      game.stop()
    }
  })

  it('preserves JSON already decoded when the game stops in the next microtask', async () => {
    const session = fixture({ readAssetText: () => '42' })
    const reading = session.assets.loadJson('assets/market.json')
    await Promise.resolve()
    session.stop()
    await expect(reading).resolves.toBe(42)
  })

  it('reads native binary ranges without an encoding or a second copy', async () => {
    const whole = Uint8Array.from([0, 0xFF, 0x81, 0x7F, 0x00]).buffer
    const portion = whole.slice(1, 4)
    const reads: { filePath: string, position?: number, length?: number }[] = []
    const game = fixture({}, undefined, (host) => {
      const files = {
        readFile(request: Parameters<ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']>[0]) {
          expect(this).toBe(files)
          expect(request).not.toHaveProperty('encoding')
          const { filePath, position, length, success } = request
          reads.push({ filePath, position, length })
          success({ data: position === undefined ? whole : portion })
        },
      }
      host.getFileSystemManager = function () {
        expect(this).toBe(host)
        return files
      }
    })
    expect(reads).toEqual([])
    await expect(game.assets.loadBytes('assets/mesh.bin')).resolves.toBe(whole)
    const loaded = await game.assets.loadBytes('wxfile://tmp/mesh.bin', { position: 1, length: 3 })
    expect(loaded).toBe(portion)
    expect([...new Uint8Array(loaded)]).toEqual([0xFF, 0x81, 0x7F])
    expect(reads).toEqual([
      { filePath: 'assets/mesh.bin', position: undefined, length: undefined },
      { filePath: 'wxfile://tmp/mesh.bin', position: 1, length: 3 },
    ])
    game.stop()
  })

  it('reads only the requested native byte range from the downloaded temporary path', async () => {
    const portion = Uint8Array.of(0xFF, 0x81).buffer
    const readFile = vi.fn<ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']>(({ success }) => {
      success({ data: portion })
    })
    const remote = { url: 'https://assets.example/mesh.bin' }
    const downloadFile = vi.fn<NonNullable<MiniGameHost['downloadFile']>>(({ url, success }) => {
      success({ statusCode: url === remote.url ? 200 : 404, tempFilePath: 'http://tmp/game-download' })
    })
    const game = fixture({}, undefined, (host) => {
      host.downloadFile = downloadFile
      host.getFileSystemManager = () => ({ readFile })
    })
    try {
      await expect(game.assets.loadBytes(remote, { length: 0 })).rejects.toThrow('byte length')
      expect(downloadFile).not.toHaveBeenCalled()
      await expect(game.assets.loadBytes({ url: 'https://assets.example/missing.bin' })).rejects.toMatchObject({ statusCode: 404 })
      expect(readFile).not.toHaveBeenCalled()
      await expect(game.assets.loadBytes(remote, { position: 3, length: 2 })).resolves.toBe(portion)
      expect(downloadFile.mock.calls.map(([options]) => options.url)).toEqual(['https://assets.example/missing.bin', remote.url])
      expect(readFile).toHaveBeenCalledExactlyOnceWith({
        filePath: 'http://tmp/game-download',
        position: 3,
        length: 2,
        success: expect.any(Function),
        fail: expect.any(Function),
      })
    }
    finally {
      game.stop()
    }
  })

  it.each([false, true])('keeps the byte range and discards a stopped download (completed: %s)', async (completed) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    const range = { position: 2, length: 1 }
    const expected = Uint8Array.of(0xA5).buffer
    let finish!: Parameters<Download>[0]['success']
    const abort = vi.fn()
    const readAssetBytes = vi.fn(() => expected)
    const game = fixture({ readAssetBytes }, undefined, (host) => {
      host.downloadFile = ({ success }) => {
        finish = success
        return { abort }
      }
    })
    const response = { statusCode: 200, tempFilePath: 'wxfile://tmp/mesh.bin' }
    const remote = { url: 'https://assets.example/mesh.bin' }
    try {
      const loaded = game.assets.loadBytes(remote, range)
      range.position = 0
      range.length = 4
      finish(response)
      await expect(loaded).resolves.toBe(expected)
      expect(readAssetBytes).toHaveBeenCalledExactlyOnceWith(response.tempFilePath, { position: 2, length: 1 })
      const late = expect(game.assets.loadBytes(remote)).rejects.toThrow('Game stopped before loading bytes')
      if (completed) {
        finish(response)
      }
      game.stop()
      if (!completed) {
        finish(response)
      }
      await late
      expect(abort).toHaveBeenCalledTimes(completed ? 0 : 1)
      expect(readAssetBytes).toHaveBeenCalledTimes(1)
    }
    finally {
      game.stop()
    }
  })

  it('uses a custom byte source independently of JSON, preserving buffers and source errors', async () => {
    const bytes = Uint8Array.from([1, 255]).buffer
    const error = { errCode: 1300002, errMsg: 'no such file or directory' }
    const range = { position: 0, length: 2 }
    const readBytes = vi.fn(async (path: string) => {
      if (path === 'memory:missing') {
        throw error
      }
      if (path === 'memory:view') {
        return new Uint8Array(3) as unknown as ArrayBuffer
      }
      return bytes
    })
    const game = fixture({ readAssetBytes: readBytes }, undefined, (host) => {
      host.getFileSystemManager = () => ({
        readFile({ encoding, success }) {
          expect(encoding).toBe('utf8')
          success({ data: '42' })
        },
      })
    })
    await expect(game.assets.loadBytes('memory:data', range)).resolves.toBe(bytes)
    expect(readBytes).toHaveBeenCalledWith('memory:data', range)
    await expect(game.assets.loadBytes('memory:missing')).rejects.toBe(error)
    await expect(game.assets.loadBytes('memory:view')).rejects.toThrow('Expected ArrayBuffer')
    await expect(game.assets.loadJson('assets/market.json')).resolves.toBe(42)
    game.stop()
  })

  it('rejects invalid byte ranges before consulting the source and returns native format errors', async () => {
    const unavailable = fixture()
    await expect(unavailable.assets.loadBytes('mesh.bin')).rejects.toThrow('getFileSystemManager')
    unavailable.stop()
    const native = vi.fn()
    const game = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => {
        native()
        return { readFile: ({ success }) => success({ data: 'not bytes' }) }
      }
    })
    for (const position of [-1, 0.5, Infinity]) {
      await expect(game.assets.loadBytes('mesh.bin', { position })).rejects.toThrow('byte position')
    }
    for (const length of [0, -1, Number.MAX_VALUE]) {
      await expect(game.assets.loadBytes('mesh.bin', { length })).rejects.toThrow('byte length')
    }
    expect(native).not.toHaveBeenCalled()
    await expect(game.assets.loadBytes('mesh.bin', { position: 0 })).rejects.toThrow('Expected ArrayBuffer')
    game.stop()
  })

  it('starts named asset loaders in parallel once a shared native subpackage is usable', async () => {
    let finishPackage!: () => void
    let reportProgress!: (value: { progress: number, totalBytesWritten: number, totalBytesExpectedToWrite: number }) => void
    const native = vi.fn((success: () => void) => {
      finishPackage = success
      return {
        onProgressUpdate(listener: typeof reportProgress) {
          reportProgress = listener
        },
      }
    })
    const game = fixture({}, undefined, (host) => {
      host.loadSubpackage = ({ success }) => native(success)
    })
    const paletteKey = Symbol('palette')
    const palette = new ArrayBuffer(3)
    let resolve!: (value: ArrayBuffer) => void
    const promise = new Promise<ArrayBuffer>((ready) => {
      resolve = ready
    })
    const map = vi.fn(() => 'map from package')
    const readPalette = vi.fn(() => promise)
    const onPackageProgress = vi.fn()
    const onProgress = vi.fn()
    const loading = game.assets.loadBundle({ map, [paletteKey]: readPalette }, { subpackage: 'roof', onPackageProgress, onProgress })
    const alsoUsingRoof = game.assets.loadSubpackage('roof')
    expect(native).toHaveBeenCalledTimes(1)
    const progress = { progress: 100, totalBytesWritten: 16, totalBytesExpectedToWrite: 16 }
    reportProgress(progress)
    expect(onPackageProgress).toHaveBeenCalledWith(progress)
    expect(onProgress).not.toHaveBeenCalled()
    expect(map).not.toHaveBeenCalled()
    expect(readPalette).not.toHaveBeenCalled()
    finishPackage()
    await alsoUsingRoof
    expect(map).toHaveBeenCalledTimes(1)
    expect(readPalette).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(onProgress.mock.calls).toEqual([[{ loaded: 1, total: 2 }]])
    resolve(palette)
    const results = await loading
    expect(results.map).toBe('map from package')
    expect(results[paletteKey]).toBe(palette)
    expect(onProgress.mock.calls).toEqual([[{ loaded: 1, total: 2 }], [{ loaded: 2, total: 2 }]])
    game.stop()
  })

  it('cancels a single bundle and detaches only its observer from a shared native subpackage', async () => {
    let finish!: () => void
    let report!: (value: { progress: number, totalBytesWritten: number, totalBytesExpectedToWrite: number }) => void
    const native = vi.fn((success: () => void) => {
      finish = success
      return {
        onProgressUpdate(listener: typeof report) {
          report = listener
        },
      }
    })
    const game = fixture({}, undefined, (host) => {
      host.loadSubpackage = ({ success }) => native(success)
    })
    const controller = new AbortController()
    const reason = { stage: 'level changed' }
    const obsolete = vi.fn(() => 'old scene')
    const onObsoleteProgress = vi.fn()
    const onCurrentProgress = vi.fn()
    const replacementSignal = new AbortController().signal
    const detach = vi.spyOn(replacementSignal, 'removeEventListener')
    let second!: Promise<{ tile: string }>
    try {
      const shared = game.assets.loadSubpackage('roof', {
        onProgress({ progress }) {
          if (progress === 75) {
            controller.abort(reason)
            second = game.assets.loadBundle({ tile: () => 'new scene' }, {
              subpackage: 'roof',
              signal: replacementSignal,
              onPackageProgress: onCurrentProgress,
            })
          }
        },
      })
      const first = game.assets.loadBundle({ tile: obsolete }, {
        subpackage: 'roof',
        signal: controller.signal,
        onPackageProgress: onObsoleteProgress,
      })
      const progress = { progress: 50, totalBytesWritten: 8, totalBytesExpectedToWrite: 16 }
      report(progress)
      report({ ...progress, progress: 75 })
      expect(onCurrentProgress).not.toHaveBeenCalled()
      await expect(first).rejects.toBe(reason)
      const complete = { ...progress, progress: 100, totalBytesWritten: 16 }
      report(complete)
      finish()
      await shared
      await expect(second).resolves.toEqual({ tile: 'new scene' })
      expect(native).toHaveBeenCalledTimes(1)
      expect(obsolete).not.toHaveBeenCalled()
      expect(onObsoleteProgress).toHaveBeenCalledExactlyOnceWith(progress)
      expect(onCurrentProgress).toHaveBeenCalledExactlyOnceWith(complete)
      expect(detach).toHaveBeenCalledTimes(1)
    }
    finally {
      game.stop()
    }
  })

  it('does not start bundle loaders for pre-aborted or synchronously aborting signals', async () => {
    const game = fixture()
    const read = vi.fn(() => 'level')
    const reason = { scene: 'replaced' }
    const listeners = new Set<() => void>()
    const signal = {
      aborted: false,
      reason,
      addEventListener(_type: 'abort', listener: () => void) {
        listener()
        listeners.add(listener)
      },
      removeEventListener(_type: 'abort', listener: () => void) {
        listeners.delete(listener)
      },
    }
    try {
      await expect(game.assets.loadBundle({ read }, { signal: AbortSignal.abort(null) })).rejects.toBeNull()
      await expect(game.assets.loadBundle({ read }, { signal })).rejects.toBe(reason)
      await expect(game.assets.loadBundle({ read }, {
        signal: {
          ...signal,
          addEventListener(_type, listener) {
            game.stop()
            listeners.add(listener)
          },
        },
      })).rejects.toThrow('Game stopped before loading an asset bundle')
      expect(read).not.toHaveBeenCalled()
      expect(listeners.size).toBe(0)
    }
    finally {
      game.stop()
    }
  })

  it('does not start subsequent bundle loaders when a loader cancels synchronously', async () => {
    const game = fixture()
    const controller = new AbortController()
    const reason = new Error('Scene no longer active')
    const later = vi.fn(() => 'skip')
    try {
      await expect(game.assets.loadBundle({
        first() {
          controller.abort(reason)
          return 'already started'
        },
        later,
      }, { signal: controller.signal })).rejects.toBe(reason)
      expect(later).not.toHaveBeenCalled()
    }
    finally {
      game.stop()
    }
  })

  it('preserves bundle failure identity and leaves retry and caching up to callers', async () => {
    const offline = { errMsg: 'subpackage unavailable' }
    const decodeError = new Error('bad palette')
    const game = fixture({}, undefined, (host) => {
      host.loadSubpackage = ({ fail }) => {
        fail(offline)
      }
    })
    const map = vi.fn(() => 'map')
    await expect(game.assets.loadBundle({ map }, { subpackage: 'roof' })).rejects.toBe(offline)
    expect(map).not.toHaveBeenCalled()
    let calls = 0
    const loaders = {
      tile() {
        if (++calls === 1) {
          throw decodeError
        }
        return calls
      },
    }
    await expect(game.assets.loadBundle(loaders)).rejects.toBe(decodeError)
    await expect(game.assets.loadBundle(loaders)).resolves.toEqual({ tile: 2 })
    await expect(game.assets.loadBundle(loaders)).resolves.toEqual({ tile: 3 })
    const protoKey = '__proto__'
    const metadata = { source: 'level' }
    const bundle = await game.assets.loadBundle({ [protoKey]: () => metadata })
    expect(Object.getPrototypeOf(bundle)).toBe(Object.prototype)
    expect(Object.keys(bundle)).toEqual([protoKey])
    expect(bundle[protoKey]).toBe(metadata)
    const then = vi.fn()
    await expect(game.assets.loadBundle({ then: () => then })).rejects.toThrow('callable then property')
    expect(then).not.toHaveBeenCalled()
    game.stop()
  })

  it('settles bundles on stop whether they are waiting for the package or a custom loader', async () => {
    let packageReady!: () => void
    const session = fixture({}, undefined, (host) => {
      host.loadSubpackage = ({ success }) => {
        packageReady = success
      }
    })
    let reject!: (error: unknown) => void
    const promise = new Promise((_resolve, fail) => {
      reject = fail
    })
    const read = vi.fn(() => promise)
    const fromPackage = session.assets.loadBundle({ read }, { subpackage: 'roof' })
    const fromMemory = session.assets.loadBundle({ read })
    expect(read).toHaveBeenCalledTimes(1)
    session.stop()
    packageReady()
    reject(new Error('late custom failure'))
    await expect(fromPackage).rejects.toThrow('Game stopped before loading an asset bundle')
    await expect(fromMemory).rejects.toThrow('Game stopped before loading an asset bundle')
    await expect(session.assets.loadBundle({ read })).rejects.toThrow('after the game stops')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it.each(['failure', 'stop', 'abort'])('does not report late asset completion after bundle %s', async (reason) => {
    const game = fixture()
    const failure = new Error('invalid map')
    const controller = new AbortController()
    const listen = vi.spyOn(controller.signal, 'addEventListener')
    const unlisten = vi.spyOn(controller.signal, 'removeEventListener')
    let finishTile!: (tile: string) => void
    const tile = new Promise<string>((resolve) => {
      finishTile = resolve
    })
    const onProgress = vi.fn()
    const loading = game.assets.loadBundle({
      tile: () => tile,
      map() {
        if (reason === 'failure') {
          throw failure
        }
        return 'map'
      },
    }, { onProgress, signal: controller.signal })
    if (reason === 'stop') {
      game.stop()
      await expect(loading).rejects.toThrow('Game stopped before loading an asset bundle')
    }
    else if (reason === 'abort') {
      controller.abort(failure)
      await expect(loading).rejects.toBe(failure)
    }
    else {
      await expect(loading).rejects.toBe(failure)
    }
    finishTile('late tile')
    await tile
    expect(onProgress).not.toHaveBeenCalled()
    expect(unlisten).toHaveBeenCalledExactlyOnceWith('abort', listen.mock.calls[0]?.[1])
    game.stop()
  })

  it('keeps the loaded result when a synchronous progress observer throws', async () => {
    const game = fixture()
    const error = new Error('progress UI failed')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(game.assets.loadBundle({ tile: () => 'roof' }, {
        onProgress: () => {
          throw error
        },
      })).resolves.toEqual({ tile: 'roof' })
      expect(logged).toHaveBeenCalledWith('Mini-game bundle progress listener failed', error)
    }
    finally {
      logged.mockRestore()
      game.stop()
    }
  })

  it('finishes loading before an async progress observer rejects', async () => {
    const game = fixture()
    const error = new Error('async progress UI failed')
    let finish!: () => void
    const checkpoint = new Promise<void>((resolve) => {
      finish = resolve
    })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const bundle = game.assets.loadBundle({ tile: () => 'roof' }, {
        async onProgress() {
          await checkpoint
          throw error
        },
      })
      await expect(bundle).resolves.toEqual({ tile: 'roof' })
      expect(logged).not.toHaveBeenCalled()
      finish()
      await checkpoint
      await Promise.resolve()
      expect(logged).toHaveBeenCalledExactlyOnceWith('Mini-game bundle progress listener failed', error)
    }
    finally {
      logged.mockRestore()
      game.stop()
    }
  })

  it('does not dispatch native or custom work after a reentrant stop from a bundle getter', async () => {
    const startPackage = vi.fn()
    const session = fixture({}, undefined, (host) => {
      host.loadSubpackage = startPackage
    })
    const read = vi.fn()
    await expect(session.assets.loadBundle({ read }, {
      get subpackage() {
        session.stop()
        return 'roof'
      },
    })).rejects.toThrow('Game stopped before loading an asset bundle')
    expect(startPackage).not.toHaveBeenCalled()

    const game = fixture()
    await expect(game.assets.loadBundle({
      get first() {
        game.stop()
        return read
      },
      next: read,
    })).rejects.toThrow('Game stopped before loading an asset bundle')
    expect(read).not.toHaveBeenCalled()
  })

  it('keeps method receivers and distinguishes omitted loaders from assets returning undefined', async () => {
    const game = fixture()
    const loaders: { path: () => string, tile: () => string, absent?: () => string, decoded: () => undefined } = {
      path: () => 'roof',
      tile() {
        return this.path()
      },
      absent: undefined,
      decoded: () => undefined,
    }
    Object.defineProperty(loaders.tile, 'call', {
      get() {
        game.stop()
        return Function.prototype.call
      },
    })
    const onProgress = vi.fn()
    const result = await game.assets.loadBundle(loaders, { onProgress })
    expect(result.tile).toBe('roof')
    expect(Object.keys(result)).toEqual(['path', 'tile', 'decoded'])
    expect(result.decoded).toBeUndefined()
    expect(onProgress.mock.calls).toEqual([[{ loaded: 1, total: 3 }], [{ loaded: 2, total: 3 }], [{ loaded: 3, total: 3 }]])
    await expect(game.assets.loadBundle({}, { onProgress })).resolves.toEqual({})
    expect(onProgress).toHaveBeenCalledTimes(3)

    class PrototypeLoader {
      tile() {
        return 'roof'
      }
    }
    await expect(game.assets.loadBundle(new PrototypeLoader())).rejects.toThrow('plain object')
    const inherited = Object.create({ constructor: Object, tile: () => 'roof' }) as PrototypeLoader
    await expect(game.assets.loadBundle(inherited)).rejects.toThrow('plain object')
    await expect(game.assets.loadBundle({ tile: new PrototypeLoader().tile })).resolves.toEqual({ tile: 'roof' })
    game.stop()
  })

  it('does not invoke a custom byte source when a range getter stops the game', async () => {
    const readAssetBytes = vi.fn(() => new ArrayBuffer(1))
    const game = fixture({ readAssetBytes })
    await expect(game.assets.loadBytes('queued.bin', {
      get position() {
        game.stop()
        return 0
      },
    })).rejects.toThrow('Game stopped before loading bytes')
    expect(readAssetBytes).not.toHaveBeenCalled()
  })

  it('does not call the native read whose getter stopped the game', async () => {
    const readFile = vi.fn()
    const game = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({
        get readFile() {
          game.stop()
          return readFile
        },
      })
    })
    await expect(game.assets.loadBytes('queued.bin')).rejects.toThrow('Game stopped before loading bytes')
    expect(readFile).not.toHaveBeenCalled()
  })

  it('rejects pending byte acquisition after shutdown even if the host completes later', async () => {
    type Request = Parameters<ReturnType<NonNullable<MiniGameHost['getFileSystemManager']>>['readFile']>[0]
    let nativeSuccess!: Request['success']
    const game = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({
        readFile({ success }) {
          nativeSuccess = success
        },
      })
    })
    const pending = game.assets.loadBytes('queued.bin')
    game.stop()
    nativeSuccess({ data: new ArrayBuffer(1) })
    await expect(pending).rejects.toThrow('Game stopped before loading bytes: queued.bin')
    await expect(game.assets.loadBytes('late.bin')).rejects.toThrow('after the game stops')
  })

  it('does not start a native byte read when resolving the manager stops the game', async () => {
    const readFile = vi.fn()
    const game = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => {
        game.stop()
        return { readFile }
      }
    })
    await expect(game.assets.loadBytes('queued.bin')).rejects.toThrow('Game stopped before loading bytes')
    expect(readFile).not.toHaveBeenCalled()
  })

  it('preserves native failures and rejects non-text data without invoking the decoder', async () => {
    const missing = { errCode: 1300002, errMsg: 'no such file or directory' }
    const session = fixture({}, undefined, (host) => {
      host.getFileSystemManager = () => ({
        readFile({ filePath, success, fail }) {
          if (filePath === 'missing.json') {
            fail(missing)
          }
          else {
            success({ data: new ArrayBuffer(2) })
          }
        },
      })
    })
    await expect(session.assets.loadJson('missing.json')).rejects.toBe(missing)
    await expect(session.assets.loadJson('binary.json', () => 1)).rejects.toThrow('Expected UTF-8 text')
    session.stop()
  })

  it('allows custom sources without falling through to native files, including read, parse and decoder errors', async () => {
    const unavailable = fixture()
    await expect(unavailable.assets.loadJson('assets/market.json')).rejects.toThrow('getFileSystemManager')
    unavailable.stop()

    const unreadable = new Error('virtual file unreadable')
    const invalid = new TypeError('market schema mismatch')
    let nativeReads = 0
    const custom = fixture({
      readAssetText(path) {
        if (path === 'virtual:unreadable') {
          throw unreadable
        }
        return path === 'virtual:broken' ? '[' : '42'
      },
    }, undefined, (host) => {
      host.getFileSystemManager = () => {
        nativeReads++
        throw new Error('unexpected native file read')
      }
    })
    await expect(custom.assets.loadJson('virtual:market', value => typeof value === 'number' ? value * 2 : 0)).resolves.toBe(84)
    await expect(custom.assets.loadJson('virtual:unreadable')).rejects.toBe(unreadable)
    await expect(custom.assets.loadJson('virtual:broken')).rejects.toBeInstanceOf(SyntaxError)
    await expect(custom.assets.loadJson('virtual:market', () => {
      throw invalid
    })).rejects.toBe(invalid)
    expect(nativeReads).toBe(0)
    custom.stop()
  })

  it('rejects reads and async decoders still pending when the session stops', async () => {
    let finishRead!: (text: string) => void
    let finishDecode!: (value: number) => void
    let ranAfterStop = false
    const read = new Promise<string>((resolve) => {
      finishRead = resolve
    })
    const decode = new Promise<number>((resolve) => {
      finishDecode = resolve
    })
    const session = fixture({ readAssetText: path => path === 'queued' ? read : '7' })
    const reading = session.assets.loadJson('queued', () => {
      ranAfterStop = true
    })
    const decoding = session.assets.loadJson('ready', () => decode)
    await Promise.resolve()
    const pending = [reading, decoding].map((result, index) =>
      expect(result).rejects.toThrow(`Game stopped before loading JSON: ${index === 0 ? 'queued' : 'ready'}`))
    session.stop()
    await Promise.all(pending)
    finishRead('4')
    finishDecode(21)
    await Promise.resolve()
    expect(ranAfterStop).toBe(false)
    await expect(session.assets.loadJson('late')).rejects.toThrow('after the game stops')
  })

  it('returns the native font family, shares successful requests and retries missing fonts', async () => {
    const calls: string[] = []
    const session = fixture({}, undefined, (host) => {
      host.loadFont = function (path) {
        expect(this).toBe(host)
        calls.push(path)
        return calls.length === 1 ? null : 'Wevu Ember Digits'
      }
    })
    const path = 'assets/ember-digits.ttf'
    await expect(session.assets.loadFont(path)).resolves.toBeNull()
    const retry = session.assets.loadFont(path)
    expect(session.assets.loadFont(path)).toBe(retry)
    await expect(retry).resolves.toBe('Wevu Ember Digits')
    await expect(session.assets.loadFont(path)).resolves.toBe('Wevu Ember Digits')
    expect(calls).toEqual([path, path])
    session.stop()
    await expect(session.assets.loadFont(path)).rejects.toThrow('after the game stops')
  })

  it('keeps the remote font cache separate and installs only successful native downloads', async () => {
    const url = 'https://assets.example/fonts/digits.ttf'
    const register = vi.fn<NonNullable<MiniGameHost['loadFont']>>()
      .mockReturnValueOnce(null)
      .mockReturnValueOnce('Remote Digits')
    const download = vi.fn<NonNullable<MiniGameHost['downloadFile']>>(({ url: source, success }) => {
      success({ statusCode: source === url ? 200 : 404, tempFilePath: 'wxfile://tmp/digits.ttf' })
    })
    const local = vi.fn(() => 'Local Digits')
    const session = fixture({ loadFont: local }, undefined, (host) => {
      host.supportsDownloadedFonts = true
      host.loadFont = register
      host.downloadFile = download
    })
    try {
      await expect(session.assets.loadFont(url)).resolves.toBe('Local Digits')
      const first = session.assets.loadFont({ url })
      expect(session.assets.loadFont({ url })).toBe(first)
      await expect(first).resolves.toBeNull()
      await expect(session.assets.loadFont({ url })).resolves.toBe('Remote Digits')
      await expect(session.assets.loadFont({ url })).resolves.toBe('Remote Digits')
      await expect(session.assets.loadFont({ url: 'https://assets.example/missing.ttf' })).rejects.toMatchObject({ statusCode: 404 })
      await expect(session.assets.loadFont({ url: 'http://assets.example/digits.ttf' })).rejects.toThrow('absolute HTTPS URL')
      expect(register.mock.calls).toEqual([['wxfile://tmp/digits.ttf'], ['wxfile://tmp/digits.ttf']])
      expect(download.mock.calls.map(([request]) => request.url)).toEqual([url, url, 'https://assets.example/missing.ttf'])
      expect(local).toHaveBeenCalledExactlyOnceWith(url)
    }
    finally {
      session.stop()
    }
  })

  it('does not download a remote font when the host only supports packaged fonts', async () => {
    const download = vi.fn()
    const session = fixture({}, undefined, (host) => {
      host.loadFont = () => 'Packaged Font'
      host.downloadFile = download
    })
    try {
      await expect(session.assets.loadFont({ url: 'https://assets.example/title.ttf' })).resolves.toBeNull()
      await expect(session.assets.loadFont('assets/title.ttf')).resolves.toBe('Packaged Font')
      expect(download).not.toHaveBeenCalled()
    }
    finally {
      session.stop()
    }
  })

  it('loads the first usable font in order across remote and packaged candidates', async () => {
    const url = 'https://assets.example/fonts/title.woff2'
    const calls: string[] = []
    const session = fixture({}, undefined, (host) => {
      host.supportsDownloadedFonts = true
      host.downloadFile = ({ url, success }) => {
        calls.push(url)
        success({ statusCode: 404, tempFilePath: 'wxfile://tmp/missing.ttf' })
      }
      host.loadFont = (path) => {
        calls.push(path)
        return path === 'assets/title.ttf' ? 'Packaged Title' : null
      }
    })
    try {
      await expect(session.assets.loadFont([
        { url },
        { url },
        'assets/unsupported.woff2',
        'assets/unsupported.woff2',
        'assets/title.ttf',
        'assets/unused.ttf',
      ])).resolves.toBe('Packaged Title')
      await expect(session.assets.loadFont('assets/title.ttf')).resolves.toBe('Packaged Title')
      expect(calls).toEqual([url, 'assets/unsupported.woff2', 'assets/title.ttf'])
    }
    finally {
      session.stop()
    }
  })

  it('validates the whole font list and distinguishes missing fonts from loader failures', async () => {
    const decodeError = new Error('Invalid font bytes')
    const downloadError = new Error('Font download failed')
    const local = vi.fn((path: string) => {
      if (path === 'assets/broken.ttf') {
        throw decodeError
      }
      return null
    })
    const remote = vi.fn(async () => {
      throw downloadError
    })
    const session = fixture({ loadFont: local, loadRemoteFont: remote })
    try {
      await expect(session.assets.loadFont([])).rejects.toThrow('font candidates must not be empty')
      await expect(session.assets.loadFont(['assets/title.ttf', ''])).rejects.toThrow('non-empty strings or HTTPS sources')
      await expect(session.assets.loadFont(['assets/title.ttf', { url: 'http://assets.example/title.ttf' }])).rejects.toThrow('absolute HTTPS URL')
      expect(local).not.toHaveBeenCalled()
      expect(remote).not.toHaveBeenCalled()
      await expect(session.assets.loadFont(['assets/missing.ttf'])).resolves.toBeNull()
      await expect(session.assets.loadFont([
        'assets/missing.ttf',
        { url: 'https://assets.example/fonts/title.ttf' },
        'assets/broken.ttf',
      ])).rejects.toMatchObject({ cause: [downloadError, decodeError] })
    }
    finally {
      session.stop()
    }
  })

  it.each(['pending', 'unsupported'])('does not start the next font candidate when stopped with a %s remote font', async (status) => {
    let finish: ((value: string | null) => void) | undefined
    const local = vi.fn(() => 'Too late')
    const session = fixture({
      loadFont: local,
      loadRemoteFont: status === 'pending'
        ? () => new Promise((resolve) => {
            finish = resolve
          })
        : undefined,
    })
    const pending = expect(session.assets.loadFont([
      { url: 'https://assets.example/fonts/title.ttf' },
      'assets/title.ttf',
    ])).rejects.toThrow('Game stopped before loading font')
    session.stop()
    finish?.(null)
    await pending
    expect(local).not.toHaveBeenCalled()
  })

  it.each([false, true])('never registers a native font after stop (download completed: %s)', async (completed) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let finish!: Parameters<Download>[0]['success']
    const abort = vi.fn()
    const register = vi.fn(() => 'Too late')
    const session = fixture({}, undefined, (host) => {
      host.supportsDownloadedFonts = true
      host.loadFont = register
      host.downloadFile = ({ success }) => {
        finish = success
        return { abort }
      }
    })
    const response = { statusCode: 200, tempFilePath: 'wxfile://tmp/digits.ttf' }
    const pending = expect(session.assets.loadFont({ url: 'https://assets.example/digits.ttf' })).rejects.toThrow('Game stopped before loading font')
    if (completed) {
      finish(response)
    }
    session.stop()
    if (!completed) {
      finish(response)
    }
    await pending
    expect(abort).toHaveBeenCalledTimes(completed ? 0 : 1)
    expect(register).not.toHaveBeenCalled()
  })

  it('uses a caller-supplied async resolver, preserves loader errors and cancels outstanding loads', async () => {
    const error = new Error('Font resource unavailable')
    let retries = 0
    let complete!: (family: string) => void
    const source = new Promise<string>((resolve) => {
      complete = resolve
    })
    const session = fixture({
      loadFont(path) {
        if (path !== 'virtual:retry') {
          return source
        }
        return retries++ === 0 ? Promise.reject(error) : Promise.resolve('Provided family')
      },
    }, undefined, (host) => {
      host.loadFont = () => 'Native instead of custom'
    })
    await expect(session.assets.loadFont('')).rejects.toThrow('must not be empty')
    await expect(session.assets.loadFont('virtual:retry')).rejects.toBe(error)
    await expect(session.assets.loadFont('virtual:retry')).resolves.toBe('Provided family')
    const pending = session.assets.loadFont('virtual:score')
    expect(session.assets.loadFont('virtual:score')).toBe(pending)
    const rejected = expect(pending).rejects.toThrow('Game stopped before loading font')
    session.stop()
    complete('Too late to use')
    await rejected
    const unsupported = fixture()
    await expect(unsupported.assets.loadFont('assets/score.ttf')).resolves.toBeNull()
    unsupported.stop()
  })

  it('maps wheel position using the current layout while preserving deltas and optional units', () => {
    const event = { x: 27, y: 81, deltaX: -0.25, deltaY: 17.5, deltaZ: 2, timeStamp: 41 }
    const first = { ...event }
    const captured: MiniGameWheelEvent[] = []
    const external = () => {}
    const listeners = new Set<(event: MiniGameWheelEvent) => void>([external])
    let dispatchOwned!: (event: MiniGameWheelEvent) => void
    const session = fixture({}, undefined, (host, game) => {
      game.frameMode = 'on-demand'
      game.wheelInput = function (wheel) {
        expect(this).toBe(game)
        captured.push(wheel)
      }
      host.onWheel = (listener) => {
        dispatchOwned = listener
        listeners.add(listener)
      }
      host.offWheel = listener => listeners.delete(listener)
    })
    session.draw(0)
    dispatchOwned(event)
    event.deltaY = -6.75
    event.timeStamp = 42
    expect(captured).toEqual([first])
    expect(session.pendingFrames()).toBe(0)
    session.changeHeight(320)
    session.draw(10)
    session.hide()
    dispatchOwned(event)
    session.show()
    dispatchOwned({ ...event, deltaMode: 1 })
    expect(captured).toStrictEqual([first, { ...event, x: 54, y: 162, deltaMode: 1 }])
    expect(session.touches).toEqual([])
    session.stop()
    dispatchOwned(event)
    expect(captured).toHaveLength(2)
    expect([...listeners]).toEqual([external])
  })

  it('maps native mouse position independently of touch, keeping raw buttons, movement and timestamps', () => {
    const moves: MiniGameMouseMoveEvent[] = []
    const buttons: [string, MiniGameMouseButtonEvent][] = []
    const external = () => {}
    const owned = new Set<(event: MiniGameMouseMoveEvent) => void>([external])
    let dispatchMove!: (event: MiniGameMouseMoveEvent) => void
    let dispatchDown!: (event: MiniGameMouseButtonEvent) => void
    let dispatchUp!: (event: MiniGameMouseButtonEvent) => void
    let detachButtons = 0
    const mouse: MiniGameMouseInput = {
      move(event) {
        expect(this).toBe(mouse)
        moves.push(event)
      },
      down: event => buttons.push(['down', event]),
      up: event => buttons.push(['up', event]),
    }
    const session = fixture({ layout: window => ({ scale: window.windowHeight > 400 ? 0.5 : 1.5 }) }, undefined, (host, game) => {
      game.frameMode = 'on-demand'
      game.mouseInput = mouse
      host.onMouseMove = function (listener) {
        expect(this).toBe(host)
        dispatchMove = listener
        owned.add(listener)
      }
      host.offMouseMove = function (listener) {
        expect(this).toBe(host)
        owned.delete(listener)
      }
      host.onMouseDown = (listener) => {
        dispatchDown = listener
      }
      host.offMouseDown = (listener) => {
        expect(listener).toBe(dispatchDown)
        detachButtons++
      }
      host.onMouseUp = (listener) => {
        dispatchUp = listener
      }
      host.offMouseUp = (listener) => {
        expect(listener).toBe(dispatchUp)
        detachButtons++
      }
    })
    const sample = { x: 30, y: 90, movementX: 2.5, movementY: -7, timeStamp: 41 }
    const button = { x: 30, y: 90, button: 2, timeStamp: 42 }
    session.draw(0)
    dispatchMove(sample)
    dispatchDown(button)
    session.tap(30, 90)
    expect(session.pendingFrames()).toBe(0)
    session.changeHeight(320)
    session.draw(10)
    session.hide()
    dispatchMove(sample)
    dispatchUp(button)
    session.show()
    dispatchMove(sample)
    dispatchUp({ ...button, button: 4 })
    session.stop()
    dispatchMove(sample)
    dispatchDown(button)
    expect(moves).toEqual([{ ...sample, x: 60, y: 180 }, { ...sample, x: 20, y: 60 }])
    expect(buttons).toEqual([['down', { ...button, x: 60, y: 180 }], ['up', { ...button, button: 4, x: 20, y: 60 }]])
    expect(session.touches).toEqual([['start', 60, 180, 1], ['cancel', 60, 180, 1]])
    expect([...owned]).toEqual([external])
    expect(detachButtons).toBe(2)
  })

  it('keeps each mouse capability independent when other handlers or teardown peers are missing', () => {
    const onMove = vi.fn()
    const offMove = vi.fn()
    const onDown = vi.fn()
    const onUp = vi.fn()
    const offUp = vi.fn()
    const moved = vi.fn()
    const pressed = vi.fn()
    const session = fixture({}, undefined, (host, game) => {
      game.mouseInput = { move: moved, down: pressed }
      host.onMouseMove = onMove
      host.offMouseMove = offMove
      host.onMouseDown = onDown
      host.onMouseUp = onUp
      host.offMouseUp = offUp
    })
    const event = { x: 42, y: 70, movementX: 2, movementY: -1, timeStamp: 100 }
    const callback = onMove.mock.calls[0][0]
    callback(event)
    expect(moved).toHaveBeenCalledExactlyOnceWith(event)
    expect(onDown).not.toHaveBeenCalled()
    expect(onUp).not.toHaveBeenCalled()
    session.stop()
    expect(offMove).toHaveBeenCalledExactlyOnceWith(callback)
    expect(offUp).not.toHaveBeenCalled()
  })

  it('removes all owned mouse listeners when a later subscription and its removal both throw', () => {
    const registerFailure = new Error('mousedown registration failed')
    const external = () => {}
    const listeners = new Set<(event: MiniGameMouseMoveEvent) => void>([external])
    const moved = vi.fn()
    let stale!: (event: MiniGameMouseMoveEvent) => void
    let count!: () => number
    expect(() => fixture({}, undefined, (host, game, active) => {
      count = active
      game.mouseInput = { move: moved, down() {} }
      host.onMouseMove = (listener) => {
        stale = listener
        listeners.add(listener)
      }
      host.offMouseMove = (listener) => {
        listener({ x: 1, y: 2, movementX: 3, movementY: 4, timeStamp: 5 })
        listeners.delete(listener)
      }
      host.onMouseDown = () => {
        throw registerFailure
      }
      host.offMouseDown = () => {
        throw new Error('not yet registered')
      }
    })).toThrow(registerFailure)
    stale({ x: 0, y: 0, movementX: 0, movementY: 0, timeStamp: 0 })
    expect(moved).not.toHaveBeenCalled()
    expect([...listeners]).toEqual([external])
    expect(count()).toBe(0)
  })

  it('coalesces manual layout requests, measuring before the next on-demand draw without a second frame', () => {
    let width = 360
    const order: string[] = []
    const session = fixture({
      onCreate: assets => assets.invalidateLayout(),
    }, () => order.push('draw'), (host, game) => {
      const windowInfo = host.getWindowInfo
      host.getWindowInfo = () => {
        order.push('read')
        return { ...windowInfo(), windowWidth: width }
      }
      game.frameMode = 'on-demand'
      const resize = game.resize
      game.resize = (view) => {
        order.push(`resize:${view.width}`)
        resize(view)
      }
    })
    try {
      session.draw(0)
      expect(order).toEqual(['read', 'resize:360', 'draw'])
      session.tap(20, 60)
      width = 480
      session.assets.invalidateLayout()
      session.assets.invalidateLayout()
      session.assets.invalidate()
      expect(session.pendingFrames()).toBe(1)
      expect(order).toHaveLength(3)
      session.draw(10)
      expect(order).toEqual(['read', 'resize:360', 'draw', 'read', 'resize:480', 'draw'])
      expect(session.touches).toEqual([['start', 20, 60, 1], ['cancel', 20, 60, 1]])
      expect(session.pendingFrames()).toBe(0)
      session.assets.invalidateLayout()
      session.draw(20)
      expect(order.slice(-2)).toEqual(['read', 'draw'])
      expect(session.viewports.map(view => view.width)).toEqual([360, 480])
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it('lets native resize or resume satisfy a pending layout request and ignores a retired frame after stop', () => {
    let reads = 0
    const session = fixture({}, undefined, (host, game) => {
      const windowInfo = host.getWindowInfo
      host.getWindowInfo = () => {
        reads++
        return windowInfo()
      }
      game.frameMode = 'on-demand'
    })
    session.draw(0)
    session.hide()
    session.assets.invalidateLayout()
    expect(reads).toBe(1)
    expect(session.pendingFrames()).toBe(0)
    session.show()
    session.draw(10)
    expect(reads).toBe(2)
    session.assets.invalidateLayout()
    session.changeWidth(400)
    expect(session.viewports.map(view => view.width)).toEqual([360, 400])
    session.draw(20)
    expect(reads).toBe(3)
    session.assets.invalidateLayout()
    const retired = session.dequeueFrame()
    session.stop()
    retired()
    session.assets.invalidateLayout()
    expect(reads).toBe(3)
    expect(session.pendingFrames()).toBe(0)
  })

  it('keeps a new layout request made during resize for the following frame', () => {
    let topInset = 10
    let requestNextLayout: (() => void) | undefined
    const session = fixture({ layout: () => ({ topInset }) }, undefined, (_, game) => {
      game.frameMode = 'on-demand'
      const resize = game.resize
      game.resize = (view) => {
        resize(view)
        if (view.topInset === 20) {
          topInset = 30
          requestNextLayout?.()
        }
      }
    })
    try {
      session.draw(0)
      requestNextLayout = session.assets.invalidateLayout
      topInset = 20
      requestNextLayout()
      session.draw(10)
      expect(session.viewports.map(view => view.topInset)).toEqual([10, 20])
      expect(session.pendingFrames()).toBe(1)
      session.draw(20)
      expect(session.viewports.map(view => view.topInset)).toEqual([10, 20, 30])
      expect(session.pendingFrames()).toBe(0)
    }
    finally {
      session.stop()
    }
  })

  it('does not draw a frame if a requested layout stops the game while measuring', () => {
    let close: (() => void) | undefined
    const session = fixture({}, undefined, (host, game) => {
      const windowInfo = host.getWindowInfo
      host.getWindowInfo = () => {
        close?.()
        return windowInfo()
      }
      game.frameMode = 'on-demand'
    })
    session.draw(0)
    close = session.stop
    session.assets.invalidateLayout()
    session.draw(10)
    expect(session.seconds).toEqual([0])
    expect(session.disposed()).toBe(1)
    expect(session.pendingFrames()).toBe(0)
  })

  it('shares the custom layout between rendering, touch and wheel, and cancels touches in their old coordinates', () => {
    const wheel = { x: 30, y: 90, deltaX: 1, deltaY: -2, deltaZ: 3, timeStamp: 42 }
    let onWheel!: (event: MiniGameWheelEvent) => void
    const captured: MiniGameWheelEvent[] = []
    const session = fixture({
      layout(window, menu) {
        return {
          topInset: window.windowHeight > 400 ? (menu?.bottom ?? 0) - (window.screenTop ?? 0) : 0,
          bottomInset: 0,
          leftInset: window.safeArea?.left,
          rightInset: window.windowWidth - (window.safeArea?.right ?? window.windowWidth),
          scale: window.foldState === 'folded' ? 0.5 : 1.5,
          pixelRatio: 2.5,
        }
      },
    }, undefined, (host, game) => {
      const read = host.getWindowInfo
      host.getWindowInfo = () => {
        const window = read()
        return {
          ...window,
          safeArea: { top: 42, bottom: 690, left: 12, right: 330 },
          foldState: window.windowHeight > 400 ? 'folded' : 'unfolded',
        }
      }
      game.frameMode = 'on-demand'
      game.wheelInput = event => captured.push(event)
      host.onWheel = (listener) => {
        onWheel = listener
      }
      host.offWheel = () => {}
    })
    expect(session.viewports).toEqual([{ width: 720, height: 1440, pixelRatio: 1.25, topInset: 116, bottomInset: 0, leftInset: 24, rightInset: 60 }])
    session.draw(0)
    session.tap(30, 90)
    session.changeHeight(720)
    expect(session.pendingFrames()).toBe(0)
    onWheel(wheel)
    session.changeHeight(300)
    session.move(60, 120)
    session.touch('start', 30, 90)
    onWheel(wheel)
    expect(session.viewports.at(-1)).toEqual({ width: 240, height: 200, pixelRatio: 3.75, topInset: 0, bottomInset: 0, leftInset: 8, rightInset: 20 })
    expect(session.touches).toEqual([['start', 60, 180, 1], ['cancel', 60, 180, 1], ['start', 20, 60, 1]])
    expect(captured).toEqual([{ ...wheel, x: 60, y: 180 }, { ...wheel, x: 20, y: 60 }])
    expect(session.pendingFrames()).toBe(1)
    session.stop()
  })

  it('applies custom inset changes at the same window size and does not expose mixed input coordinates during nested resize', () => {
    let topInset = 6
    let scale = 0.75
    const wheel = { x: 30, y: 60, deltaX: 0, deltaY: 1, deltaZ: 0, timeStamp: 10 }
    const wheelEvents: MiniGameWheelEvent[] = []
    let emitWheel!: (event: MiniGameWheelEvent) => void
    let emitResize!: () => void
    let nestedUpdate!: (viewport: MiniGameViewport) => void
    const session = fixture({ layout: () => ({ topInset, scale }) }, undefined, (host, game) => {
      const record = game.resize
      game.resize = (viewport) => {
        record(viewport)
        nestedUpdate?.(viewport)
      }
      const watch = host.onWindowResize!
      host.onWindowResize = (listener) => {
        emitResize = listener
        watch(listener)
      }
      host.onWheel = (listener) => {
        emitWheel = listener
      }
      host.offWheel = () => {}
      game.wheelInput = point => wheelEvents.push(point)
    })
    session.tap(30, 60)
    topInset = 9
    nestedUpdate = (viewport) => {
      if (viewport.topInset === 12) {
        topInset = 15
        scale = 1.5
        session.touch('move', 60, 120)
        emitWheel(wheel)
        emitResize()
      }
    }
    emitResize()
    session.tap(30, 60)
    emitWheel(wheel)
    expect(session.viewports.map(view => view.topInset)).toEqual([8, 12, 10])
    expect(session.touches).toEqual([['start', 40, 80, 1], ['cancel', 40, 80, 1], ['start', 20, 40, 1]])
    expect(wheelEvents).toEqual([{ ...wheel, x: 20, y: 40 }])
    session.stop()
  })

  it('uses the selected insets in the default scale and supports a missing capsule function', () => {
    const session = fixture({
      layout(window, capsule) {
        expect(capsule).toBeUndefined()
        return window.windowHeight === 300 ? { topInset: 0, bottomInset: 0 } : undefined
      },
    }, undefined, (host) => { delete host.getMenuButtonBoundingClientRect })
    expect(session.viewports.at(-1)).toEqual({ width: 360, height: 720, pixelRatio: 2, topInset: 44, bottomInset: 14 })
    session.changeHeight(300)
    expect(session.viewports.at(-1)).toEqual({ width: 576, height: 480, pixelRatio: 1.25, topInset: 0, bottomInset: 0 })
    session.stop()
  })

  it.each([
    [{ scale: 0 }, /scale/],
    [{ scale: Number.MIN_VALUE }, /viewport/],
    [{ pixelRatio: Infinity }, /pixelRatio/],
    [{ pixelRatio: Number.MAX_VALUE }, /viewport/],
    [{ topInset: -1 }, /topInset/],
    [{ rightInset: NaN }, /rightInset/],
  ] as const)('rejects invalid layout without replacing the last usable coordinates: %j', (candidate, reason) => {
    let override = false
    const session = fixture({ layout: () => override ? candidate : undefined })
    override = true
    expect(() => session.changeHeight(300)).toThrow(reason)
    session.tap(30, 60)
    expect(session.touches).toEqual([['start', 30, 60, 1]])
    expect(session.viewports.at(-1)?.height).toBe(720)
    session.stop()
  })

  it('stays paused after an invalid foreground layout and retries a valid show at the same size', () => {
    let invalid = false
    const entries: [MiniGameEntry | undefined, string][] = []
    const session = fixture({ layout: () => invalid ? { scale: 0 } : undefined }, undefined, (_host, game) => {
      game.frameMode = 'on-demand'
      game.enter = (entry, reason) => entries.push([entry, reason])
    })
    session.draw(0)
    session.hide()
    invalid = true
    expect(() => session.show({ query: { route: 'rejected' } })).toThrow('layout scale')
    session.tap(30, 60)
    expect(session.touches).toEqual([])
    expect(session.pendingFrames()).toBe(0)
    expect(entries).toEqual([[undefined, 'start']])
    invalid = false
    const entry = { query: { route: 'valid' } }
    session.show(entry)
    session.tap(30, 60)
    expect(entries).toEqual([[undefined, 'start'], [entry, 'resume']])
    expect(session.touches).toEqual([['start', 30, 60, 1]])
    expect(session.pendingFrames()).toBe(1)
    session.draw(10_000)
    expect(session.seconds).toEqual([0, 0])
    session.stop()
  })

  it.each(['no game callback', 'no register', 'no unregister'])('does not subscribe to wheel input with %s', (missing) => {
    const registrations: string[] = []
    const session = fixture({}, undefined, (host, game) => {
      if (missing !== 'no game callback') {
        game.wheelInput = () => {}
      }
      if (missing !== 'no register') {
        host.onWheel = () => registrations.push('register')
      }
      if (missing !== 'no unregister') {
        host.offWheel = () => registrations.push('unregister')
      }
    })
    session.stop()
    expect(registrations).toEqual([])
  })

  it.each([false, true])('rolls back a wheel registration failure (listener was added: %s)', (added) => {
    type Listener = (event: MiniGameWheelEvent) => void
    const unrelated: Listener = () => {}
    const listeners = new Set([unrelated])
    let activeLifecycleListeners: (() => number) | undefined
    let disposed = false
    const order: string[] = []
    const failure = new Error('wheel registration failed')
    expect(() => fixture({}, undefined, (host, game, count) => {
      activeLifecycleListeners = count
      game.wheelInput = () => {}
      game.dispose = () => {
        order.push('dispose')
        disposed = true
      }
      host.onWheel = (listener) => {
        if (added) {
          listeners.add(listener)
        }
        throw failure
      }
      host.offWheel = (listener) => {
        order.push('detach')
        if (disposed) {
          throw new Error('native event source already closed')
        }
        if (!listeners.delete(listener)) {
          throw new Error('not a registered listener')
        }
      }
    })).toThrow(failure)
    expect([...listeners]).toEqual([unrelated])
    expect(activeLifecycleListeners?.()).toBe(0)
    expect(disposed).toBe(true)
    expect(order).toEqual(['detach', 'dispose'])
  })

  it('detaches wheel input even if game disposal fails', () => {
    type Listener = (event: MiniGameWheelEvent) => void
    const listeners = new Set<Listener>()
    const failure = new Error('game disposal failed')
    const session = fixture({}, undefined, (host, game) => {
      game.wheelInput = () => {}
      game.dispose = () => {
        throw failure
      }
      host.onWheel = listener => listeners.add(listener)
      host.offWheel = listener => listeners.delete(listener)
    })
    expect(() => session.stop()).toThrow(failure)
    expect([...listeners]).toEqual([])
  })

  it('returns listeners before a game closes its custom mouse event source', () => {
    const events = new Set<(event: MiniGameMouseMoveEvent) => void>()
    let closed = false
    const session = fixture({}, undefined, (host, game) => {
      game.mouseInput = { move() {} }
      host.onMouseMove = callback => events.add(callback)
      host.offMouseMove = (callback) => {
        if (closed) {
          throw new Error('event source already closed')
        }
        events.delete(callback)
      }
      game.dispose = () => {
        closed = true
      }
    })
    session.stop()
    expect(events.size).toBe(0)
    expect(closed).toBe(true)
  })

  it('preserves the game shutdown error if native mouse removal also fails', () => {
    const failure = new Error('game dispose failed')
    const events = new Set<(event: MiniGameMouseMoveEvent) => void>()
    const session = fixture({}, undefined, (host, game) => {
      game.mouseInput = { move() {} }
      game.dispose = () => {
        throw failure
      }
      host.onMouseMove = callback => events.add(callback)
      host.offMouseMove = (callback) => {
        events.delete(callback)
        throw new Error('native mouse removal also failed')
      }
    })
    expect(() => session.stop()).toThrow(failure)
    expect(events.size).toBe(0)
  })

  it('allocates native offscreen canvases only on request and never after stopping', () => {
    const makeCanvas = (): CanvasTarget => ({ width: 1, height: 1, getContext: () => null })
    const screen = makeCanvas()
    const firstLayer = makeCanvas()
    const secondLayer = makeCanvas()
    const notRequested = makeCanvas()
    const allocations = [screen, firstLayer, secondLayer, notRequested]
    const session = fixture({}, undefined, (host) => {
      host.createCanvas = () => allocations.shift()!
    })
    expect(session.screen).toBe(screen)
    expect(allocations).toEqual([firstLayer, secondLayer, notRequested])
    expect(session.assets.createOffscreenCanvas({ type: 'webgl', width: 20, height: 12 })).toBe(firstLayer)
    expect([firstLayer.width, firstLayer.height]).toEqual([20, 12])
    expect(session.assets.createOffscreenCanvas()).toBe(secondLayer)
    expect([secondLayer.width, secondLayer.height]).toEqual([1, 1])
    session.stop()
    expect(session.assets.createOffscreenCanvas()).toBeUndefined()
    expect(allocations).toEqual([notRequested])
  })

  it('keeps a caller-owned screen out of offscreen allocation and allows an independent factory', () => {
    const screen = { width: 360, height: 720, getContext: () => null }
    const layer = { width: 1, height: 1, getContext: () => null }
    let nativeCalls = 0
    const useHost = (host: MiniGameHost) => {
      host.createCanvas = () => {
        nativeCalls++
        return layer
      }
    }
    const provided = fixture({ canvas: screen }, undefined, useHost)
    expect(provided.assets.createOffscreenCanvas()).toBeUndefined()
    provided.stop()

    let next = 0
    const values = [layer, screen, undefined]
    const requests: unknown[] = []
    let legacyCalls = 0
    const custom = fixture({
      canvas: screen,
      createOffscreenCanvas: () => {
        legacyCalls++
        return layer
      },
      offscreenCanvasFactory(options) {
        requests.push(options)
        if (next === values.length) {
          throw new Error('Canvas allocation failed')
        }
        return values[next++]
      },
    }, undefined, useHost)
    expect(custom.screen).toBe(screen)
    const requested = { type: 'webgl', width: 120, height: 0 } as const
    expect(custom.assets.createOffscreenCanvas({ width: 1.5 })).toBeUndefined()
    expect(custom.assets.createOffscreenCanvas(requested)).toBe(layer)
    expect(requests[0]).toBe(requested)
    expect([layer.width, layer.height]).toEqual([120, 0])
    expect(custom.assets.createOffscreenCanvas({ width: 10, height: 10 })).toBeUndefined()
    expect([screen.width, screen.height]).toEqual([360, 720])
    expect(custom.assets.createOffscreenCanvas()).toBeUndefined()
    expect(custom.assets.createOffscreenCanvas()).toBeUndefined()
    expect(nativeCalls).toBe(0)
    expect(legacyCalls).toBe(0)
    custom.stop()
  })

  it('does not pass an options object to a pre-existing positional offscreen factory', () => {
    const requests: [number, number][] = []
    const game = fixture({
      createOffscreenCanvas(width = 1, height = 2) {
        requests.push([width, height])
        return { width, height, getContext: () => null }
      },
    })
    const layer = game.assets.createOffscreenCanvas({ type: '2d', width: 8, height: 6 })
    expect([layer?.width, layer?.height]).toEqual([8, 6])
    expect(requests).toEqual([[1, 2]])
    game.stop()
  })

  it('does not expose a canvas whose backing size is refused or whose game stopped during allocation', () => {
    const refusesWidth: CanvasTarget = {
      get width() { return 1 },
      set width(_value: number) {},
      height: 1,
      getContext: () => null,
    }
    let allocate = () => refusesWidth
    const game = fixture({ createOffscreenCanvas: () => allocate() })
    expect(game.assets.createOffscreenCanvas({ width: 5 })).toBeUndefined()
    const unowned = { width: 1, height: 1, getContext: () => null }
    allocate = () => {
      game.stop()
      return unowned
    }
    expect(game.assets.createOffscreenCanvas({ width: 3, height: 3 })).toBeUndefined()
    expect([unowned.width, unowned.height]).toEqual([1, 1])
  })

  it('rolls back already registered host listeners when startup fails', () => {
    const failure = new Error('native listener registration failed')
    let readListeners: (() => number) | undefined
    let disposed = 0
    expect(() => fixture({}, undefined, (host, game, count) => {
      readListeners = count
      game.dispose = () => {
        disposed++
      }
      host.onTouchCancel = () => {
        throw failure
      }
    })).toThrow(failure)
    expect(readListeners?.()).toBe(0)
    expect(disposed).toBe(1)
  })

  it('creates live menu cards only while visible and removes only its own native share listener', () => {
    const external = () => ({ title: 'another feature' })
    const listeners = new Set<() => MiniGameNativeShareCard>([external])
    let activeBridge = 1
    let reads = 0
    const game = fixture({}, undefined, (host, game) => {
      host.onShareAppMessage = listener => listeners.add(listener)
      host.offShareAppMessage = listener => listeners.delete(listener)
      game.share = () => {
        reads++
        return { query: { bridge: activeBridge } }
      }
    })
    expect(reads).toBe(0)
    const share = [...listeners][1]
    expect(share()).toEqual({ query: 'bridge=1' })
    activeBridge = 2
    game.hide()
    expect(share()).toEqual({})
    game.show()
    expect(share()).toEqual({ query: 'bridge=2' })
    game.stop()
    game.stop()
    expect([...listeners]).toEqual([external])
    expect(share()).toEqual({})
    expect(reads).toBe(2)
  })

  it('removes its own share handler if native startup fails after registering it', () => {
    const external = () => ({ title: 'another feature' })
    const active = new Set<() => MiniGameNativeShareCard>([external])
    const error = new Error('window listener unavailable')
    expect(() => fixture({}, undefined, (host, game) => {
      host.onShareAppMessage = listener => active.add(listener)
      host.offShareAppMessage = listener => active.delete(listener)
      host.onWindowResize = () => {
        throw error
      }
      game.share = () => ({ title: 'challenge' })
    })).toThrow(error)
    expect([...active]).toEqual([external])
  })

  it('applies the most recent native entry once before the first frame and forwards fresh entries on resume', () => {
    const launch = { scene: 1036, query: { level: 'entry' }, referrerInfo: { appId: 'partner', extraData: { mode: 'challenge' } } }
    const incoming = { scene: 1037, query: { level: 'second' } }
    const order: string[] = []
    const host = fixture({}, () => order.push('frame'), (host, game) => {
      const { onShow } = host
      host.onShow = (callback) => {
        onShow(callback)
        callback(incoming)
      }
      host.getEnterOptionsSync = () => launch
      host.getLaunchOptionsSync = () => {
        throw new Error('should use the current entry instead of the original launch')
      }
      const resize = game.resize
      game.resize = (viewport) => {
        resize(viewport)
        order.push('resize')
      }
      game.enter = (entry, reason) => {
        if (reason === 'start') {
          expect(entry).toBe(launch)
        }
        order.push(`${reason}:${entry?.query?.level ?? ''}`)
      }
    })
    host.show(incoming)
    host.draw(100)
    host.hide()
    host.show(incoming)
    host.show(incoming)
    host.draw(200)
    host.hide()
    host.show()
    host.draw(300)
    host.stop()
    host.show(incoming)
    expect(order).toEqual(['resize', 'start:entry', 'frame', 'resume:second', 'frame', 'resume:', 'frame'])
  })

  it('uses a synchronous initial show payload on custom hosts and falls back to cold launch data', () => {
    const early = { query: { checkpoint: 'second' } }
    const legacy = { query: { checkpoint: 'first' } }
    const entries: Array<MiniGameEntry | undefined> = []
    const custom = fixture({}, undefined, (host, game) => {
      const onShow = host.onShow
      host.onShow = (callback) => {
        onShow(callback)
        callback(early)
        callback()
      }
      host.getLaunchOptionsSync = () => legacy
      game.enter = entry => entries.push(entry)
    })
    custom.stop()
    const oldHost = fixture({}, undefined, (host, game) => {
      host.getLaunchOptionsSync = () => legacy
      game.enter = entry => entries.push(entry)
    })
    oldHost.stop()
    expect(entries).toEqual([early, legacy])
  })

  it('delivers the start entry before the first clock request can trigger a resume', () => {
    const order: string[] = []
    let hide!: Parameters<MiniGameHost['onHide']>[0]
    let show!: Parameters<MiniGameHost['onShow']>[0]
    const game = fixture({
      onRequestFrame(sequence) {
        if (sequence === 1) {
          hide()
          show({ query: { checkpoint: 'resume' } })
        }
      },
    }, () => order.push('frame'), (host, instance) => {
      const { onHide, onShow } = host
      host.onHide = (callback) => {
        onHide(callback)
        hide = callback
      }
      host.onShow = (callback) => {
        onShow(callback)
        show = callback
      }
      host.getEnterOptionsSync = () => ({ query: { checkpoint: 'launch' } })
      instance.enter = (entry, reason) => order.push(`${reason}:${entry?.query?.checkpoint}`)
    })

    expect(game.pendingFrames()).toBe(1)
    game.draw(100)
    expect(order).toEqual(['start:launch', 'resume:resume', 'frame'])
    game.stop()
  })

  it('saves synchronously on suspension after cancelling frames and input, without disposing the game', () => {
    const records = new Map<string, unknown>()
    const order: string[] = []
    let context!: MiniGameContext
    const game = fixture({
      storage: {
        get: key => records.get(key),
        set: (key, value) => { records.set(key, value) },
        remove: (key) => { records.delete(key) },
      },
      onCancelFrame: () => order.push('cancel frame'),
      onCreate(assets) { context = assets },
    }, () => order.push('draw'), (_, instance) => {
      instance.input = kind => order.push(`input:${kind}`)
      instance.enter = (_, reason) => order.push(`enter:${reason}`)
      instance.suspend = function () {
        expect(this).toBe(instance)
        order.push('suspend')
        context.createSave('checkpoint', { decode: value => Number(value) }).write(2)
        context.invalidate()
      }
    })
    try {
      game.draw(0)
      game.tap()
      expect(records.size).toBe(0)
      game.hide()
      game.hide()
      game.tap()
      game.draw(50)
      expect(order).toEqual(['enter:start', 'draw', 'input:start', 'cancel frame', 'input:cancel', 'suspend'])
      expect(game.assets.createSave('checkpoint', { decode: value => Number(value) }).read()).toBe(2)
      expect(game.pendingFrames()).toBe(0)
      expect(game.disposed()).toBe(0)
      game.show()
      game.draw(100)
      expect(order.slice(-2)).toEqual(['enter:resume', 'draw'])
      game.stop()
      game.hide()
      expect(order.filter(event => event === 'suspend')).toHaveLength(1)
      expect(game.disposed()).toBe(1)
    }
    finally {
      game.stop()
    }
  })

  it.each(['resume', 'hide again', 'stop'])('does not deliver a stale suspension when cleanup triggers %s', (action) => {
    const order: string[] = []
    let onRetire: (() => void) | undefined
    const game = fixture({ onCancelFrame: () => onRetire?.() }, undefined, (_, instance) => {
      instance.enter = (_, reason) => order.push(reason)
      instance.suspend = () => order.push('suspend')
    })
    onRetire = () => {
      onRetire = undefined
      if (action === 'stop') {
        game.stop()
      }
      else {
        game.show()
        if (action === 'hide again') {
          game.hide()
        }
      }
    }
    try {
      game.hide()
      if (action === 'hide again') {
        expect(order).toEqual(['start', 'resume', 'suspend'])
        expect(game.pendingFrames()).toBe(0)
      }
      else if (action === 'resume') {
        expect(order).toEqual(['start', 'resume'])
        expect(game.pendingFrames()).toBe(1)
      }
      else {
        expect(order).toEqual(['start'])
        expect(game.disposed()).toBe(1)
      }
    }
    finally {
      game.stop()
    }
  })

  it.each(['nested hide', 'resize', 'native cancel'])('waits for the remaining touch cancellations after %s', (source) => {
    const held = new Set<number>()
    const saved: number[][] = []
    let background!: () => void
    const game = fixture({}, undefined, (_, instance) => {
      instance.multiTouch = true
      instance.input = (phase, _x, _y, id) => {
        if (phase === 'start') {
          held.add(id)
        }
        if (phase === 'cancel') {
          if (id === 1) {
            background()
          }
          held.delete(id)
        }
      }
      instance.suspend = () => saved.push([...held])
    })
    background = () => {
      if (source === 'nested hide') {
        game.show()
      }
      game.hide()
    }
    try {
      game.touch('start', 10, 20, 1)
      game.touch('start', 30, 40, 2)
      if (source === 'nested hide') {
        game.hide()
      }
      else if (source === 'resize') {
        game.changeWidth(450)
      }
      else {
        game.nativeTouch('cancel', { touches: [], changedTouches: [] })
      }
      expect(saved).toEqual([[]])
      expect(game.pendingFrames()).toBe(0)
    }
    finally {
      game.stop()
    }
  })

  it('waits for pending key cancellations when a blur callback hides the game', () => {
    let down!: (event: MiniGameNativeKeyEvent) => void
    let blur!: () => void
    let background!: () => void
    const held = new Set<string>()
    const saved: string[][] = []
    const game = fixture({}, undefined, (host, instance) => {
      host.onKeyDown = (listener) => {
        down = listener
      }
      host.offKeyDown = vi.fn()
      host.onKeyUp = vi.fn()
      host.offKeyUp = vi.fn()
      host.onKeyBlur = (listener) => {
        blur = listener
      }
      host.offKeyBlur = vi.fn()
      instance.keyInput = (phase, event) => {
        if (phase === 'down') {
          held.add(event.code)
        }
        if (phase === 'cancel') {
          if (event.code === 'KeyA') {
            background()
          }
          held.delete(event.code)
        }
      }
      instance.suspend = () => saved.push([...held])
    })
    background = game.hide
    try {
      down({ key: 'a', code: 'KeyA' })
      down({ key: 'b', code: 'KeyB' })
      blur()
      expect(saved).toEqual([[]])
      expect(game.pendingFrames()).toBe(0)
    }
    finally {
      game.stop()
    }
  })

  it.each(['resize', 'hide', 'nested hide', 'native cancel'])('preserves a %s input batch error without saving partial progress', (source) => {
    const failure = new Error('Interrupted touch cancellation')
    const suspend = vi.fn()
    let background!: () => void
    const game = fixture({}, undefined, (_, instance) => {
      instance.multiTouch = true
      instance.input = (phase) => {
        if (phase === 'cancel') {
          background()
          throw failure
        }
      }
      instance.suspend = suspend
    })
    background = () => {
      if (source === 'nested hide') {
        game.show()
      }
      if (source !== 'hide') {
        game.hide()
      }
    }
    try {
      game.touch('start', 10, 20, 1)
      game.touch('start', 30, 40, 2)
      expect(() => {
        if (source === 'resize') {
          game.changeWidth(450)
        }
        else if (source === 'native cancel') {
          game.nativeTouch('cancel', { touches: [], changedTouches: [] })
        }
        else {
          game.hide()
        }
      }).toThrow(failure)
      expect(suspend).not.toHaveBeenCalled()
      expect(game.pendingFrames()).toBe(0)
      game.show()
      game.hide()
      expect(suspend).toHaveBeenCalledTimes(1)
    }
    finally {
      game.stop()
    }
  })

  it('still notifies the game of suspension if cancelling a native frame fails', () => {
    const failure = new Error('Failed to cancel animation frame')
    const suspend = vi.fn()
    const game = fixture({
      onCancelFrame() {
        throw failure
      },
    }, undefined, (_, instance) => {
      instance.suspend = suspend
    })
    try {
      expect(() => game.hide()).toThrow(failure)
      game.hide()
      expect(suspend).toHaveBeenCalledTimes(1)
      expect(game.pendingFrames()).toBe(0)
    }
    finally {
      game.stop()
    }
  })

  it('can resume after surfacing an error thrown by the suspension callback', () => {
    const failure = new Error('Could not save checkpoint')
    const game = fixture({}, undefined, (_, instance) => {
      instance.suspend = () => {
        throw failure
      }
    })
    try {
      game.draw(20)
      game.tap()
      expect(() => game.hide()).toThrow(failure)
      expect(game.touches.at(-1)?.[0]).toBe('cancel')
      expect(game.pendingFrames()).toBe(0)
      game.show()
      game.draw(1000)
      expect(game.seconds).toEqual([0, 0])
    }
    finally {
      game.stop()
    }
  })

  it.each([
    ['hide registration', false],
    ['hide registration', true],
    ['resize registration', false],
    ['resize registration', true],
    ['the first window query', false],
    ['the first window query', true],
  ] as const)('delivers the start entry when hide occurs during %s (shows again: %s)', (during, showAgain) => {
    const order: string[] = []
    const cold = { query: { checkpoint: 'launch' } }
    const early = { query: { checkpoint: 'initial show' } }
    const warm = { query: { checkpoint: 'resume' } }
    let firstWindowQuery = true
    const game = fixture({
      onRequestFrame: () => order.push('request frame'),
    }, () => order.push('frame'), (host, instance) => {
      let hide!: Parameters<MiniGameHost['onHide']>[0]
      let show!: Parameters<MiniGameHost['onShow']>[0]
      const { getWindowInfo, onHide, onShow, onWindowResize } = host

      function background() {
        hide()
        if (showAgain) {
          show(warm)
        }
      }

      host.onHide = (callback) => {
        hide = callback
        onHide(callback)
        if (during === 'hide registration') {
          background()
        }
      }
      host.onShow = (callback) => {
        show = callback
        onShow(callback)
        if (during === 'resize registration') {
          callback(early)
        }
      }
      host.onWindowResize = (callback) => {
        onWindowResize?.(callback)
        if (during === 'resize registration') {
          callback()
        }
      }
      host.getWindowInfo = () => {
        if (firstWindowQuery) {
          firstWindowQuery = false
          if (during !== 'hide registration') {
            background()
          }
        }
        return getWindowInfo()
      }
      host.getLaunchOptionsSync = () => cold
      host.startAccelerometer = ({ success }) => {
        order.push('start sensor')
        success()
      }
      host.stopAccelerometer = ({ success }) => success()
      host.onAccelerometerChange = vi.fn()
      host.offAccelerometerChange = vi.fn()
      instance.accelerometer = { onSample: vi.fn() }
      instance.resize = () => order.push('resize')
      instance.enter = (entry, reason) => order.push(`${reason}:${entry?.query?.checkpoint}`)
      instance.suspend = () => order.push('suspend')
    })

    const start = during === 'resize registration' ? 'start:initial show' : 'start:launch'
    if (!showAgain) {
      expect(order).toEqual(['resize', start, 'suspend'])
      expect(game.pendingFrames()).toBe(0)
      game.show(warm)
    }
    game.draw(100)
    expect(order).toEqual(['resize', start, 'suspend', 'resume:resume', 'start sensor', 'request frame', 'frame', 'request frame'])
    game.stop()
  })

  it.each([false, true])('keeps the cold query through a parameterless registration resume (getter updates: %s)', (updates) => {
    const current = { query: { checkpoint: 'cold' } }
    const enter = vi.fn()
    const frame = vi.fn()
    const game = fixture({}, frame, (host, instance) => {
      const { onShow, onHide } = host
      let show!: Parameters<MiniGameHost['onShow']>[0]
      host.getEnterOptionsSync = () => current
      host.onShow = (callback) => {
        show = callback
        onShow(callback)
      }
      host.onHide = (callback) => {
        onHide(callback)
        callback()
        if (updates) {
          current.query.checkpoint = 'later'
        }
        show()
      }
      instance.enter = enter
    })
    expect(enter.mock.calls).toEqual([[{ query: { checkpoint: 'cold' } }, 'start'], [undefined, 'resume']])
    game.draw(100)
    expect(frame).toHaveBeenCalledTimes(1)
    game.stop()
  })

  it.each(['registration', 'entry read'])('does not use queued warm entries as the cold launch (%s)', (during) => {
    const cold = { query: { checkpoint: 'cold' } }
    const warm = [{ query: { checkpoint: 'A' } }, { query: { checkpoint: 'B' } }]
    const received: Array<[MiniGameEntry | undefined, 'start' | 'resume']> = []
    const game = fixture({}, undefined, (host, instance) => {
      const { onShow, onHide } = host
      let show!: Parameters<MiniGameHost['onShow']>[0]
      let hide!: () => void
      let latest = cold
      function enterWarm() {
        for (const entry of warm) {
          hide()
          latest = entry
          show(entry)
        }
      }
      host.onShow = (callback) => {
        show = callback
        onShow(callback)
      }
      host.onHide = (callback) => {
        hide = callback
        onHide(callback)
        if (during === 'registration') {
          enterWarm()
        }
      }
      host.getLaunchOptionsSync = () => cold
      host.getEnterOptionsSync = () => {
        if (during === 'entry read') {
          enterWarm()
        }
        return latest
      }
      instance.enter = (entry, reason) => received.push([entry, reason])
    })
    expect(received).toEqual([[cold, 'start'], [warm[0], 'resume'], [warm[1], 'resume']])
    expect(game.pendingFrames()).toBe(1)
    game.stop()
  })

  it('does not read native launch options when the game does not use them', () => {
    const host = fixture({}, undefined, (host) => {
      host.getEnterOptionsSync = host.getLaunchOptionsSync = () => {
        throw new Error('ordinary games should not need launch data')
      }
    })
    host.draw(50)
    expect(host.seconds).toEqual([0])
    host.stop()
  })

  it('pauses simulation and prevents hidden input without advancing the clock on resume', () => {
    const host = fixture()
    host.draw(30)
    host.draw(550)
    host.hide()
    expect(host.pendingFrames()).toBe(0)
    host.tap()
    host.move(60, 610)
    host.draw(10_000)
    host.show()
    host.show()
    host.draw(10_010)
    host.tap()
    host.move(60, 610)
    host.draw(10_030)
    expect(host.seconds).toEqual([0, 0.05, 0, 0.02])
    expect(host.touches).toEqual([['start', 45, 625, 1], ['move', 60, 610, 1]])
    expect(host.viewports).toEqual([{ width: 360, height: 720, pixelRatio: 2, topInset: 66, bottomInset: 14 }])
  })

  it.each(['continuous', 'on-demand'] as const)('ignores a frame already dequeued when entering the background (%s)', (frameMode) => {
    const game = fixture({}, undefined, (_, instance) => {
      instance.frameMode = frameMode
    })
    const previous = game.dequeueFrame()
    game.hide()
    game.show()
    previous()
    expect(game.seconds).toEqual([])
    expect(game.pendingFrames()).toBe(1)

    game.draw(10_000)
    expect(game.seconds).toEqual([0])
    expect(game.pendingFrames()).toBe(frameMode === 'on-demand' ? 0 : 1)
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it('preserves the resumed frame when a superseded frame throws', () => {
    const failure = new Error('old frame failed after resume')
    let first = true
    const game = fixture({}, () => {
      if (first) {
        first = false
        game.hide()
        game.show()
        throw failure
      }
    })

    expect(() => game.draw(16)).toThrow(failure)
    expect(game.pendingFrames()).toBe(1)
    game.draw(10_000)
    game.draw(10_016)
    expect(game.seconds).toEqual([0, 0, 0.016])
    game.stop()
  })

  it('does not let a request handle returned after resume replace the current handle', () => {
    const game = fixture({
      onRequestFrame(id) {
        if (id === 2) {
          game.hide()
          game.show()
        }
      },
    })

    game.draw(16)
    expect(game.pendingFrames()).toBe(1)
    game.draw(10_000)
    expect(game.seconds).toEqual([0, 0])
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it('preserves a resumed request when the clock reuses a dequeued handle', () => {
    let previous!: () => void
    const game = fixture({
      frameHandle: () => 0,
      onRequestFrame(sequence) {
        if (sequence === 2) {
          previous = game.dequeueFrame()
          game.hide()
          game.show()
        }
      },
    })

    game.draw(16)
    previous()
    expect(game.seconds).toEqual([0])
    expect(game.pendingFrames()).toBe(1)
    game.draw(10_000)
    expect(game.seconds).toEqual([0, 0])
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it('keeps the newer foreground activation when an old resize request throws', () => {
    const failure = new Error('frame request failed during resize')
    const entries: (MiniGameEntry | undefined)[] = []
    const older = { query: { scene: 'old' } }
    const current = { query: { scene: 'current' } }
    let width = 360
    let previous!: () => void
    const game = fixture({
      onRequestFrame(sequence) {
        if (sequence === 2) {
          previous = game.dequeueFrame()
          game.hide()
          game.show(current)
          throw failure
        }
      },
    }, undefined, (host, instance) => {
      const getWindowInfo = host.getWindowInfo
      host.getWindowInfo = () => ({ ...getWindowInfo(), windowWidth: width })
      instance.enter = entry => entries.push(entry)
    })

    game.hide()
    width = 430
    expect(() => game.show(older)).toThrow(failure)
    previous()
    expect(entries).toEqual([undefined, current])
    expect(game.seconds).toEqual([])
    expect(game.pendingFrames()).toBe(1)
    game.draw(10_000)
    expect(game.seconds).toEqual([0])
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it('can schedule a fresh frame after host cancellation throws', () => {
    const failure = new Error('native frame cancellation failed')
    const cancel = vi.fn().mockImplementationOnce(() => {
      throw failure
    })
    const game = fixture({ onCancelFrame: cancel })
    game.tap()

    expect(() => game.hide()).toThrow(failure)
    expect(game.touches).toEqual([['start', 45, 625, 1], ['cancel', 45, 625, 1]])
    game.show()
    expect(game.pendingFrames()).toBe(1)
    game.draw(10_000)
    expect(game.seconds).toEqual([0])
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it.each([false, true])('releases host listeners and game resources after stop cannot cancel a frame (off also throws: %s)', (failDetach) => {
    const failure = new Error('native frame cancellation failed')
    let lateFrame!: () => void
    const cancel = vi.fn(() => {
      throw failure
    })
    const game = fixture({
      clock: {
        now: () => 0,
        request(callback) {
          lateFrame = callback
          return 1
        },
        cancel,
      },
    }, undefined, (host) => {
      if (failDetach) {
        const offResize = host.offWindowResize!
        host.offWindowResize = (callback) => {
          offResize(callback)
          throw new Error('native resize unsubscription failed')
        }
        const offTouchCancel = host.offTouchCancel
        host.offTouchCancel = (callback) => {
          offTouchCancel(callback)
          throw new Error('native touch unsubscription failed')
        }
      }
    })

    expect(() => game.stop()).toThrow(failure)
    game.stop()
    lateFrame()
    expect(game.activeListeners()).toBe(0)
    expect(game.disposed()).toBe(1)
    expect(game.seconds).toEqual([])
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('retires the callback of a request that throws before returning its handle', () => {
    const failure = new Error('frame request failed')
    const game = fixture({
      onRequestFrame(id) {
        if (id === 2) {
          throw failure
        }
      },
    })
    expect(() => game.draw(16)).toThrow(failure)
    const previous = game.dequeueFrame()
    game.assets.invalidate()
    previous()
    expect(game.seconds).toEqual([0])
    expect(game.pendingFrames()).toBe(1)
    game.draw(32)
    expect(game.seconds).toEqual([0, 0])
    game.stop()
    expect(game.pendingFrames()).toBe(0)
  })

  it('does not lose simulation time at 15 FPS on a millisecond-resolution clock', () => {
    const game = fixture({ preferredFrameRate: 15 })
    for (const time of [0, 67, 134, 200, 1500]) {
      game.draw(time)
    }
    expect(game.seconds).toEqual([0, 0.067, 0.067, 0.066, 0.067])
    game.stop()
  })

  it.each(['continuous', 'limited', 'on-demand'] as const)('resets a nonfinite clock sample without stalling %s frames', (mode) => {
    const game = fixture({}, () => {
      if (mode === 'on-demand') {
        game.assets.invalidate()
      }
    }, (_, instance) => {
      if (mode === 'limited') {
        instance.maxFrameRate = 25
      }
      else {
        instance.frameMode = mode
      }
    })
    try {
      for (const time of [0, 40, NaN, 1000, 1010, 1040, Infinity, 2000, 2040, -Infinity, 3000, 3040]) {
        game.draw(time)
      }
      expect(game.seconds).toEqual(mode === 'limited'
        ? [0, 0.04, 0, 0, 0.04, 0, 0, 0.04, 0, 0, 0.04]
        : [0, 0.04, 0, 0, 0.01, 0.03, 0, 0, 0.04, 0, 0, 0.04])
    }
    finally {
      game.stop()
    }
    expect(game.pendingFrames()).toBe(0)
  })

  it.each(['standard performance', 'no performance', 'no globalThis'])('renders and cancels opaque native frame handles with %s', (hostClock) => {
    let wallTime = 1_800_000_000_000
    let elapsed = 0
    let nextId = 0
    const pending = new Map<{ id: number }, () => void>()
    const performanceClock = {
      now() {
        expect(this).toBe(performanceClock)
        return elapsed
      },
    }
    const wallClock = vi.spyOn(Date, 'now').mockImplementation(() => wallTime)
    vi.stubGlobal('performance', hostClock === 'no performance' ? undefined : performanceClock)
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      const handle = { id: ++nextId }
      pending.set(handle, callback)
      return handle
    })
    vi.stubGlobal('cancelAnimationFrame', (handle: { id: number }) => pending.delete(handle))
    const step = (milliseconds: number, wallMilliseconds: number) => {
      elapsed += milliseconds
      wallTime += wallMilliseconds
      for (const [id, callback] of [...pending]) {
        if (pending.delete(id)) {
          callback()
        }
      }
    }

    try {
      const start = () => fixture({ clock: undefined })
      const game = (() => {
        if (hostClock !== 'no globalThis') {
          return start()
        }
        const runtime = globalThis
        const descriptor = Object.getOwnPropertyDescriptor(runtime, 'globalThis')!
        Object.defineProperty(runtime, 'globalThis', { ...descriptor, value: undefined })
        try {
          return start()
        }
        finally {
          Object.defineProperty(runtime, 'globalThis', descriptor)
        }
      })()
      step(0, 0)
      step(16, 1_800_016)
      step(16, -3_599_984)
      game.hide()
      expect(pending.size).toBe(0)
      step(12_000, 12_000)
      game.show()
      step(16, 16)
      step(16, 16)
      expect(game.seconds).toEqual(hostClock === 'standard performance' ? [0, 0.016, 0.016, 0, 0.016] : [0, 0.05, 0, 0, 0.016])
      game.stop()
      expect(pending.size).toBe(0)
    }
    finally {
      wallClock.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it.each([false, true])('preserves the native frame-rate failure and releases startup resources (image refuses detach: %s)', async (failCleanup) => {
    const failure = new Error('native frame-rate request failed')
    const cleanupFailure = new Error('pending image cleanup failed')
    const cancel = vi.fn()
    const dispose = vi.fn()
    let listenerCount: (() => number) | undefined
    let pending: ReturnType<MiniGameContext['loadImage']> | undefined
    vi.stubGlobal('requestAnimationFrame', () => 7)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    try {
      expect(() => fixture({
        clock: undefined,
        preferredFrameRate: 30,
        onCreate(assets) {
          if (failCleanup) {
            pending = assets.loadImage('pending.png')
          }
        },
      }, undefined, (host, game, listeners) => {
        listenerCount = listeners
        game.dispose = dispose
        if (failCleanup) {
          host.createImage = () => ({
            width: 1,
            height: 1,
            src: '',
            get onload() {
              return null
            },
            set onload(listener: MiniGameImage['onload']) {
              if (listener === null) {
                throw cleanupFailure
              }
            },
          })
        }
        host.setPreferredFramesPerSecond = () => {
          throw failure
        }
      })).toThrow(failure)
      expect(listenerCount?.()).toBe(0)
      expect(cancel).toHaveBeenCalledExactlyOnceWith(7)
      expect(dispose).toHaveBeenCalledTimes(1)
      if (pending) {
        await expect(pending).rejects.toThrow('Game stopped before loading image: pending.png')
      }
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('uses a supplied image source without native image allocation or touching the returned resource', async () => {
    const image = Object.freeze({ width: 11, height: 13 })
    const byPath = vi.fn((path: string) => {
      if (path === 'cached') {
        return image
      }
      return Promise.resolve(image)
    })
    const game = fixture({ loadImage: byPath }, undefined, (host) => {
      host.createImage = () => {
        throw new Error('custom image loading must not allocate a native image')
      }
    })
    await expect(game.assets.loadImage('cached')).resolves.toBe(image)
    const first = game.assets.loadImage('decoded')
    expect(game.assets.loadImage('decoded')).toBe(first)
    await expect(first).resolves.toBe(image)
    expect(byPath.mock.calls).toEqual([['cached'], ['decoded']])
    expect(game.assets.clearImageCache('decoded')).toBe(1)
    expect(game.assets.loadImage('decoded')).not.toBe(first)
    await expect(game.assets.loadImage('decoded')).resolves.toBe(image)
    game.stop()
    await expect(game.assets.loadImage('cached')).rejects.toThrow('after the game stops')
  })

  it('downloads explicit HTTPS images, decoding only the host temporary path', async () => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let finish!: Parameters<Download>[0]['success']
    const native: MiniGameImage = { width: 16, height: 16, src: '' }
    const createImage = vi.fn(() => native)
    const download = vi.fn<Download>(({ success }) => {
      finish = success
    })
    const game = fixture({}, undefined, (host) => {
      host.createImage = createImage
      host.downloadFile = download
    })
    try {
      const missing = { url: 'https://assets.example/missing.png' }
      const failed = game.assets.loadImage(missing)
      finish({ statusCode: 404, tempFilePath: 'wxfile://tmp/failure' })
      await expect(failed).rejects.toMatchObject({ statusCode: 404 })
      const source = { url: 'https://assets.example/map.png?version=2' }
      const image = game.assets.loadImage(source)
      expect(game.assets.loadImage({ url: source.url })).toBe(image)
      expect(download.mock.calls.map(([options]) => options.url)).toEqual([missing.url, source.url])
      expect(createImage).not.toHaveBeenCalled()
      const path = 'http://tmp/asset%2Fmap.png'
      finish({ statusCode: 200, tempFilePath: path })
      await Promise.resolve()
      expect(native.src).toBe(path)
      native.onload?.()
      await expect(image).resolves.toBe(native)
    }
    finally {
      game.stop()
    }
  })

  it('does not download an image on a host that cannot decode it', async () => {
    const download = vi.fn()
    const game = fixture({}, undefined, (host) => {
      host.downloadFile = download
    })
    try {
      await expect(game.assets.loadImage({ url: 'https://assets.example/torch.png' })).rejects.toThrow('does not provide createImage')
      expect(download).not.toHaveBeenCalled()
    }
    finally {
      game.stop()
    }
  })

  it.each([false, true])('does not create a remote or fallback image after stop (download completed: %s)', async (completed) => {
    type Download = NonNullable<MiniGameHost['downloadFile']>
    let finish!: Parameters<Download>[0]['success']
    const abort = vi.fn()
    const createImage = vi.fn(() => ({ width: 16, height: 16, src: '' }))
    const game = fixture({}, undefined, (host) => {
      host.createImage = createImage
      host.downloadFile = ({ success }) => {
        finish = success
        return { abort }
      }
    })
    const source = { url: 'https://assets.example/torch.webp' }
    const response = { statusCode: 200, tempFilePath: 'wxfile://tmp/torch.webp' }
    const result = expect(game.assets.loadImage([source, 'assets/torch.png'])).rejects.toThrow('Game stopped before loading image')
    if (completed) {
      finish(response)
    }
    game.stop()
    if (!completed) {
      finish(response)
    }
    await result
    expect(abort).toHaveBeenCalledTimes(completed ? 0 : 1)
    expect(createImage).not.toHaveBeenCalled()
  })

  it('serializes late native screen-on and screen-off replies across background and resume', async () => {
    type Request = Parameters<NonNullable<MiniGameHost['setKeepScreenOn']>>[0]
    const requests: Request[] = []
    const game = fixture({}, undefined, (host, instance) => {
      instance.keepScreenOn = true
      host.setKeepScreenOn = request => requests.push(request)
    })
    const desired = () => requests.map(request => request.keepScreenOn)
    try {
      expect(desired()).toEqual([true])
      game.hide()
      expect(desired()).toEqual([true])
      requests[0].success()
      await Promise.resolve()
      expect(desired()).toEqual([true, false])
      game.show()
      expect(desired()).toEqual([true, false])
      requests[1].fail()
      await Promise.resolve()
      expect(desired()).toEqual([true, false, true])
      requests[2].success()
      await Promise.resolve()
      game.stop()
      expect(desired()).toEqual([true, false, true, false])
      requests[3].success()
    }
    finally {
      game.stop()
    }
  })

  it('requests screen-on again when an old enable spans a full background transition', async () => {
    type Request = Parameters<NonNullable<MiniGameHost['setKeepScreenOn']>>[0]
    const requests: Request[] = []
    const game = fixture({}, undefined, (host, instance) => {
      host.setKeepScreenOn = request => requests.push(request)
      instance.keepScreenOn = true
    })
    try {
      game.hide()
      game.show()
      expect(requests).toHaveLength(1)
      requests[0].success()
      await Promise.resolve()
      expect(requests.map(request => request.keepScreenOn)).toEqual([true, true])
      game.stop()
      requests[1].success()
      await Promise.resolve()
      expect(requests.map(request => request.keepScreenOn)).toEqual([true, true, false])
      requests[2].success()
    }
    finally {
      game.stop()
    }
  })

  it('does not keep the native screen awake for an opt-out or a background start', async () => {
    type Request = Parameters<NonNullable<MiniGameHost['setKeepScreenOn']>>[0]
    const requests: Request[] = []
    const set = (request: Request) => {
      requests.push(request)
      request.fail()
    }
    const regular = fixture({}, undefined, (host) => {
      host.setKeepScreenOn = set
    })
    const hidden = fixture({}, undefined, (host, instance) => {
      host.setKeepScreenOn = set
      const register = host.onHide
      host.onHide = (listener) => {
        register(listener)
        listener()
      }
      instance.keepScreenOn = true
    })
    try {
      expect(requests).toHaveLength(0)
      hidden.show()
      await Promise.resolve()
      expect(requests.map(request => request.keepScreenOn)).toEqual([true])
      hidden.hide()
      hidden.stop()
      expect(requests.map(request => request.keepScreenOn)).toEqual([true])
    }
    finally {
      regular.stop()
      hidden.stop()
    }
  })

  it('caps continuous callbacks without losing elapsed time or configuring the native frame rate', () => {
    const nativeRate = vi.fn()
    const game = fixture({}, undefined, (host, descriptor) => {
      host.setPreferredFramesPerSecond = nativeRate
      descriptor.maxFrameRate = 30
    })
    try {
      for (const stamp of [0, 9, 17, 34, 45, 65, 67, 88, 101]) {
        game.draw(stamp)
      }
      expect(game.seconds).toEqual([0, 0.034, 0.033, 0.034])
      expect(game.pendingFrames()).toBe(1)
      expect(nativeRate).not.toHaveBeenCalled()
    }
    finally {
      game.stop()
    }
  })

  it('keeps a regular 60 fps cadence on a 120 Hz clock with a fractional origin', () => {
    const rendered: number[] = []
    let time = 0
    const game = fixture({}, () => rendered.push(time), (_host, descriptor) => {
      descriptor.maxFrameRate = 60
    })
    try {
      const ticks = Array.from({ length: 121 }, (_, index) => 123.5 + index * (1000 / 120))
      for (time of ticks) {
        game.draw(time)
      }
      expect(rendered).toEqual(ticks.filter((_, index) => index % 2 === 0))
    }
    finally {
      game.stop()
    }
  })

  it('paints after a true resize or resume before the limit and rebases a backward clock', () => {
    const game = fixture({}, undefined, (_host, descriptor) => {
      descriptor.maxFrameRate = 10
    })
    try {
      game.draw(100)
      game.assets.invalidateLayout()
      game.draw(105)
      expect(game.seconds).toEqual([0])
      game.changeWidth(400)
      game.draw(110)
      expect(game.seconds).toEqual([0, 0.01])

      const late = game.dequeueFrame()
      game.hide()
      game.show()
      late()
      game.draw(900)
      game.draw(850)
      game.draw(920)
      game.draw(950)
      expect(game.seconds).toEqual([0, 0.01, 0, 0, 0.1])
    }
    finally {
      game.stop()
    }
  })

  it.each([undefined, 0.025, Infinity])('respects the delta limit %s at a low frame cap', (maxFrameDelta) => {
    const game = fixture({ maxFrameDelta }, undefined, (_host, descriptor) => {
      descriptor.maxFrameRate = 5
    })
    try {
      for (const stamp of [0, 100, 200, 900]) {
        game.draw(stamp)
      }
      const limit = maxFrameDelta ?? 0.2
      expect(game.seconds).toEqual([0, Math.min(0.2, limit), Math.min(0.7, limit)])
    }
    finally {
      game.stop()
    }
  })

  it('does not throttle or keep alive explicitly requested frames', () => {
    let invalidate!: () => void
    let chained = 0
    const game = fixture({
      onCreate(context) {
        invalidate = context.invalidate
      },
    }, () => {
      if (++chained < 3) {
        invalidate()
      }
    }, (_host, descriptor) => {
      descriptor.frameMode = 'on-demand'
      descriptor.maxFrameRate = 1
    })
    try {
      game.draw(0)
      game.draw(10)
      game.draw(200)
      expect(game.pendingFrames()).toBe(0)
      game.draw(300)
      expect(game.seconds).toEqual([0, 0.01, 0.05])
    }
    finally {
      game.stop()
    }
  })

  it.each([0, Infinity, NaN])('rejects an invalid game frame cap %s before starting frames', (maxFrameRate) => {
    const onRequestFrame = vi.fn()
    const dispose = vi.fn()
    expect(() => fixture({ onRequestFrame }, undefined, (_host, descriptor) => {
      descriptor.maxFrameRate = maxFrameRate
      descriptor.dispose = dispose
    })).toThrow(RangeError)
    expect(onRequestFrame).not.toHaveBeenCalled()
    expect(dispose).toHaveBeenCalledOnce()
  })

  it('requests the preferred rate once with the native clock, without resetting a shared host on hide or stop', () => {
    const requested: number[] = []
    const request = vi.fn(() => 1)
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', request)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    try {
      const attachRate = (host: MiniGameHost) => {
        host.setPreferredFramesPerSecond = function (fps) {
          expect(this).toBe(host)
          requested.push(fps)
        }
      }
      const game = fixture({ clock: undefined, preferredFrameRate: 15 }, undefined, attachRate)
      game.hide()
      game.show()
      game.stop()
      const defaultGame = fixture({ clock: undefined }, undefined, attachRate)
      defaultGame.stop()
      const unsupported = fixture({ clock: undefined, preferredFrameRate: 30 })
      unsupported.stop()
      expect(requested).toEqual([15])
      expect(request).toHaveBeenCalledTimes(4)
      expect(cancel).toHaveBeenCalledTimes(4)
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps low-rate deltas with a custom clock, without changing the host or catching up after hiding', () => {
    const nativeCalls: number[] = []
    const game = fixture({ preferredFrameRate: 10 }, undefined, (host) => {
      host.setPreferredFramesPerSecond = fps => nativeCalls.push(fps)
    })
    game.draw(100)
    game.draw(200)
    game.draw(700)
    game.hide()
    game.show()
    game.draw(10_000)
    game.draw(10_100)
    expect(game.seconds).toEqual([0, 0.1, 0.1, 0, 0.1])
    expect(nativeCalls).toEqual([])
    game.stop()
  })

  it.each([0.025, Infinity])('respects the explicit delta limit %s in a chain of requested frames', (maxFrameDelta) => {
    let invalidate: (() => void) | undefined
    let frames = 0
    const game = fixture({ preferredFrameRate: 10, maxFrameDelta }, () => {
      if (++frames < 3) {
        invalidate?.()
      }
    }, (_host, game) => { game.frameMode = 'on-demand' })
    invalidate = game.assets.invalidate
    game.draw(100)
    game.draw(300)
    game.draw(290)
    expect(game.pendingFrames()).toBe(0)
    game.assets.invalidate()
    game.draw(1000)
    expect(game.seconds).toEqual([0, Math.min(maxFrameDelta, 0.2), 0, 0])
    game.stop()
  })

  it.each([
    [{ preferredFrameRate: 0 }, /preferredFrameRate/],
    [{ preferredFrameRate: 61 }, /preferredFrameRate/],
    [{ preferredFrameRate: NaN }, /preferredFrameRate/],
    [{ maxFrameDelta: -1 }, /maxFrameDelta/],
    [{ maxFrameDelta: NaN }, /maxFrameDelta/],
  ] as const)('rejects invalid frame configuration before creating game resources: %j', (options, error) => {
    let createCanvasCalled = false
    expect(() => fixture(options, undefined, (host) => {
      host.createCanvas = () => {
        createCanvasCalled = true
        throw new Error('canvas creation must not happen')
      }
    })).toThrow(error)
    expect(createCanvasCalled).toBe(false)
  })

  it('keeps one touch identity until its own release, including in a batched move', () => {
    const game = fixture()
    game.touch('start', 30, 40)
    game.touch('start', 80, 90, 2)
    game.dispatch('move', { identifier: 2, clientX: 100, clientY: 110 }, { identifier: 1, clientX: 50, clientY: 60 })
    game.touch('end', 110, 120, 2)
    game.touch('end', 55, 65)
    game.touch('move', 80, 90, 2)
    game.touch('start', 70, 80, 2)
    expect(game.touches).toEqual([
      ['start', 30, 40, 1],
      ['move', 50, 60, 1],
      ['end', 55, 65, 1],
      ['start', 70, 80, 2],
    ])
  })

  it('cancels native and background-interrupted gestures once, ignoring delayed releases', () => {
    const game = fixture()
    game.touch('start', 40, 50)
    game.touch('cancel', 100, 110, 2)
    game.dispatch('cancel')
    game.touch('cancel', 41, 51)
    game.touch('start', 60, 70, 2)
    game.touch('move', 61, 71, 2)
    game.hide()
    game.hide()
    game.show()
    game.touch('end', 62, 72, 2)
    game.touch('start', 80, 90, 3)
    game.touch('cancel', 81, 91, 3)
    expect(game.touches).toEqual([
      ['start', 40, 50, 1],
      ['cancel', 40, 50, 1],
      ['start', 60, 70, 2],
      ['move', 61, 71, 2],
      ['cancel', 61, 71, 2],
      ['start', 80, 90, 3],
      ['cancel', 81, 91, 3],
    ])
  })

  it('ends a drag when logical coordinates change, but not on a duplicate resize callback', () => {
    const game = fixture()
    game.touch('start', 50, 100)
    game.changeHeight(720)
    game.touch('move', 55, 105)
    game.changeHeight(440)
    game.touch('move', 60, 110)
    game.touch('end', 60, 110)
    expect(game.touches).toEqual([
      ['start', 50, 100, 1],
      ['move', 55, 105, 1],
      ['cancel', 55, 105, 1],
    ])
  })

  it('preserves each touch origin, logical displacement, and optional native metadata', () => {
    const events: (MiniGameTouchDetails | undefined)[] = []
    const session = fixture({ minContentHeight: 720 }, undefined, (_host, game) => {
      game.multiTouch = true
      game.input = (_kind, _x, _y, _id, touch) => events.push(touch)
    })
    session.changeHeight(440)
    const a = { identifier: 0, clientX: 30, clientY: 60, force: 0 }
    const b = { identifier: 3, clientX: 90, clientY: 100 }
    session.nativeTouch('start', { touches: [a, b], changedTouches: [a, b], timeStamp: 0 })
    const moved = { ...a, clientX: 48, clientY: 51, force: 0.75 }
    session.nativeTouch('move', { touches: [moved, b], changedTouches: [moved], timeStamp: 19 })
    const end = { ...moved, clientX: 51, force: undefined }
    session.nativeTouch('end', { touches: [b], changedTouches: [end], timeStamp: 20 })
    session.changeHeight(720)
    session.touch('move', 80, 96, b.identifier)
    session.touch('start', 80, 96, b.identifier)
    session.nativeTouch('cancel', { touches: [], changedTouches: [], timeStamp: 30 })
    session.touch('start', 40, 80, a.identifier)
    session.nativeTouch('cancel', {
      touches: [],
      changedTouches: [{ ...a, clientX: 48, clientY: 72 }],
      timeStamp: 31,
    })
    expect(events).toStrictEqual([
      { startX: 60, startY: 120, deltaX: 0, deltaY: 0, timeStamp: 0, force: 0 },
      { startX: 180, startY: 200, deltaX: 0, deltaY: 0, timeStamp: 0 },
      { startX: 60, startY: 120, deltaX: 36, deltaY: -18, timeStamp: 19, force: 0.75 },
      { startX: 60, startY: 120, deltaX: 6, deltaY: 0, timeStamp: 20 },
      { startX: 180, startY: 200, deltaX: 0, deltaY: 0 },
      { startX: 90, startY: 108, deltaX: 0, deltaY: 0 },
      { startX: 90, startY: 108, deltaX: 0, deltaY: 0, timeStamp: 30 },
      { startX: 45, startY: 90, deltaX: 0, deltaY: 0 },
      { startX: 45, startY: 90, deltaX: 9, deltaY: -9, timeStamp: 31, force: 0 },
    ])
    session.stop()
  })

  it('delivers both updated contacts atomically in logical coordinates, then cancels the old layout', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({ minContentHeight: 720 }, undefined, (_host, game) => {
      game.multiTouch = true
      game.input = undefined
      game.touchInput = frame => frames.push(frame)
    })
    session.changeHeight(440)
    const a = { identifier: 3, clientX: 20, clientY: 40 }
    const b = { identifier: 6, clientX: 70, clientY: 40 }
    session.nativeTouch('start', { touches: [a, b], changedTouches: [a, b], timeStamp: 0 })
    const movedA = { ...a, clientX: 30 }
    const movedB = { ...b, clientX: 80 }
    session.nativeTouch('move', { touches: [movedA, movedB], changedTouches: [movedB, movedA], timeStamp: 13 })
    session.changeHeight(720)
    session.touch('end', 30, 40, a.identifier)
    const original = [{ pointerId: 3, x: 40, y: 80 }, { pointerId: 6, x: 140, y: 80 }]
    const moved = [{ pointerId: 3, x: 60, y: 80 }, { pointerId: 6, x: 160, y: 80 }]
    expect(frames).toEqual([
      { kind: 'start', touches: original, changedTouches: original, timeStamp: 0 },
      { kind: 'move', touches: moved, changedTouches: [moved[1], moved[0]], timeStamp: 13 },
      { kind: 'cancel', touches: [], changedTouches: moved },
    ])
    session.stop()
  })

  it('drops the rest of a packet when a per-pointer callback changes the layout', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.multiTouch = true
      game.input = (kind, _x, _y, pointerId) => {
        if (kind === 'start' && pointerId === 1) {
          session.changeWidth(300)
        }
      }
      game.touchInput = frame => frames.push(frame)
    })
    session.dispatch('start', { identifier: 1, clientX: 50, clientY: 60 }, { identifier: 2, clientX: 80, clientY: 90 })
    session.touch('end', 80, 90, 2)
    session.touch('start', 80, 90, 2)
    expect(frames).toEqual([
      { kind: 'cancel', touches: [], changedTouches: [{ pointerId: 1, x: 50, y: 60 }] },
      { kind: 'start', touches: [{ pointerId: 2, x: 80, y: 90 }], changedTouches: [{ pointerId: 2, x: 80, y: 90 }] },
    ])
    session.stop()
  })

  it('cancels the batch contact when the raw end callback hides the game', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.input = (kind) => {
        if (kind === 'end') {
          session.hide()
        }
      }
      game.touchInput = frame => frames.push(frame)
    })
    session.touch('start', 50, 60)
    session.touch('end', 55, 60)
    session.show()
    session.touch('start', 70, 80, 2)
    const first = { pointerId: 1, x: 50, y: 60 }
    const fresh = { pointerId: 2, x: 70, y: 80 }
    expect(frames).toEqual([
      { kind: 'start', touches: [first], changedTouches: [first] },
      { kind: 'cancel', touches: [], changedTouches: [first] },
      { kind: 'start', touches: [fresh], changedTouches: [fresh] },
    ])
    session.stop()
  })

  it('finishes batch cancellation before a raw cancellation stops the game', () => {
    const calls: string[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.multiTouch = true
      game.input = (kind, _x, _y, id) => {
        if (kind === 'cancel') {
          calls.push(`raw:${id}`)
          session.stop()
        }
      }
      game.touchInput = frame => calls.push(`batch:${frame.kind}`)
      game.dispose = () => calls.push('dispose')
    })
    session.dispatch('start', { identifier: 1, clientX: 50, clientY: 60 }, { identifier: 2, clientX: 80, clientY: 90 })
    session.hide()
    expect(calls).toEqual(['batch:start', 'batch:cancel', 'raw:1', 'dispose'])
  })

  it('keeps batch start and end ordered when a raw listener dispatches a nested event', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.input = (kind, x, y, id) => {
        if (kind === 'start') {
          session.touch('end', x, y, id)
        }
      }
      game.touchInput = frame => frames.push(frame)
    })
    session.touch('start', 50, 60)
    session.touch('start', 80, 90, 2)
    const a = { pointerId: 1, x: 50, y: 60 }
    const b = { pointerId: 2, x: 80, y: 90 }
    expect(frames).toEqual([
      { kind: 'start', touches: [a], changedTouches: [a] },
      { kind: 'end', touches: [], changedTouches: [a] },
      { kind: 'start', touches: [b], changedTouches: [b] },
      { kind: 'end', touches: [], changedTouches: [b] },
    ])
    session.stop()
  })

  it('keeps queued touch coordinates, pressure and time when the host reuses a packet', () => {
    const samples: unknown[] = []
    const frames: MiniGameTouchFrame[] = []
    const point = { identifier: 1, clientX: 24, clientY: 36, force: 0 }
    const packet = { touches: [point], changedTouches: [point], timeStamp: 0 }
    const session = fixture({}, undefined, (_host, game) => {
      game.input = (kind, x, y, id, details) => {
        if (kind === 'start') {
          session.nativeTouch('move', packet)
          point.clientX = 42
          point.force = 0.5
          packet.timeStamp = 12
          session.nativeTouch('move', packet)
          point.identifier = 9
          packet.changedTouches.length = 0
        }
        else {
          samples.push([kind, x, y, id, details?.deltaX, details?.timeStamp, details?.force])
        }
      }
      game.touchInput = frame => frames.push(frame)
    })
    session.touch('start', 20, 36)
    expect(samples).toEqual([
      ['move', 24, 36, 1, 4, 0, 0],
      ['move', 42, 36, 1, 18, 12, 0.5],
    ])
    const a = { pointerId: 1, x: 20, y: 36 }
    const b = { pointerId: 1, x: 24, y: 36 }
    const c = { pointerId: 1, x: 42, y: 36 }
    expect(frames).toEqual([
      { kind: 'start', touches: [a], changedTouches: [a] },
      { kind: 'move', touches: [b], changedTouches: [b], timeStamp: 0 },
      { kind: 'move', touches: [c], changedTouches: [c], timeStamp: 12 },
    ])
    session.stop()
  })

  it('discards a queued old-layout start even after the last contact ends', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.touchInput = (frame) => {
        frames.push(frame)
        if (frame.kind === 'end') {
          session.touch('start', 70, 80, 2)
          session.changeWidth(300)
        }
      }
    })
    session.touch('start', 50, 60)
    session.touch('end', 50, 60)
    session.touch('start', 90, 100, 3)
    expect(frames.map(frame => [frame.kind, frame.changedTouches[0]?.pointerId])).toEqual([
      ['start', 1],
      ['end', 1],
      ['start', 3],
    ])
    expect(session.touches).toEqual([['start', 50, 60, 1], ['end', 50, 60, 1], ['start', 90, 100, 3]])
    session.stop()
  })

  it('does not replay input received while hidden even if a callback resumes immediately', () => {
    const frames: MiniGameTouchFrame[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.touchInput = (frame) => {
        frames.push(frame)
        if (frame.kind === 'cancel') {
          session.touch('start', 70, 80, 2)
          session.show()
        }
      }
    })
    session.touch('start', 50, 60)
    session.hide()
    session.touch('start', 90, 100, 3)
    expect(frames.map(frame => [frame.kind, frame.changedTouches[0]?.pointerId])).toEqual([
      ['start', 1],
      ['cancel', 1],
      ['start', 3],
    ])
    expect(session.touches).toEqual([['start', 50, 60, 1], ['cancel', 50, 60, 1], ['start', 90, 100, 3]])
    session.stop()
  })

  it('still releases raw contacts when the optional batch cancel handler throws', () => {
    const session = fixture({}, undefined, (_host, game) => {
      game.touchInput = ({ kind }) => {
        if (kind === 'cancel') {
          throw new Error('batch handler failed')
        }
      }
    })
    session.touch('start', 50, 60)
    expect(() => session.hide()).toThrow('batch handler failed')
    session.show()
    session.touch('start', 60, 70, 2)
    expect(session.touches).toEqual([['start', 50, 60, 1], ['cancel', 50, 60, 1], ['start', 60, 70, 2]])
    session.stop()
  })

  it('lets two touches move and release independently and cancels all still active on resize or hide', () => {
    const game = fixture({}, undefined, (_host, game) => {
      game.multiTouch = true
    })
    const first = { identifier: 0, clientX: 30, clientY: 40 }
    const second = { identifier: 2, clientX: 80, clientY: 90 }
    game.dispatch('start', first, second, first)
    game.touch('move', 140, 150, 3)
    game.dispatch('move', { ...second, clientY: 110 }, { ...first, clientX: 60 })
    game.touch('end', 60, 40, 0)
    game.touch('start', 140, 150, 3)
    game.changeWidth(380)
    game.touch('end', 80, 110, 2)
    game.touch('start', 60, 40, 0)
    game.touch('start', 80, 110, 2)
    game.hide()
    game.show()
    game.dispatch('cancel')
    expect(game.touches).toEqual([
      ['start', 30, 40, 0],
      ['start', 80, 90, 2],
      ['move', 80, 110, 2],
      ['move', 60, 40, 0],
      ['end', 60, 40, 0],
      ['start', 140, 150, 3],
      ['cancel', 80, 110, 2],
      ['cancel', 140, 150, 3],
      ['start', 60, 40, 0],
      ['start', 80, 110, 2],
      ['cancel', 60, 40, 0],
      ['cancel', 80, 110, 2],
    ])
  })

  it('does not deliver the rest of a multi-touch packet after the game stops', () => {
    const received: number[] = []
    const session = fixture({}, undefined, (_host, game) => {
      game.multiTouch = true
      game.input = (_kind, _x, _y, id) => {
        received.push(id)
        session.stop()
      }
    })
    session.dispatch('start', { identifier: 1, clientX: 30, clientY: 40 }, { identifier: 2, clientX: 80, clientY: 90 })
    expect(received).toEqual([1])
    expect(session.pendingFrames()).toBe(0)
  })

  it('keeps physical keys independent and cancels held keys on hide without replaying stale events', () => {
    type Listener = (event: MiniGameNativeKeyEvent) => void
    const unrelatedDown: Listener = () => {}
    const unrelatedUp: Listener = () => {}
    const downs = new Set([unrelatedDown])
    const ups = new Set([unrelatedUp])
    const events: [MiniGameKeyPhase, MiniGameKeyEvent][] = []
    const session = fixture({}, undefined, (host, game) => {
      game.keyInput = (kind, event) => events.push([kind, event])
      host.onKeyDown = listener => downs.add(listener)
      host.offKeyDown = listener => downs.delete(listener)
      host.onKeyUp = listener => ups.add(listener)
      host.offKeyUp = listener => ups.delete(listener)
    })
    const a = { key: 'A', code: 'KeyA', shiftKey: true, timeStamp: 0 }
    const lowered = { key: 'a', code: 'KeyA' }
    const b = { key: 'ArrowRight', code: 'ArrowRight', altKey: 'true', timeStamp: 10 }
    downs.forEach(listener => listener(a))
    downs.forEach(listener => listener(Object.create(lowered)))
    downs.forEach(listener => listener(b))
    ups.forEach(listener => listener(lowered))
    session.hide()
    downs.forEach(listener => listener(lowered))
    session.show()
    ups.forEach(listener => listener(b))
    downs.forEach(listener => listener({ ...b, repeat: true }))
    downs.forEach(listener => listener({ ...b, timeStamp: 30 }))
    ups.forEach(listener => listener({ ...b, timeStamp: 20 }))
    ups.forEach(listener => listener({ ...b, timeStamp: 40 }))
    session.stop()
    expect(events).toStrictEqual([
      ['down', { ...a, repeat: false }],
      ['down', { ...lowered, repeat: true }],
      ['down', { ...b, repeat: false }],
      ['up', { ...lowered, repeat: false }],
      ['cancel', { key: b.key, code: b.code, altKey: b.altKey, repeat: false }],
      ['down', { ...b, timeStamp: 30, repeat: false }],
      ['up', { ...b, timeStamp: 40, repeat: false }],
    ])
    expect([...downs]).toEqual([unrelatedDown])
    expect([...ups]).toEqual([unrelatedUp])
  })

  it('only attaches keyboard when the game opts in and the host can release both listeners', () => {
    const unexpected = () => {
      throw new Error('keyboard should not attach')
    }
    const optedOut = fixture({}, undefined, (host) => {
      host.onKeyDown = host.onKeyUp = host.offKeyDown = host.offKeyUp = unexpected
    })
    optedOut.stop()
    const partial = fixture({}, undefined, (host, game) => {
      game.keyInput = unexpected
      host.onKeyDown = host.onKeyUp = host.offKeyUp = unexpected
    })
    partial.draw(10)
    expect(partial.seconds).toEqual([0])
    partial.stop()
  })

  it('removes the already-registered key listener if the second registration fails', () => {
    type Listener = (event: MiniGameNativeKeyEvent) => void
    const unrelated: Listener = () => {}
    const downs = new Set([unrelated])
    const failure = new Error('key-up registration failed')
    expect(() => fixture({}, undefined, (host, game) => {
      game.keyInput = () => {}
      host.onKeyDown = listener => downs.add(listener)
      host.offKeyDown = listener => downs.delete(listener)
      host.onKeyUp = () => {
        throw failure
      }
      host.offKeyUp = () => {}
    })).toThrow(failure)
    expect([...downs]).toEqual([unrelated])
  })

  it('lets animation-only games run without registering or removing native touch listeners', () => {
    const session = fixture({}, undefined, (host, game) => {
      delete game.input
      host.onTouchStart = host.offTouchStart = () => {
        throw new Error('game owns its input')
      }
    })
    session.draw(10)
    session.draw(40)
    session.stop()
    expect(session.seconds).toEqual([0, 0.03])
    expect(session.activeListeners()).toBe(0)
  })

  it('reuses a provided screen without allocating another host canvas', () => {
    const canvas = { width: 0, height: 0, getContext: () => null }
    const session = fixture({ canvas }, undefined, (host) => {
      host.createCanvas = () => {
        throw new Error('the screen has already been created')
      }
    })
    expect(session.screen).toBe(canvas)
    expect(session.viewports[0].width).toBe(360)
    expect(() => fixture({}, undefined, (host) => {
      delete host.createCanvas
    })).toThrow('requires a screen canvas')
  })

  it('releases a pending native image when stopping the game, without starting another load', async () => {
    const image: MiniGameImage = { width: 32, height: 32, src: '' }
    const game = fixture({}, undefined, (host) => {
      host.createImage = () => image
    })
    const loading = game.assets.loadImage('assets/torch.png')
    const failure = expect(loading).rejects.toThrow('Game stopped before loading image')
    game.stop()
    await failure
    expect(image.onload).toBeNull()
    expect(image.onerror).toBeNull()
    await expect(game.assets.loadImage('assets/gate.png')).rejects.toThrow('game stops')
  })

  it('ends active sounds on hide and stop without starting or resuming audio in the background', () => {
    const output: string[] = []
    const game = fixture({}, undefined, (host) => {
      host.createInnerAudioContext = () => ({
        src: '',
        loop: false,
        volume: 1,
        play(this: MiniGameAudio) { output.push(`play:${this.src}`) },
        stop: () => {},
        destroy(this: MiniGameAudio) { output.push(`destroy:${this.src}`) },
        onEnded: () => {},
        onError: () => {},
      })
    })
    game.assets.playSound('shot.wav')
    game.assets.playSound('alarm.wav', { loop: true })
    game.hide()
    expect(game.assets.playSound('hidden.wav')).toBeUndefined()
    game.show()
    expect(output).toEqual(['play:shot.wav', 'play:alarm.wav', 'destroy:shot.wav', 'destroy:alarm.wav'])
    const stopSound = game.assets.playSound('resumed.wav')
    game.stop()
    stopSound?.()
    expect(game.assets.playSound('stopped.wav')).toBeUndefined()
    expect(output.slice(4)).toEqual(['play:resumed.wav', 'destroy:resumed.wav'])
  })

  it.each(['managed', 'manual', 'incomplete'])('keeps audio interruption independent of frames and visibility (%s)', (mode) => {
    const sound: string[] = []
    const begin = new Set<() => void>()
    const end = new Set<() => void>()
    const game = fixture({ manageAudioInterruption: mode !== 'manual' }, undefined, (host) => {
      host.createInnerAudioContext = () => ({
        src: '',
        loop: false,
        volume: 1,
        play(this: MiniGameAudio) { sound.push(`play:${this.src}`) },
        stop: () => {},
        destroy(this: MiniGameAudio) { sound.push(`destroy:${this.src}`) },
        onEnded: () => {},
        onError: () => {},
      })
      host.onAudioInterruptionBegin = listener => begin.add(listener)
      host.offAudioInterruptionBegin = listener => begin.delete(listener)
      host.onAudioInterruptionEnd = listener => end.add(listener)
      if (mode !== 'incomplete') {
        host.offAudioInterruptionEnd = listener => end.delete(listener)
      }
    })
    game.assets.playSound('first.wav')
    const queuedBegin = [...begin][0]
    const queuedEnd = [...end][0]
    begin.forEach(listener => listener())
    game.tap()
    game.draw(0)
    game.draw(40)
    expect(game.touches[0]?.[0]).toBe('start')
    expect(game.seconds).toEqual([0, 0.04])
    if (mode === 'managed') {
      expect(sound).toEqual(['play:first.wav', 'destroy:first.wav'])
      game.hide()
      game.show()
      expect(game.assets.playSound('still-interrupted.wav')).toBeUndefined()
      game.hide()
      end.forEach(listener => listener())
      expect(game.assets.playSound('hidden.wav')).toBeUndefined()
      game.show()
      expect(sound).toHaveLength(2)
    }
    else {
      expect(sound).toEqual(['play:first.wav'])
      expect(begin.size).toBe(0)
      expect(end.size).toBe(0)
    }
    const stop = game.assets.playSound('next.wav')
    expect(sound.at(-1)).toBe('play:next.wav')
    game.stop()
    queuedBegin?.()
    queuedEnd?.()
    stop?.()
    expect(sound.filter(entry => entry === 'destroy:next.wav')).toHaveLength(1)
    expect(begin.size).toBe(0)
    expect(end.size).toBe(0)
  })

  it('keeps native saves across game instances and lets custom storage replace only persistence', () => {
    const native = new Map<string, unknown>()
    const custom = new Map<string, unknown>()
    function configureNative(host: MiniGameHost) {
      host.getStorageSync = key => native.get(key)
      host.setStorageSync = (key, value) => native.set(key, value)
      host.removeStorageSync = key => native.delete(key)
    }
    const options = { decode: (value: unknown) => typeof value === 'number' ? value : undefined }
    const first = fixture({}, undefined, configureNative)
    expect(first.assets.createSave('record', options).write(120)).toBe(true)
    first.stop()

    const second = fixture({}, undefined, configureNative)
    expect(second.assets.createSave('record', options).read()).toBe(120)
    const isolated = fixture({
      storage: {
        get: key => custom.get(key),
        set: (key, value) => custom.set(key, value),
        remove: key => custom.delete(key),
      },
    }, undefined, configureNative)
    const ownRecord = isolated.assets.createSave('record', options)
    expect(ownRecord.read()).toBeUndefined()
    expect(ownRecord.write(60)).toBe(true)
    expect(ownRecord.read()).toBe(60)
    expect(second.assets.createSave('record', options).read()).toBe(120)
    isolated.stop()
    second.stop()
  })

  it('resizes only when the viewport changes and releases all host resources on repeated stop', () => {
    const host = fixture()
    host.changeWidth(360)
    host.changeWidth(400)
    host.draw(100)
    host.stop()
    host.stop()
    expect(host.pendingFrames()).toBe(0)
    expect(host.activeListeners()).toBe(0)
    host.show()
    host.changeWidth(420)
    host.tap()
    host.draw(200)
    expect(host.viewports.map(viewport => viewport.width)).toEqual([360, 400])
    expect(host.seconds).toEqual([0])
    expect(host.touches).toEqual([])
    expect(host.disposed()).toBe(1)
  })

  it('does not queue a new frame after the game stops from its own frame callback', () => {
    let stop: () => void
    const host = fixture({}, () => stop())
    stop = host.stop
    host.draw(100)
    expect(host.seconds).toEqual([0])
    expect(host.pendingFrames()).toBe(0)
    expect(host.disposed()).toBe(1)
  })

  it('merges frame requests from async work and only redraws on actual viewport changes', async () => {
    const host = fixture({}, undefined, (_host, game) => {
      game.frameMode = 'on-demand'
    })
    host.draw(100)
    host.changeWidth(360)
    host.draw(300)
    expect(host.seconds).toEqual([0])
    expect(host.pendingFrames()).toBe(0)

    await Promise.resolve().then(host.assets.invalidate)
    host.assets.invalidate()
    host.changeWidth(400)
    expect(host.pendingFrames()).toBe(1)
    host.draw(8000)
    expect(host.viewports.at(-1)?.width).toBe(400)
    expect(host.seconds).toEqual([0, 0])
    expect(host.pendingFrames()).toBe(0)
  })

  it('can chain on-demand animation frames without passing idle time into the next frame', () => {
    let requestNext = true
    const host = fixture({}, () => {
      if (requestNext) {
        host.assets.invalidate()
        requestNext = false
      }
    }, (_host, game) => {
      game.frameMode = 'on-demand'
    })
    host.draw(100)
    host.draw(120)
    expect(host.pendingFrames()).toBe(0)
    host.assets.invalidate()
    host.draw(5200)
    expect(host.seconds).toEqual([0, 0.02, 0])
  })

  it('cancels a queued redraw on hide, redraws once on show and ignores late calls after stop', () => {
    const host = fixture({}, undefined, (_host, game) => {
      game.frameMode = 'on-demand'
    })
    host.draw(100)
    host.assets.invalidate()
    host.hide()
    host.changeHeight(660)
    host.assets.invalidate()
    host.draw(200)
    expect(host.seconds).toEqual([0])
    expect(host.pendingFrames()).toBe(0)
    host.show()
    host.show()
    expect(host.pendingFrames()).toBe(1)
    host.draw(330)
    expect(host.seconds).toEqual([0, 0])
    host.assets.invalidate()
    host.stop()
    host.assets.invalidate()
    host.draw(350)
    expect(host.seconds).toEqual([0, 0])
    expect(host.pendingFrames()).toBe(0)
  })

  it('propagates a failing frame without leaving its follow-up queued', () => {
    const failure = new Error('draw failed')
    let failOnce = true
    const host = fixture({}, () => {
      if (failOnce) {
        failOnce = false
        host.assets.invalidate()
        throw failure
      }
    }, (_host, game) => {
      game.frameMode = 'on-demand'
    })
    expect(() => host.draw(100)).toThrow(failure)
    expect(host.pendingFrames()).toBe(0)
    host.assets.invalidate()
    host.draw(118)
    expect(host.seconds).toEqual([0, 0])
    expect(host.pendingFrames()).toBe(0)
  })

  it('supports custom hosts without subpackages and closes pending loads when the game stops', async () => {
    const custom = fixture()
    await expect(custom.assets.loadSubpackage('roof')).rejects.toThrow('host does not provide loadSubpackage')
    custom.draw(100)
    expect(custom.seconds).toEqual([0])
    custom.stop()

    let reportSuccess: (() => void) | undefined
    const game = fixture({ onCancelFrame: () => reportSuccess?.() }, undefined, (host) => {
      host.loadSubpackage = ({ success }) => {
        reportSuccess = success
      }
    })
    const pending = game.assets.loadSubpackage('roof')
    const rejected = expect(pending).rejects.toThrow('Game stopped before loading subpackage: roof')
    game.stop()
    await rejected
  })

  it('only reads a network snapshot on request and shares a pending check without caching it', async () => {
    type Request = Parameters<NonNullable<MiniGameHost['getNetworkType']>>[0]
    const requests: Request[] = []
    const notify = vi.fn()
    const game = fixture({}, undefined, (host, instance) => {
      host.getNetworkType = function (options) {
        expect(this).toBe(host)
        requests.push(options)
      }
      instance.networkChange = notify
    })
    try {
      expect(requests).toEqual([])
      const first = game.assets.getNetworkStatus()
      expect(game.assets.getNetworkStatus()).toBe(first)
      expect(requests).toHaveLength(1)
      requests[0].success({ networkType: 'unknown' })
      await expect(first).resolves.toBeUndefined()

      const offline = game.assets.getNetworkStatus()
      requests[0].success({ networkType: 'wifi' })
      requests[1].success({ networkType: 'none' })
      await expect(offline).resolves.toBe(false)
      const online = game.assets.getNetworkStatus()
      requests[2].success({ networkType: '5g' })
      await expect(online).resolves.toBe(true)
      expect(notify).not.toHaveBeenCalled()
    }
    finally {
      game.stop()
    }
  })

  it('yields unknown for missing and failed queries, and settles pending queries when stopped', async () => {
    let request!: Parameters<NonNullable<MiniGameHost['getNetworkType']>>[0]
    const fail = vi.fn()
      .mockImplementationOnce(() => { throw new Error('native lookup failed') })
      .mockImplementationOnce((pending: typeof request) => pending.fail())
      .mockImplementationOnce((pending: typeof request) => { request = pending })
    const game = fixture({}, undefined, (host) => {
      host.getNetworkType = fail
    })
    const unsupported = fixture()
    try {
      await expect(unsupported.assets.getNetworkStatus()).resolves.toBeUndefined()
      await expect(game.assets.getNetworkStatus()).resolves.toBeUndefined()
      await expect(game.assets.getNetworkStatus()).resolves.toBeUndefined()
      const pending = game.assets.getNetworkStatus()
      game.stop()
      await expect(pending).resolves.toBeUndefined()
      request.success({ networkType: 'wifi' })
      await expect(game.assets.getNetworkStatus()).resolves.toBeUndefined()
      expect(fail).toHaveBeenCalledTimes(3)
    }
    finally {
      unsupported.stop()
      game.stop()
    }
  })

  it('only delivers changes in connectivity, including in the background, without scheduling a frame', () => {
    type Listener = Parameters<NonNullable<MiniGameHost['onNetworkStatusChange']>>[0]
    const unrelated: Listener = () => {}
    const listeners = new Set([unrelated])
    const seen: boolean[] = []
    let owned!: Listener
    function publish(isConnected: boolean, networkType: string) {
      const status = { isConnected, networkType }
      listeners.forEach(listener => listener(status))
    }
    const game = fixture({}, undefined, (host, instance) => {
      host.onNetworkStatusChange = (listener) => {
        owned = listener
        listeners.add(listener)
      }
      host.offNetworkStatusChange = listener => listeners.delete(listener)
      instance.frameMode = 'on-demand'
      instance.networkChange = function (online) {
        expect(this).toBe(instance)
        seen.push(online)
        if (seen.length === 1) {
          publish(online, 'reentrant')
        }
      }
    })
    try {
      expect(seen).toEqual([])
      game.draw(0)
      publish(true, 'wifi')
      publish(true, '5g')
      expect(game.pendingFrames()).toBe(0)
      game.hide()
      publish(false, 'none')
      publish(false, 'unknown')
      expect(game.pendingFrames()).toBe(0)
      game.show()
      game.draw(20)
      expect(seen).toEqual([true, false])
      publish(true, 'wifi')
      game.stop()
      owned({ isConnected: false })
      expect(seen).toEqual([true, false, true])
      expect([...listeners]).toEqual([unrelated])
    }
    finally {
      game.stop()
    }
  })

  it.each(['registration', 'removal', 'game handler'])('does not start a connectivity listener without %s', (missing) => {
    const register = vi.fn()
    const remove = vi.fn()
    const game = fixture({}, undefined, (host, instance) => {
      host.onNetworkStatusChange = missing === 'registration' ? undefined : register
      host.offNetworkStatusChange = missing === 'removal' ? undefined : remove
      instance.networkChange = missing === 'game handler' ? undefined : vi.fn()
    })
    game.stop()
    expect(register).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('uses the original connectivity remover when a synchronous native notification fails during startup', () => {
    type Listener = Parameters<NonNullable<MiniGameHost['onNetworkStatusChange']>>[0]
    const listeners = new Set<Listener>()
    const failure = new Error('Failed to handle connectivity')
    expect(() => fixture({}, undefined, (host, instance) => {
      host.onNetworkStatusChange = (listener) => {
        listeners.add(listener)
        host.offNetworkStatusChange = undefined
        listener({ isConnected: false })
      }
      host.offNetworkStatusChange = listener => listeners.delete(listener)
      instance.networkChange = () => {
        throw failure
      }
    })).toThrow(failure)
    expect(listeners.size).toBe(0)
  })

  it('delivers warnings while hidden and unregisters only its own listener on stop', () => {
    type Listener = Parameters<NonNullable<MiniGameHost['onMemoryWarning']>>[0]
    const unrelated: Listener = () => {}
    const listeners = new Set([unrelated])
    let owned!: Listener
    const levels: (number | undefined)[] = []
    const session = fixture({}, undefined, (host, game) => {
      game.memoryWarning = ({ level }) => levels.push(level)
      host.onMemoryWarning = (listener) => {
        owned = listener
        listeners.add(listener)
        listener({ level: 10 })
      }
      host.offMemoryWarning = listener => listeners.delete(listener)
    })
    listeners.forEach(listener => listener({ level: 15 }))
    session.hide()
    listeners.forEach(listener => listener())
    expect(session.pendingFrames()).toBe(0)
    session.stop()
    owned({ level: 5 })
    expect(levels).toEqual([10, 15, undefined])
    expect([...listeners]).toEqual([unrelated])
  })

  it('drops the image cache on a native memory warning even without a gameplay handler', async () => {
    type Listener = Parameters<NonNullable<MiniGameHost['onMemoryWarning']>>[0]
    let warn!: Listener
    let complete!: (image: { width: number, height: number }) => void
    const loadImage = vi.fn((path: string) => {
      if (path === 'roof' && !complete) {
        return new Promise<{ width: number, height: number }>((resolve) => {
          complete = resolve
        })
      }
      return { width: 8, height: 8 }
    })
    const session = fixture({ loadImage }, undefined, (host) => {
      host.onMemoryWarning = (callback) => {
        warn = callback
      }
      host.offMemoryWarning = () => {}
    })
    try {
      const first = await session.assets.loadImage('sign')
      const pending = session.assets.loadImage('roof')
      session.hide()
      warn({ level: 10 })
      const sameDecode = session.assets.loadImage('roof')
      const roof = { width: 4, height: 4 }
      complete(roof)
      await expect(pending).resolves.toBe(roof)
      await expect(sameDecode).resolves.toBe(roof)

      const decodedAgain = await session.assets.loadImage('roof')
      expect(decodedAgain).not.toBe(roof)
      await expect(session.assets.loadImage('roof')).resolves.toBe(decodedAgain)
      await expect(session.assets.loadImage('sign')).resolves.not.toBe(first)
      expect(loadImage.mock.calls).toEqual([['sign'], ['roof'], ['roof'], ['sign']])
    }
    finally {
      session.stop()
    }
  })

  it('does not register a listener on an older host that cannot remove it', () => {
    const session = fixture({}, undefined, (host, game) => {
      game.memoryWarning = (_warning: MiniGameMemoryWarning) => {}
      host.onMemoryWarning = () => {
        throw new Error('No safe unsubscribe on this host')
      }
    })
    session.draw(10)
    session.stop()
    expect(session.seconds).toEqual([0])
  })

  it('copies exact text once per foreground request and waits for native completion', async () => {
    const text = ' 阶梯挑战 🧩\n'
    const seen: string[] = []
    let acknowledge!: () => void
    const session = fixture({}, undefined, (host) => {
      host.setClipboardData = function ({ data, success }) {
        expect(this).toBe(host)
        seen.push(data)
        acknowledge = success
      }
    })
    const result = session.assets.copyText(text)
    const settled = vi.fn()
    void result.then(settled)
    session.hide()
    await expect(session.assets.copyText('hidden')).resolves.toBe(false)
    expect(settled).not.toHaveBeenCalled()
    acknowledge()
    await expect(result).resolves.toBe(true)
    session.show()
    const next = session.assets.copyText('')
    acknowledge()
    await expect(next).resolves.toBe(true)
    session.stop()
    await expect(session.assets.copyText('stopped')).resolves.toBe(false)
    expect(seen).toEqual([text, ''])
  })

  it('returns false if clipboard is unavailable, throws or rejects and honors the first completion', async () => {
    const unsupported = fixture()
    await expect(unsupported.assets.copyText('unsupported')).resolves.toBe(false)
    unsupported.stop()
    const session = fixture({}, undefined, (host) => {
      host.setClipboardData = ({ data, success, fail }) => {
        if (data === 'throw') {
          throw new Error('unsupported runtime')
        }
        if (data === 'denied') {
          return Promise.reject(new Error('permission denied'))
        }
        if (data === 'duplicate') {
          success()
          return Promise.reject(new Error('late failure'))
        }
        fail()
        return Promise.resolve()
      }
    })
    try {
      await expect(session.assets.copyText('throw')).resolves.toBe(false)
      await expect(session.assets.copyText('denied')).resolves.toBe(false)
      await expect(session.assets.copyText('duplicate')).resolves.toBe(true)
      await expect(session.assets.copyText('failed callback')).resolves.toBe(false)
    }
    finally {
      session.stop()
    }
  })

  it('uses the requested native haptic only in the foreground and awaits host acknowledgement', async () => {
    const effects: string[] = []
    let acknowledge!: () => void
    const session = fixture({}, undefined, (host) => {
      host.vibrateShort = function (this: MiniGameHost, { type, success }) {
        expect(this).toBe(host)
        effects.push(type)
        acknowledge = success
      }
      host.vibrateLong = ({ success }) => {
        effects.push('long')
        success()
      }
    })
    const first = session.assets.vibrate()
    let completed = false
    void first.then((result) => {
      completed = result
    })
    await Promise.resolve()
    expect(completed).toBe(false)
    acknowledge()
    await expect(first).resolves.toBe(true)
    session.hide()
    await expect(session.assets.vibrate('heavy')).resolves.toBe(false)
    session.show()
    await expect(session.assets.vibrate('long')).resolves.toBe(true)
    session.stop()
    await expect(session.assets.vibrate()).resolves.toBe(false)
    expect(effects).toEqual(['light', 'long'])
  })

  it('handles unsupported strengths or rejected requests without substituting a longer haptic', async () => {
    const observed: string[] = []
    const session = fixture({}, undefined, (host) => {
      host.vibrateLong = ({ success }) => {
        observed.push('unexpected long effect')
        success()
      }
      host.vibrateShort = ({ type, fail }) => {
        observed.push(type)
        if (type === 'heavy') {
          throw new Error('driver not present')
        }
        fail({ errMsg: 'style is not support' })
      }
    })
    await expect(session.assets.vibrate('medium')).resolves.toBe(false)
    await expect(session.assets.vibrate('heavy')).resolves.toBe(false)
    session.stop()
    expect(observed).toEqual(['medium', 'heavy'])
    const unsupported = fixture()
    await expect(unsupported.assets.vibrate('long')).resolves.toBe(false)
    await expect(unsupported.assets.vibrate()).resolves.toBe(false)
    unsupported.stop()
  })

  it('adapts promise-only vibration hosts and keeps the first result of a hybrid driver', async () => {
    const session = fixture({}, undefined, (host) => {
      host.vibrateShort = ({ type, success }) => {
        if (type === 'light') {
          success()
          return Promise.reject(new Error('duplicate completion from the driver'))
        }
        return Promise.resolve()
      }
      host.vibrateLong = () => Promise.reject(new Error('unsupported'))
    })
    await expect(session.assets.vibrate('medium')).resolves.toBe(true)
    await expect(session.assets.vibrate('long')).resolves.toBe(false)
    await expect(session.assets.vibrate('light')).resolves.toBe(true)
    session.stop()
  })

  it('does not reject if a lazy vibration driver is unavailable, or dispatch after its lookup hides the game', async () => {
    let requests = 0
    const session = fixture({}, undefined, (host) => {
      Object.defineProperties(host, {
        vibrateShort: {
          get() {
            throw new Error('bridge not ready')
          },
        },
        vibrateLong: {
          get(): MiniGameHost['vibrateLong'] {
            session.hide()
            return ({ success }) => {
              requests++
              success()
            }
          },
        },
      })
    })
    await expect(session.assets.vibrate()).resolves.toBe(false)
    await expect(session.assets.vibrate('long')).resolves.toBe(false)
    expect(requests).toBe(0)
    session.stop()
  })

  it('preserves raster size and maps touch coordinates on a compact screen', () => {
    const host = fixture()
    host.changeHeight(440)
    const viewport = host.viewports[1]
    expect(viewport.height - viewport.topInset - viewport.bottomInset).toBeCloseTo(480)
    expect(viewport.height * viewport.pixelRatio).toBeCloseTo(880)
    expect(viewport.width * viewport.pixelRatio).toBeCloseTo(720)
    host.tap(90, 350)
    expect(host.touches[0][1]).toBeCloseTo(viewport.width / 4)
    expect(host.touches[0][2]).toBeCloseTo(350 * viewport.height / 440)
  })

  it('uses custom logical height and raster density limits independently', () => {
    const host = fixture({ minContentHeight: 600, maxPixelRatio: 1.5 })
    host.changeHeight(440)
    const viewport = host.viewports[1]
    expect(viewport.height - viewport.topInset - viewport.bottomInset).toBeCloseTo(600)
    expect(viewport.height * viewport.pixelRatio).toBeCloseTo(660)
    expect(viewport.width * viewport.pixelRatio).toBeCloseTo(540)
  })
})
