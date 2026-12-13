import type { MiniGameContext, MiniGameDownloadProgress, MiniGameEntry, MiniGameHost, MiniGameTouchFrame } from './game'
import { afterEach, expect, it, vi } from 'vitest'
import { startAlipayGame } from './gameAlipay'
import { MiniGameDownloadHttpError } from './gameDownloads'

function touch(identifier: number, clientX: number, clientY = 0) {
  return { identifier, clientX, clientY }
}

function fakeAlipay() {
  interface Snapshot {
    touches: { identifier: number, clientX: number, clientY: number }[]
  }
  const start = new Set<(event: Snapshot) => void>()
  const move = new Set<(event: Snapshot) => void>()
  const end = new Set<(event: Snapshot) => void>()
  const cancel = new Set<(event: Snapshot) => void>()
  const hide = new Set<() => void>()
  const show = new Set<(entry?: { query: Record<string, string>, scene: string }) => void>()
  const createCanvas = vi.fn(() => ({ width: 0, height: 0, getContext: () => null }))
  const sdk = {
    createCanvas,
    getSystemInfoSync: () => ({ windowWidth: 360, windowHeight: 720, pixelRatio: 2 }),
    getLaunchOptionsSync: () => ({ query: { level: 'start' }, scene: '1023' }),
    onShow: (listener: Parameters<typeof show.add>[0]) => show.add(listener),
    offShow: (listener: Parameters<typeof show.delete>[0]) => show.delete(listener),
    onHide: (listener: () => void) => hide.add(listener),
    offHide: (listener: () => void) => hide.delete(listener),
    onTouchStart: (listener: Parameters<typeof start.add>[0]) => start.add(listener),
    offTouchStart: (listener: Parameters<typeof start.delete>[0]) => start.delete(listener),
    onTouchMove: (listener: Parameters<typeof move.add>[0]) => move.add(listener),
    offTouchMove: (listener: Parameters<typeof move.delete>[0]) => move.delete(listener),
    onTouchEnd: (listener: Parameters<typeof end.add>[0]) => end.add(listener),
    offTouchEnd: (listener: Parameters<typeof end.delete>[0]) => end.delete(listener),
    onTouchCancel: (listener: Parameters<typeof cancel.add>[0]) => cancel.add(listener),
    offTouchCancel: (listener: Parameters<typeof cancel.delete>[0]) => cancel.delete(listener),
  }
  vi.stubGlobal('my', sdk)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  return { sdk, start, move, end, cancel, hide, show }
}

afterEach(() => vi.unstubAllGlobals())

it('drops the rest of a mixed Alipay touch snapshot when a move commits a new origin', () => {
  const { sdk, start, end } = fakeAlipay()
  let screenTop = 10
  Object.assign(sdk, { getWindowInfo: () => ({ windowWidth: 360, windowHeight: 720, screenTop, pixelRatio: 2 }) })
  let frame: (() => void) | undefined
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    frame = callback
    return 1
  })
  const events: unknown[][] = []
  let context!: MiniGameContext
  const resize = vi.fn()
  const stop = startAlipayGame((_, assets) => {
    context = assets
    return {
      input(kind, x, y, id) {
        events.push([kind, x, y, id])
        if (kind === 'move') {
          screenTop = 20
          context.invalidateLayout()
          frame?.()
        }
      },
      frameMode: 'on-demand',
      resize,
      frame() {},
    }
  })
  try {
    frame?.()
    start.forEach(listener => listener({ touches: [touch(1, 30, 80)] }))
    start.forEach(listener => listener({ touches: [touch(1, 40, 90), touch(2, 50, 100)] }))
    end.forEach(listener => listener({ touches: [] }))
    start.forEach(listener => listener({ touches: [touch(3, 30, 80)] }))
    expect(events).toEqual([
      ['start', 30, 70, 1],
      ['move', 40, 80, 1],
      ['cancel', 40, 80, 1],
      ['start', 30, 60, 3],
    ])
    expect(resize).toHaveBeenCalledOnce()
  }
  finally {
    stop()
  }
})

