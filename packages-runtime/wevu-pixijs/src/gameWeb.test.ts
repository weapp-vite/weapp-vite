import type { MiniGame } from './game'
import { expect, it, vi } from 'vitest'
import { startWebGame } from './gameEntry'

function launch(search: string, hidden = false) {
  const enter = vi.fn<NonNullable<MiniGame['enter']>>()
  const requestFrame = vi.fn().mockReturnValue(1)
  const location = new URL(`https://game.test/play${search}`)
  const view = Object.assign(new EventTarget(), {
    AbortController,
    URLSearchParams,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    devicePixelRatio: 2,
    performance,
    location,
    navigator: {},
    getComputedStyle: () => ({ width: '360px', height: '720px' }),
    matchMedia: () => new EventTarget(),
    requestAnimationFrame: requestFrame,
    cancelAnimationFrame() {},
  })
  const document = Object.assign(new EventTarget(), {
    baseURI: 'https://assets.test/images/?bridge=other',
    defaultView: view,
    hidden,
  })
  const canvas = {
    ownerDocument: document,
    isConnected: true,
    getBoundingClientRect: () => ({ width: 360, height: 720 }),
    getClientRects: () => [{ width: 360, height: 720 }],
  } as unknown as HTMLCanvasElement
  const stop = startWebGame(() => ({ resize() {}, frame() {}, enter }), canvas)
  return {
    enter,
    requestFrame,
    location,
    stop,
    visibility(hidden: boolean) {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

it('passes the owner URL query before requesting any frames in a hidden document', () => {
  const game = launch('?bridge=1&bridge=2&label=%E9%98%B6+%E6%A2%AF&empty&__proto__=entry#bridge=3', true)
  try {
    expect(game.enter).toHaveBeenCalledExactlyOnceWith({
      query: { bridge: '2', label: '阶 梯', empty: '', ['__proto__']: 'entry' },
    }, 'start')
    expect(game.requestFrame).not.toHaveBeenCalled()
    game.visibility(false)
    expect(game.enter).toHaveBeenNthCalledWith(2, undefined, 'resume')
    expect(game.requestFrame).toHaveBeenCalledTimes(1)
  }
  finally {
    game.stop()
  }
})

it('consumes changed queries only on foreground transitions, including clearing them', () => {
  const game = launch('?bridge=2&label=a+b')
  try {
    game.location.search = '?label=a%20b&bridge=%32'
    game.visibility(true)
    game.visibility(false)
    expect(game.enter).toHaveBeenNthCalledWith(2, undefined, 'resume')
    game.location.search = '?bridge=1'
    game.visibility(false)
    expect(game.enter).toHaveBeenCalledTimes(2)
    game.visibility(true)
    game.visibility(false)
    expect(game.enter).toHaveBeenNthCalledWith(3, { query: { bridge: '1' } }, 'resume')
    game.location.search = ''
    game.visibility(true)
    game.visibility(false)
    expect(game.enter).toHaveBeenNthCalledWith(4, {}, 'resume')
    game.visibility(true)
    game.visibility(false)
    expect(game.enter).toHaveBeenNthCalledWith(5, undefined, 'resume')
  }
  finally {
    game.stop()
  }
})
