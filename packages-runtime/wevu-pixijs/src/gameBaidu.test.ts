import type { MiniGameContext, MiniGameEntry, MiniGameHost, MiniGameViewport } from './game'
import type { GameTouch } from './gameInput'
import type { WholeGameFileSystem } from './gameWholeFileAssets'
import { afterEach, expect, it, vi } from 'vitest'
import { startBaiduGame } from './gameBaidu'

type TouchEvent = Pick<GameTouch, 'touches' | 'changedTouches'> & { timestamp: number }

function callbacks<T>() {
  const listeners = new Set<(event: T) => void>()
  return {
    add: (listener: (event: T) => void) => listeners.add(listener),
    remove: (listener: (event: T) => void) => listeners.delete(listener),
    emit: (event: T) => listeners.forEach(listener => listener(event)),
    count: () => listeners.size,
  }
}

function fakeBaidu() {
  const start = callbacks<TouchEvent>()
  const move = callbacks<TouchEvent>()
  const end = callbacks<TouchEvent>()
  const cancel = callbacks<TouchEvent>()
  const show = callbacks<{ scene: number, shareTicket: string, referrerInfo: { appKey: string, extraData: unknown } }>()
  const hide = callbacks<void>()
  const screen = { width: 0, height: 0, getContext: () => null }
  const sdk = {
    createCanvas: () => ({ ...screen }),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 740, pixelRatio: 3 }),
    getLaunchOptionsSync: () => ({ scene: 1001, query: { level: 'start' }, referrerInfo: { appId: 'cold-source' } }),
    loadFont: (path: string) => path === 'assets/title.ttf' ? 'Title' : undefined,
    onShow: show.add,
    offShow: show.remove,
    onHide: hide.add,
    offHide: hide.remove,
    onTouchStart: start.add,
    offTouchStart: start.remove,
    onTouchMove: move.add,
    offTouchMove: move.remove,
    onTouchEnd: end.add,
    offTouchEnd: end.remove,
    onTouchCancel: cancel.add,
    offTouchCancel: cancel.remove,
  }
  vi.stubGlobal('swan', sdk)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  return { sdk, start, end, show, hide, screen, registrations: [start, move, end, cancel, show, hide] }
}

afterEach(() => vi.unstubAllGlobals())

it('uses native changed touches and timestamps, and leaves another listener installed when stopped', () => {
  const { start, end, show, hide, registrations } = fakeBaidu()
  const otherListener = vi.fn()
  start.add(otherListener)
  const received: [string, number, number, number, number | undefined][] = []
  const entries: (MiniGameEntry | undefined)[] = []
  const sizes: MiniGameViewport[] = []
  const stop = startBaiduGame(() => ({
    multiTouch: true,
    frame() {},
    resize: size => sizes.push(size),
    enter: entry => entries.push(entry),
    input: (kind, x, y, id, detail) => received.push([kind, x, y, id, detail?.timeStamp]),
  }))
  const a = { identifier: 1, clientX: 20, clientY: 40 }
  const b = { identifier: 2, clientX: 30, clientY: 42 }
  const startA = { touches: [a], changedTouches: [a], timestamp: 10 }
  start.emit(startA)
  start.emit({ touches: [a, b], changedTouches: [b], timestamp: 11 })
  end.emit({ touches: [a], changedTouches: [{ ...b, clientX: 34 }], timestamp: 12 })
  hide.emit()
  start.emit(startA)
  show.emit({ scene: 1099, shareTicket: 'ticket', referrerInfo: { appKey: 'warm-source', extraData: { level: 2 } } })
  stop()
  stop()
  start.emit(startA)

  expect(received).toEqual([
    ['start', 20, 40, 1, 10],
    ['start', 30, 42, 2, 11],
    ['end', 34, 42, 2, 12],
    ['cancel', 20, 40, 1, undefined],
  ])
  expect(sizes).toEqual([{ width: 375, height: 740, pixelRatio: 2, topInset: 44, bottomInset: 12 }])
  expect(entries).toStrictEqual([
    { scene: 1001, query: { level: 'start' }, referrerInfo: { appId: 'cold-source' } },
    { scene: 1099, shareTicket: 'ticket', referrerInfo: { extraData: { level: 2 } } },
  ])
  expect(otherListener).toHaveBeenCalledTimes(4)
  expect(registrations.map(event => event.count())).toEqual([1, 0, 0, 0, 0, 0])
})

