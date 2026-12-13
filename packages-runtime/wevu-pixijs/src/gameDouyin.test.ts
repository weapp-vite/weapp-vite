import type { MiniGameContext, MiniGameEntry, MiniGameHost, MiniGameKeyEvent, MiniGameMouseButtonEvent, MiniGameMouseMoveEvent, MiniGameNativeKeyEvent, MiniGameViewport, MiniGameWheelEvent } from './game'
import type { GameTouch } from './gameInput'
import { afterEach, expect, it, vi } from 'vitest'
import { startDouyinGame } from './gameDouyin'
import { createGameAbortController } from './gameEntry'

interface DouyinPoint {
  identifier: number
  clientX?: number
  clientY?: number
  screenX?: number
  screenY?: number
  force?: number
}
type DouyinEvent = Omit<GameTouch, 'touches' | 'changedTouches'> & {
  touches?: readonly DouyinPoint[]
  changedTouches: readonly DouyinPoint[]
}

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
  const touch = new Set<(event: DouyinEvent) => void>()
  const move = new Set<(event: DouyinEvent) => void>()
  const end = new Set<(event: DouyinEvent) => void>()
  const cancel = new Set<(event: DouyinEvent) => void>()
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
    onTouchMove: (callback: Parameters<typeof move.add>[0]) => move.add(callback),
    offTouchMove: (callback: Parameters<typeof move.delete>[0]) => move.delete(callback),
    onTouchEnd: (callback: Parameters<typeof end.add>[0]) => end.add(callback),
    offTouchEnd: (callback: Parameters<typeof end.delete>[0]) => end.delete(callback),
    onTouchCancel: (callback: Parameters<typeof cancel.add>[0]) => cancel.add(callback),
    offTouchCancel: (callback: Parameters<typeof cancel.delete>[0]) => cancel.delete(callback),
  }
  return { sdk, foreground, background, touch, move, end, cancel }
}

afterEach(() => vi.unstubAllGlobals())

it('shares one native screen-on claim across two foreground games on the same Douyin SDK', async () => {
  const { sdk } = fakeDouyin()
  clock()
  const calls: boolean[] = []
  Object.assign(sdk, {
    setKeepScreenOn(this: unknown, { keepScreenOn, success }: Parameters<NonNullable<MiniGameHost['setKeepScreenOn']>>[0]) {
      expect(this).toBe(sdk)
      calls.push(keepScreenOn)
      success()
    },
  })
  vi.stubGlobal('tt', sdk)
  const create = () => ({ keepScreenOn: true, resize() {}, frame() {} })
  const first = startDouyinGame(create)
  const second = startDouyinGame(create)
  try {
    await Promise.resolve()
    expect(calls).toEqual([true])
    first()
    expect(calls).toEqual([true])
    second()
    expect(calls).toEqual([true, false])
  }
  finally {
    first()
    second()
  }
})

it('reads the native Douyin network snapshot even before a change event', async () => {
  const { sdk } = fakeDouyin()
  clock()
  let networkType = 'none'
  Object.assign(sdk, {
    getNetworkType(this: unknown, { success }: Parameters<NonNullable<MiniGameHost['getNetworkType']>>[0]) {
      expect(this).toBe(sdk)
      success({ networkType })
    },
  })
  vi.stubGlobal('tt', sdk)
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  try {
    await expect(context.getNetworkStatus()).resolves.toBe(false)
    networkType = 'unknown'
    await expect(context.getNetworkStatus()).resolves.toBeUndefined()
    networkType = '4g'
    await expect(context.getNetworkStatus()).resolves.toBe(true)
  }
  finally {
    stop()
  }
})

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