it('shares Alipay screen-on across opted-in games and renews it only in the foreground', async () => {
  const { sdk, hide, show } = fakeAlipay()
  const writes: boolean[] = []
  const nativeSet = function (this: unknown, { keepScreenOn, success }: Parameters<NonNullable<MiniGameHost['setKeepScreenOn']>>[0]) {
    expect(this).toBe(sdk)
    writes.push(keepScreenOn)
    success()
  }
  const readSetter = vi.fn(() => nativeSet)
  Object.defineProperty(sdk, 'setKeepScreenOn', { get: readSetter })
  const defaultGame = startAlipayGame(() => ({ resize() {}, frame() {} }))
  expect(readSetter).not.toHaveBeenCalled()
  const create = () => ({ keepScreenOn: true, resize() {}, frame() {} })
  const first = startAlipayGame(create)
  const second = startAlipayGame(create)
  try {
    await Promise.resolve()
    first()
    expect(writes).toEqual([true])
    hide.forEach(listener => listener())
    expect(writes).toEqual([true, false])
    await Promise.resolve()
    show.forEach(listener => listener())
    expect(writes).toEqual([true, false, true])
    await Promise.resolve()
    second()
    expect(writes).toEqual([true, false, true, false])
  }
  finally {
    first()
    second()
    defaultGame()
  }
})

it('starts an opted-in Alipay game on an SDK without the screen-on API', () => {
  fakeAlipay()
  const resize = vi.fn()
  const stop = startAlipayGame(() => ({ keepScreenOn: true, resize, frame() {} }))
  try {
    expect(resize).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ width: 360, height: 720 }))
  }
  finally {
    stop()
  }
})

it('reads the native Alipay availability flag and recognizes uppercase network types', async () => {
  const { sdk } = fakeAlipay()
  type NetworkRequest = Parameters<NonNullable<MiniGameHost['getNetworkType']>>[0]
  let result: Parameters<NetworkRequest['success']>[0] = {
    networkAvailable: false,
    networkType: 'WIFI',
  }
  Object.assign(sdk, {
    getNetworkType(this: unknown, { success }: NetworkRequest) {
      expect(this).toBe(sdk)
      success(result)
    },
  })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, assets) => {
    context = assets
    return { resize() {}, frame() {} }
  })
  try {
    await expect(context.getNetworkStatus()).resolves.toBe(false)
    result = { networkType: 'NOTREACHABLE' }
    await expect(context.getNetworkStatus()).resolves.toBe(false)
    result = { networkAvailable: true, networkType: 'UNKNOWN' }
    await expect(context.getNetworkStatus()).resolves.toBe(true)
  }
  finally {
    stop()
  }
})

it('infers changed contacts without releasing the other finger, and discards background input on resume', () => {
  const { start, move, end, cancel, hide, show } = fakeAlipay()
  const otherStart = vi.fn()
  start.add(otherStart)
  const frames: MiniGameTouchFrame[] = []
  const entries: (MiniGameEntry | undefined)[] = []
  const stop = startAlipayGame(() => ({
    multiTouch: true,
    resize() {},
    frame() {},
    enter: entry => entries.push(entry),
    touchInput: frame => frames.push(frame),
  }))

  const shifted = touch(1, 25)
  const stillHeld = touch(1, 28)

  const first = touch(1, 20)
  const second = touch(2, 30)
  const moved = touch(2, 40)
  start.forEach(listener => listener({ touches: [first] }))
  start.forEach(listener => listener({ touches: [shifted, second] }))
  move.forEach(listener => listener({ touches: [shifted, second] }))
  move.forEach(listener => listener({ touches: [shifted, moved] }))
  end.forEach(listener => listener({ touches: [stillHeld] }))
  cancel.forEach(listener => listener({ touches: [] }))
  start.forEach(listener => listener({ touches: [first] }))
  hide.forEach(listener => listener())
  start.forEach(listener => listener({ touches: [second] }))
  show.forEach(listener => listener({ query: { level: 'resume' }, scene: '1023' }))
  start.forEach(listener => listener({ touches: [second] }))
  stop()
  stop()
  start.forEach(listener => listener({ touches: [first] }))

  expect(frames.map(({ kind, changedTouches, touches }) => [kind, changedTouches.map(p => [p.pointerId, p.x]), touches.map(p => p.pointerId)])).toEqual([
    ['start', [[1, 20]], [1]],
    ['move', [[1, 25]], [1]],
    ['start', [[2, 30]], [1, 2]],
    ['move', [[2, 40]], [1, 2]],
    ['move', [[1, 28]], [1, 2]],
    ['end', [[2, 40]], [1]],
    ['cancel', [[1, 28]], []],
    ['start', [[1, 20]], [1]],
    ['cancel', [[1, 20]], []],
    ['start', [[2, 30]], [2]],
  ])
  expect(entries).toEqual([{ query: { level: 'start' } }, { query: { level: 'resume' } }])
  expect(otherStart).toHaveBeenCalledTimes(6)
  expect([start.size, move.size, end.size, cancel.size, hide.size, show.size]).toEqual([1, 0, 0, 0, 0, 0])
})

