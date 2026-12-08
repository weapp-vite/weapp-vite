import type { MiniGameContext, MiniGameEntry, MiniGameTouchFrame } from './game'
import { afterEach, expect, it, vi } from 'vitest'
import { startAlipayGame } from './gameAlipay'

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
  }, screen)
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
