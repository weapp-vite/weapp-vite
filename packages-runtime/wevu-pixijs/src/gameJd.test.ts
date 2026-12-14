import type { MiniGame, MiniGameContext, MiniGameEntry, MiniGameHost, MiniGameImage, MiniGameViewport } from './gameEntry'
import { afterEach, expect, it, vi } from 'vitest'
import { MiniGameDownloadHttpError, startJdGame } from './gameEntry'

interface WindowSize { windowWidth: number, windowHeight: number }
interface Touch { identifier: number, clientX: number, clientY: number, force?: number }
interface TouchEvent { touches: Touch[], changedTouches: Touch[], timeStamp: number }

function listeners<Event>() {
  const callbacks = new Set<(event: Event) => void>()
  return {
    on(callback: (event: Event) => void) { callbacks.add(callback) },
    off(callback?: (event: Event) => void) {
      if (callback) {
        callbacks.delete(callback)
      }
      else {
        callbacks.clear()
      }
    },
    emit(event: Event) { callbacks.forEach(callback => callback(event)) },
    count: () => callbacks.size,
  }
}

function fakeJd(initialWindow = { windowWidth: 375, windowHeight: 650, pixelRatio: 3 }) {
  const show = listeners<MiniGameEntry>()
  const hide = listeners<void>()
  const resize = listeners<WindowSize>()
  const start = listeners<TouchEvent>()
  const move = listeners<TouchEvent>()
  const end = listeners<TouchEvent>()
  const cancel = listeners<TouchEvent>()
  const screen = { width: 0, height: 0, getContext: () => null }
  let windowInfo = Object.freeze(initialWindow)
  let created = false
  const receiver = {}
  function native<Args extends unknown[], Result>(call: (...args: Args) => Result) {
    return function (this: unknown, ...args: Args): Result {
      expect(this).toBe(receiver)
      return call(...args)
    }
  }
  const sdk = Object.assign(receiver, {
    createCanvas: vi.fn(native(() => {
      if (!created) {
        created = true
        return screen
      }
      return { width: 0, height: 0, getContext: () => null }
    })),
    getWindowInfo: native(() => windowInfo),
    onShow: native(show.on),
    offShow: native(show.off),
    onHide: native(hide.on),
    offHide: native(hide.off),
    onWindowResize: vi.fn(native(resize.on)),
    offWindowResize: vi.fn(native(resize.off)),
    onTouchStart: native(start.on),
    offTouchStart: native(start.off),
    onTouchMove: native(move.on),
    offTouchMove: native(move.off),
    onTouchEnd: native(end.on),
    offTouchEnd: native(end.off),
    onTouchCancel: native(cancel.on),
    offTouchCancel: native(cancel.off),
  })

  let nextFrame = 0
  const frames = new Map<number, FrameRequestCallback>()
  const cancelFrame = vi.fn((id: number) => {
    frames.delete(id)
  })
  vi.stubGlobal('jd', sdk)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextFrame++
    frames.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', cancelFrame)
  function draw(time: number) {
    expect(frames.size).toBe(1)
    const [id, callback] = frames.entries().next().value!
    frames.delete(id)
    callback(time)
  }
  return {
    sdk,
    native,
    screen,
    show,
    hide,
    resize,
    start,
    move,
    end,
    cancel,
    touchAndLifecycle: [start, move, end, cancel, show, hide],
    setWindow: (next: typeof initialWindow) => { windowInfo = Object.freeze(next) },
    frames,
    cancelFrame,
    draw,
  }
}

function startWithContext(frame: MiniGame['frame'] = () => {}) {
  let context!: MiniGameContext
  const stop = startJdGame((_, assets) => {
    context = assets
    return { resize() {}, frame }
  })
  return { context, stop }
}

function fakeJdDownload() {
  const { sdk, native } = fakeJd()
  type Download = NonNullable<MiniGameHost['downloadFile']>
  type Task = Exclude<ReturnType<Download>, void>
  const task = {
    abort: vi.fn(),
    onProgressUpdate: vi.fn<NonNullable<Task['onProgressUpdate']>>(),
    offProgressUpdate: vi.fn<NonNullable<Task['offProgressUpdate']>>(),
  }
  const downloadFile = vi.fn(native((_request: Parameters<Download>[0]) => task))
  Object.assign(sdk, { downloadFile })
  return { downloadFile, task }
}

