import type { MiniGame, MiniGameContext } from './game'
import { expect, it, vi } from 'vitest'
import { createGameAbortController, startWebGame } from './gameEntry'

function launch(search: string, { hidden = false, clipboard, fetch, networkChange, keepScreenOn, wakeLock }: {
  hidden?: boolean
  clipboard?: Pick<Clipboard, 'writeText'>
  fetch?: typeof globalThis.fetch
  networkChange?: MiniGame['networkChange']
  keepScreenOn?: boolean
  wakeLock?: { request: (type: 'screen') => Promise<Pick<WakeLockSentinel, 'released' | 'release'>> }
} = {}) {
  const enter = vi.fn<NonNullable<MiniGame['enter']>>()
  const suspend = vi.fn()
  const requestFrame = vi.fn().mockReturnValue(1)
  const location = new URL(`https://game.test/play${search}`)
  const view = Object.assign(new EventTarget(), {
    AbortController,
    URL,
    URLSearchParams,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    devicePixelRatio: 2,
    fetch,
    performance,
    location,
    navigator: { clipboard, wakeLock },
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
    getContext: () => null,
    isConnected: true,
    getBoundingClientRect: () => ({ width: 360, height: 720 }),
    getClientRects: () => [{ width: 360, height: 720 }],
  } as unknown as HTMLCanvasElement
  let context!: MiniGameContext
  const stop = startWebGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {}, enter, suspend, networkChange, keepScreenOn }
  }, { canvas })
  return {
    enter,
    suspend,
    context,
    requestFrame,
    location,
    view,
    document,
    stop,
    visibility(hidden: boolean) {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

it('rejects a positional canvas and explains how to provide the required Web screen', () => {
  const create = vi.fn()
  expect(() => Reflect.apply(startWebGame, undefined, [create, { getContext() {} }])).toThrow('{ canvas }')
  expect(() => Reflect.apply(startWebGame, undefined, [create, {}])).toThrow('options.canvas')
  expect(() => Reflect.apply(startWebGame, undefined, [create, { canvas: '#game' }])).toThrow('canvas attached')
  expect(create).not.toHaveBeenCalled()
})

it('passes the owner URL query before requesting any frames in a hidden document', () => {
  const game = launch('?bridge=1&bridge=2&label=%E9%98%B6+%E6%A2%AF&empty&__proto__=entry#bridge=3', { hidden: true })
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

it.each([false, true])('resumes exactly once after both history and visibility allow it (visible first: %s)', (visibleFirst) => {
  const game = launch('?bridge=1')
  const transition = (type: 'pagehide' | 'pageshow') => game.view.dispatchEvent(new Event(type))
  try {
    transition('pageshow')
    expect(game.enter).toHaveBeenCalledExactlyOnceWith({ query: { bridge: '1' } }, 'start')
    transition('pagehide')
    expect(game.suspend).toHaveBeenCalledOnce()
    game.visibility(true)
    game.location.search = '?bridge=2'
    if (visibleFirst) {
      game.visibility(false)
    }
    else {
      transition('pageshow')
    }
    expect(game.enter).toHaveBeenCalledTimes(1)
    expect(game.requestFrame).toHaveBeenCalledTimes(1)
    if (visibleFirst) {
      transition('pageshow')
    }
    else {
      game.visibility(false)
    }
    transition('pageshow')
    expect(game.suspend).toHaveBeenCalledOnce()
    expect(game.enter.mock.calls[1]).toEqual([{ query: { bridge: '2' } }, 'resume'])
    expect(game.enter).toHaveBeenCalledTimes(2)
    expect(game.requestFrame).toHaveBeenCalledTimes(2)
    game.stop()
    transition('pagehide')
    transition('pageshow')
    expect(game.suspend).toHaveBeenCalledOnce()
    expect(game.enter).toHaveBeenCalledTimes(2)
    expect(game.requestFrame).toHaveBeenCalledTimes(2)
  }
  finally {
    game.stop()
  }
})

it('maps owner-window connection events to booleans without waking a hidden or stopped game', () => {
  const networkChange = vi.fn()
  const game = launch('', { hidden: true, networkChange })
  try {
    game.view.dispatchEvent(new Event('offline'))
    game.view.dispatchEvent(new Event('offline'))
    game.view.dispatchEvent(new Event('online'))
    expect(networkChange.mock.calls).toEqual([[false], [true]])
    expect(game.requestFrame).not.toHaveBeenCalled()
    game.stop()
    game.view.dispatchEvent(new Event('offline'))
    expect(networkChange.mock.calls).toEqual([[false], [true]])
  }
  finally {
    game.stop()
  }
})

it('reads the canvas owner window’s current network state without emitting an event', async () => {
  const networkChange = vi.fn()
  const game = launch('', { hidden: true, networkChange })
  try {
    await expect(game.context.getNetworkStatus()).resolves.toBeUndefined()
    Object.assign(game.view.navigator, { onLine: false })
    await expect(game.context.getNetworkStatus()).resolves.toBe(false)
    Object.assign(game.view.navigator, { onLine: true })
    await expect(game.context.getNetworkStatus()).resolves.toBe(true)
    expect(networkChange).not.toHaveBeenCalled()
    expect(game.requestFrame).not.toHaveBeenCalled()
  }
  finally {
    game.stop()
  }
})

it('releases an H5 wake lock delivered after hiding and acquires a fresh one on resume', async () => {
  type Sentinel = Pick<WakeLockSentinel, 'released' | 'release'>
  const requests: ((lock: Sentinel) => void)[] = []
  const wakeLock = {
    request: vi.fn<(type: 'screen') => Promise<Sentinel>>(() => new Promise<Sentinel>((resolve) => {
      requests.push(resolve)
    })),
  }
  const game = launch('', { hidden: true, keepScreenOn: true, wakeLock })
  const active = { released: false, release: vi.fn(async () => {}) }
  const late = { released: false, release: vi.fn(async () => {}) }
  try {
    expect(wakeLock.request).not.toHaveBeenCalled()
    game.visibility(false)
    game.visibility(true)
    game.visibility(false)
    expect(wakeLock.request.mock.calls).toEqual([['screen'], ['screen']])
    requests[1](active)
    requests[0](late)
    await Promise.resolve()
    expect(late.release).toHaveBeenCalledOnce()
    expect(active.release).not.toHaveBeenCalled()
    game.stop()
    expect(active.release).toHaveBeenCalledOnce()
  }
  finally {
    game.stop()
  }
})

it('returns an independently sized canvas from the owner document when OffscreenCanvas is missing', () => {
  const game = launch('')
  const createCanvas = vi.fn(() => ({ width: 300, height: 150, getContext: vi.fn() }))
  Object.assign(game.document, { createElement: createCanvas })
  try {
    const explicit = game.context.createOffscreenCanvas({ type: '2d', width: 0, height: 27 })
    const defaults = game.context.createOffscreenCanvas()
    expect(explicit).toMatchObject({ width: 0, height: 27 })
    expect(defaults).toMatchObject({ width: 1, height: 1 })
    expect(explicit).not.toBe(defaults)
    expect(explicit?.getContext).not.toHaveBeenCalled()
    expect(game.context.createOffscreenCanvas({ width: -1 })).toBeUndefined()
    game.stop()
    expect(game.context.createOffscreenCanvas()).toBeUndefined()
    expect(createCanvas).toHaveBeenCalledTimes(2)
  }
  finally {
    game.stop()
  }
})

it('keeps the native 2D path but leaves WebGL context creation to the caller on a DOM canvas', () => {
  const game = launch('')
  const createCanvas = vi.fn(() => ({ width: 300, height: 150, getContext: vi.fn() }))
  class Offscreen {
    getContext = vi.fn()
    constructor(public width: number, public height: number) {}
  }
  Object.assign(game.document, { createElement: createCanvas })
  Object.assign(game.view, { OffscreenCanvas: Offscreen })
  try {
    const native = game.context.createOffscreenCanvas({ type: '2d', width: 64, height: 32 })
    expect(native).toBeInstanceOf(Offscreen)
    expect(native).toMatchObject({ width: 64, height: 32 })
    expect(native?.getContext).not.toHaveBeenCalled()
    const webgl = game.context.createOffscreenCanvas({ type: 'webgl', width: 128, height: 72 })
    expect(webgl).not.toBeInstanceOf(Offscreen)
    expect(webgl).toMatchObject({ width: 128, height: 72 })
    expect(webgl?.getContext).not.toHaveBeenCalled()
    expect(createCanvas).toHaveBeenCalledExactlyOnceWith('canvas')
  }
  finally {
    game.stop()
  }
})

it('loads a named bundle from deployed Web files without reporting or simulating a native subpackage', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('{"tile":3}'))
  const game = launch('', { fetch })
  const read = vi.fn(() => game.context.loadJson('roof/layout.json'))
  const onProgress = vi.fn()
  try {
    await expect(game.context.loadBundle({ map: read }, {
      subpackage: 'roof',
      onProgress,
      get onPackageProgress(): never {
        throw new Error('Web asset bundles must not read native package progress')
      },
    })).resolves.toEqual({ map: { tile: 3 } })
    expect(String(fetch.mock.calls[0]?.[0])).toBe('https://assets.test/images/roof/layout.json')
    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ loaded: 1, total: 1 })
    await expect(game.context.loadSubpackage('roof')).rejects.toThrow('does not provide loadSubpackage')
    await expect(game.context.loadBundle({ map: read }, { subpackage: '' })).rejects.toThrow('must not be empty')
    expect(read).toHaveBeenCalledTimes(1)
    fetch.mockResolvedValueOnce(new Response(null, { status: 404 }))
    await expect(game.context.loadBundle({ map: read }, { subpackage: 'roof', onProgress })).rejects.toThrow('Failed to load web game asset (404)')
    expect(onProgress).toHaveBeenCalledTimes(1)
  }
  finally {
    game.stop()
  }
})

