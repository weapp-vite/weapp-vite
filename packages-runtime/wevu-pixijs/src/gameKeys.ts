export type MiniGameKeyPhase = 'down' | 'up' | 'cancel'

/** 微信 PC 键盘的原生数据；自定义宿主也可提供重复按键信息。 */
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
) {
  const { onKeyDown, offKeyDown, onKeyUp, offKeyUp } = host
  if (!onKeyDown || !offKeyDown || !onKeyUp || !offKeyUp) {
    return undefined
  }

  let held: Map<string, MiniGameKeyEvent> | undefined
  let watchingDown = false
  let watchingUp = false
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
  return {
    attach() {
      watchingDown = true
      onKeyDown.call(host, down)
      watchingUp = true
      onKeyUp.call(host, up)
    },
    cancel() {
      if (held?.size) {
        try {
          for (const [id, { timeStamp: _originalTimeStamp, ...event }] of held) {
            held.delete(id)
            emit('cancel', event)
          }
        }
        finally {
          held.clear()
        }
      }
    },
    detach() {
      held?.clear()
      if (watchingUp) {
        offKeyUp.call(host, up)
      }
      if (watchingDown) {
        offKeyDown.call(host, down)
      }
    },
  }
}
