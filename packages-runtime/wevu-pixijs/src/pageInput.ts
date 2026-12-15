import type { MiniGame } from './game'
import type { MiniGameInputPhase } from './gameInput'
import { createTouchStream } from './gameInput'

export interface CanvasPointerPosition {
  readonly clientX?: number
  readonly clientY?: number
  readonly x?: number
  readonly y?: number
}

export interface GraphicsCanvasTouch extends CanvasPointerPosition {
  readonly identifier: number
  readonly force?: number
}

/** Canvas 组件触摸事件的公共字段；也支持浏览器 TouchList。 */
export interface GraphicsTouchEvent {
  readonly changedTouches?: ArrayLike<GraphicsCanvasTouch>
  readonly timeStamp?: number
}

/** 普通页面和小游戏可共用同一输入回调；默认跟踪首指。 */
export type GraphicsTouchOptions = Pick<MiniGame, 'input' | 'touchInput' | 'multiTouch'>

export interface GraphicsTouchBinding {
  readonly start: (event: GraphicsTouchEvent) => void
  readonly move: (event: GraphicsTouchEvent) => void
  readonly end: (event: GraphicsTouchEvent) => void
  readonly cancel: (event: GraphicsTouchEvent) => void
  /** 主动结束当前手势，但仍可接收新触点。 */
  readonly reset: () => void
  /** 取消并卸载本次绑定。 */
  readonly dispose: () => void
}

export function projectCanvasTouch(touch: CanvasPointerPosition, left: number | undefined, top: number | undefined, out: { x: number, y: number }): boolean {
  if (touch.x !== undefined && touch.y !== undefined && Number.isFinite(touch.x) && Number.isFinite(touch.y)) {
    out.x = touch.x
    out.y = touch.y
    return true
  }
  if (touch.clientX !== undefined && touch.clientY !== undefined && left !== undefined && top !== undefined) {
    const x = touch.clientX - left
    const y = touch.clientY - top
    if (Number.isFinite(x) && Number.isFinite(y)) {
      out.x = x
      out.y = y
      return true
    }
  }
  return false
}

export function createGraphicsTouchBinding(
  { input, touchInput, multiTouch = false }: GraphicsTouchOptions,
  isCurrent: () => boolean,
  hasCurrentLayout: () => boolean,
  project: (touch: CanvasPointerPosition, out: { x: number, y: number }) => boolean,
  invoke: (operation: () => void) => void,
  remove: () => void,
): GraphicsTouchBinding {
  let stream: ReturnType<typeof createTouchStream<GraphicsCanvasTouch>> | undefined
  const isRunning = () => stream !== undefined && isCurrent()
  stream = createTouchStream<GraphicsCanvasTouch>({
    multiTouch,
    isRunning,
    // 已开始的批次使用同一份布局；嵌套事件出队时须重新核对当前布局。
    canDispatch: hasCurrentLayout,
    emit: input,
    emitTouch: touchInput,
    project: (touch, out) => Number.isFinite(touch.identifier) && project(touch, out),
    snapshot: ({ identifier, clientX, clientY, x, y, force }) => ({ identifier, clientX, clientY, x, y, force }),
  })

  function receive(kind: MiniGameInputPhase, event: GraphicsTouchEvent) {
    const current = stream
    if (current) {
      invoke(() => current.receive(kind, event.changedTouches ?? [], event.timeStamp))
    }
  }

  return {
    start: event => receive('start', event),
    move: event => receive('move', event),
    end: event => receive('end', event),
    cancel: event => receive('cancel', event),
    reset() {
      if (stream) {
        invoke(stream.cancel)
      }
    },
    dispose() {
      const current = stream
      if (!current) {
        return
      }
      stream = undefined
      remove()
      try {
        invoke(current.cancel)
      }
      finally {
        current.clear()
      }
    },
  }
}
