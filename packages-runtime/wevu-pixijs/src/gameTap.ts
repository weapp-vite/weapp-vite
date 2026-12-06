import type { MiniGameInputPhase } from './gameInput'

const pickingTarget = Symbol('picking target')

export interface TapGestureOptions<T> {
  /** 按下与抬起时在逻辑坐标中拾取目标；未命中返回 undefined。 */
  pick: (x: number, y: number, pointerId: number) => T | undefined
  /** 同一触点在同一目标上抬起时执行；触点坐标为抬起位置。 */
  onTap: (target: T, x: number, y: number, pointerId: number) => void
  /** 从按下位置算起的拖动阈值，默认 8 个逻辑像素。Infinity 只比较目标。 */
  threshold?: number
}

interface Press<T> {
  x: number
  y: number
  target: T | typeof pickingTarget | undefined
}

/** 生成小游戏 input 回调；按触点识别轻点，不注册监听或接管刷新。 */
export function createTapGesture<T>({ pick, onTap, threshold = 8 }: TapGestureOptions<T>): (kind: MiniGameInputPhase, x: number, y: number, pointerId: number) => void {
  if (threshold !== Infinity && (!Number.isFinite(threshold) || threshold < 0)) {
    throw new RangeError('Tap threshold must be a nonnegative number')
  }
  let presses: Map<number, Press<T>> | undefined
  return (kind, x, y, id) => {
    if (kind === 'start') {
      const active = presses ??= new Map()
      if (active.has(id)) {
        return
      }
      const press: Press<T> = { x, y, target: pickingTarget }
      active.set(id, press)
      try {
        const target = pick(x, y, id)
        if (press.target === pickingTarget) {
          press.target = target
        }
      }
      catch (error) {
        if (active.get(id) === press) {
          active.delete(id)
        }
        throw error
      }
      return
    }
    const active = presses
    const press = active?.get(id)
    if (!active || !press) {
      return
    }
    if (kind === 'cancel') {
      active.delete(id)
      return
    }
    if (press.target !== undefined && threshold !== Infinity) {
      const dx = x - press.x
      const dy = y - press.y
      if ((dx !== 0 || dy !== 0) && Math.hypot(dx, dy) >= threshold) {
        press.target = undefined
      }
    }
    if (kind !== 'end') {
      return
    }
    const target = press.target
    if (target === undefined || target === pickingTarget) {
      active.delete(id)
      return
    }
    // 先使触点失去触发资格，避免自定义拾取重入时二次确认。
    press.target = undefined
    let released: T | undefined
    try {
      released = pick(x, y, id)
    }
    finally {
      if (active.get(id) === press) {
        active.delete(id)
      }
      else {
        released = undefined
      }
    }
    if (Object.is(released, target)) {
      onTap(target, x, y, id)
    }
  }
}