it('lets Web abandon one bundle while another caller receives its shared file', async () => {
  let reply!: (response: Response) => void
  const fetch = vi.fn<typeof globalThis.fetch>(() => new Promise((resolve) => {
    reply = resolve
  }))
  const game = launch('', { fetch })
  try {
    const controller = createGameAbortController()
    const onProgress = vi.fn()
    const read = () => game.context.loadJson('roof/layout.json')
    const bundle = game.context.loadBundle({ map: read }, { subpackage: 'roof', signal: controller.signal, onProgress })
    const shared = read()
    const reason = new Error('Left the loading page')
    controller.abort(reason)
    await expect(bundle).rejects.toBe(reason)
    reply(new Response('{"tile":3}'))
    await expect(shared).resolves.toEqual({ tile: 3 })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(onProgress).not.toHaveBeenCalled()
  }
  finally {
    game.stop()
  }
})

it('uses the canvas owner clipboard synchronously and never writes while hidden or stopped', async () => {
  const clipboard = {
    writeText: vi.fn<Clipboard['writeText']>(function (this: Pick<Clipboard, 'writeText'>, text) {
      expect(this).toBe(clipboard)
      return text === 'denied' ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve()
    }),
  }
  const game = launch('', { hidden: true, clipboard })
  try {
    await expect(game.context.copyText('hidden')).resolves.toBe(false)
    expect(clipboard.writeText).not.toHaveBeenCalled()
    game.visibility(false)
    const result = game.context.copyText('邀请玩家 🧩')
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith('邀请玩家 🧩')
    await expect(result).resolves.toBe(true)
    await expect(game.context.copyText('denied')).resolves.toBe(false)
  }
  finally {
    game.stop()
  }
  await expect(game.context.copyText('stopped')).resolves.toBe(false)
  expect(clipboard.writeText).toHaveBeenCalledTimes(2)
})

