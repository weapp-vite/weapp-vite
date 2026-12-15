import type { MiniGameContext, MiniGameVibration } from './game'
import type { VibrationCallbacks } from './gameHaptics'
import { afterEach, expect, it, vi } from 'vitest'
import { startAlipayGame, startBaiduGame, startDouyinGame, startJdGame, startXiaohongshuGame } from './gameEntry'

const starters = { tt: startDouyinGame, my: startAlipayGame, swan: startBaiduGame, jd: startJdGame, xhs: startXiaohongshuGame }
function ignore() {}

afterEach(() => vi.unstubAllGlobals())

it.each([
  { namespace: 'tt', platform: 'android', enabled: true },
  { namespace: 'tt', platform: 'windows', enabled: false },
  { namespace: 'swan', platform: 'android', enabled: true },
  { namespace: 'jd', platform: 'android', enabled: true },
  { namespace: 'my', platform: 'android', enabled: true },
  { namespace: 'my', platform: 'android', enabled: true, strength: true },
  { namespace: 'xhs', platform: 'ios', enabled: true, strength: true },
  { namespace: 'xhs', platform: 'android', enabled: true, strength: true, promiseOnly: true },
] as const)('bridges only supported haptics: $namespace $platform strength=$strength', async (target) => {
  const { namespace, platform, enabled } = target
  const strength = 'strength' in target && target.strength
  const promiseOnly = 'promiseOnly' in target && target.promiseOnly
  const sequence: string[] = []
  let approve = true
  let hide!: () => void
  let show!: () => void
  const info = { windowWidth: 360, windowHeight: 720, pixelRatio: 2, platform }
  const sdk = {
    createCanvas: () => ({ width: 360, height: 720, getContext: () => null }),
    getSystemInfoSync: () => info,
    canIUse(name: string) {
      return name === 'vibrateShort.object.type' && strength
    },
    vibrateShort(options: VibrationCallbacks & { type?: MiniGameVibration }) {
      expect(this).toBe(sdk)
      sequence.push('type' in options ? `short:${options.type}` : 'short')
      if (promiseOnly) {
        return approve ? Promise.resolve() : Promise.reject(new Error('vibrator disabled'))
      }
      if (approve) {
        options.success()
      }
      else {
        options.fail({ errMsg: 'vibrator disabled' })
      }
    },
    vibrateLong({ success }: VibrationCallbacks) {
      expect(this).toBe(sdk)
      sequence.push('long')
      if (promiseOnly) {
        return Promise.resolve()
      }
      success()
    },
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
  }
  vi.stubGlobal(namespace, sdk)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', ignore)
  let services!: MiniGameContext
  const stop = starters[namespace]((_, context) => {
    services = context
    return { resize() {}, frame() {} }
  })
  try {
    await expect(services.vibrate()).resolves.toBe(enabled)
    await expect(services.vibrate('medium')).resolves.toBe(strength)
    await expect(services.vibrate('heavy')).resolves.toBe(strength)
    hide()
    await expect(services.vibrate('long')).resolves.toBe(false)
    show()
    await expect(services.vibrate('long')).resolves.toBe(enabled)
    approve = false
    await expect(services.vibrate('light')).resolves.toBe(false)
  }
  finally {
    stop()
  }
  await expect(services.vibrate('long')).resolves.toBe(false)
  const light = namespace === 'xhs' ? 'short:light' : 'short'
  expect(sequence).toEqual(enabled ? [light, ...(strength ? ['short:medium', 'short:heavy'] : []), 'long', light] : [])
})