function fakeJdSubpackage() {
  const { sdk, native } = fakeJd()
  type Load = NonNullable<MiniGameHost['loadSubpackage']>
  const task = { onProgressUpdate: vi.fn<(listener: (progress: Record<string, unknown>) => void) => void>() }
  const loadSubpackage = vi.fn(native((_request: Parameters<Load>[0]) => task))
  Object.assign(sdk, { loadSubpackage })
  return { loadSubpackage, task }
}

afterEach(() => vi.unstubAllGlobals())

it('reserves the first native canvas for the screen and redraws from current JD window metrics', () => {
  const { sdk, native, screen, resize, setWindow, draw, frames } = fakeJd()
  const legacyInfo = vi.fn(native(() => ({ windowWidth: 100, windowHeight: 200, pixelRatio: 1 })))
  Object.assign(sdk, { getSystemInfoSync: legacyInfo })
  const otherListener = vi.fn()
  sdk.onWindowResize(otherListener)
  const frame = vi.fn()
  const renderSize = vi.fn(({ width, height, pixelRatio }: MiniGameViewport) => {
    screen.width = width * pixelRatio
    screen.height = height * pixelRatio
  })
  const stop = startJdGame((canvas, assets) => {
    expect(canvas).toBe(screen)
    const layer = assets.createOffscreenCanvas({ width: 9, height: 7 })
    expect(layer).not.toBe(screen)
    expect(layer).toMatchObject({ width: 9, height: 7 })
    return { frameMode: 'on-demand', frame, resize: renderSize }
  })
  draw(10)
  expect(screen).toMatchObject({ width: 750, height: 1300 })
  expect(sdk.createCanvas).toHaveBeenCalledTimes(2)

  const event = Object.freeze({ windowWidth: 300, windowHeight: 540 })
  setWindow({ windowWidth: 320, windowHeight: 560, pixelRatio: 1.5 })
  resize.emit(event)
  draw(20)
  expect(screen).toMatchObject({ width: 480, height: 840 })
  resize.emit(event)
  expect(frames.size).toBe(0)
  expect(renderSize).toHaveBeenCalledTimes(2)
  expect(frame).toHaveBeenCalledTimes(2)
  expect(legacyInfo).not.toHaveBeenCalled()

  stop()
  resize.emit(event)
  expect(resize.count()).toBe(1)
  expect(otherListener).toHaveBeenCalledTimes(3)
})

it('keeps native layers available with a caller-owned screen and legacy window and launch APIs', () => {
  const { sdk, native, screen } = fakeJd()
  const launch = { scene: 1001, query: { floor: '2' }, shareTicket: 'ticket', chatType: 2 }
  const renderSize = vi.fn()
  const enter = vi.fn()
  Object.assign(sdk, {
    getWindowInfo: undefined,
    getSystemInfoSync: native(() => ({ windowWidth: 360, windowHeight: 600, pixelRatio: 1.5 })),
    getLaunchOptionsSync: native(() => launch),
  })
  const suppliedScreen = sdk.createCanvas()
  const stop = startJdGame((canvas, assets) => {
    expect(canvas).toBe(screen)
    const layer = assets.createOffscreenCanvas({ width: 12, height: 8 })
    expect(layer).not.toBe(canvas)
    expect(layer).toMatchObject({ width: 12, height: 8 })
    return { frame() {}, resize: renderSize, enter }
  }, { canvas: suppliedScreen })
  expect(sdk.createCanvas).toHaveBeenCalledTimes(2)
  expect(renderSize).toHaveBeenCalledWith(expect.objectContaining({ width: 360, height: 600, pixelRatio: 1.5 }))
  expect(enter).toHaveBeenCalledWith(launch, 'start')
  stop()
})

it.each(['onWindowResize', 'offWindowResize'] as const)('does not start watching when JD lacks %s', (missing) => {
  const { sdk, resize } = fakeJd()
  const { onWindowResize, offWindowResize } = sdk
  Object.assign(sdk, { [missing]: undefined })
  const stop = startJdGame(() => ({ resize() {}, frame() {} }))
  stop()
  expect(resize.count()).toBe(0)
  expect(onWindowResize).not.toHaveBeenCalled()
  expect(offWindowResize).not.toHaveBeenCalled()
})