it('projects official screen touches once and keeps each native phase and identity', () => {
  const { sdk, touch, move, end, cancel } = fakeDouyin()
  Object.assign(sdk, { getSystemInfoSync: () => ({
    screenWidth: 390,
    screenHeight: 340,
    windowWidth: 390,
    windowHeight: 300,
    screenTop: 30,
    pixelRatio: 3,
    safeArea: { top: 74, bottom: 314 },
  }) })
  vi.stubGlobal('tt', sdk)
  clock()
  const input = vi.fn()
  // 去掉 44px 顶部与 16px 底部后只有 240px；宿主默认逻辑缩放为 0.5。
  const stop = startDouyinGame(() => ({ multiTouch: true, input, resize() {}, frame() {} }))
  try {
    const screen = { identifier: 12, screenX: 30, screenY: 80, force: 0.25 }
    const client = { identifier: 13, clientX: 50, clientY: 80, screenX: 180, screenY: 329 }
    const start = [screen, client]
    touch.forEach(listener => listener({ touches: start, changedTouches: start, timeStamp: 17 }))
    const moved = [{ identifier: 12, clientX: 200, screenX: 36, screenY: 86 }]
    move.forEach(listener => listener({ touches: [...moved, client], changedTouches: moved, timeStamp: 19 }))
    const malformed = [{ identifier: 12, screenX: 60, screenY: '110' as unknown as number }]
    move.forEach(listener => listener({ changedTouches: malformed }))
    end.forEach(listener => listener({ changedTouches: [{ identifier: 12 }], timeStamp: 20 }))
    cancel.forEach(listener => listener({ touches: [], changedTouches: [client], timeStamp: 21 }))
    expect(input.mock.calls).toEqual([
      ['start', 60, 100, 12, { startX: 60, startY: 100, deltaX: 0, deltaY: 0, force: 0.25, timeStamp: 17 }],
      ['start', 100, 160, 13, { startX: 100, startY: 160, deltaX: 0, deltaY: 0, timeStamp: 17 }],
      ['move', 72, 112, 12, { startX: 60, startY: 100, deltaX: 12, deltaY: 12, timeStamp: 19 }],
      ['end', 72, 112, 12, { startX: 60, startY: 100, deltaX: 0, deltaY: 0, timeStamp: 20 }],
      ['cancel', 100, 160, 13, { startX: 100, startY: 160, deltaX: 0, deltaY: 0, timeStamp: 21 }],
    ])
  }
  finally {
    stop()
  }
  expect([touch.size, move.size, end.size, cancel.size]).toEqual([0, 0, 0, 0])
})

it('does not guess an unreported window origin or emit non-finite positions', () => {
  const { sdk, touch } = fakeDouyin()
  Object.assign(sdk, { getSystemInfoSync: () => ({
    screenWidth: 390,
    screenHeight: 720,
    windowWidth: 300,
    windowHeight: 720,
    pixelRatio: 2,
  }) })
  vi.stubGlobal('tt', sdk)
  clock()
  const input = vi.fn()
  const stop = startDouyinGame(() => ({ input, resize() {}, frame() {} }))
  try {
    const points = [
      { identifier: 1, screenX: 30, screenY: 50 },
      { identifier: 2, clientX: Infinity, clientY: 70 },
      { identifier: 3, clientX: 30, clientY: 70 },
    ]
    touch.forEach(listener => listener({ touches: points, changedTouches: points }))
    expect(input.mock.calls.map(call => call.slice(0, 4))).toEqual([['start', 30, 70, 3]])
  }
  finally {
    stop()
  }
})

