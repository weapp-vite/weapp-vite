import type { GameHost } from './host'
import type { Game, Viewport } from './types'
import { describe, expect, it } from 'vitest'
import { runGame } from './host'

function fixture() {
  const frames = new Map<number, () => void>()
  const viewports: Viewport[] = []
  const seconds: number[] = []
  const touches: [string, number, number][] = []
  let width = 360
  let sequence = 0
  let now = 0
  let height = 720
  let disposed = 0
  let show: (() => void) | undefined
  let hide: (() => void) | undefined
  let start: Parameters<GameHost['onTouchStart']>[0] | undefined
  let resize: (() => void) | undefined
  const game: Game = {
    resize: viewport => viewports.push(viewport),
    input: (kind, x, y) => touches.push([kind, x, y]),
    frame: elapsed => seconds.push(elapsed),
    snapshot: () => ({ phase: 'playing', score: touches.length }),
    dispose: () => { disposed++ },
  }
  const host: GameHost = {
    createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
    getWindowInfo: () => ({ windowWidth: width, windowHeight: height, pixelRatio: 3, screenTop: 16, safeArea: { top: 42, bottom: height + 2 } }),
    getMenuButtonBoundingClientRect: () => ({ bottom: 74 }),
    onTouchStart: (handler) => { start = handler },
    offTouchStart: () => { start = undefined },
    onTouchMove: () => {},
    offTouchMove: () => {},
    onShow: (handler) => { show = handler },
    offShow: () => { show = undefined },
    onHide: (handler) => { hide = handler },
    offHide: () => { hide = undefined },
    onWindowResize: (handler) => { resize = handler },
    offWindowResize: () => { resize = undefined },
    showModal: () => {},
  }
  const dispose = runGame(() => game, host, {
    now: () => now,
    request: (callback) => {
      frames.set(++sequence, callback)
      return sequence
    },
    cancel: id => frames.delete(id),
  })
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
      resize?.()
    },
    changeHeight(next: number) {
      height = next
      resize?.()
    },
    tap(x = 45, y = 625) {
      const changedTouches = [{ clientX: x, clientY: y }]
      start?.({ touches: [{ clientX: 310, clientY: 300 }, ...changedTouches], changedTouches })
    },
    hide: () => hide?.(),
    show: () => show?.(),
    dispose,
    disposed: () => disposed,
  }
}

describe('WeChat game host', () => {
  it('pauses simulation and prevents hidden input without advancing the clock on resume', () => {
    const host = fixture()
    host.draw(30)
    host.draw(550)
    host.hide()
    host.tap()
    host.draw(10_000)
    host.show()
    host.show()
    host.draw(10_010)
    host.tap()
    host.draw(10_030)
    expect(host.seconds).toEqual([0, 0.05, 0, 0.02])
    expect(host.touches).toEqual([['start', 45, 625]])
    expect(host.viewports).toEqual([{ width: 360, height: 720, pixelRatio: 2, topInset: 66, bottomInset: 14 }])
  })

  it('resizes only on a changed viewport and cancels the live frame at teardown', () => {
    const host = fixture()
    host.changeWidth(360)
    host.changeWidth(400)
    host.draw(100)
    host.dispose()
    host.show()
    host.tap()
    host.draw(200)
    expect(host.viewports.map(viewport => viewport.width)).toEqual([360, 400])
    expect(host.seconds).toEqual([0])
    expect(host.touches).toEqual([])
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
})
