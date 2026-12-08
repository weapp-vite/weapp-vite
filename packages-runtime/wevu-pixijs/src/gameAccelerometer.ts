/** 宿主加速度的三个轴；不换算单位、旋转坐标或过滤有效数值。 */
export interface MiniGameAcceleration {
  readonly x: number
  readonly y: number
  readonly z: number
}

export type MiniGameAccelerationInterval = 'game' | 'ui' | 'normal'

/** 游戏自选采样频率及输入映射；实际采样频率由宿主决定。 */
export interface MiniGameAccelerometerOptions {
  interval?: MiniGameAccelerationInterval
  onSample: (sample: MiniGameAcceleration) => void
}

type Listener = (sample: MiniGameAcceleration) => void
interface NativeCallbacks {
  success: () => void
  fail: () => void
}

/** 只在四个原生方法齐全时接管本局的加速度采样。 */
export interface MiniGameAccelerometerHost {
  startAccelerometer?: (options: NativeCallbacks & { interval?: MiniGameAccelerationInterval }) => void
  stopAccelerometer?: (options: NativeCallbacks) => void
  onAccelerometerChange?: (listener: Listener) => void
  /** 只按函数身份解绑；微信的生成类型没有复用 onAccelerometerChange 的参数类型。 */
  offAccelerometerChange?: (listener: () => void) => void
}

function request(invoke: (callbacks: NativeCallbacks) => void): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      invoke({ success: () => resolve(true), fail: () => resolve(false) })
    }
    catch {
      resolve(false)
    }
  })
}

function createAccelerometerSession(
  start: NonNullable<MiniGameAccelerometerHost['startAccelerometer']>,
  stop: NonNullable<MiniGameAccelerometerHost['stopAccelerometer']>,
  attach: NonNullable<MiniGameAccelerometerHost['onAccelerometerChange']>,
  detach: NonNullable<MiniGameAccelerometerHost['offAccelerometerChange']>,
  options: MiniGameAccelerometerOptions,
) {
  let wanted = false
  let foreground = 0
  let hardware: 'off' | 'on' | 'unknown' = 'off'
  let disposed = false
  let pending = false
  let listener: Listener | undefined

  function unsubscribe() {
    const previous = listener
    listener = undefined
    if (previous) {
      try {
        detach(previous as () => void)
      }
      catch {
        // 宿主拒绝解绑时，仍禁用旧回调并停止采样。
      }
    }
  }

  function sync() {
    if (pending || hardware === (wanted ? 'on' : 'off')) {
      return
    }
    pending = true
    const enabling = wanted
    const finalizing = disposed
    const requestForeground = foreground
    if (!enabling) {
      unsubscribe()
    }
    const interval = options.interval
    const operation = enabling
      ? request(callbacks => start(interval === undefined ? callbacks : { ...callbacks, interval }))
      : request(stop)
    void operation.then((success) => {
      if (success) {
        hardware = enabling ? 'on' : 'off'
      }
      else if (!enabling) {
        hardware = 'unknown'
      }
      if (enabling && success && wanted) {
        const emit: Listener = ({ x, y, z }) => {
          if (listener === emit && wanted) {
            options.onSample({ x, y, z })
          }
        }
        listener = emit
        try {
          attach(emit)
        }
        catch {
          wanted = false
        }
      }
      pending = false
      // 恢复具有独立的启动机会；暂停停止失败时，销毁最多再尝试一次。
      const resumedAfterFailure = wanted && !success && requestForeground !== foreground
      const failedPauseDuringDisposal = !enabling && !success && disposed && !finalizing
      if (wanted !== enabling || resumedAfterFailure || failedPauseDuringDisposal) {
        sync()
      }
    })
  }

  return {
    setActive(active: boolean) {
      if (!disposed && active !== wanted) {
        wanted = active
        if (active) {
          foreground++
        }
        sync()
      }
    },
    dispose() {
      if (!disposed) {
        disposed = true
        wanted = false
        sync()
      }
    },
  }
}

export function createGameAccelerometer(host: MiniGameAccelerometerHost, options: MiniGameAccelerometerOptions) {
  try {
    const { startAccelerometer, stopAccelerometer, onAccelerometerChange, offAccelerometerChange } = host
    if (startAccelerometer && stopAccelerometer && onAccelerometerChange && offAccelerometerChange) {
      return createAccelerometerSession(
        startAccelerometer.bind(host),
        stopAccelerometer.bind(host),
        onAccelerometerChange.bind(host),
        offAccelerometerChange.bind(host),
        options,
      )
    }
  }
  catch {
    // 某些宿主访问可选传感器接口时会抛错，不影响游戏入口和其他输入。
  }
}