it.each([
  { name: 'with a challenge query', current: { query: { level: 'latest' }, referrerInfo: { appId: 'friend-game' } }, expected: { query: { level: 'latest' }, referrerInfo: { appId: 'friend-game' } } },
  { name: 'without a query', current: {}, expected: {} },
])('uses the current Alipay entry $name instead of replaying the cold launch', ({ current, expected }) => {
  const { sdk, hide, show } = fakeAlipay()
  Object.assign(sdk, {
    getEnterOptionsSync(this: unknown) {
      expect(this).toBe(sdk)
      return { ...current, scene: '1023' }
    },
  })
  const enter = vi.fn()
  const stop = startAlipayGame(() => ({ resize() {}, frame() {}, enter }))
  try {
    expect(enter).toHaveBeenCalledExactlyOnceWith(expected, 'start')

    hide.forEach(listener => listener())
    show.forEach(listener => listener({ query: { level: 'resume' }, scene: '1023' }))
    hide.forEach(listener => listener())
    show.forEach(listener => listener())
    expect(enter.mock.calls).toEqual([[expected, 'start'], [{ query: { level: 'resume' } }, 'resume'], [undefined, 'resume']])
  }
  finally {
    stop()
  }
})

it('copies plain text from a tap and waits for Alipay to confirm the write', async () => {
  const { sdk, start, end, hide, show } = fakeAlipay()
  const text = ' 关卡 ?level=2 🧩\n'
  interface Request {
    text: string
    success: () => void
    fail: (error: { error: number, errorMessage: string }) => void
  }
  const writes: Request[] = []
  Object.assign(sdk, {
    setClipboard(this: unknown, request: Request) {
      expect(this).toBe(sdk)
      expect(Object.hasOwn(request, 'data')).toBe(false)
      writes.push(request)
    },
  })
  let copy!: MiniGameContext['copyText']
  let tapped: Promise<boolean> | undefined
  const stop = startAlipayGame((_, context) => {
    copy = context.copyText
    return {
      resize() {},
      frame() {},
      input(kind) {
        if (kind === 'end') {
          tapped = copy(text)
        }
      },
    }
  })
  try {
    start.forEach(listener => listener({ touches: [touch(1, 30)] }))
    end.forEach(listener => listener({ touches: [] }))
    expect(writes.map(write => write.text)).toEqual([text])
    const settled = vi.fn()
    const first = tapped!.then(settled)
    hide.forEach(listener => listener())
    await expect(copy('hidden')).resolves.toBe(false)
    expect(settled).not.toHaveBeenCalled()
    writes[0]!.success()
    await first
    expect(settled).toHaveBeenCalledExactlyOnceWith(true)

    show.forEach(listener => listener())
    const denied = copy('分享码')
    writes[1]!.fail({ error: 4, errorMessage: 'permission denied' })
    await expect(denied).resolves.toBe(false)
    const empty = copy('')
    writes[2]!.success()
    await expect(empty).resolves.toBe(true)
    stop()
    await expect(copy('stopped')).resolves.toBe(false)
    expect(writes.map(write => write.text)).toEqual([text, '分享码', ''])
  }
  finally {
    stop()
  }
})

it('returns false on Alipay hosts without the clipboard API', async () => {
  fakeAlipay()
  let copy!: MiniGameContext['copyText']
  const stop = startAlipayGame((_, context) => {
    copy = context.copyText
    return { resize() {}, frame() {} }
  })
  try {
    await expect(copy('挑战')).resolves.toBe(false)
  }
  finally {
    stop()
  }
})

