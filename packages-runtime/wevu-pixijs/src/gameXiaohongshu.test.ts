import type { MiniGameAudio, MiniGameContext, MiniGameEntry, MiniGameHost, MiniGameNativeShareCard, MiniGameSubpackageProgress } from './game'
import type { GameTouch } from './gameInput'
import { afterEach, expect, it, vi } from 'vitest'
import { MiniGameDownloadHttpError, startXiaohongshuGame } from './gameEntry'

function fakeXiaohongshu() {
  const show = new Set<(entry?: Pick<MiniGameEntry, 'path' | 'query'> & { scene?: string | number }) => void>()
  const hide = new Set<() => void>()
  const start = new Set<(event: GameTouch) => void>()
  const sdk = {
    createCanvas: vi.fn(function (this: unknown) {
      expect(this).toBe(sdk)
      return { width: 1, height: 1, getContext: () => null }
    }),
    getSystemInfoSync() {
      expect(this).toBe(sdk)
      return { windowWidth: 360, windowHeight: 720, pixelRatio: 3, safeArea: { top: 64, bottom: 690 } }
    },
    getLaunchOptionsSync: () => ({ path: 'game.js', query: { bridge: '2' }, scene: '0042' }),
    onShow: (callback: Parameters<typeof show.add>[0]) => show.add(callback),
    offShow: (callback: Parameters<typeof show.add>[0]) => show.delete(callback),
    onHide: (callback: () => void) => hide.add(callback),
    offHide: (callback: () => void) => hide.delete(callback),
    onTouchStart: (callback: Parameters<typeof start.add>[0]) => start.add(callback),
    offTouchStart: (callback: Parameters<typeof start.add>[0]) => start.delete(callback),
    onTouchMove() {},
    offTouchMove() {},
    onTouchEnd() {},
    offTouchEnd() {},
    onTouchCancel() {},
    offTouchCancel() {},
  }
  vi.stubGlobal('xhs', sdk)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 41))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  return { sdk, show, hide, start }
}

afterEach(() => vi.unstubAllGlobals())

it('promotes only the documented launch fields, ignores touches while hidden and releases only this game’s callbacks', () => {
  const { sdk, show, hide, start } = fakeXiaohongshu()
  const enter = vi.fn()
  const resumeOutside = vi.fn()
  const resize = vi.fn()
  const input = vi.fn()
  const dispose = vi.fn()
  show.add(resumeOutside)
  const stop = startXiaohongshuGame(() => ({ enter, input, resize, frame() {}, dispose }))
  try {
    const point = { identifier: 7, clientX: 88, clientY: 122, pageX: 10, pageY: 15, force: 0.3 }
    const touch = { touches: [point], changedTouches: [point], timeStamp: 21 }
    expect(resize).toHaveBeenCalledExactlyOnceWith({ width: 360, height: 720, pixelRatio: 2, topInset: 64, bottomInset: 30 })
    expect(enter).toHaveBeenCalledExactlyOnceWith({ path: 'game.js', query: { bridge: '2' } }, 'start')
    expect(sdk.createCanvas).toHaveBeenCalledOnce()
    start.forEach(listener => listener(touch))
    expect(input).toHaveBeenCalledExactlyOnceWith('start', 88, 122, 7, expect.objectContaining({ timeStamp: 21, force: 0.3 }))
    hide.forEach(listener => listener())
    start.forEach(listener => listener(touch))
    expect(input.mock.calls.map(([phase]) => phase)).toEqual(['start', 'cancel'])
    show.forEach(listener => listener({ query: { bridge: '1' }, scene: 42 }))
    expect(enter).toHaveBeenLastCalledWith({ query: { bridge: '1' }, scene: 42 }, 'resume')
    stop()
    show.forEach(listener => listener())
    start.forEach(listener => listener(touch))
    expect(enter).toHaveBeenCalledTimes(2)
    expect(resumeOutside).toHaveBeenCalledTimes(2)
    expect(input).toHaveBeenCalledTimes(2)
  }
  finally {
    stop()
  }
  expect(dispose).toHaveBeenCalledOnce()
})