it('delivers JD entry and touch payloads while foregrounded and retires the native frame and listeners', () => {
  const { sdk, native, show, hide, start, move, end, cancel, touchAndLifecycle, frames, cancelFrame, draw } = fakeJd({ windowWidth: 360, windowHeight: 296, pixelRatio: 3 })
  const entry = { scene: 1007, query: { floor: '京东' }, shareTicket: 'invite', chatType: 2, referrerInfo: { appId: 'sender', extraData: { level: 7 } } }
  const getLaunchOptionsSync = vi.fn(native(() => ({ scene: 1001 })))
  Object.assign(sdk, { getEnterOptionsSync: native(() => entry), getLaunchOptionsSync })
  const enter = vi.fn()
  const input = vi.fn<NonNullable<MiniGame['input']>>()
  const touchInput = vi.fn<NonNullable<MiniGame['touchInput']>>()
  const frame = vi.fn()
  const otherListener = vi.fn()
  sdk.onTouchStart(otherListener)
  const stop = startJdGame(() => ({ resize() {}, frame, multiTouch: true, enter, input, touchInput }))
  draw(10)
  expect(getLaunchOptionsSync).not.toHaveBeenCalled()

  const a = { identifier: 19, clientX: 12, clientY: 20, force: 0.25, pageX: 80 }
  const b = { identifier: 3, clientX: 32, clientY: 14, force: 0.5 }
  const moved = { ...a, clientX: 14, clientY: 23, force: 0 }
  const ended = { ...b, clientX: 34 }
  start.emit({ touches: [a], changedTouches: [a], timeStamp: 11 })
  start.emit({ touches: [a, b], changedTouches: [b], timeStamp: 12 })
  move.emit({ touches: [moved, b], changedTouches: [moved], timeStamp: 13 })
  end.emit({ touches: [moved], changedTouches: [ended], timeStamp: 14 })
  expect(touchInput).toHaveBeenLastCalledWith({
    kind: 'end',
    touches: [{ pointerId: 19, x: 28, y: 46 }],
    changedTouches: [{ pointerId: 3, x: 68, y: 28 }],
    timeStamp: 14,
  })

  const [retiredId, retiredFrame] = frames.entries().next().value!
  hide.emit()
  expect(cancelFrame).toHaveBeenCalledWith(retiredId)
  expect(frames.size).toBe(0)
  start.emit({ touches: [b], changedTouches: [b], timeStamp: 15 })
  const resume = { path: 'game.js', query: { floor: '4' }, referrerInfo: { appId: 'resume', extraData: { retry: false } } }
  show.emit(resume)
  retiredFrame(30)
  expect(frame.mock.calls).toEqual([[0]])
  draw(40)
  expect(frame.mock.calls).toEqual([[0], [0]])
  expect(enter.mock.calls).toEqual([[entry, 'start'], [resume, 'resume']])
  start.emit({ touches: [b], changedTouches: [b], timeStamp: 41 })
  cancel.emit({ touches: [], changedTouches: [], timeStamp: 42 })
  const [activeId] = frames.entries().next().value!
  stop()
  stop()
  expect(cancelFrame.mock.calls).toEqual([[retiredId], [activeId]])
  expect(frames.size).toBe(0)
  start.emit({ touches: [a], changedTouches: [a], timeStamp: 50 })
  expect(input.mock.calls.map(([phase, x, y, id, touch]) => [phase, x, y, id, touch?.timeStamp, touch?.force])).toEqual([
    ['start', 24, 40, 19, 11, 0.25],
    ['start', 64, 28, 3, 12, 0.5],
    ['move', 28, 46, 19, 13, 0],
    ['end', 68, 28, 3, 14, 0.5],
    ['cancel', 28, 46, 19, undefined, undefined],
    ['start', 64, 28, 3, 41, 0.5],
    ['cancel', 64, 28, 3, 42, undefined],
  ])
  expect(otherListener).toHaveBeenCalledTimes(5)
  expect(touchAndLifecycle.map(event => event.count())).toEqual([1, 0, 0, 0, 0, 0])
})

