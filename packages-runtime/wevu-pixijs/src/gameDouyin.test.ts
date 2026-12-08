import type { MiniGameContext, MiniGameEntry, MiniGameKeyEvent, MiniGameNativeKeyEvent, MiniGameViewport } from './game'
import type { GameTouch } from './gameInput'
import { afterEach, expect, it, vi } from 'vitest'
import { startDouyinGame } from './gameDouyin'

function clock() {
  const pending = new Map<number, () => void>()
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    pending.set(++id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => pending.delete(frame))
  return () => {
    for (const [frame, callback] of [...pending]) {
      if (pending.delete(frame)) {
        callback()
      }
    }
  }
}

function fakeDouyin() {
  const foreground = new Set<(entry?: { query: { level: string }, scene: string, refererInfo?: { appId: string } }) => void>()
  const background = new Set<() => void>()
  const touch = new Set<(event: GameTouch) => void>()
  const sdk = {
    createCanvas: () => ({ width: 390, height: 720, getContext: () => null }),
    getSystemInfoSync() {
      expect(this).toBe(sdk)
      return { windowWidth: 390, windowHeight: 720, pixelRatio: 3, safeArea: { top: 58, bottom: 686 } }
    },
    getLaunchOptionsSync: () => ({ query: { level: 'start' }, scene: '021020' }),
    onShow: (callback: Parameters<typeof foreground.add>[0]) => foreground.add(callback),
    offShow: (callback: Parameters<typeof foreground.delete>[0]) => foreground.delete(callback),
    onHide: (callback: () => void) => background.add(callback),
    offHide: (callback: () => void) => background.delete(callback),
    onTouchStart: (callback: Parameters<typeof touch.add>[0]) => touch.add(callback),
    offTouchStart: (callback: Parameters<typeof touch.delete>[0]) => touch.delete(callback),
    onTouchMove() {},
    offTouchMove() {},
    onTouchEnd() {},
    offTouchEnd() {},
    onTouchCancel() {},
    offTouchCancel() {},
  }
  return { sdk, foreground, background, touch }
}

afterEach(() => vi.unstubAllGlobals())

it('resumes the same game with normalized entry data and releases its own frame and listeners', () => {
  const { sdk, foreground, background, touch } = fakeDouyin()
  const otherGame = () => {}
  foreground.add(otherGame)
  vi.stubGlobal('tt', sdk)
  const draw = clock()
  const entries: [MiniGameEntry | undefined, string][] = []
  const sizes: MiniGameViewport[] = []
  const frames: number[] = []
  const received: [string, number, number, number][] = []
  const stop = startDouyinGame(() => ({
    resize: viewport => sizes.push(viewport),
    enter: (entry, reason) => entries.push([entry, reason]),
    input: (kind, x, y, id) => received.push([kind, x, y, id]),
    frame: elapsed => frames.push(elapsed),
  }))
  draw()
  const point = { identifier: 12, clientX: 30, clientY: 40 }
  touch.forEach(callback => callback({ touches: [point], changedTouches: [point] }))
  background.forEach(callback => callback())
  draw()
  expect(frames).toEqual([0])
  expect(received).toEqual([['start', 30, 40, 12], ['cancel', 30, 40, 12]])
  foreground.forEach(callback => callback({ query: { level: 'resume' }, scene: '021021', refererInfo: { appId: 'source' } }))
  draw()
  expect(frames).toEqual([0, 0])
  expect(sizes).toEqual([{ width: 390, height: 720, pixelRatio: 2, topInset: 58, bottomInset: 34 }])
  expect(entries).toEqual([
    [{ query: { level: 'start' } }, 'start'],
    [{ query: { level: 'resume' }, referrerInfo: { appId: 'source' } }, 'resume'],
  ])
  stop()
  draw()
  expect(frames).toEqual([0, 0])
  expect([...foreground]).toEqual([otherGame])
  expect([...background]).toEqual([])
  expect([...touch]).toEqual([])
})

