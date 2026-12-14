import type { MiniGameInputPhase, MiniGameTouchDetails, MiniGameTouchFrame } from './gameInput'
import { canConfirmRelease } from './gameInput'

const pickingTarget = Symbol('picking target')

export interface TapGestureOptions<T> {
  /** 按下与抬起时在逻辑坐标中拾取目标；未命中返回 undefined。 */
  pick: (x: number, y: number, pointerId: number) => T | undefined
  /** 同一触点在同一目标上抬起时执行；触点坐标为抬起位置。 */
  onTap: (target: T, x: number, y: number, pointerId: number) => void
  /** 新命中的触点按下时为 true；超过拖动阈值、抬起或取消时为 false。先解除按压，再确认轻点。 */
  onPressChange?: (target: T, pressed: boolean, pointerId: number) => void
  /** 从按下位置算起的拖动阈值，默认 8 个逻辑像素。Infinity 只比较目标。 */
  threshold?: number
}

interface Press<T> {
  x: number
  y: number
  target: T | typeof pickingTarget | undefined
  releasing?: boolean
}

/** 生成小游戏 input 回调；按触点识别轻点，不注册监听或接管刷新。 */
export function createTapGesture<T>({ pick, onTap, onPressChange, threshold = 8 }: TapGestureOptions<T>): (kind: MiniGameInputPhase, x: number, y: number, pointerId: number, source?: MiniGameTouchDetails | MiniGameTouchFrame) => void {
  if (threshold !== Infinity && (!Number.isFinite(threshold) || threshold < 0)) {
    throw new RangeError('Tap threshold must be a nonnegative number')
  }
  let presses: Map<number, Press<T>> | undefined
  function release(press: Press<T>, id: number) {
    const target = press.target
    press.target = undefined
    if (target !== undefined && target !== pickingTarget) {
      onPressChange?.(target, false, id)
    }
  }

  function cleanupFailure(active: Map<number, Press<T>>, press: Press<T>, id: number) {
    if (active.get(id) === press) {
      active.delete(id)
      try {
        release(press, id)
      }
      catch {
        // 清理视觉状态的回调也可能失败；不覆盖本次输入的原始错误。
      }
    }
  }

  return (kind, x, y, id, source) => {
    if (kind === 'start') {
      const active = presses ??= new Map()
      if (active.has(id)) {
        return
      }
      const press: Press<T> = { x, y, target: pickingTarget }
      active.set(id, press)
      try {
        const target = pick(x, y, id)
        if (active.get(id) === press && press.target === pickingTarget) {
          press.target = target
          if (target !== undefined) {
            onPressChange?.(target, true, id)
          }
        }
      }
      catch (error) {
        cleanupFailure(active, press, id)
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
      release(press, id)
      return
    }
    if (press.releasing) {
      return
    }
    const target = press.target
    let dragged = false
    if (target !== undefined && threshold !== Infinity) {
      const dx = x - press.x
      const dy = y - press.y
      dragged = (dx !== 0 || dy !== 0) && Math.hypot(dx, dy) >= threshold
    }
    if (kind !== 'end') {
      if (dragged) {
        release(press, id)
      }
      return
    }
    if (dragged || target === undefined || target === pickingTarget) {
      active.delete(id)
      release(press, id)
      return
    }
    // 按按压时的形状确认命中，再清除反馈。期间忽略重复抬起，但仍可取消。
    press.releasing = true
    let released: T | undefined
    try {
      released = pick(x, y, id)
      if (active.get(id) === press) {
        release(press, id)
      }
    }
    catch (error) {
      cleanupFailure(active, press, id)
      throw error
    }
    finally {
      if (active.get(id) === press) {
        active.delete(id)
      }
      else {
        released = undefined
      }
    }
    if (Object.is(released, target) && canConfirmRelease(id, source)) {
      onTap(target, x, y, id)
    }
  }
}