it('uses JD binary reads for whole files, native ranges and strict UTF-8 JSON without TextDecoder', async () => {
  const { sdk, native } = fakeJd()
  vi.stubGlobal('TextDecoder', undefined)
  const binary = Uint8Array.of(9, 4, 6, 3).buffer
  const range = Uint8Array.of(4, 6).buffer
  const text = new TextEncoder().encode('\uFEFF{"label":"京东 🎮 50% / %E4"}').buffer
  const malformed = Uint8Array.of(0x22, 0xC3, 0x28, 0x22).buffer
  const contents: Record<string, ArrayBuffer> = { 'map.bin': binary, 'chapter.json': text, 'bad.json': malformed }
  const files = {
    readFile: vi.fn(function (this: unknown, request: { filePath: string, position?: number, length?: number, success: (response: { data: ArrayBuffer }) => void }) {
      expect(this).toBe(files)
      expect(request).not.toHaveProperty('encoding')
      const data = request.filePath === 'map.bin' && request.position === 1 && request.length === 2 ? range : contents[request.filePath]
      request.success({ data })
    }),
  }
  Object.assign(sdk, { getFileSystemManager: native(() => files) })
  const { context, stop } = startWithContext()
  await expect(context.loadBytes('map.bin')).resolves.toBe(binary)
  const whole = files.readFile.mock.calls[0][0]
  expect(whole).not.toHaveProperty('position')
  expect(whole).not.toHaveProperty('length')
  await expect(context.loadBytes('map.bin', { position: 1, length: 2 })).resolves.toBe(range)
  await expect(context.loadJson('chapter.json')).resolves.toEqual({ label: '京东 🎮 50% / %E4' })
  await expect(context.loadJson('bad.json')).rejects.toThrow()
  stop()
})

it('passes JD download headers and destinations and uses the local paths from native success', async () => {
  const { downloadFile } = fakeJdDownload()
  const { context, stop } = startWithContext()
  const url = 'https://assets.example/roof.png'
  const header = { 'X-Asset-Variant': 'roof' }
  const tempFilePath = 'jdfile://tmp/roof.png'
  const filePath = 'jdfile://usr/roof.png'
  const temporary = context.downloadAsset(url, { header })
  const persistent = context.downloadAsset(url, { filePath })
  const [[temp], [saved]] = downloadFile.mock.calls
  expect(temp).toMatchObject({ url, header })
  expect(temp.filePath).toBeUndefined()
  expect(saved).toMatchObject({ url, filePath })
  temp.success({ statusCode: 200, tempFilePath })
  saved.success({ statusCode: 200, filePath })
  await expect(temporary).resolves.toBe(tempFilePath)
  await expect(persistent).resolves.toBe(filePath)
  stop()
})

it('rejects JD transport options before calling the SDK and reports HTTP errors from native success', async () => {
  const { downloadFile } = fakeJdDownload()
  const { context, stop } = startWithContext()
  const url = 'https://assets.example/roof.png'
  await expect(context.downloadAsset(url, { timeout: 500 })).rejects.toThrow(/timeout/)
  await expect(context.downloadAsset(url, { enableHttp2: false })).rejects.toThrow(/enableHttp2/)
  await expect(context.downloadAsset(url, { enableQuic: false })).rejects.toThrow(/enableQuic/)
  expect(downloadFile).not.toHaveBeenCalled()

  const download = context.downloadAsset(url)
  const [[request]] = downloadFile.mock.calls
  request.success({ statusCode: 404, tempFilePath: 'jdfile://tmp/error.html' })
  await expect(download).rejects.toBeInstanceOf(MiniGameDownloadHttpError)
  await expect(download).rejects.toMatchObject({ statusCode: 404 })
  stop()
})