it('reuses the supplied screen and reads root paths, whole buffers and byte ranges', async () => {
  const { sdk, screen } = fakeBaidu()
  const bytes = Uint8Array.of(3, 8, 12).buffer
  const readFile: WholeGameFileSystem['readFile'] = (options) => {
    expect(options).not.toHaveProperty('position')
    expect(options).not.toHaveProperty('length')
    if (options.filePath === 'assets/chapter.json' && options.encoding === 'utf8') {
      options.success({ data: '{"floors":4}' })
    }
    else if (options.filePath === 'assets/map.bin' && !Object.hasOwn(options, 'encoding')) {
      options.success({ data: bytes })
    }
    else {
      options.fail({ errMsg: 'fail no such file or directory' })
    }
  }
  const buildLayer = vi.fn(sdk.createCanvas)
  vi.stubGlobal('swan', { ...sdk, createCanvas: buildLayer, getFileSystemManager: () => ({ readFile }) })
  let context!: MiniGameContext
  const stop = startBaiduGame((canvas, assets) => {
    expect(canvas).toBe(screen)
    context = assets
    return { resize() {}, frame() {} }
  }, { canvas: screen })
  const layer = context.createOffscreenCanvas({ width: 18, height: 24 })
  expect(layer).not.toBe(screen)
  expect(layer).toMatchObject({ width: 18, height: 24 })
  expect(buildLayer).toHaveBeenCalledTimes(1)
  await expect(context.loadFont('assets/title.ttf')).resolves.toBe('Title')
  await expect(context.loadFont('assets/missing.ttf')).resolves.toBeNull()
  await expect(context.loadJson('./assets/chapter.json')).resolves.toEqual({ floors: 4 })
  await expect(context.loadBytes('assets/map.bin')).resolves.toBe(bytes)
  expect(new Uint8Array(await context.loadBytes('assets/map.bin', { position: 1 }))).toEqual(Uint8Array.of(8, 12))
  await expect(context.loadJson('assets/missing.json')).rejects.toThrow(/Baidu.+assets\/missing\.json.+no such file or directory/)
  stop()
})

it.each(['raw', 'wrapped'])('decodes old Baidu values unchanged and stores new saves separately (%s)', (shape) => {
  const { sdk } = fakeBaidu()
  const records = new Map<string, unknown>([['legacy', 'continue'], ['legacy-json', '42'], ['legacy-marker', 'wevu:save:v1:42'], ['progress', 'old floor']])
  vi.stubGlobal('swan', {
    ...sdk,
    getStorageSync(key: string) {
      const entry = records.get(key) ?? ''
      return shape === 'wrapped' ? { data: entry } : entry
    },
    getStorageInfoSync: () => ({ keys: [...records.keys()] }),
    setStorageSync: (key: string, json: string) => records.set(key, json),
    removeStorageSync: (key: string) => records.delete(key),
  })
  const stored = { version: 1, data: 'level 2' }
  let context!: MiniGameContext
  const start = () => startBaiduGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const decode = (value: unknown) => value === '' ? undefined : value
  const stop = start()
  expect(context.createSave('legacy', { decode }).read()).toBe('continue')
  expect(context.createSave('legacy-json', { decode }).read()).toBe('42')
  expect(context.createSave('legacy-marker', { decode }).read()).toBe('wevu:save:v1:42')
  if (shape === 'wrapped') {
    const object = { data: '旧玩法记录' }
    records.set('legacy-object', object)
    expect(context.createSave('legacy-object', { decode }).read()).toBe(object)
  }
  expect(context.createSave('progress', { decode }).write(stored)).toBe(true)
  expect(records.get('progress')).toBe('old floor')
  stop()
  const stopAgain = start()
  const save = context.createSave('progress', { decode })
  expect(save.read()).toEqual(stored)
  expect(save.remove()).toBe(true)
  expect(save.read()).toBeUndefined()
  records.set('progress', '旧进度')
  records.set('wevu:save:v1:progress', '{"unrelated":12}')
  const onError = vi.fn()
  const colliding = context.createSave('progress', { decode, onError })
  expect(colliding.read()).toBe('旧进度')
  expect(colliding.write(stored)).toBe(false)
  expect(onError).toHaveBeenCalledWith(expect.any(Error), 'write')
  expect(colliding.remove()).toBe(true)
  expect(records.get('wevu:save:v1:progress')).toBe('{"unrelated":12}')
  stopAgain()
})