it('invalidates queued and active touches when only the screen origin changes during delivery', () => {
  const { sdk, touch, move } = fakeDouyin()
  let screenTop = 10
  Object.assign(sdk, { getSystemInfoSync: () => ({
    screenWidth: 390,
    screenHeight: 760,
    windowWidth: 390,
    windowHeight: 720,
    screenTop,
    pixelRatio: 2,
  }) })
  vi.stubGlobal('tt', sdk)
  const draw = clock()
  const events: unknown[][] = []
  const resize = vi.fn()
  const stop = startDouyinGame((_, context) => ({
    frameMode: 'on-demand',
    multiTouch: true,
    resize,
    input(kind, x, y, id) {
      events.push([kind, x, y, id])
      if (kind === 'start' && id === 1) {
        move.forEach(listener => listener({ changedTouches: [{ identifier: 1, screenX: 35, screenY: 90 }] }))
        screenTop = 20
        context.invalidateLayout()
        draw()
      }
    },
    frame() {},
  }))
  try {
    draw()
    touch.forEach(listener => listener({ changedTouches: [
      { identifier: 1, screenX: 30, screenY: 80 },
      { identifier: 2, screenX: 31, screenY: 81 },
    ] }))
    touch.forEach(listener => listener({ changedTouches: [{ identifier: 3, screenX: 30, screenY: 80 }] }))
    expect(events).toEqual([
      ['start', 30, 70, 1],
      ['cancel', 30, 70, 1],
      ['start', 30, 60, 3],
    ])
    expect(resize).toHaveBeenCalledOnce()
  }
  finally {
    stop()
  }
})

it('applies the new viewport on a native rotation without recreating the game or replaying entry', () => {
  const { sdk, touch } = fakeDouyin()
  type OrientationListener = (event: { value: 'landscape' | 'portrait' }) => void
  const otherGame = vi.fn()
  const orientation = new Set<OrientationListener>([otherGame])
  const portrait = { windowWidth: 390, windowHeight: 720, pixelRatio: 2, safeArea: { top: 0, bottom: 720 } }
  const landscape = { windowWidth: 900, windowHeight: 600, pixelRatio: 2, safeArea: { top: 0, bottom: 600 } }
  let systemInfo = portrait
  const native = Object.assign(sdk, {
    getSystemInfoSync: vi.fn(() => systemInfo),
    canIUse(api: string) {
      expect(this).toBe(native)
      return api === 'onDeviceOrientationChange' || api === 'offDeviceOrientationChange'
    },
    onDeviceOrientationChange(callback: OrientationListener) {
      expect(this).toBe(native)
      orientation.add(callback)
    },
    offDeviceOrientationChange(callback: OrientationListener) {
      expect(this).toBe(native)
      orientation.delete(callback)
    },
  })
  vi.stubGlobal('tt', native)
  const draw = clock()
  const received: unknown[][] = []
  let dimensions: number[] = []
  const stop = startDouyinGame(() => ({
    frameMode: 'on-demand',
    enter: (_, reason) => received.push([reason]),
    resize(view) {
      dimensions = [view.width, view.height]
      received.push(['resize', ...dimensions])
    },
    input: (kind, x, y) => received.push([kind, x, y]),
    frame: () => received.push(['draw', ...dimensions]),
  }))
  const event = { value: 'landscape' } as const
  try {
    draw()
    const point = { identifier: 12, clientX: 30, clientY: 40 }
    touch.forEach(callback => callback({ changedTouches: [point], touches: [point] }))
    systemInfo = landscape
    orientation.forEach(callback => callback(event))
    orientation.forEach(callback => callback(event))
    draw()
    draw()
    expect(received).toEqual([
      ['resize', 390, 720],
      ['start'],
      ['draw', 390, 720],
      ['start', 30, 40],
      ['resize', 900, 600],
      ['cancel', 30, 40],
      ['draw', 900, 600],
    ])
    const previousEventCount = received.length
    const retired = [...orientation].find(callback => callback !== otherGame)!
    stop()
    native.getSystemInfoSync.mockClear()
    retired({ value: 'portrait' })
    draw()
    expect([...orientation]).toEqual([otherGame])
    expect(native.getSystemInfoSync).not.toHaveBeenCalled()
    expect(received).toHaveLength(previousEventCount)
  }
  finally {
    stop()
  }
})