it.each(['signal', 'stop'] as const)('aborts a JD download once on %s and ignores late native callbacks', async (cancelBy) => {
  const { downloadFile, task } = fakeJdDownload()
  const { context, stop } = startWithContext()
  const controller = new AbortController()
  const onProgress = vi.fn()
  const download = context.downloadAsset('https://assets.example/roof.png', { signal: controller.signal, onProgress })
  const [[request]] = downloadFile.mock.calls
  const [[receive]] = task.onProgressUpdate.mock.calls
  const progress = { progress: 50, totalBytesWritten: 4, totalBytesExpectedToWrite: 8 }
  receive(progress)

  const reason = new Error('The roof is no longer needed')
  const rejected = cancelBy === 'signal'
    ? expect(download).rejects.toBe(reason)
    : expect(download).rejects.toThrow(/stopped.*asset download/)
  if (cancelBy === 'signal') {
    controller.abort(reason)
  }
  else {
    stop()
  }
  receive({ ...progress, progress: 100, totalBytesWritten: 8 })
  request.success({ statusCode: 200, tempFilePath: 'jdfile://tmp/roof.png' })
  request.fail({ errMsg: 'downloadFile:fail late callback' })
  controller.abort(reason)
  stop()

  await rejected
  expect(onProgress).toHaveBeenCalledExactlyOnceWith(progress)
  expect(task.onProgressUpdate.mock.contexts[0]).toBe(task)
  expect(task.offProgressUpdate).toHaveBeenCalledTimes(1)
  expect(task.offProgressUpdate.mock.calls[0][0]).toBe(receive)
  expect(task.offProgressUpdate.mock.contexts[0]).toBe(task)
  expect(task.abort).toHaveBeenCalledTimes(1)
  expect(task.abort.mock.contexts[0]).toBe(task)
})

it('shares a JD subpackage load, normalizes valid progress, and waits for native success before loading assets', async () => {
  const { loadSubpackage, task } = fakeJdSubpackage()
  const { context, stop } = startWithContext()
  const onPackageProgress = vi.fn()
  const onProgress = vi.fn()
  const readTile = vi.fn(() => 'roof/tile.png')
  const bundle = context.loadBundle({ tile: readTile }, { subpackage: 'roof', onPackageProgress })
  const shared = context.loadSubpackage('roof', { onProgress })
  expect(loadSubpackage).toHaveBeenCalledExactlyOnceWith({
    name: 'roof',
    success: expect.any(Function),
    fail: expect.any(Function),
    complete: expect.any(Function),
  })
  const [[request]] = loadSubpackage.mock.calls
  const [[receive]] = task.onProgressUpdate.mock.calls
  expect(task.onProgressUpdate.mock.contexts[0]).toBe(task)
  receive({ progress: 25, totalBytesWritten: 2, totalBytesExpectedToWrite: 8 })
  receive({ progress: '75', totalBytesWritten: '6', totalBytesExpectedToWrite: '8' })
  receive({ progress: '80' })
  receive({ progress: '85', totalBytesWritten: '', totalBytesExpectedToWrite: '8' })
  receive({ progress: 'not reported', totalBytesWritten: '7', totalBytesExpectedToWrite: '8' })
  receive({ progress: '100', totalBytesWritten: '8', totalBytesExpectedToWrite: '8' })
  const expectedProgress = [
    [{ progress: 25, totalBytesWritten: 2, totalBytesExpectedToWrite: 8 }],
    [{ progress: 75, totalBytesWritten: 6, totalBytesExpectedToWrite: 8 }],
    [{ progress: 100, totalBytesWritten: 8, totalBytesExpectedToWrite: 8 }],
  ]
  expect(onPackageProgress.mock.calls).toEqual(expectedProgress)
  expect(onProgress.mock.calls).toEqual(expectedProgress)
  await Promise.resolve()
  expect(readTile).not.toHaveBeenCalled()

  request.success()
  await expect(bundle).resolves.toEqual({ tile: 'roof/tile.png' })
  await expect(shared).resolves.toBeUndefined()
  request.complete()
  stop()
})

