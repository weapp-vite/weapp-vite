import type { MiniGame, MiniGameHost } from './game'

/** 一次触摸的开始、移动、抬起或取消。 */
export type MiniGameInputPhase = 'start' | 'move' | 'end' | 'cancel'

/** 触点在本次手势内的位置变化，单位为游戏逻辑像素。 */
export interface MiniGameTouchDetails {
  readonly startX: number
  readonly startY: number
  /** 相对上一次事件的位置变化；开始时或无新位置的取消事件中为 0。 */
  readonly deltaX: number
  readonly deltaY: number
  /** 原样保留微信事件的时间戳；库触发的取消没有原生时间戳。 */
  readonly timeStamp?: number
  /** 原生触点上报的压力；不支持压力的设备不提供。 */
  readonly force?: number
}

interface TouchPoint { identifier: number, clientX: number, clientY: number, force?: number }
export interface GameTouch {
  touches: readonly TouchPoint[]
  changedTouches: readonly TouchPoint[]
  timeStamp?: number
}

interface InputOptions {
  host: MiniGameHost
  multiTouch: boolean
  isRunning: () => boolean
  getScale: () => number
  emit: NonNullable<MiniGame['input']>
}

interface ActiveTouch {
  x: number
  y: number
  startX: number
  startY: number
}

function touchDetails(point: ActiveTouch, x: number, y: number, timeStamp?: number, force?: number): MiniGameTouchDetails {
  const details: { -readonly [K in keyof MiniGameTouchDetails]: MiniGameTouchDetails[K] } = {
    startX: point.startX,
    startY: point.startY,
    deltaX: x - point.x,
    deltaY: y - point.y,
  }
  if (timeStamp !== undefined) {
    details.timeStamp = timeStamp
  }
  if (force !== undefined) {
    details.force = force
  }
  return details
}

export function createGameInput({ host, multiTouch, isRunning, getScale, emit }: InputOptions) {
  let active: Map<number, ActiveTouch> | undefined

  function cancel(timeStamp?: number) {
    if (!active?.size) {
      return
    }
    try {
      for (const [id, point] of active) {
        active.delete(id)
        emit('cancel', point.x, point.y, id, touchDetails(point, point.x, point.y, timeStamp))
      }
    }
    finally {
      active.clear()
    }
  }

  function dispatch(kind: MiniGameInputPhase, { changedTouches, timeStamp }: GameTouch) {
    if (!isRunning()) {
      return
    }
    if (kind === 'cancel' && changedTouches.length === 0) {
      cancel(timeStamp)
      return
    }
    for (const touch of changedTouches) {
      if (!isRunning()) {
        break
      }
      const id = touch.identifier
      const point = active?.get(id)
      if (kind === 'start' ? point || (!multiTouch && active?.size) : !point) {
        continue
      }
      const scale = getScale()
      const x = touch.clientX / scale
      const y = touch.clientY / scale
      const contact = point ?? { x, y, startX: x, startY: y }
      const details = touchDetails(contact, x, y, timeStamp, touch.force)
      if (kind === 'start') {
        active ??= new Map()
        active.set(id, contact)
      }
      else if (kind === 'end' || kind === 'cancel') {
        active?.delete(id)
      }
      else {
        contact.x = x
        contact.y = y
      }
      emit(kind, x, y, id, details)
    }
  }

  const onStart = (event: GameTouch) => dispatch('start', event)
  const onMove = (event: GameTouch) => dispatch('move', event)
  const onEnd = (event: GameTouch) => dispatch('end', event)
  const onCancel = (event: GameTouch) => dispatch('cancel', event)
  return {
    cancel,
    attach() {
      host.onTouchStart(onStart)
      host.onTouchMove(onMove)
      host.onTouchEnd(onEnd)
      host.onTouchCancel(onCancel)
    },
    detach() {
      active?.clear()
      host.offTouchCancel(onCancel)
      host.offTouchEnd(onEnd)
      host.offTouchMove(onMove)
      host.offTouchStart(onStart)
    },
  }
}