it.each(['missing removal', 'unsupported registration', 'unsupported removal'])('keeps manual layout available with %s', (mode) => {
  const { sdk } = fakeDouyin()
  const registered = vi.fn()
  let windowWidth = 390
  vi.stubGlobal('tt', Object.assign(sdk, {
    getSystemInfoSync: () => ({ windowWidth, windowHeight: 720, pixelRatio: 2 }),
    onDeviceOrientationChange: registered,
    offDeviceOrientationChange: mode === 'missing removal' ? undefined : vi.fn(),
    canIUse: (api: string) => api !== (mode === 'unsupported registration' ? 'onDeviceOrientationChange' : 'offDeviceOrientationChange'),
  }))
  const draw = clock()
  const widths: number[] = []
  let invalidate: (() => void) | undefined
  const stop = startDouyinGame((_, context) => {
    invalidate = context.invalidateLayout
    return { frameMode: 'on-demand', frame() {}, resize: view => widths.push(view.width) }
  })
  try {
    draw()
    windowWidth = 480
    invalidate?.()
    draw()
    expect(widths).toEqual([390, 480])
    expect(registered).not.toHaveBeenCalled()
  }
  finally {
    stop()
  }
})

it('plays with the native default volume without mutating the read-only setting', () => {
  const { sdk, foreground, background } = fakeDouyin()
  const played: [string, boolean][] = []
  const destroyed: string[] = []
  const nativeErrors: ((error: unknown) => void)[] = []
  const createAudio = vi.fn(function (this: unknown) {
    expect(this).toBe(sdk)
    return {
      src: '',
      loop: false,
      get volume() {
        return 0.4
      },
      play() {
        played.push([this.src, this.loop])
      },
      stop() {},
      destroy() {
        destroyed.push(this.src)
      },
      onEnded() {},
      onError(report: (error: unknown) => void) {
        nativeErrors.push(report)
      },
    }
  })
  Object.assign(sdk, { createInnerAudioContext: createAudio })
  vi.stubGlobal('tt', sdk)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  try {
    const onError = vi.fn()
    expect(context.playSound('muted.mp3', { volume: 0, onError })).toBeUndefined()
    expect(context.playSound('full.mp3', { volume: 1, onError })).toBeUndefined()
    expect(onError.mock.calls).toEqual([
      [expect.objectContaining({ message: expect.stringContaining('explicit sound volume') })],
      [expect.objectContaining({ message: expect.stringContaining('explicit sound volume') })],
    ])
    expect(createAudio).not.toHaveBeenCalled()
    const stopHit = context.playSound('hit.mp3', { onError })
    expect(context.playSound('loop.mp3', { loop: true, onError })).toBeTypeOf('function')
    expect(played).toEqual([['hit.mp3', false], ['loop.mp3', true]])
    expect(createAudio).toHaveBeenCalledTimes(2)
    stopHit?.()
    expect(destroyed).toEqual(['hit.mp3'])
    background.forEach(hide => hide())
    expect(destroyed).toEqual(['hit.mp3', 'loop.mp3'])
    expect(context.playSound('hidden.mp3', { onError })).toBeUndefined()
    foreground.forEach(show => show())
    expect(played).toHaveLength(2)
    expect(context.playSound('resumed.mp3', { onError })).toBeTypeOf('function')
    const failure = { errMsg: 'decode failed', errCode: 10004 }
    nativeErrors[2](failure)
    nativeErrors[2](new Error('duplicate native event'))
    expect(onError).toHaveBeenCalledTimes(3)
    expect(onError.mock.lastCall?.[0]).toBe(failure)
    expect(destroyed).toEqual(['hit.mp3', 'loop.mp3', 'resumed.mp3'])
    expect(context.playSound('next.mp3', { onError })).toBeTypeOf('function')
  }
  finally {
    stop()
  }
  expect(played).toEqual([['hit.mp3', false], ['loop.mp3', true], ['resumed.mp3', false], ['next.mp3', false]])
  expect(destroyed).toEqual(['hit.mp3', 'loop.mp3', 'resumed.mp3', 'next.mp3'])
})