it('normalizes current and foreground entry fields the same way without replaying a previous challenge', () => {
  const { sdk, show, hide } = fakeXiaohongshu()
  Object.assign(sdk, { getEnterOptionsSync: () => ({ path: 'game.js', query: { bridge: '3' }, scene: '0042' }) })
  const enter = vi.fn()
  const stop = startXiaohongshuGame(() => ({ enter, resize() {}, frame() {} }))
  try {
    hide.forEach(listener => listener())
    show.forEach(listener => listener({ path: 'game.js', query: { bridge: '1' }, scene: '0042' }))
    hide.forEach(listener => listener())
    show.forEach(listener => listener())
    expect(enter.mock.calls).toEqual([
      [{ path: 'game.js', query: { bridge: '3' } }, 'start'],
      [{ path: 'game.js', query: { bridge: '1' } }, 'resume'],
      [undefined, 'resume'],
    ])
  }
  finally {
    stop()
  }
})

it('uses current entry options and keeps the supplied screen separate from an offscreen canvas', () => {
  const { sdk } = fakeXiaohongshu()
  const open = { path: 'game.js', query: { bridge: '1' } }
  Object.assign(sdk, { getEnterOptionsSync: () => open })
  const screen = { width: 2, height: 2, getContext: () => null }
  const enter = vi.fn()
  const create = vi.fn((_: unknown, context: MiniGameContext) => {
    expect(context.createOffscreenCanvas({ width: 53, height: 31 })).toMatchObject({ width: 53, height: 31 })
    return { resize() {}, frame() {}, enter }
  })
  expect(() => Reflect.apply(startXiaohongshuGame, undefined, [create, screen])).toThrow('{ canvas }')
  expect(() => Reflect.apply(startXiaohongshuGame, undefined, [create, { canvas: '#game' }])).toThrow('must be a canvas object')
  expect(sdk.createCanvas).not.toHaveBeenCalled()
  expect(create).not.toHaveBeenCalled()
  const stop = startXiaohongshuGame(create, { canvas: screen })
  try {
    expect(create).toHaveBeenCalledExactlyOnceWith(screen, expect.any(Object))
    expect(sdk.createCanvas).toHaveBeenCalledOnce()
    expect(enter).toHaveBeenCalledExactlyOnceWith(open, 'start')
    expect(screen).toMatchObject({ width: 2, height: 2 })
  }
  finally {
    stop()
  }
})

it('uses portable menu cards and detaches only the Xiaohongshu game callback', () => {
  const { sdk } = fakeXiaohongshu()
  const other = () => ({ title: '另一个项目的转发' })
  const listeners = new Set<() => MiniGameNativeShareCard>([other])
  Object.assign(sdk, {
    onShareAppMessage(this: unknown, listener: () => MiniGameNativeShareCard) {
      expect(this).toBe(sdk)
      listeners.add(listener)
    },
    offShareAppMessage(this: unknown, listener: () => MiniGameNativeShareCard) {
      expect(this).toBe(sdk)
      listeners.delete(listener)
    },
  })
  let bridge = 1
  let imageUrl = 'assets/local-cover.png'
  const share = () => ({
    title: `挑战 ${bridge}`,
    query: { bridge, name: '桥 & %#' },
    imageUrl,
    imageUrlId: 'wx-cover-id',
    path: '/level',
    toCurrentGroup: true,
  })
  const stop = startXiaohongshuGame(() => ({ resize() {}, frame() {}, share }))
  try {
    const read = [...listeners].find(listener => listener !== other)!
    expect(read()).toEqual({ title: '挑战 1', query: 'bridge=1&name=%E6%A1%A5%20%26%20%25%23' })
    bridge = 2
    imageUrl = 'https://game.test/cover.png'
    expect(read()).toEqual({ title: '挑战 2', imageUrl, query: 'bridge=2&name=%E6%A1%A5%20%26%20%25%23' })
    stop()
    expect([...listeners].map(listener => listener())).toEqual([{ title: '另一个项目的转发' }])
    expect(read()).toEqual({})
  }
  finally {
    stop()
  }
})

