import type { InputBatchObserver } from './gameInput'

export type MiniGameKeyPhase = 'down' | 'up' | 'cancel'

/** 宿主的实体键盘数据，保留原生键位、字符和已提供的修饰键。 */
export interface MiniGameNativeKeyEvent {
  readonly key: string
  readonly code: string
  /** 原样转发宿主提供的修饰键值。 */
  readonly altKey?: boolean | string
  readonly shiftKey?: boolean | string
  readonly timeStamp?: number
  readonly repeat?: boolean
}

/** 按住同一物理键的后续 down 会标为 repeat；程序触发的 cancel 没有原生时间戳。 */
export interface MiniGameKeyEvent extends MiniGameNativeKeyEvent {
  readonly repeat: boolean
}

type KeyListener = (event: MiniGameNativeKeyEvent) => void

/** 只有同时支持按下、松开及对应解绑的宿主才注册键盘。 */
export interface MiniGameKeyboardHost {
  onKeyDown?: (listener: KeyListener) => void
  offKeyDown?: (listener: KeyListener) => void
  onKeyUp?: (listener: KeyListener) => void
  offKeyUp?: (listener: KeyListener) => void
  /** 有独立键盘焦点的宿主可成对提供，失焦时取消仍按住的键。 */
  onKeyBlur?: (listener: () => void) => void
  offKeyBlur?: (listener: () => void) => void
}

function snapshotKey(event: MiniGameNativeKeyEvent, repeat: boolean): MiniGameKeyEvent {
  const { key, code, altKey, shiftKey, timeStamp } = event
  const snapshot: { -readonly [K in keyof MiniGameKeyEvent]: MiniGameKeyEvent[K] } = { key, code, repeat }
  if (altKey !== undefined) {
    snapshot.altKey = altKey
  }
  if (shiftKey !== undefined) {
    snapshot.shiftKey = shiftKey
  }
  if (timeStamp !== undefined) {
    snapshot.timeStamp = timeStamp
  }
  return snapshot
}

export function createGameKeys(
  host: MiniGameKeyboardHost,
  isRunning: () => boolean,
  emit: (phase: MiniGameKeyPhase, event: MiniGameKeyEvent) => void,
  batchObserver?: InputBatchObserver,
) {
  const { onKeyDown, offKeyDown, onKeyUp, offKeyUp, onKeyBlur, offKeyBlur } = host
  if (!onKeyDown || !offKeyDown || !onKeyUp || !offKeyUp) {
    return undefined
  }

  let held: Map<string, MiniGameKeyEvent> | undefined
  let watchingDown = false
  let watchingUp = false
  let watchingBlur = false
  function down(event: MiniGameNativeKeyEvent) {
    if (!isRunning()) {
      return
    }
    const id = event.code || event.key
    const repeat = held?.has(id) ?? false
    if (!repeat && event.repeat) {
      return
    }
    const snapshot = snapshotKey(event, repeat)
    if (!repeat) {
      (held ??= new Map()).set(id, snapshot)
    }
    emit('down', snapshot)
  }
  function up(event: MiniGameNativeKeyEvent) {
    if (!isRunning() || !held) {
      return
    }
    const id = event.code || event.key
    const press = held.get(id)
    if (!press || (press.timeStamp !== undefined && event.timeStamp !== undefined && event.timeStamp < press.timeStamp)) {
      return
    }
    held.delete(id)
    emit('up', snapshotKey(event, false))
  }
  function cancel() {
    if (held?.size) {
      batchObserver?.begin()
      let completed = false
      try {
        for (const [id, { timeStamp: _originalTimeStamp, ...event }] of held) {
          held.delete(id)
          emit('cancel', event)
        }
        completed = true
      }
      finally {
        held.clear()
        batchObserver?.end(completed)
      }
    }
  }
  return {
    attach() {
      watchingDown = true
      onKeyDown.call(host, down)
      watchingUp = true
      onKeyUp.call(host, up)
      if (onKeyBlur && offKeyBlur) {
        watchingBlur = true
        onKeyBlur.call(host, cancel)
      }
    },
    cancel,
    detach(release: (operation: () => void) => void) {
      held?.clear()
      if (watchingBlur) {
        release(() => offKeyBlur?.call(host, cancel))
      }
      if (watchingUp) {
        release(() => offKeyUp.call(host, up))
      }
      if (watchingDown) {
        release(() => offKeyDown.call(host, down))
      }
    },
  }
}
