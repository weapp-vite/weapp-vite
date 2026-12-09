import type { MiniGameHost } from './game'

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

function createAccelerometerDevice(
  start: NonNullable<MiniGameAccelerometerHost['startAccelerometer']>,
  stop: NonNullable<MiniGameAccelerometerHost['stopAccelerometer']>,
  attach: NonNullable<MiniGameAccelerometerHost['onAccelerometerChange']>,
  detach: NonNullable<MiniGameAccelerometerHost['offAccelerometerChange']>,
) {
  const active = new Set<{ options: MiniGameAccelerometerOptions, joined: number }>()
  let foreground = 0
  let hardware: 'off' | 'on' | 'unknown' = 'off'
  let finalStopRequested = false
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
    const enabling = active.size !== 0
    if (pending || hardware === (enabling ? 'on' : 'off')) {
      return
    }
    pending = true
    const finalizing = finalStopRequested
    const requestForeground = foreground
    if (!enabling) {
      finalStopRequested = false
      unsubscribe()
    }
    const operation = enabling
      ? request((callbacks) => {
          const interval = active.values().next().value?.options.interval
          start(interval === undefined ? callbacks : { ...callbacks, interval })
        })
      : request(stop)
    void operation.then((success) => {
      if (success) {
        hardware = enabling ? 'on' : 'off'
      }
      else if (!enabling) {
        hardware = 'unknown'
      }
      if (enabling && success && active.size) {
        const emit: Listener = ({ x, y, z }) => {
          const sampleForeground = foreground
          for (const { options, joined } of active) {
            if (listener !== emit || joined > sampleForeground) {
              break
            }
            try {
              options.onSample({ x, y, z })
            }
            catch (error) {
              // 宿主可能在注册时立即给出样本；玩法异常不能使注册失败。
              // eslint-disable-next-line no-console -- 暴露玩法错误，不影响同一传感器的其他订阅者。
              console.error('Mini-game accelerometer sample listener failed', error)
            }
          }
        }
        listener = emit
        try {
          attach(emit)
        }
        catch {
          active.clear()
        }
      }
      pending = false
      const wanted = active.size !== 0
      // 新进入前台的实例可以重试；最后一个实例销毁后只补一次暂停失败的停止。
      const resumedAfterFailure = wanted && !success && requestForeground !== foreground
      const retryFinalStop = !enabling && !success && finalStopRequested && !finalizing
      if (wanted !== enabling || resumedAfterFailure || retryFinalStop) {
        sync()
      }
    })
  }

  return (options: MiniGameAccelerometerOptions) => {
    const subscriber = { options, joined: 0 }
    let activated = false
    let disposed = false
    return {
      setActive(value: boolean) {
        if (disposed || value === active.has(subscriber)) {
          return
        }
        if (value) {
          subscriber.joined = ++foreground
          active.add(subscriber)
          finalStopRequested = false
          activated = true
        }
        else {
          active.delete(subscriber)
        }
        sync()
      },
      dispose() {
        if (!disposed) {
          disposed = true
          active.delete(subscriber)
          if (activated && !active.size) {
            finalStopRequested = true
            sync()
          }
        }
      },
    }
  }
}

const owners = new WeakMap<MiniGameAccelerometerHost, object>()
const devices = new WeakMap<object, ReturnType<typeof createAccelerometerDevice>>()

/** 主机包装对象可不同，原生传感器仍由同一个 SDK 实例控制。 */
export function withAccelerometerOwner(owner: object, host: MiniGameHost): MiniGameHost {
  owners.set(host, owner)
  return host
}

export function createGameAccelerometer(host: MiniGameAccelerometerHost, options: MiniGameAccelerometerOptions) {
  try {
    const { startAccelerometer, stopAccelerometer, onAccelerometerChange, offAccelerometerChange } = host
    if (startAccelerometer && stopAccelerometer && onAccelerometerChange && offAccelerometerChange) {
      const owner = owners.get(host) ?? host
      let device = devices.get(owner)
      if (!device) {
        device = createAccelerometerDevice(startAccelerometer.bind(host), stopAccelerometer.bind(host), onAccelerometerChange.bind(host), offAccelerometerChange.bind(host))
        devices.set(owner, device)
      }
      return device(options)
    }
  }
  catch {
    // 某些宿主访问可选传感器接口时会抛错，不影响游戏入口和其他输入。
  }
}
