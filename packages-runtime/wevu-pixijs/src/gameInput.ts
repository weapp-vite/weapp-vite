import type { MiniGame, MiniGameHost } from './game'

/** 一次触摸的开始、移动、抬起或取消。 */
export type MiniGameInputPhase = 'start' | 'move' | 'end' | 'cancel'

interface TouchPoint { identifier: number, clientX: number, clientY: number }
export interface GameTouch {
  touches: readonly TouchPoint[]
  changedTouches: readonly TouchPoint[]
}

interface InputOptions {
  host: MiniGameHost
  multiTouch: boolean
  isRunning: () => boolean
  getScale: () => number
  emit: NonNullable<MiniGame['input']>
}

export function createGameInput({ host, multiTouch, isRunning, getScale, emit }: InputOptions) {
  let active: Map<number, { x: number, y: number }> | undefined

  function cancel() {
    if (!active?.size) {
      return
    }
    try {
      for (const [id, point] of active) {
        active.delete(id)
        emit('cancel', point.x, point.y, id)
      }
    }
    finally {
      active.clear()
    }
  }

  function dispatch(kind: MiniGameInputPhase, { changedTouches }: GameTouch) {
    if (!isRunning()) {
      return
    }
    if (kind === 'cancel' && changedTouches.length === 0) {
      cancel()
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
      if (kind === 'start') {
        active ??= new Map()
        active.set(id, { x, y })
      }
      else if (kind === 'end' || kind === 'cancel') {
        active?.delete(id)
      }
      else if (point) {
        point.x = x
        point.y = y
      }
      emit(kind, x, y, id)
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