it('delivers native memory warnings while hidden and only detaches its own listener', () => {
  const { sdk, hide } = fakeAlipay()
  type Listener = Parameters<NonNullable<MiniGameHost['onMemoryWarning']>>[0]
  const otherListener = vi.fn<Listener>()
  const listeners = new Set<Listener>([otherListener])
  Object.assign(sdk, {
    onMemoryWarning(this: unknown, listener: Listener) {
      expect(this).toBe(sdk)
      listeners.add(listener)
      listener({ level: 5 })
    },
    offMemoryWarning(this: unknown, listener: Listener) {
      expect(this).toBe(sdk)
      listeners.delete(listener)
    },
  })
  const warnings: (number | undefined)[] = []
  const stop = startAlipayGame(() => ({
    frame() {},
    resize() {},
    memoryWarning: ({ level }) => warnings.push(level),
  }))
  try {
    const retired = [...listeners].find(listener => listener !== otherListener)!
    listeners.forEach(listener => listener({ level: 15 }))
    hide.forEach(listener => listener())
    listeners.forEach(listener => listener({}))
    stop()
    retired({ level: 10 })
    expect(warnings).toEqual([5, 15, undefined])
    expect([...listeners]).toEqual([otherListener])
  }
  finally {
    stop()
  }
})

it.each([
  { scenario: 'legacy host', legacy: true, limits: { maxCachedImages: 0 } },
  { scenario: 'zero cache count without a warning handler', legacy: false, limits: { maxCachedImages: 0 } },
  { scenario: 'zero byte budget without a warning handler', legacy: false, limits: { maxCachedImageBytes: 0 } },
])('does not register a memory listener: $scenario', ({ legacy, limits }) => {
  const { sdk } = fakeAlipay()
  const onMemoryWarning = vi.fn()
  Object.assign(sdk, {
    onMemoryWarning,
    offMemoryWarning: legacy ? undefined : vi.fn(),
  })
  const memoryWarning = legacy ? vi.fn() : undefined
  const stop = startAlipayGame(() => ({ frame() {}, resize() {}, memoryWarning }), limits)
  try {
    expect(onMemoryWarning).not.toHaveBeenCalled()
  }
  finally {
    stop()
  }
})

it('reuses the supplied screen and reads UTF-8 and ranged binary assets through Alipay', async () => {
  const { sdk } = fakeAlipay()
  const screen = sdk.createCanvas()
  vi.stubGlobal('my', {
    ...sdk,
    getFileSystemManager: () => ({
      readFile({ filePath, encoding, position, length, success, fail }: {
        filePath: string
        encoding?: string
        position?: number
        length?: number
        success: (result: { data: string | ArrayBuffer }) => void
        fail: (error: { error: number, errorMessage: string }) => void
      }) {
        if (filePath === 'assets/torches.json' && encoding === 'utf8') {
          success({ data: '{"torch":2}' })
        }
        else if (filePath === 'assets/binary' && encoding === undefined && position === 1 && length === 2) {
          success({ data: Uint8Array.of(2, 3).buffer })
        }
        else {
          fail({ error: 10022, errorMessage: 'File not found' })
        }
      },
    }),
  })
  let context!: MiniGameContext
  const stop = startAlipayGame((canvas, services) => {
    expect(canvas).toBe(screen)
    context = services
    return { resize() {}, frame() {} }
  }, { canvas: screen })
  expect(context.createOffscreenCanvas({ width: 20, height: 10 })).toMatchObject({ width: 20, height: 10 })
  expect(sdk.createCanvas).toHaveBeenCalledTimes(2)
  await expect(context.loadJson('./assets/torches.json')).resolves.toEqual({ torch: 2 })
  expect(new Uint8Array(await context.loadBytes('assets/binary', { position: 1, length: 2 }))).toEqual(Uint8Array.of(2, 3))
  await expect(context.loadJson('assets/missing.json')).rejects.toThrow(/assets\/missing\.json.+10022.+File not found/)
  stop()
})