it('verifies Xiaohongshu download status and preserves native request options and paths', async () => {
  const { sdk } = fakeXiaohongshu()
  type Request = Parameters<NonNullable<MiniGameHost['downloadFile']>>[0]
  const downloadFile = vi.fn(function (this: unknown, { url, filePath, success, fail }: Request) {
    expect(this).toBe(sdk)
    if (url.endsWith('offline.png')) {
      fail({ errMsg: 'network unavailable' })
    }
    else {
      success({
        statusCode: url.endsWith('missing.png') ? 404 : 200,
        ...(filePath ? { filePath } : { tempFilePath: 'xhsfile://tmp/game%20tile.png' }),
      })
    }
    return { code: 0, msg: '', data: {} }
  })
  Object.assign(sdk, { downloadFile })
  let assets!: MiniGameContext
  const stop = startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  const url = 'https://assets.test/tile.png?title=%E6%A1%A5'
  const options = { timeout: 750, header: { Accept: 'image/png' }, filePath: 'xhsfile://user/tile.png' }
  try {
    await expect(assets.downloadAsset(url, options)).resolves.toBe(options.filePath)
    expect(downloadFile).toHaveBeenCalledExactlyOnceWith({
      ...options,
      url,
      success: expect.any(Function),
      fail: expect.any(Function),
    })
    await expect(assets.downloadAsset(url)).resolves.toBe('xhsfile://tmp/game%20tile.png')
    const missing = await assets.downloadAsset('https://assets.test/missing.png').catch(error => error)
    expect(missing).toBeInstanceOf(MiniGameDownloadHttpError)
    expect(missing).toHaveProperty('statusCode', 404)
    await expect(assets.downloadAsset('https://assets.test/offline.png')).rejects.toEqual({ errMsg: 'network unavailable' })
    await expect(assets.downloadAsset(url, { enableHttp2: false })).rejects.toThrow('does not support enableHttp2 or enableQuic')
    await expect(assets.downloadAsset(url, { enableQuic: true })).rejects.toThrow('does not support enableHttp2 or enableQuic')
    await expect(assets.loadJson({ url })).rejects.toThrow('does not provide getFileSystemManager')
    await expect(assets.loadText({ url })).rejects.toThrow('does not provide getFileSystemManager')
    await expect(assets.loadBytes({ url })).rejects.toThrow('does not provide getFileSystemManager')
    expect(downloadFile).toHaveBeenCalledTimes(4)
  }
  finally {
    stop()
  }
})

it('cancels waiting for native file results on abort and stop without assuming a download task', async () => {
  const { sdk } = fakeXiaohongshu()
  type Request = Parameters<NonNullable<MiniGameHost['downloadFile']>>[0]
  const pending: Request['success'][] = []
  const abort = vi.fn()
  const onProgressUpdate = vi.fn()
  const onProgress = vi.fn()
  const createImage = vi.fn()
  Object.assign(sdk, {
    createImage,
    downloadFile({ success }: Request) {
      pending.push(success)
      return { code: 0, data: {}, msg: '', abort, onProgressUpdate }
    },
  })
  let assets!: MiniGameContext
  const stop = startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  try {
    const controller = new AbortController()
    const reason = new Error('Left the loading screen')
    const canceled = expect(assets.downloadAsset('https://assets.test/tile.png', { signal: controller.signal, onProgress })).rejects.toBe(reason)
    controller.abort(reason)
    await canceled
    const stopped = expect(assets.loadImage({ url: 'https://assets.test/portrait.png' })).rejects.toThrow('Game stopped')
    stop()
    pending.forEach(success => success({ statusCode: 200, tempFilePath: 'xhsfile://tmp/late.png' }))
    await stopped
    expect(abort).not.toHaveBeenCalled()
    expect(onProgressUpdate).not.toHaveBeenCalled()
    expect(onProgress).not.toHaveBeenCalled()
    expect(createImage).not.toHaveBeenCalled()
  }
  finally {
    stop()
  }
})