it('reuses a supplied screen and slices a binary file after the Douyin read', async () => {
  const { sdk } = fakeDouyin()
  const screen = sdk.createCanvas()
  const allocate = vi.fn()
    .mockImplementationOnce(sdk.createCanvas)
    .mockImplementation(() => {
      throw new Error('Unexpected second allocation')
    })
  vi.stubGlobal('tt', {
    ...sdk,
    getSystemInfoSync: () => ({ windowWidth: 390, windowHeight: 720, pixelRatio: 3 }),
    createCanvas: allocate,
    getFileSystemManager: () => ({
      readFile(options: {
        filePath: string
        encoding?: string
        success: (result: { data: string | ArrayBuffer }) => void
        fail: (error: { errMsg: string }) => void
      }) {
        expect(options).not.toHaveProperty('position')
        expect(options).not.toHaveProperty('length')
        if (options.filePath === 'assets/missing.json') {
          options.fail({ errMsg: 'FileSystemManager.readFile:fail no such file or directory' })
          return
        }
        expect(options.filePath).toBe(options.encoding ? 'assets/level.json' : 'assets/level.bin')
        options.success({ data: options.encoding === 'utf8' ? '{"level":2}' : Uint8Array.of(1, 2, 3, 4).buffer })
      },
    }),
  })
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((canvas, assets) => {
    expect(canvas).toBe(screen)
    context = assets
    return { resize() {}, frame() {} }
  }, screen)
  const layer = context.createOffscreenCanvas({ width: 64, height: 32 })
  expect(allocate).toHaveBeenCalledTimes(1)
  expect(layer).not.toBe(screen)
  expect(layer).toMatchObject({ width: 64, height: 32 })
  await expect(context.loadJson('assets/missing.json')).rejects.toThrow(/assets\/missing\.json.+no such file or directory/)
  await expect(context.loadJson('assets/level.json')).resolves.toEqual({ level: 2 })
  const data = await context.loadBytes('assets/level.bin', { position: 1, length: 2 })
  expect([...new Uint8Array(data)]).toEqual([2, 3])
  stop()
})

it.each([
  { target: '抖音 PC', appName: 'douyin_web', enabled: true },
  { target: '直播伴侣', appName: 'Douyin', platform: 'windows', enabled: true },
  { target: '移动端同名接口', appName: 'Douyin', platform: 'android', enabled: false },
  { target: '不完整的旧 PC 宿主', platform: 'windows', incomplete: true, enabled: false },
])('only listens on supported Douyin PC hosts: $target', ({ appName, platform, incomplete, enabled }) => {
  const { sdk, foreground, background } = fakeDouyin()
  type Listener = (event: MiniGameNativeKeyEvent) => void
  const downs = new Set<Listener>()
  const ups = new Set<Listener>()
  const otherDown = vi.fn<Listener>()
  downs.add(otherDown)
  const host = {
    ...sdk,
    getSystemInfoSync: () => ({ ...sdk.getSystemInfoSync(), appName, platform }),
    onKeyDown: vi.fn(function (this: typeof sdk, callback: Listener) {
      expect(this).toBe(host)
      downs.add(callback)
    }),
    onKeyUp: vi.fn((callback: Listener) => ups.add(callback)),
    offKeyDown: vi.fn((callback: Listener) => downs.delete(callback)),
    offKeyUp: incomplete ? undefined : vi.fn((callback: Listener) => ups.delete(callback)),
  }
  vi.stubGlobal('tt', host)
  clock()
  const events: [string, MiniGameKeyEvent][] = []
  const stop = startDouyinGame(() => ({
    resize() {},
    frame() {},
    keyInput: (kind, event) => events.push([kind, event]),
  }))
  const key = { key: 'a', code: 'KeyA', timeStamp: 0 }
  downs.forEach(callback => callback(key))
  downs.forEach(callback => callback({ ...key, timeStamp: 2 }))
  background.forEach(callback => callback())
  foreground.forEach(callback => callback())
  ups.forEach(callback => callback({ ...key, timeStamp: 5 }))
  stop()

  expect(events).toEqual(enabled
    ? [
        ['down', { ...key, repeat: false }],
        ['down', { ...key, timeStamp: 2, repeat: true }],
        ['cancel', { key: 'a', code: 'KeyA', repeat: false }],
      ]
    : [])
  expect([...downs]).toEqual([otherDown])
  expect(ups.size).toBe(0)
  if (!enabled) {
    expect(host.onKeyDown).not.toHaveBeenCalled()
    expect(host.offKeyDown).not.toHaveBeenCalled()
    expect(host.onKeyUp).not.toHaveBeenCalled()
    expect(host.offKeyUp?.mock.calls ?? []).toEqual([])
  }
})