it('reports returned storage errors as failures and keeps the previously saved record', () => {
  const { sdk } = fakeAlipay()
  const records = new Map<string, unknown>([['dungeon:score', 80], ['other:score', 20]])
  const quotaError = { error: 12, errorMessage: 'Storage quota exceeded' }
  const deleteError = { success: false }
  let allowRemove = false
  vi.stubGlobal('my', {
    ...sdk,
    getStorageSync: ({ key }: { key: string }) => ({ data: records.get(key) }),
    setStorageSync: () => quotaError,
    removeStorageSync({ key }: { key: string }) {
      if (!allowRemove) {
        return deleteError
      }
      records.delete(key)
    },
  })
  const onError = vi.fn()
  const decode = (value: unknown) => typeof value === 'number' ? value : undefined
  const stop = startAlipayGame((_, { createSave }) => {
    const save = createSave('dungeon:score', { decode, onError })
    expect(save.read()).toBe(80)
    expect(save.write(120)).toBe(false)
    expect(save.remove()).toBe(false)
    expect(save.read()).toBe(80)
    allowRemove = true
    expect(save.remove()).toBe(true)
    expect(save.read()).toBeUndefined()
    expect(createSave('other:score', { decode }).read()).toBe(20)
    return { resize() {}, frame() {} }
  })
  stop()
  expect(onError.mock.calls.map(([error, operation]) => [error.cause, operation])).toEqual([
    [quotaError, 'write'],
    [deleteError, 'remove'],
  ])
})

it('downloads legacy and modern Alipay files and normalizes native HTTP failures', async () => {
  const { sdk } = fakeAlipay()
  interface NativeResult { apFilePath?: string, tempFilePath?: string, filePath?: string, statusCode?: number }
  interface NativeFailure { error: number, errorMessage: string, statusCode?: number }
  const downloadFile = vi.fn<(options: {
    url: string
    filePath?: string
    timeout?: number
    header?: Record<string, string>
    success: (result: NativeResult) => void
    fail: (result: NativeFailure) => void
  }) => void>()
  Object.assign(sdk, { downloadFile })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, services) => {
    context = services
    return { resize() {}, frame() {} }
  })
  const url = 'https://assets.example/roof.png'
  const temporary = context.downloadAsset(url)
  downloadFile.mock.calls[0][0].success({ apFilePath: 'https://resource/legacy.png' })
  await expect(temporary).resolves.toBe('https://resource/legacy.png')
  expect(downloadFile.mock.contexts[0]).toBe(sdk)

  const filePath = 'https://usr/roof.png'
  const options = { filePath, header: { 'X-Game-Asset': 'roof' }, timeout: 3000 }
  const saved = context.downloadAsset(url, options)
  expect(downloadFile.mock.calls[1][0]).toMatchObject({ url, ...options })
  downloadFile.mock.calls[1][0].success({ filePath, statusCode: 200 })
  await expect(saved).resolves.toBe(filePath)

  const missing = context.downloadAsset(url)
  const response = { error: 12, errorMessage: 'downloadFile:fail', statusCode: 404 }
  downloadFile.mock.calls[2][0].fail(response)
  const httpError = await missing.catch((error: unknown) => error)
  expect(httpError).toBeInstanceOf(MiniGameDownloadHttpError)
  expect(httpError).toHaveProperty('statusCode', 404)
  expect((httpError as Error).cause).toBe(response)
  expect(Object.getOwnPropertyDescriptor(httpError, 'cause')?.enumerable).toBe(false)

  const offline = context.downloadAsset(url)
  const failure = { error: 12, errorMessage: 'No connection', statusCode: 0 }
  downloadFile.mock.calls[3][0].fail(failure)
  await expect(offline).rejects.toBe(failure)
  const missingOutput = context.downloadAsset(url, { filePath })
  downloadFile.mock.calls[4][0].success({ statusCode: 200 })
  await expect(missingOutput).rejects.toThrow('no local path')
  await expect(context.downloadAsset(url, { enableQuic: true })).rejects.toThrow('enableHttp2 or enableQuic')
  expect(downloadFile).toHaveBeenCalledTimes(5)
  stop()
})

it('releases only the Alipay download task and its progress listener on game stop', async () => {
  const { sdk } = fakeAlipay()
  type ProgressListener = (progress: MiniGameDownloadProgress) => void
  const other = vi.fn<ProgressListener>()
  const listeners = new Set<ProgressListener>([other])
  const task = {
    abort: vi.fn(),
    onProgressUpdate: (callback: ProgressListener) => listeners.add(callback),
    offProgressUpdate: (callback: ProgressListener) => listeners.delete(callback),
  }
  Object.assign(sdk, { downloadFile: () => task })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, services) => {
    context = services
    return { resize() {}, frame() {} }
  })
  const recorded = vi.fn()
  const request = context.downloadAsset('https://assets.example/roof.png', { onProgress: recorded })
  const progress = { progress: 30, totalBytesWritten: 3, totalBytesExpectedToWrite: 10 }
  const owned = [...listeners].find(listener => listener !== other)
  owned?.(progress)
  const rejected = expect(request).rejects.toThrow('Game stopped')
  stop()
  owned?.({ ...progress, progress: 40 })
  await rejected
  expect(recorded).toHaveBeenCalledExactlyOnceWith(progress)
  expect([...listeners]).toEqual([other])
  expect(task.abort).toHaveBeenCalledTimes(1)
})