it('shares a native subpackage request and waits for success even after progress reaches 100%', async () => {
  const { sdk } = fakeXiaohongshu()
  type Request = Omit<Parameters<NonNullable<MiniGameHost['loadSubpackage']>>[0], 'complete'>
  let request!: Request
  let emit!: (value: MiniGameSubpackageProgress) => void
  const task = {
    onProgressUpdate(this: unknown, listener: typeof emit) {
      expect(this).toBe(task)
      emit = listener
    },
  }
  const loadSubpackage = vi.fn(function (this: unknown, options: Request) {
    expect(this).toBe(sdk)
    request = options
    return task
  })
  Object.assign(sdk, { loadSubpackage })
  let assets!: MiniGameContext
  const stop = startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  try {
    const preloading = assets.loadSubpackage('roof')
    const readTile = vi.fn(() => 'tile')
    const onPackageProgress = vi.fn()
    const bundle = assets.loadBundle({ tile: readTile }, { subpackage: 'roof', onPackageProgress })
    const finishedBytes = { progress: 100, totalBytesWritten: 80, totalBytesExpectedToWrite: 80 }
    expect(loadSubpackage).toHaveBeenCalledExactlyOnceWith({ name: 'roof', success: expect.any(Function), fail: expect.any(Function) })
    emit(finishedBytes)
    await Promise.resolve()
    expect(onPackageProgress).toHaveBeenCalledExactlyOnceWith(finishedBytes)
    expect(readTile).not.toHaveBeenCalled()
    request.success()
    await expect(preloading).resolves.toBeUndefined()
    await expect(bundle).resolves.toEqual({ tile: 'tile' })
    emit(finishedBytes)
    expect(onPackageProgress).toHaveBeenCalledOnce()

    const failure = { errMsg: 'loadSubpackage:fail no network' }
    const failed = expect(assets.loadSubpackage('level2')).rejects.toBe(failure)
    request.fail(failure)
    await failed
    const retried = expect(assets.loadSubpackage('level2', { onProgress: onPackageProgress })).rejects.toThrow('Game stopped')
    expect(loadSubpackage).toHaveBeenCalledTimes(3)
    stop()
    emit(finishedBytes)
    request.success()
    await retried
    expect(onPackageProgress).toHaveBeenCalledOnce()
  }
  finally {
    stop()
  }
})

it('keeps independent native sound instances and releases them on stop, hide, or playback failure', () => {
  const { sdk, show, hide } = fakeXiaohongshu()
  const played: [string, boolean, number][] = []
  const destroyed: string[] = []
  const errors: ((error: unknown) => void)[] = []
  const createInnerAudioContext = vi.fn(function (this: unknown): MiniGameAudio {
    expect(this).toBe(sdk)
    return {
      src: '',
      loop: false,
      volume: 1,
      play() { played.push([this.src, this.loop, this.volume]) },
      stop() {},
      destroy() { destroyed.push(this.src) },
      onEnded() {},
      onError(callback) { errors.push(callback) },
    }
  })
  Object.assign(sdk, { createInnerAudioContext })
  let assets!: MiniGameContext
  const stop = startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  try {
    expect(createInnerAudioContext).not.toHaveBeenCalled()
    const cancel = assets.playSound('assets/turn.mp3', { volume: 0.4 })
    assets.playSound('assets/wind.mp3', { loop: true, volume: 0 })
    expect(played).toEqual([
      ['assets/turn.mp3', false, 0.4],
      ['assets/wind.mp3', true, 0],
    ])
    cancel?.()
    cancel?.()
    expect(destroyed).toEqual(['assets/turn.mp3'])
    hide.forEach(listener => listener())
    expect(destroyed).toEqual(['assets/turn.mp3', 'assets/wind.mp3'])
    expect(assets.playSound('assets/hidden.mp3')).toBeUndefined()
    show.forEach(listener => listener())
    expect(createInnerAudioContext).toHaveBeenCalledTimes(2)
    const onError = vi.fn()
    assets.playSound('assets/missing.mp3', { onError })
    const failure = { errCode: 10003, errMsg: 'decode failure' }
    errors[2](failure)
    errors[2](failure)
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(destroyed).toEqual(['assets/turn.mp3', 'assets/wind.mp3', 'assets/missing.mp3'])
    assets.playSound('assets/confirm.mp3')
  }
  finally {
    stop()
  }
  expect(destroyed).toEqual(['assets/turn.mp3', 'assets/wind.mp3', 'assets/missing.mp3', 'assets/confirm.mp3'])
})