it('writes clipboard text using the Douyin SDK receiver and native callback', async () => {
  const { sdk } = fakeDouyin()
  Object.assign(sdk, {
    setClipboardData(this: unknown, { data, success, fail }: Parameters<NonNullable<MiniGameHost['setClipboardData']>>[0]) {
      expect(this).toBe(sdk)
      if (data === '关卡 ?level=2') {
        success()
      }
      else {
        fail({ errMsg: 'setClipboardData:fail' })
      }
    },
  })
  vi.stubGlobal('tt', sdk)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  try {
    await expect(context.copyText('关卡 ?level=2')).resolves.toBe(true)
    await expect(context.copyText('denied')).resolves.toBe(false)
  }
  finally {
    stop()
  }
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
  }, { canvas: screen })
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
  { target: '只有完整键盘接口的 PC', platform: 'windows', incompleteWheel: true, enabled: true },
])('only listens on supported Douyin PC hosts: $target', ({ appName, platform, incomplete, incompleteWheel, enabled }) => {
  const { sdk, foreground, background } = fakeDouyin()
  type Listener = (event: MiniGameNativeKeyEvent) => void
  const downs = new Set<Listener>()
  const ups = new Set<Listener>()
  const otherDown = vi.fn<Listener>()
  downs.add(otherDown)
  type WheelListener = (event: MiniGameWheelEvent) => void
  const unrelatedWheel = vi.fn<WheelListener>()
  const wheels = new Set<WheelListener>([unrelatedWheel])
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
    onWheel: vi.fn(function (this: typeof sdk, callback: WheelListener) {
      expect(this).toBe(host)
      wheels.add(callback)
    }),
    offWheel: incomplete || incompleteWheel
      ? undefined
      : vi.fn(function (this: typeof sdk, callback: WheelListener) {
          expect(this).toBe(host)
          wheels.delete(callback)
        }),
  }
  vi.stubGlobal('tt', host)
  clock()
  const events: [string, MiniGameKeyEvent][] = []
  const receivedWheel: MiniGameWheelEvent[] = []
  const stop = startDouyinGame(() => ({
    resize() {},
    frame() {},
    keyInput: (kind, event) => events.push([kind, event]),
    wheelInput: event => receivedWheel.push(event),
  }))
  const key = { key: 'a', code: 'KeyA', timeStamp: 0 }
  downs.forEach(callback => callback(key))
  downs.forEach(callback => callback({ ...key, timeStamp: 2 }))
  const wheel = { x: 17, y: 34, deltaX: 3, deltaY: -14, deltaZ: 2, timeStamp: 7 }
  const ownedWheel = [...wheels].find(listener => listener !== unrelatedWheel)
  wheels.forEach(callback => callback(wheel))
  background.forEach(callback => callback())
  wheels.forEach(callback => callback({ ...wheel, timeStamp: 8 }))
  foreground.forEach(callback => callback())
  ups.forEach(callback => callback({ ...key, timeStamp: 5 }))
  wheels.forEach(callback => callback({ ...wheel, timeStamp: 9 }))
  stop()
  ownedWheel?.({ ...wheel, timeStamp: 10 })
  const wheelEnabled = enabled && !incompleteWheel
  expect(receivedWheel).toStrictEqual(wheelEnabled ? [wheel, { ...wheel, timeStamp: 9 }] : [])
  expect([...wheels]).toEqual([unrelatedWheel])
  if (!wheelEnabled) {
    expect(host.onWheel).not.toHaveBeenCalled()
    expect(host.offWheel?.mock.calls ?? []).toEqual([])
  }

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

it.each([
  { platform: 'windows', hasMove: true, hasButtons: true },
  { platform: 'windows', hasMove: false, hasButtons: true },
  { platform: 'android', hasMove: false, hasButtons: false },
])('delivers independent mouse actions on $platform (move: $hasMove)', ({ platform, hasMove, hasButtons }) => {
  const { sdk, foreground, background } = fakeDouyin()
  function bind<Event>() {
    type Listener = (event: Event) => void
    const other = vi.fn<Listener>()
    const listeners = new Set<Listener>([other])
    return {
      listeners,
      other,
      on: vi.fn((callback: Listener) => listeners.add(callback)),
      off: vi.fn((callback: Listener) => listeners.delete(callback)),
      emit: (event: Event) => listeners.forEach(listener => listener(event)),
    }
  }
  const move = bind<MiniGameMouseMoveEvent>()
  const down = bind<MiniGameMouseButtonEvent>()
  const up = bind<MiniGameMouseButtonEvent>()
  vi.stubGlobal('tt', {
    ...sdk,
    getSystemInfoSync: () => ({ ...sdk.getSystemInfoSync(), platform }),
    onMouseMove: move.on,
    offMouseMove: hasMove || !hasButtons ? move.off : undefined,
    onMouseDown: down.on,
    offMouseDown: down.off,
    onMouseUp: up.on,
    offMouseUp: up.off,
  })
  clock()
  const touch = vi.fn()
  const moved = vi.fn()
  const pressed = vi.fn()
  const released = vi.fn()
  const stop = startDouyinGame(() => ({
    resize() {},
    frame() {},
    input: touch,
    mouseInput: { move: moved, down: pressed, up: released },
  }))
  const point = { x: 11, y: 22, timeStamp: 1 }
  const movement = { ...point, movementX: -4, movementY: 3 }
  move.emit(movement)
  down.emit({ ...point, button: 2 })
  background.forEach(callback => callback())
  up.emit({ ...point, button: 2, timeStamp: 2 })
  foreground.forEach(callback => callback())
  up.emit({ ...point, button: 1, timeStamp: 3 })
  const kept = [...up.listeners].find(listener => listener !== up.other)
  stop()
  kept?.({ ...point, button: 0, timeStamp: 4 })
  expect(moved.mock.calls).toEqual(hasMove ? [[movement]] : [])
  expect(pressed.mock.calls).toEqual(hasButtons ? [[{ ...point, button: 2 }]] : [])
  expect(released.mock.calls).toEqual(hasButtons ? [[{ ...point, button: 1, timeStamp: 3 }]] : [])
  expect(touch).not.toHaveBeenCalled()
  for (const [binding, supported] of [[move, hasMove], [down, hasButtons], [up, hasButtons]] as const) {
    expect([...binding.listeners]).toEqual([binding.other])
    expect(binding.on).toHaveBeenCalledTimes(supported ? 1 : 0)
    expect(binding.off.mock.calls).toEqual(binding.on.mock.calls)
  }
})

it('shares a native Douyin subpackage request and starts bundle assets only on success', async () => {
  const { sdk } = fakeDouyin()
  type Load = NonNullable<MiniGameHost['loadSubpackage']>
  const progressUpdate = vi.fn<NonNullable<Exclude<ReturnType<Load>, void>['onProgressUpdate']>>()
  const load = vi.fn<Load>(() => ({ onProgressUpdate: progressUpdate }))
  const host = Object.assign(sdk, { loadSubpackage: load })
  vi.stubGlobal('tt', host)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const onPackageProgress = vi.fn()
  const readTile = vi.fn(() => 'roof/tiles.png')
  const bundle = context.loadBundle({ tile: readTile }, { subpackage: 'roof', onPackageProgress })
  const other = context.loadSubpackage('roof')
  expect(readTile).not.toHaveBeenCalled()
  expect(load).toHaveBeenCalledTimes(1)
  expect(load.mock.contexts[0]).toBe(host)
  const [[request]] = load.mock.calls
  expect(request.name).toBe('roof')
  const progress = { progress: 100, totalBytesWritten: 21, totalBytesExpectedToWrite: 21 }
  progressUpdate.mock.calls[0][0](progress)
  await Promise.resolve()
  expect(onPackageProgress).toHaveBeenCalledWith(progress)
  expect(readTile).not.toHaveBeenCalled()
  request.success()
  request.complete()
  await expect(bundle).resolves.toEqual({ tile: 'roof/tiles.png' })
  await expect(other).resolves.toBeUndefined()
  stop()
})

it('reads bundled Douyin assets without a native subpackage API and does not simulate package execution', async () => {
  const { sdk } = fakeDouyin()
  vi.stubGlobal('tt', sdk)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  try {
    const progress = vi.fn()
    const packageProgress = vi.fn()
    const readTile = vi.fn(() => 'roof/tiles.png')
    await expect(context.loadBundle({ tile: readTile }, {
      subpackage: 'roof',
      onProgress: progress,
      onPackageProgress: packageProgress,
    })).resolves.toEqual({ tile: 'roof/tiles.png' })
    expect(progress.mock.calls).toEqual([[{ loaded: 1, total: 1 }]])
    expect(packageProgress).not.toHaveBeenCalled()
    await expect(context.loadBundle({ tile: readTile }, { subpackage: '' })).rejects.toThrow('must not be empty')
    expect(readTile).toHaveBeenCalledTimes(1)
    await expect(context.loadSubpackage('roof')).rejects.toThrow('does not provide loadSubpackage')
    const missing = new Error('roof/tiles.png is missing from the bundled assets')
    await expect(context.loadBundle({
      tile: () => Promise.reject(missing),
    }, { subpackage: 'roof', onProgress: progress })).rejects.toBe(missing)
    expect(progress).toHaveBeenCalledTimes(1)
  }
  finally {
    stop()
  }
})

it('downloads with the Douyin task, reports progress without offProgressUpdate, and aborts its task', async () => {
  const { sdk } = fakeDouyin()
  type Download = NonNullable<MiniGameHost['downloadFile']>
  type Task = Exclude<ReturnType<Download>, void>
  const onProgressUpdate = vi.fn<NonNullable<Task['onProgressUpdate']>>()
  const task = { onProgressUpdate, abort: vi.fn() }
  const downloadFile = vi.fn<Download>(() => task)
  Object.assign(sdk, { downloadFile })
  vi.stubGlobal('tt', sdk)
  vi.stubGlobal('AbortController', undefined)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const url = 'https://assets.example/roof.png'
  const controller = createGameAbortController()
  const onProgress = vi.fn()
  const header = { 'X-Asset-Variant': 'wood' }
  const request = context.downloadAsset(url, { header, timeout: 1500, onProgress, signal: controller.signal })
  await expect(context.downloadAsset(url, { filePath: 'output.png' })).rejects.toThrow('does not support filePath')
  await expect(context.downloadAsset(url, { enableQuic: true })).rejects.toThrow('enableQuic')
  expect(downloadFile.mock.calls).toEqual([[{ url, header, timeout: 1500, success: expect.any(Function), fail: expect.any(Function) }]])
  expect(downloadFile.mock.contexts[0]).toBe(sdk)
  expect(onProgressUpdate.mock.contexts[0]).toBe(task)
  const [[receive]] = onProgressUpdate.mock.calls
  const progress = { progress: 75, totalBytesWritten: 6, totalBytesExpectedToWrite: 8 }
  receive(progress)
  const reason = new Error('No longer needs roof')
  controller.abort(reason)
  controller.abort(new Error('Do not replace the first reason'))
  await expect(request).rejects.toBe(reason)
  await expect(context.downloadAsset(url, { signal: controller.signal })).rejects.toBe(reason)
  expect(downloadFile).toHaveBeenCalledTimes(1)
  receive(progress)
  downloadFile.mock.calls[0][0].success({ statusCode: 200, tempFilePath: 'ttfile://temp/roof.png' })
  stop()
  expect(onProgress).toHaveBeenCalledExactlyOnceWith(progress)
  expect(task.abort).toHaveBeenCalledTimes(1)
  expect(task.abort.mock.contexts[0]).toBe(task)
})

it('starts a Douyin game even if accessing its optional download API throws', async () => {
  const { sdk } = fakeDouyin()
  const failure = new Error('Download SDK disabled')
  Object.defineProperty(sdk, 'downloadFile', {
    get() { throw failure },
  })
  vi.stubGlobal('tt', sdk)
  clock()
  let context!: MiniGameContext
  const stop = startDouyinGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  await expect(context.downloadAsset('https://assets.example/roof.png')).rejects.toBe(failure)
  stop()
})