it('does not gate Alipay startup on the optional download API', async () => {
  const { sdk } = fakeAlipay()
  const failure = new Error('Download SDK disabled')
  const read = vi.fn(() => {
    throw failure
  })
  Object.defineProperty(sdk, 'downloadFile', { get: read })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, services) => {
    context = services
    return { resize() {}, frame() {} }
  })
  expect(read).not.toHaveBeenCalled()
  await expect(context.downloadAsset('https://assets.example/roof.png')).rejects.toBe(failure)
  stop()
})

it('shares native Alipay package loads and starts asset loaders only after native success', async () => {
  const { sdk } = fakeAlipay()
  type NativeLoad = NonNullable<MiniGameHost['loadSubpackage']>
  const loadSubpackage = vi.fn<(options: Pick<Parameters<NativeLoad>[0], 'name' | 'success' | 'fail'>) => void>()
  Object.assign(sdk, { loadSubpackage })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, services) => {
    context = services
    return { resize() {}, frame() {} }
  })
  const readTile = vi.fn(() => 'roof/tile.png')
  const onPackageProgress = vi.fn()
  const bundle = context.loadBundle({ tile: readTile }, { subpackage: 'roof', onPackageProgress })
  const duplicate = context.loadSubpackage('roof')
  expect(loadSubpackage).toHaveBeenCalledExactlyOnceWith({
    name: 'roof',
    success: expect.any(Function),
    fail: expect.any(Function),
  })
  expect(loadSubpackage.mock.contexts[0]).toBe(sdk)
  expect(readTile).not.toHaveBeenCalled()
  loadSubpackage.mock.calls[0][0].success()
  await expect(duplicate).resolves.toBeUndefined()
  await expect(bundle).resolves.toEqual({ tile: 'roof/tile.png' })
  expect(onPackageProgress).not.toHaveBeenCalled()

  const load = context.loadBundle({ tile: readTile }, { subpackage: 'stage2' })
  const failure = { error: 6, errorMessage: 'subpackage unavailable' }
  loadSubpackage.mock.calls[1][0].fail(failure)
  await expect(load).rejects.toBe(failure)
  const retry = context.loadSubpackage('stage2')
  const rejection = expect(retry).rejects.toThrow('Game stopped before loading subpackage: stage2')
  stop()
  loadSubpackage.mock.calls[2][0].success()
  await rejection
  expect(readTile).toHaveBeenCalledTimes(1)
})

it.each([
  { sdkState: 'no loader', failure: undefined },
  { sdkState: 'unavailable loader', failure: new Error('Native package access is disabled') },
])('starts without consulting the optional Alipay loader: $sdkState', async ({ failure }) => {
  const { sdk } = fakeAlipay()
  const preDownloadSubpackage = vi.fn()
  Object.assign(sdk, { preDownloadSubpackage })
  const readNative = vi.fn(() => {
    if (failure) {
      throw failure
    }
    return undefined
  })
  Object.defineProperty(sdk, 'loadSubpackage', { get: readNative })
  let context!: MiniGameContext
  const stop = startAlipayGame((_, services) => {
    context = services
    return { resize() {}, frame() {} }
  })
  const readTile = vi.fn(() => 'roof/tile.png')
  await expect(context.loadBundle({ tile: readTile })).resolves.toEqual({ tile: 'roof/tile.png' })
  expect(readNative).not.toHaveBeenCalled()
  readTile.mockClear()
  const gated = context.loadBundle({ tile: readTile }, { subpackage: 'roof' })
  if (failure) {
    await expect(gated).rejects.toBe(failure)
  }
  else {
    await expect(gated).rejects.toThrow('does not provide loadSubpackage')
  }
  expect(preDownloadSubpackage).not.toHaveBeenCalled()
  expect(readTile).not.toHaveBeenCalled()
  stop()
})