it.each(['ios', 'android'])('reads and writes native saves without clobbering unrelated data on %s', (platform) => {
  const { sdk } = fakeXiaohongshu()
  const values = new Map<string, unknown>([['best', 41], ['wevu:save:v1:occupied', ''], ['settings', { muted: true }]])
  const denied = new Error('quota exceeded')
  const setStorageSync = vi.fn(function (this: unknown, key: string, value: string) {
    expect(this).toBe(sdk)
    values.set(key, value)
  })
  const removeStorage = vi.fn()
  Object.assign(sdk, {
    getStorageSync(this: unknown, key: string) {
      expect(this).toBe(sdk)
      return { data: values.get(key) }
    },
    setStorageSync,
    getStorageInfoSync(this: unknown) {
      expect(this).toBe(sdk)
      const info = { keys: [...values.keys()] }
      return platform === 'android' ? { data: info } : info
    },
    removeStorage,
  })
  let assets!: MiniGameContext
  const start = () => startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  const onError = vi.fn()
  const options = { onError, decode: (value: unknown) => typeof value === 'number' ? value : undefined }
  const stop = start()
  try {
    const record = assets.createSave('best', options)
    expect(record.read()).toBe(41)
    expect(record.write(0)).toBe(true)
    expect(values.get('best')).toBe(41)
    expect(assets.createSave('occupied', options).write(10)).toBe(false)
    expect(values.get('wevu:save:v1:occupied')).toBe('')
    expect(record.remove()).toBe(false)
    expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('synchronous save removal') }), 'remove')
    expect(removeStorage).not.toHaveBeenCalled()
  }
  finally {
    stop()
  }
  const close = start()
  try {
    const reopened = assets.createSave('best', options)
    expect(reopened.read()).toBe(0)
    setStorageSync.mockImplementationOnce(() => {
      throw denied
    })
    expect(reopened.write(25)).toBe(false)
    expect(onError).toHaveBeenLastCalledWith(denied, 'write')
    expect(reopened.read()).toBe(0)
    expect(values.get('settings')).toEqual({ muted: true })
  }
  finally {
    close()
  }
})

const sparseKeys: string[] = []
sparseKeys.length = 1

it.each([
  { case: 'missing keys', info: {} },
  { case: 'string instead of keys', info: { keys: 'owned' } },
  { case: 'non-string member', info: { keys: ['legacy', null] } },
  { case: 'sparse keys', info: { keys: sparseKeys } },
])('does not overwrite an ambiguous empty save key with $case', ({ info }) => {
  const { sdk } = fakeXiaohongshu()
  const setStorageSync = vi.fn()
  Object.assign(sdk, { getStorageSync: () => ({ data: '' }), setStorageSync, getStorageInfoSync: () => ({ data: info }) })
  let assets!: MiniGameContext
  const stop = startXiaohongshuGame((_, context) => {
    assets = context
    return { resize() {}, frame() {} }
  })
  try {
    const onError = vi.fn()
    const record = assets.createSave('new', { decode: (value: unknown) => value, onError })
    expect(record.write(15)).toBe(false)
    expect(setStorageSync).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('Xiaohongshu storage info') }), 'write')
  }
  finally {
    stop()
  }
})
