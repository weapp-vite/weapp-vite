import type { MiniGameAcceleration } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import { afterEach, expect, it, vi } from 'vitest'
import { startAlipayGame, startDouyinGame, startJdGame, startMiniGame } from './gameEntry'

const starters = { wx: startMiniGame, tt: startDouyinGame, my: startAlipayGame, jd: startJdGame }
type Listener = (sample: MiniGameAcceleration) => void
type Start = NonNullable<MiniGameAccelerometerHost['startAccelerometer']>
type Stop = NonNullable<MiniGameAccelerometerHost['stopAccelerometer']>

function nativeSensor(namespace: keyof typeof starters, platform = 'android', appName?: string) {
  let show!: () => void
  let hide!: () => void
  let animation: ((time: number) => void) | undefined
  const other = vi.fn<Listener>()
  const listeners = new Set<Listener>([other])
  function ignore() {}
  const readWindow = () => ({ windowWidth: 360, windowHeight: 720, pixelRatio: 2, platform, appName })
  const sdk = {
    createCanvas: () => ({ width: 360, height: 720, getContext: () => null }),
    getWindowInfo: readWindow,
    getSystemInfoSync: readWindow,
    onShow(callback: () => void) { show = callback },
    offShow: ignore,
    onHide(callback: () => void) { hide = callback },
    offHide: ignore,
    onTouchStart: ignore,
    offTouchStart: ignore,
    onTouchMove: ignore,
    offTouchMove: ignore,
    onTouchEnd: ignore,
    offTouchEnd: ignore,
    onTouchCancel: ignore,
    offTouchCancel: ignore,
    startAccelerometer: vi.fn<Start>(),
    stopAccelerometer: vi.fn<Stop>(),
    onAccelerometerChange: vi.fn((callback: Listener) => listeners.add(callback)),
    offAccelerometerChange: vi.fn((callback: Listener) => listeners.delete(callback)),
  }
  vi.stubGlobal(namespace, sdk)
  vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
    animation = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    animation = undefined
  })
  return {
    sdk,
    other,
    listeners,
    show: () => show(),
    hide: () => hide(),
    frame: () => animation?.(16),
  }
}

afterEach(() => vi.unstubAllGlobals())

it.each([
  { namespace: 'tt', scale: 1, nativeInterval: undefined },
  { namespace: 'my', scale: 9.81, nativeInterval: 'ui' },
  { namespace: 'jd', scale: 1, nativeInterval: 'ui' },
] as const)('keeps $namespace raw samples and stops owned input across foreground cycles', async ({ namespace, scale, nativeInterval }) => {
  const { sdk, other, listeners, hide, show } = nativeSensor(namespace)
  const onSample = vi.fn()
  const stop = starters[namespace](() => ({
    resize() {},
    frame() {},
    accelerometer: { interval: 'ui', onSample },
  }))
  const starts = sdk.startAccelerometer.mock.calls
  const stops = sdk.stopAccelerometer.mock.calls
  expect(starts.map(([options]) => options.interval)).toEqual([nativeInterval])
  expect(sdk.startAccelerometer.mock.contexts[0]).toBe(sdk)
  expect([...listeners]).toEqual([other])
  starts[0][0].success()
  await Promise.resolve()
  const first = sdk.onAccelerometerChange.mock.calls[0][0]
  const raw = { x: -0.5 * scale, y: 0.2 * scale, z: scale }
  first(raw)
  hide()
  first({ x: 2, y: 2, z: 2 })
  expect([...listeners]).toEqual([other])
  expect(sdk.offAccelerometerChange).toHaveBeenCalledExactlyOnceWith(first)
  show()
  expect(starts).toHaveLength(1)
  stops[0][0].success()
  await Promise.resolve()
  starts[1][0].success()
  await Promise.resolve()
  const resumed = sdk.onAccelerometerChange.mock.calls[1][0]
  resumed({ ...raw, x: -raw.x })
  stop()
  resumed(raw)
  stops[1][0].success()
  await Promise.resolve()
  expect(onSample.mock.calls).toEqual([[raw], [{ ...raw, x: -raw.x }]])
  expect([...listeners]).toEqual([other])
  expect(sdk.stopAccelerometer.mock.contexts).toEqual([sdk, sdk])
})