it('preserves the native JD subpackage failure, retries, and ignores callbacks after stop', async () => {
  const { loadSubpackage, task } = fakeJdSubpackage()
  const { context, stop } = startWithContext()
  const first = context.loadSubpackage('roof')
  const failure = { errMsg: 'loadSubpackage:fail offline' }
  const [[failed]] = loadSubpackage.mock.calls
  failed.fail(failure)
  failed.complete()
  await expect(first).rejects.toBe(failure)

  const onProgress = vi.fn()
  const retry = context.loadSubpackage('roof', { onProgress })
  expect(loadSubpackage).toHaveBeenCalledTimes(2)
  const [request] = loadSubpackage.mock.calls[1]
  const [receive] = task.onProgressUpdate.mock.lastCall!
  const progress = { progress: 50, totalBytesWritten: 4, totalBytesExpectedToWrite: 8 }
  receive(progress)
  const stopped = expect(retry).rejects.toThrow(/stopped.*subpackage: roof/)
  stop()
  request.success()
  request.fail(failure)
  request.complete()
  receive({ ...progress, progress: 100, totalBytesWritten: 8 })
  await stopped
  expect(onProgress).toHaveBeenCalledExactlyOnceWith(progress)
})

it('shares a JD native image between callers and releases native callbacks on load or stop', async () => {
  const { sdk, native } = fakeJd()
  const icon: MiniGameImage = { width: 16, height: 8, src: '' }
  const pendingImage: MiniGameImage = { width: 0, height: 0, src: '' }
  const createImage = vi.fn(native(() => pendingImage)).mockImplementationOnce(native(() => icon))
  Object.assign(sdk, { createImage })
  const { context, stop } = startWithContext()
  const loaded = context.loadImage('assets/icon.png')
  const shared = context.loadImage('assets/icon.png')
  expect(createImage).toHaveBeenCalledTimes(1)
  expect(icon.src).toBe('assets/icon.png')
  icon.onload!()
  await expect(loaded).resolves.toBe(icon)
  await expect(shared).resolves.toBe(icon)
  expect(icon.onload).toBeNull()
  expect(icon.onerror).toBeNull()

  const rejected = expect(context.loadImage('assets/pending.png')).rejects.toThrow(/stopped.*pending\.png/)
  const lateLoad = pendingImage.onload!
  stop()
  expect(pendingImage.onload).toBeNull()
  expect(pendingImage.onerror).toBeNull()
  lateLoad()
  await rejected
})

it('decodes old JD values unchanged and keeps new storage separate until removal', () => {
  const { sdk, native } = fakeJd()
  const settingsValue = { sound: false }
  const records = new Map<string, unknown>([
    ['progress', 'value'],
    ['settings', settingsValue],
    ['legacy-json', '{"floor":2}'],
    ['legacy-marker', 'wevu:save:v1:42'],
  ])
  Object.assign(sdk, {
    getStorageSync: native((key: string) => records.get(key)),
    getStorageInfoSync: native(() => ({ keys: [...records.keys()] })),
    setStorageSync: native((key: string, json: string) => {
      expect(typeof json).toBe('string')
      records.set(key, json)
    }),
    removeStorageSync: native((key: string) => { records.delete(key) }),
  })
  const { context, stop } = startWithContext()
  const progress = context.createSave('progress', { decode: value => value })
  const settings = context.createSave('settings', { decode: value => value })
  expect(progress.read()).toBe('value')
  expect(context.createSave('legacy-json', { decode: value => value }).read()).toBe('{"floor":2}')
  expect(context.createSave('legacy-marker', { decode: value => value }).read()).toBe('wevu:save:v1:42')
  expect(progress.write({ floor: 4, data: '京东' })).toBe(true)
  expect(records.get('progress')).toBe('value')
  expect(progress.read()).toEqual({ floor: 4, data: '京东' })
  const onError = vi.fn()
  expect(context.createSave('wevu:save:v1:progress', { decode: value => value, onError }).read()).toBeUndefined()
  expect(onError).toHaveBeenCalledWith(expect.any(TypeError), 'read')
  expect(progress.remove()).toBe(true)
  expect(progress.read()).toBeUndefined()
  expect(records.has('progress')).toBe(false)
  expect(settings.read()).toBe(settingsValue)
  stop()
})