it('keeps explicit HTTPS and page-relative paths distinct, and rejects remote HTTP failures before decoding', async () => {
  const urls: string[] = []
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    const url = String(input)
    urls.push(url)
    if (url === 'https://cdn.test/level.json') {
      return new Response('\uFEFF{"stage":2}')
    }
    if (url === 'https://assets.test/images/intro.txt') {
      return new Response('  第一关\n')
    }
    return new Response('{"stage":999}', { status: 404 })
  })
  const game = launch('', { fetch })
  const decode = vi.fn()
  try {
    const loading = game.context.loadJson({ url: 'https://cdn.test/level.json' })
    const raw = game.context.loadText({ url: 'https://cdn.test/level.json' })
    await expect(loading).resolves.toEqual({ stage: 2 })
    await expect(raw).resolves.toBe('{"stage":2}')
    await expect(game.context.loadText('intro.txt')).resolves.toBe('  第一关\n')
    const missing = game.context.loadJson({ url: 'https://cdn.test/missing.json' }, decode)
    await expect(missing).rejects.toMatchObject({ name: 'MiniGameDownloadHttpError', statusCode: 404 })
    expect(decode).not.toHaveBeenCalled()
    expect(urls).toEqual(['https://cdn.test/level.json', 'https://assets.test/images/intro.txt', 'https://cdn.test/missing.json'])
  }
  finally {
    game.stop()
  }
})