it('releases overlapping Baidu sounds on hide without replaying them on show', () => {
  const { sdk, hide, show } = fakeBaidu()
  const output: (string | number)[][] = []
  const emitError: ((reason: unknown) => void)[] = []
  let nextId = 0
  const host = {
    ...sdk,
    createInnerAudioContext() {
      expect(this).toBe(host)
      const id = ++nextId
      return {
        src: '',
        loop: false,
        volume: 1,
        play() { output.push(['play', id, this.src, this.volume]) },
        stop() {},
        destroy() { output.push(['destroy', id]) },
        onEnded() {},
        onError(callback: (reason: unknown) => void) { emitError.push(callback) },
      }
    },
  }
  vi.stubGlobal('swan', host)
  let context!: MiniGameContext
  const stop = startBaiduGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const onError = vi.fn()
  const stopFirst = context.playSound('assets/hit.mp3', { volume: 0.5, onError })
  context.playSound('assets/hit.mp3', { volume: 0.25, onError })
  stopFirst?.()
  expect(output).toEqual([
    ['play', 1, 'assets/hit.mp3', 0.5],
    ['play', 2, 'assets/hit.mp3', 0.25],
    ['destroy', 1],
  ])
  emitError[0](new Error('late notification from cancelled voice'))
  expect(onError).not.toHaveBeenCalled()
  hide.emit()
  expect(output.slice(3)).toEqual([['destroy', 2]])
  expect(context.playSound('assets/hit.mp3')).toBeUndefined()
  show.emit({ scene: 1001, shareTicket: '', referrerInfo: { appKey: '', extraData: {} } })
  stopFirst?.()
  stop()
  expect(output).toHaveLength(4)
})

it('preserves a Baidu subpackage failure and ignores stale progress after stopping a retry', async () => {
  const { sdk } = fakeBaidu()
  type Load = NonNullable<MiniGameHost['loadSubpackage']>
  const subscribe = vi.fn<NonNullable<Exclude<ReturnType<Load>, void>['onProgressUpdate']>>()
  const load = vi.fn<Load>(() => ({ onProgressUpdate: subscribe }))
  const host = { ...sdk, loadSubpackage: load }
  vi.stubGlobal('swan', host)
  let context!: MiniGameContext
  const stop = startBaiduGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const onProgress = vi.fn()
  const first = context.loadSubpackage('level2', { onProgress })
  const failure = { errMsg: 'loadSubpackage:fail offline' }
  load.mock.calls[0][0].fail(failure)
  load.mock.calls[0][0].complete(failure)
  await expect(first).rejects.toBe(failure)

  const retry = context.loadSubpackage('level2', { onProgress })
  expect(load.mock.contexts.every(receiver => receiver === host)).toBe(true)
  const progress = { progress: 40, totalBytesWritten: 4, totalBytesExpectedToWrite: 10 }
  subscribe.mock.calls[0][0](progress)
  subscribe.mock.calls[1][0](progress)
  expect(onProgress.mock.calls).toEqual([[progress]])
  const cancelled = expect(retry).rejects.toThrow('Game stopped before loading subpackage: level2')
  stop()
  load.mock.calls[1][0].success()
  subscribe.mock.calls[1][0](progress)
  await cancelled
  expect(onProgress).toHaveBeenCalledTimes(1)
})

it('keeps the Baidu download destination when native success omits the path, but never resolves an HTTP failure', async () => {
  const { sdk } = fakeBaidu()
  type Download = NonNullable<MiniGameHost['downloadFile']>
  const downloadFile = vi.fn<Download>()
  Object.assign(sdk, { downloadFile })
  let context!: MiniGameContext
  const stop = startBaiduGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  const url = 'https://assets.example/roof.png'
  const filePath = 'bdfile://usr/roof.png'
  const good = context.downloadAsset(url, { filePath })
  expect(downloadFile.mock.calls[0][0]).toMatchObject({ url, filePath })
  expect(downloadFile.mock.contexts[0]).toBe(sdk)
  downloadFile.mock.calls[0][0].success({ statusCode: 200 })
  await expect(good).resolves.toBe(filePath)

  const missing = context.downloadAsset(url, { filePath })
  downloadFile.mock.calls[1][0].success({ statusCode: 404 })
  await expect(missing).rejects.toMatchObject({ name: 'MiniGameDownloadHttpError', statusCode: 404 })
  const relocated = context.downloadAsset(url, { filePath })
  downloadFile.mock.calls[2][0].success({ statusCode: 200, tempFilePath: 'bdfile://tmp/roof.png' })
  await expect(relocated).resolves.toBe('bdfile://tmp/roof.png')
  await expect(context.downloadAsset(url, { timeout: 1000 })).rejects.toThrow('does not support timeout')
  await expect(context.downloadAsset(url, { enableHttp2: false })).rejects.toThrow('enableHttp2')
  expect(downloadFile).toHaveBeenCalledTimes(3)
  stop()
})

it('starts a Baidu game even if accessing its optional download API throws', async () => {
  const { sdk } = fakeBaidu()
  const failure = new Error('Download SDK disabled')
  Object.defineProperty(sdk, 'downloadFile', {
    get() { throw failure },
  })
  let context!: MiniGameContext
  const stop = startBaiduGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  await expect(context.downloadAsset('https://assets.example/roof.png')).rejects.toBe(failure)
  stop()
})