it.each([
  { slot: '{"other":42}', canList: true },
  { slot: 'unrelated text', canList: true },
  { slot: '', canList: true },
  { slot: '["wevu:pixijs:save:v1","other",42]', canList: true },
  { slot: undefined, canList: false },
])('protects a native key without a matching owned JD record: %j', ({ slot, canList }) => {
  const { sdk, native } = fakeJd()
  const target = 'wevu:save:v1:progress'
  const records = new Map<string, unknown>([['progress', 'old level'], [target, slot]])
  Object.assign(sdk, {
    getStorageSync: native((key: string) => records.get(key)),
    getStorageInfoSync: canList ? native(() => ({ keys: [...records.keys()] })) : undefined,
    setStorageSync: native((key: string, value: string) => records.set(key, value)),
    removeStorageSync: native((key: string) => records.delete(key)),
  })
  const { context, stop } = startWithContext()
  const onError = vi.fn()
  const save = context.createSave('progress', { decode: value => value, onError })
  expect(save.read()).toBe('old level')
  expect(save.write('new level')).toBe(false)
  expect(onError).toHaveBeenCalledWith(expect.any(Error), 'write')
  expect(save.remove()).toBe(true)
  expect(save.read()).toBeUndefined()
  expect([...records]).toEqual([[target, slot]])
  stop()
})

it('does not overwrite a native key that becomes occupied during save serialization', () => {
  const { sdk, native } = fakeJd()
  const slot = 'wevu:save:v1:progress'
  const records = new Map([['progress', 'old level']])
  Object.assign(sdk, {
    getStorageSync: native((key: string) => records.get(key)),
    getStorageInfoSync: native(() => ({ keys: [...records.keys()] })),
    setStorageSync: native((key: string, value: string) => records.set(key, value)),
    removeStorageSync: native((key: string) => records.delete(key)),
  })
  const { context, stop } = startWithContext()
  const onError = vi.fn()
  const save = context.createSave('progress', { decode: value => value, onError })
  expect(save.write({
    toJSON() {
      records.set(slot, 'another save')
      return { level: 2 }
    },
  })).toBe(false)
  expect(onError).toHaveBeenCalledWith(expect.any(Error), 'write')
  expect(save.read()).toBe('old level')
  expect(records.get(slot)).toBe('another save')
  stop()
})

it('stops each JD audio voice on hide and does not replay them on resume', () => {
  const { sdk, native, hide, show } = fakeJd()
  const output: (string | number)[][] = []
  let nextVoice = 0
  Object.assign(sdk, {
    createInnerAudioContext: native(() => {
      const id = ++nextVoice
      return {
        src: '',
        volume: 1,
        loop: false,
        play() { output.push(['play', id, this.src, this.volume]) },
        stop() {},
        destroy() { output.push(['destroy', id]) },
        onEnded() {},
        onError() {},
      }
    }),
  })
  const { context, stop } = startWithContext()
  context.playSound('assets/hit.mp3', { volume: 0.5 })
  context.playSound('assets/hit.mp3', { volume: 0.25 })
  hide.emit()
  expect(output).toEqual([
    ['play', 1, 'assets/hit.mp3', 0.5],
    ['play', 2, 'assets/hit.mp3', 0.25],
    ['destroy', 1],
    ['destroy', 2],
  ])
  show.emit({ path: 'game.js' })
  stop()
  expect(output).toHaveLength(4)
})

it('keeps gameplay running on a JD host without optional asset and storage APIs', async () => {
  const { draw } = fakeJd()
  const frame = vi.fn()
  const { context, stop } = startWithContext(frame)
  const onError = vi.fn()
  expect(context.createSave('progress', { decode: value => value, onError }).write({ floor: 2 })).toBe(false)
  await expect(context.loadBytes('map.bin')).rejects.toThrow(/getFileSystemManager/)
  await expect(context.downloadAsset('https://assets.example/roof.png')).rejects.toThrow(/host does not provide downloadFile/)
  await expect(context.loadSubpackage('roof')).rejects.toThrow(/host does not provide loadSubpackage/)
  draw(10)
  expect(frame).toHaveBeenCalledWith(0)
  stop()
})

it('diagnoses an absent JD runtime without reading globals for other hosts', () => {
  vi.stubGlobal('jd', undefined)
  const foreignHost = vi.fn()
  for (const global of ['wx', 'my', 'swan', 'tt']) {
    vi.stubGlobal(global, undefined)
    Object.defineProperty(globalThis, global, { configurable: true, get: foreignHost })
  }
  expect(() => startJdGame(() => ({ resize() {}, frame() {} }))).toThrow(/startJdGame.*JD Mini Game runtime/)
  expect(foreignHost).not.toHaveBeenCalled()
})
