import type { MiniGameAcceleration } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import { afterEach, expect, it, vi } from 'vitest'
import { startAlipayGame, startDouyinGame } from './gameEntry'

const starters = { tt: startDouyinGame, my: startAlipayGame }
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
  const sdk = {
    createCanvas: () => ({ width: 360, height: 720, getContext: () => null }),
    getSystemInfoSync: () => ({ windowWidth: 360, windowHeight: 720, pixelRatio: 2, platform, appName }),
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

it.each([
  { namespace: 'tt', platform: 'windows', optIn: true },
  { namespace: 'tt', platform: 'other', appName: 'douyin_web', optIn: true },
  { namespace: 'tt', platform: 'android', missingDetach: true, optIn: true },
  { namespace: 'my', platform: 'android', optIn: false },
  { namespace: 'my', platform: 'android', throwing: true, optIn: true },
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
