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

/** 一个游戏正在跟踪的触点，坐标为逻辑像素。 */
export interface MiniGameTouchPoint {
  readonly pointerId: number
  readonly x: number
  readonly y: number
}

/** 同一宿主触摸事件的快照；已抬起或取消的触点只保留在 changedTouches。 */
export interface MiniGameTouchFrame {
  readonly kind: MiniGameInputPhase
  readonly touches: readonly MiniGameTouchPoint[]
  readonly changedTouches: readonly MiniGameTouchPoint[]
  readonly timeStamp?: number
}

interface TouchPoint { identifier: number, clientX: number, clientY: number, force?: number }
export interface GameTouch {
  touches: readonly TouchPoint[]
  changedTouches: readonly TouchPoint[]
  timeStamp?: number
}

export interface InputBatchObserver {
  begin: () => void
  end: (completed: boolean) => void
}

interface InputOptions {
  host: Pick<MiniGameHost, `${'on' | 'off'}Touch${'Start' | 'Move' | 'End' | 'Cancel'}`>
  multiTouch: boolean
  isRunning: () => boolean
  getScale: () => number
  emit?: MiniGame['input']
  emitTouch?: MiniGame['touchInput']
  batchObserver?: InputBatchObserver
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

export function createGameInput({ host, multiTouch, isRunning, getScale, emit, emitTouch, batchObserver }: InputOptions) {
  let active: Map<number, ActiveTouch> | undefined
  let generation = 0
  let publishedTouches: readonly MiniGameTouchPoint[] | undefined
  let detached = false
  let delivering = false
  let pending: {
    kind: MiniGameInputPhase
    changedTouches: TouchPoint[]
    timeStamp: number | undefined
    generation: number
  }[] | undefined

  function emitFrame(kind: MiniGameInputPhase, changedTouches: MiniGameTouchPoint[], timeStamp?: number) {
    const touches = active ? Array.from(active, ([pointerId, { x, y }]) => ({ pointerId, x, y })) : []
    publishedTouches = touches
    emitTouch?.({ kind, touches, changedTouches, ...(timeStamp === undefined ? undefined : { timeStamp }) })
  }

  function cancelActive(timeStamp?: number) {
    // 即使没有触点，等待派发的原生事件也属于上一个布局或前台周期。
    generation++
    const contacts = active
    const published = publishedTouches
    if (!contacts?.size && !published?.length) {
      return
    }
    active = undefined
    publishedTouches = undefined
    try {
      if (emitTouch) {
        const changes = contacts ? Array.from(contacts, ([pointerId, { x, y }]) => ({ pointerId, x, y })) : []
        // 原生 end 的逐指回调可能切后台，此时整批订阅者还没收到被移除的触点。
        for (const point of published ?? []) {
          if (!contacts?.has(point.pointerId)) {
            changes.push(point)
          }
        }
        emitFrame('cancel', changes, timeStamp)
      }
    }
    finally {
      if (emit && contacts) {
        for (const [id, point] of contacts) {
          if (detached) {
            break
          }
          emit('cancel', point.x, point.y, id, touchDetails(point, point.x, point.y, timeStamp))
        }
      }
    }
  }

  function dispatch(kind: MiniGameInputPhase, changedTouches: readonly TouchPoint[], timeStamp?: number) {
    if (!isRunning()) {
      return
    }
    if (kind === 'cancel' && changedTouches.length === 0) {
      cancelActive(timeStamp)
      return
    }
    const current = generation
    const changes: MiniGameTouchPoint[] | undefined = emitTouch ? [] : undefined
    for (const touch of changedTouches) {
      if (!isRunning() || generation !== current) {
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
      const details = emit && touchDetails(contact, x, y, timeStamp, touch.force)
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
      changes?.push({ pointerId: id, x, y })
      emit?.(kind, x, y, id, details)
    }
    if (changes?.length && generation === current && isRunning()) {
      emitFrame(kind, changes, timeStamp)
    }
  }

  function drain() {
    if (pending) {
      for (const packet of pending) {
        if (packet.generation === generation) {
          dispatch(packet.kind, packet.changedTouches, packet.timeStamp)
        }
      }
    }
  }

  function cancel() {
    if (delivering) {
      cancelActive()
      return
    }
    delivering = true
    batchObserver?.begin()
    let completed = false
    try {
      cancelActive()
      drain()
      completed = true
    }
    finally {
      pending = undefined
      delivering = false
      batchObserver?.end(completed)
    }
  }

  function receive(kind: MiniGameInputPhase, { changedTouches, timeStamp }: GameTouch) {
    if (!isRunning()) {
      return
    }
    if (delivering) {
      // 嵌套监听返回后，宿主可以复用触点对象和数组。
      const snapshot = changedTouches.map(({ identifier, clientX, clientY, force }) => ({ identifier, clientX, clientY, force }))
      pending ??= []
      pending.push({ kind, changedTouches: snapshot, timeStamp, generation })
      return
    }
    delivering = true
    batchObserver?.begin()
    let completed = false
    try {
      dispatch(kind, changedTouches, timeStamp)
      drain()
      completed = true
    }
    finally {
      pending = undefined
      delivering = false
      batchObserver?.end(completed)
    }
  }

  const onStart = (event: GameTouch) => receive('start', event)
  const onMove = (event: GameTouch) => receive('move', event)
  const onEnd = (event: GameTouch) => receive('end', event)
  const onCancel = (event: GameTouch) => receive('cancel', event)
  return {
    cancel,
    attach() {
      host.onTouchStart(onStart)
      host.onTouchMove(onMove)
      host.onTouchEnd(onEnd)
      host.onTouchCancel(onCancel)
    },
    detach(release: (operation: () => void) => void) {
      detached = true
      generation++
      active?.clear()
      publishedTouches = undefined
      release(() => host.offTouchCancel(onCancel))
      release(() => host.offTouchEnd(onEnd))
      release(() => host.offTouchMove(onMove))
      release(() => host.offTouchStart(onStart))
    },
  }
}
