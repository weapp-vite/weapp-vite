import type { MiniGame, MiniGameHost, MiniGameOptions, MiniGameViewport } from './game'
import { describe, expect, it } from 'vitest'
import { startMiniGame } from './game'

function fixture(
  options: Pick<MiniGameOptions, 'minContentHeight' | 'maxPixelRatio'> = {},
  onFrame?: () => void,
  beforeStart?: (host: MiniGameHost, game: MiniGame, listenerCount: () => number) => void,
) {
  const frames = new Map<number, () => void>()
  const viewports: MiniGameViewport[] = []
  const seconds: number[] = []
  const touches: [string, number, number][] = []
  const listeners = {
    show: new Set<() => void>(),
    hide: new Set<() => void>(),
    start: new Set<Parameters<MiniGameHost['onTouchStart']>[0]>(),
    move: new Set<Parameters<MiniGameHost['onTouchMove']>[0]>(),
    resize: new Set<() => void>(),
  }
  let width = 360
  let sequence = 0
  let now = 0
  let height = 720
  let disposed = 0
  const game: MiniGame = {
    resize: viewport => viewports.push(viewport),
    input: (kind, x, y) => touches.push([kind, x, y]),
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
    onShow: handler => listeners.show.add(handler),
    offShow: handler => listeners.show.delete(handler),
    onHide: handler => listeners.hide.add(handler),
    offHide: handler => listeners.hide.delete(handler),
    onWindowResize: handler => listeners.resize.add(handler),
    offWindowResize: handler => listeners.resize.delete(handler),
  }
  const listenerCount = () => Object.values(listeners).reduce((total, handlers) => total + handlers.size, 0)
  beforeStart?.(host, game, listenerCount)
  const stop = startMiniGame(() => game, {
    ...options,
    host,
    clock: {
      now: () => now,
      request: (callback) => {
        frames.set(++sequence, callback)
        return sequence
      },
      cancel: id => frames.delete(id),
    },
  })

  function touch(kind: 'start' | 'move', x: number, y: number) {
    const changedTouches = [{ clientX: x, clientY: y }]
    const event = { touches: [{ clientX: 310, clientY: 300 }, ...changedTouches], changedTouches }
    listeners[kind].forEach(handler => handler(event))
  }

  return {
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
    hide: () => listeners.hide.forEach(handler => handler()),
    show: () => listeners.show.forEach(handler => handler()),
    stop,
    disposed: () => disposed,
    pendingFrames: () => frames.size,
    activeListeners: listenerCount,
  }
}

describe('startMiniGame', () => {
  it('rolls back already registered host listeners when startup fails', () => {
    const failure = new Error('native listener registration failed')
    let readListeners: (() => number) | undefined
    let disposed = 0
    expect(() => fixture({}, undefined, (host, game, count) => {
      readListeners = count
      game.dispose = () => {
        disposed++
      }
      host.onTouchMove = () => {
        throw failure
      }
    })).toThrow(failure)
    expect(readListeners?.()).toBe(0)
    expect(disposed).toBe(1)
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
    expect(host.touches).toEqual([['start', 45, 625], ['move', 60, 610]])
    expect(host.viewports).toEqual([{ width: 360, height: 720, pixelRatio: 2, topInset: 66, bottomInset: 14 }])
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
