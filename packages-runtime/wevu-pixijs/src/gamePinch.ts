import type { MiniGame } from './game'
import type { MiniGameTouchFrame, MiniGameTouchPoint } from './gameInput'

interface PinchSetupOptions {
  singleInput?: NonNullable<MiniGame['input']>
  /** 双指配对时调用；可在这里记录当前缩放。 */
  onPinchStart?: () => void
}

/** 识别双指捏合，也可把未被捏合接管的首指交给普通 input。 */
export interface PinchGestureOptions extends PinchSetupOptions {
  /** 距离相对配对时的倍率及当前中心点；中心使用游戏逻辑像素。 */
  onPinch: (scale: number, centerX: number, centerY: number) => void
}

/** 同一批触点同时用于缩放、平移和旋转。 */
export interface PinchTransformOptions extends PinchSetupOptions {
  onPinch?: never
  /** 在原有缩放和中心点之外报告本次转角（弧度，顺时针为正）；触点重合时转角为 0。 */
  onTransform: (scale: number, centerX: number, centerY: number, rotationDelta: number) => void
}

function distance(a: MiniGameTouchPoint, b: MiniGameTouchPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function direction(a: MiniGameTouchPoint, b: MiniGameTouchPoint): number {
  return Math.atan2(b.y - a.y, b.x - a.x)
}

/** 接在 touchInput 上。配对后取消单指，所有触点离开前不恢复单指或改配。 */
export function createPinchGesture(options: PinchGestureOptions | PinchTransformOptions): NonNullable<MiniGame['touchInput']> {
  const { singleInput, onPinchStart, onPinch } = options
  // 保留旧调用的优先级，包括携带其他回调的共享配置对象。
  const onTransform = !onPinch && 'onTransform' in options ? options.onTransform : undefined
  let single: number | undefined
  let first: number | undefined
  let second: number | undefined
  let pinching = false
  let initialDistance = 0
  let lastAngle: number | undefined

  return ({ kind, touches, changedTouches }: MiniGameTouchFrame) => {
    if (pinching) {
      if (!touches.length) {
        first = second = undefined
        pinching = false
        return
      }
      if (first === undefined || second === undefined) {
        return
      }
      const a = touches.find(point => point.pointerId === first)
      const b = touches.find(point => point.pointerId === second)
      if (!a || !b) {
        first = second = undefined
      }
      else if (kind === 'move' && changedTouches.some(point => point.pointerId === first || point.pointerId === second)) {
        const spread = distance(a, b)
        if (!initialDistance) {
          initialDistance = spread
        }
        if (initialDistance > 0) {
          const scale = spread / initialDistance
          const centerX = (a.x + b.x) / 2
          const centerY = (a.y + b.y) / 2
          if (onTransform) {
            const angle = spread > 0 ? direction(a, b) : undefined
            let delta = angle === undefined || lastAngle === undefined ? 0 : angle - lastAngle
            if (delta > Math.PI) {
              delta -= 2 * Math.PI
            }
            else if (delta < -Math.PI) {
              delta += 2 * Math.PI
            }
            lastAngle = angle
            onTransform(scale, centerX, centerY, delta)
          }
          else {
            onPinch!(scale, centerX, centerY)
          }
        }
      }
      return
    }
    if (kind === 'start' && touches.length > 1) {
      const a = touches[0]!
      const b = touches[1]!
      const canceled = single === undefined ? undefined : touches.find(point => point.pointerId === single)
      single = undefined
      first = a.pointerId
      second = b.pointerId
      initialDistance = distance(a, b)
      lastAngle = onTransform && initialDistance > 0 ? direction(a, b) : undefined
      pinching = true
      if (canceled) {
        singleInput?.('cancel', canceled.x, canceled.y, canceled.pointerId)
      }
      onPinchStart?.()
      return
    }
    if (!singleInput) {
      return
    }
    if (kind === 'start' && single === undefined) {
      single = changedTouches[0]?.pointerId
    }
    if (single !== undefined) {
      const point = changedTouches.find(point => point.pointerId === single)
      if (point) {
        if (kind === 'end' || kind === 'cancel') {
          single = undefined
        }
        singleInput(kind, point.x, point.y, point.pointerId)
      }
    }
  }
}