it('fetches remote bytes with the file range applied to the response body, not the HTTP request', async () => {
  const urls: string[] = []
  const remote = { url: 'https://cdn.test/maps/tiles.bin' }
  const local = 'https://assets.test/images/tiles.bin'
  const bytes = Uint8Array.of(0, 255, 129, 127, 42)
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = String(input)
    urls.push(url)
    expect(new Headers(init?.headers).get('range')).toBeNull()
    return url === remote.url || url === local ? new Response(bytes) : new Response(bytes, { status: 404 })
  })
  const game = launch('', { fetch })
  try {
    expect(new Uint8Array(await game.context.loadBytes(remote, { position: 1, length: 2 }))).toEqual(bytes.slice(1, 3))
    expect(new Uint8Array(await game.context.loadBytes('tiles.bin'))).toEqual(bytes)
    const missing = game.context.loadBytes({ url: 'https://cdn.test/missing.bin' })
    await expect(missing).rejects.toMatchObject({ name: 'MiniGameDownloadHttpError', statusCode: 404 })
    expect(urls).toEqual([remote.url, local, 'https://cdn.test/missing.bin'])
  }
  finally {
    game.stop()
  }
})

it('returns a bounded byte range before the rest of the HTTP body arrives', async () => {
  // 结果交付不应等待底层完成取消。
  let completeCancel!: () => void
  const cancel = vi.fn(() => new Promise<void>((resolve) => {
    completeCancel = resolve
  }))
  let source!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      source = controller
      source.enqueue(Uint8Array.of(0, 1))
      source.enqueue(Uint8Array.of(2, 3))
      source.enqueue(Uint8Array.of(4, 5, 6))
    },
    cancel,
  })
  const game = launch('', { fetch: async () => new Response(body) })
  const loaded = vi.fn()
  const loading = game.context.loadBytes('level.bin', { position: 3, length: 3 }).then(loaded)
  try {
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    expect(loaded).toHaveBeenCalledExactlyOnceWith(Uint8Array.of(3, 4, 5).buffer)
    expect(cancel).toHaveBeenCalledOnce()
  }
  finally {
    if (!cancel.mock.calls.length) {
      source.close()
    }
    else {
      completeCancel()
    }
    await loading
    game.stop()
  }
})

it('keeps byte range EOF and transport failure distinct', async () => {
  const failure = new Error('transport closed before the requested bytes arrived')
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    if (!String(input).endsWith('broken.bin')) {
      return new Response(Uint8Array.of(4, 5, 6))
    }
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Uint8Array.of(4))
      },
      pull(controller) {
        controller.error(failure)
      },
    }))
  })
  const game = launch('', { fetch })
  try {
    await expect(game.context.loadBytes('level.bin', { position: 2, length: 3 })).resolves.toEqual(Uint8Array.of(6).buffer)
    await expect(game.context.loadBytes('level.bin', { position: 3, length: 2 })).resolves.toEqual(new ArrayBuffer(0))
    await expect(game.context.loadBytes('level.bin', { position: 1 })).resolves.toEqual(Uint8Array.of(5, 6).buffer)
    await expect(game.context.loadBytes('broken.bin', { length: 2 })).rejects.toBe(failure)
  }
  finally {
    game.stop()
  }
})

it('falls back immediately instead of fetching fonts when the WebView has no FontFace API', async () => {
  const fetch = vi.fn()
  const game = launch('', { fetch })
  try {
    await expect(game.context.loadFont('assets/title.ttf')).resolves.toBeNull()
    await expect(game.context.loadFont({ url: 'https://cdn.test/fonts/title.ttf' })).resolves.toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  }
  finally {
    game.stop()
  }
})

it.each(['read', 'decode'] as const)('does not register a font if the game stops during %s', async (stage) => {
  const waiting = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  const bytes = new ArrayBuffer(8)
  const response = new Response(bytes)
  if (stage === 'read') {
    response.arrayBuffer = async () => {
      waiting.resolve()
      await finish.promise
      return bytes
    }
  }
  const decode = vi.fn(async () => {
    waiting.resolve()
    await finish.promise
  })
  const game = launch('', { fetch: async () => response })
  const fonts = new Set<FontFace>()
  Object.assign(game.document, { fonts })
  Object.assign(game.view, {
    crypto,
    FontFace: class {
      async load() {
        await decode()
        return this
      }
    },
  })
  try {
    const result = game.context.loadFont('assets/title.ttf')
    await waiting.promise
    const stopped = expect(result).rejects.toThrow('Game stopped before loading font: assets/title.ttf')
    game.stop()
    finish.resolve()
    await stopped
    // 等待读取或解码结束后已排队的 Promise 回调。
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    if (stage === 'read') {
      expect(decode).not.toHaveBeenCalled()
    }
    expect(fonts.size).toBe(0)
  }
  finally {
    finish.resolve()
    game.stop()
  }
})
