/** 手柄按键的宿主读数。触摸感应不是所有手柄都支持。 */
export interface MiniGameGamepadButton {
  readonly pressed: boolean
  readonly value: number
  readonly touched?: boolean
}

/** 保留宿主键位、轴值和设备编号，不假定所有设备都使用标准映射。 */
export interface MiniGameGamepad {
  readonly id: string
  readonly index: number | string
  readonly connected: boolean
  readonly axes: readonly number[]
  readonly buttons: readonly MiniGameGamepadButton[]
  readonly mapping?: string
  readonly timestamp?: number
}

/** 保留稀疏槽位；底层可能复用这些对象，需要跨帧比较时请保存所需数值。 */
export type MiniGameGamepads = readonly (MiniGameGamepad | null | undefined)[]

/** 自定义来源遵循浏览器形状；没有设备时也可返回空值。 */
export type ReadMiniGameGamepads = () => MiniGameGamepads | null | undefined

interface NativeGamepad extends Omit<MiniGameGamepad, 'axes' | 'buttons'> {
  readonly axes: readonly unknown[]
  readonly buttons: readonly unknown[]
}

/** 接入微信原生手柄 API 或其他提供浏览器形状读数的宿主。 */
export interface MiniGameGamepadHost {
  getGamepads?: () => readonly (NativeGamepad | null | undefined)[] | null | undefined
}

const emptyGamepads: MiniGameGamepads = Object.freeze([])

export function createGamepadReader(
  isRunning: () => boolean,
  host: MiniGameGamepadHost,
  read?: ReadMiniGameGamepads,
): () => MiniGameGamepads {
  return () => {
    if (!isRunning()) {
      return emptyGamepads
    }
    // 微信运行时遵循浏览器标准；官方 SDK 将 axes 和 buttons 声明为通用对象数组。
    const gamepads = read ? read() : host.getGamepads?.() as MiniGameGamepads | null | undefined
    return isRunning() ? gamepads ?? emptyGamepads : emptyGamepads
  }
}