it.each(['wx', 'tt', 'my', 'jd'] as const)('keeps %s native sampling alive for a replacement game', async (namespace) => {
  const { sdk, listeners, other } = nativeSensor(namespace)
  const old = vi.fn<Listener>()
  const replacement = vi.fn<Listener>()
  const sibling = vi.fn<Listener>()
  const start = (onSample: Listener) => starters[namespace](() => ({
    resize() {},
    frame() {},
    accelerometer: { interval: 'game', onSample },
  }))
  const stopOld = start(old)
  stopOld()
  const stopNew = start(replacement)
  expect(sdk.startAccelerometer).toHaveBeenCalledTimes(1)
  sdk.startAccelerometer.mock.calls[0][0].success()
  await Promise.resolve()
  const native = sdk.onAccelerometerChange.mock.calls[0][0]
  native({ x: 1, y: 0, z: 9 })

  const stopSibling = start(sibling)
  native({ x: 2, y: 0, z: 9 })
  stopNew()
  native({ x: 3, y: 0, z: 9 })
  expect(old).not.toHaveBeenCalled()
  expect(replacement.mock.calls.map(([sample]) => sample.x)).toEqual([1, 2])
  expect(sibling.mock.calls.map(([sample]) => sample.x)).toEqual([2, 3])
  expect(sdk.startAccelerometer).toHaveBeenCalledTimes(1)
  expect(sdk.stopAccelerometer).not.toHaveBeenCalled()
  expect([...listeners]).toEqual([other, native])

  stopSibling()
  expect(sdk.offAccelerometerChange).toHaveBeenCalledExactlyOnceWith(native)
  expect(sdk.stopAccelerometer).toHaveBeenCalledTimes(1)
  sdk.stopAccelerometer.mock.calls[0][0].success()
  await Promise.resolve()
  expect([...listeners]).toEqual([other])
})

it('keeps other games sampling when a handler throws during native registration', async () => {
  const { sdk, listeners } = nativeSensor('jd')
  const initial = { x: 1, y: 0, z: 9 }
  const next = { x: 2, y: 0, z: 9 }
  const error = new Error('game sample failed')
  const healthy = vi.fn<Listener>()
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  sdk.onAccelerometerChange.mockImplementationOnce((callback) => {
    listeners.add(callback)
    callback(initial)
    return listeners
  })
  const start = (onSample: Listener) => startJdGame(() => ({ resize() {}, frame() {}, accelerometer: { onSample } }))
  const stopBad = start(() => {
    throw error
  })
  const stopHealthy = start(healthy)
  try {
    sdk.startAccelerometer.mock.calls[0][0].success()
    await Promise.resolve()
    const native = sdk.onAccelerometerChange.mock.calls[0][0]
    native(next)
    expect(healthy.mock.calls).toEqual([[initial], [next]])
    expect(sdk.stopAccelerometer).not.toHaveBeenCalled()
    expect(report.mock.calls.map(([, cause]) => cause)).toEqual([error, error])
  }
  finally {
    stopBad()
    stopHealthy()
    report.mockRestore()
  }
})

it.each([
  { namespace: 'tt', platform: 'windows', optIn: true },
  { namespace: 'tt', platform: 'other', appName: 'douyin_web', optIn: true },
  { namespace: 'tt', platform: 'android', missingDetach: true, optIn: true },
  { namespace: 'my', platform: 'android', optIn: false },
  { namespace: 'my', platform: 'android', throwing: true, optIn: true },
  { namespace: 'jd', platform: 'android', missingDetach: true, optIn: true },
  { namespace: 'jd', platform: 'android', optIn: false },
  { namespace: 'jd', platform: 'android', throwing: true, optIn: true },
] as const)('does not start a sensor on $namespace $platform or without native capability and opt-in', async (target) => {
  const { namespace, platform, optIn } = target
  const { sdk, frame } = nativeSensor(namespace, platform, 'appName' in target ? target.appName : undefined)
  const start = sdk.startAccelerometer
  const readNative = vi.fn(() => {
    throw new Error('Native acceleration unavailable')
  })
  if ('missingDetach' in target) {
    Object.defineProperty(sdk, 'offAccelerometerChange', { value: undefined })
  }
  if ('throwing' in target || !optIn) {
    Object.defineProperty(sdk, 'startAccelerometer', { get: readNative })
  }
  const draw = vi.fn()
  const onSample = vi.fn()
  const stop = starters[namespace](() => ({
    resize() {},
    frame: draw,
    accelerometer: optIn ? { onSample } : undefined,
  }))
  await Promise.resolve()
  frame()
  stop()
  expect(draw).toHaveBeenCalledTimes(1)
  expect(start).not.toHaveBeenCalled()
  expect(readNative).toHaveBeenCalledTimes('throwing' in target ? 1 : 0)
  expect(sdk.stopAccelerometer).not.toHaveBeenCalled()
  expect(sdk.onAccelerometerChange).not.toHaveBeenCalled()
  expect(onSample).not.toHaveBeenCalled()
})
