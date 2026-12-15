export type MiniGameVibration = 'light' | 'medium' | 'heavy' | 'long'

export interface VibrationCallbacks {
  success: () => void
  fail: (error: unknown) => void
}

export type VibrationCompletion = void | PromiseLike<unknown>

/** 自定义宿主可分别实现短振和长振，支持回调或 Promise；省略时不会转为另一种振动。 */
export interface MiniGameHapticsHost {
  vibrateShort?: (options: VibrationCallbacks & { type: Exclude<MiniGameVibration, 'long'> }) => VibrationCompletion
  vibrateLong?: (options: VibrationCallbacks) => VibrationCompletion
}

export interface FixedGameHapticsHost {
  vibrateShort?: (options: VibrationCallbacks) => VibrationCompletion
  vibrateLong?: (options: VibrationCallbacks) => VibrationCompletion
}

/** 只支持固定短振的宿主，不把无强度控制的振动当成中振或重振。 */
export function bindFixedGameHaptics(host: FixedGameHapticsHost): MiniGameHapticsHost | undefined {
  const { vibrateShort, vibrateLong } = host
  if (!vibrateShort && !vibrateLong) {
    return
  }
  return {
    vibrateShort: vibrateShort && (({ type, success, fail }) => {
      if (type === 'light') {
        return vibrateShort.call(host, { success, fail })
      }
      fail(undefined)
    }),
    vibrateLong: vibrateLong?.bind(host),
  }
}

/** 请求一次振动，默认短轻振。仅宿主确认成功时返回 true；未运行、不支持或失败时返回 false。 */
export type VibrateMiniGame = (style?: MiniGameVibration) => Promise<boolean>

function requestVibration(start: (callbacks: VibrationCallbacks) => VibrationCompletion): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const success = () => resolve(true)
    const fail = () => resolve(false)
    const result = start({ success, fail })
    if (typeof result?.then === 'function') {
      void Promise.resolve(result).then(success, fail)
    }
  })
}

export function createGameHaptics(host: MiniGameHapticsHost, isRunning: () => boolean): VibrateMiniGame {
  return async (style = 'light') => {
    if (!isRunning()) {
      return false
    }
    try {
      if (style === 'long') {
        const vibrate = host.vibrateLong
        return vibrate && isRunning() ? await requestVibration(callbacks => vibrate.call(host, callbacks)) : false
      }
      const vibrate = host.vibrateShort
      return vibrate && isRunning() ? await requestVibration(callbacks => vibrate.call(host, { ...callbacks, type: style })) : false
    }
    catch {
      return false
    }
  }
}
