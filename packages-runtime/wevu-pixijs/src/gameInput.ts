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

const releaseGuards = new WeakMap<MiniGameTouchDetails | MiniGameTouchFrame, (pointerId: number) => boolean>()

export function canConfirmRelease(pointerId: number, source?: MiniGameTouchDetails | MiniGameTouchFrame): boolean {
  return source === undefined || releaseGuards.get(source)?.(pointerId) !== false
}

interface TouchIdentity { identifier: number, force?: number }
interface Position { x: number, y: number }
interface TouchPoint extends TouchIdentity { clientX: number, clientY: number }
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

interface TouchStreamOptions<T extends TouchIdentity> extends Omit<InputOptions, 'host' | 'getScale'> {
  canDispatch?: () => boolean
  project: (touch: T, out: Position) => boolean
  snapshot: (touch: T) => T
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

export function createTouchStream<T extends TouchIdentity>({ multiTouch, isRunning, canDispatch, project, snapshot, emit, emitTouch, batchObserver }: TouchStreamOptions<T>) {
  let active: Map<number, ActiveTouch> | undefined
  let generation = 0
  let publishedTouches: readonly MiniGameTouchPoint[] | undefined
  let detached = false
  let delivering = false
  let position: Position | undefined
  let pending: {
    kind: MiniGameInputPhase
    changedTouches: T[]
    timeStamp: number | undefined
    generation: number
  }[] | undefined
  let nextPacket = 0

  function emitFrame(kind: MiniGameInputPhase, changedTouches: MiniGameTouchPoint[], timeStamp?: number, canConfirm?: (pointerId: number) => boolean) {
    const touches = active ? Array.from(active, ([pointerId, { x, y }]) => ({ pointerId, x, y })) : []
    publishedTouches = touches
    const frame = { kind, touches, changedTouches, ...(timeStamp === undefined ? undefined : { timeStamp }) }
    if (!canConfirm) {
      emitTouch?.(frame)
      return
    }
    releaseGuards.set(frame, canConfirm)
    try {
      emitTouch?.(frame)
    }
    finally {
      releaseGuards.delete(frame)
    }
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
    let failures: unknown[] | undefined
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
    catch (error) {
      failures = [error]
    }
    if (emit && contacts) {
      for (const [id, point] of contacts) {
        if (detached) {
          break
        }
        try {
          emit('cancel', point.x, point.y, id, touchDetails(point, point.x, point.y, timeStamp))
        }
        catch (error) {
          if (!failures?.includes(error)) {
            (failures ??= []).push(error)
          }
        }
      }
    }
    if (failures) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'Failed to cancel graphics touches')
    }
  }

  function canConfirmReleaseAt(current: number, pointerId: number): boolean {
    if (current !== generation || !isRunning()) {
      return false
    }
    if (pending) {
      for (let index = nextPacket; index < pending.length; index++) {
        const packet = pending[index]!
        if (packet.generation !== current || (packet.kind !== 'start' && packet.kind !== 'cancel')) {
          continue
        }
        if (packet.kind === 'cancel' && !packet.changedTouches.length) {
          return false
        }
        if (packet.changedTouches.some(touch => touch.identifier === pointerId)) {
          // 同一 ID 的新按下之后，排队的取消属于下一次触摸。
          return packet.kind === 'start'
        }
      }
    }
    return true
  }

  function dispatch(kind: MiniGameInputPhase, changedTouches: ArrayLike<T>, timeStamp?: number) {
    if (!isRunning()) {
      return
    }
    if (canDispatch?.() === false) {
      // 不用旧坐标完成点击，也不能让尚未结束的手势一直保持按下。
      if (kind === 'end' || kind === 'cancel') {
        cancelActive(timeStamp)
      }
      return
    }
    if (kind === 'cancel' && changedTouches.length === 0) {
      cancelActive(timeStamp)
      return
    }
    const current = generation
    // 保持原生事件的派发顺序，但允许尚未确认的手势观察同步切后台、关闭或排队的原生取消。
    const canConfirm = kind === 'end' ? (pointerId: number) => canConfirmReleaseAt(current, pointerId) : undefined
    const changes: MiniGameTouchPoint[] | undefined = emitTouch ? [] : undefined
    for (let index = 0; index < changedTouches.length; index++) {
      const touch = changedTouches[index]!
      if (!isRunning() || generation !== current) {
        break
      }
      const id = touch.identifier
      const point = active?.get(id)
      if (kind === 'start' ? point || (!multiTouch && active?.size) : !point) {
        continue
      }
      const out = position ??= { x: 0, y: 0 }
      const projected = project(touch, out)
      if (!isRunning() || generation !== current) {
        break
      }
      const at = projected ? out : kind === 'end' || kind === 'cancel' ? point : undefined
      if (!at) {
        continue
      }
      const { x, y } = at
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
      if (details && canConfirm) {
        releaseGuards.set(details, canConfirm)
        try {
          emit?.(kind, x, y, id, details)
        }
        finally {
          releaseGuards.delete(details)
        }
      }
      else {
        emit?.(kind, x, y, id, details)
      }
    }
    if (changes?.length && generation === current && isRunning()) {
      emitFrame(kind, changes, timeStamp, canConfirm)
    }
  }

  function drain() {
    if (!pending) {
      return
    }
    try {
      for (const packet of pending) {
        nextPacket++
        if (packet.generation === generation) {
          dispatch(packet.kind, packet.changedTouches, packet.timeStamp)
        }
      }
    }
    finally {
      nextPacket = 0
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

  function receive(kind: MiniGameInputPhase, changedTouches: ArrayLike<T>, timeStamp?: number) {
    if (detached || !isRunning()) {
      return
    }
    if (delivering) {
      // 嵌套监听返回后，宿主可以复用触点对象和数组。
      const touches = Array.from(changedTouches, snapshot)
      pending ??= []
      pending.push({ kind, changedTouches: touches, timeStamp, generation })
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

  return {
    receive,
    cancel,
    clear() {
      detached = true
      generation++
      active?.clear()
      publishedTouches = undefined
    },
  }
}

export function createGameInput({ host, getScale, ...options }: InputOptions) {
  const stream = createTouchStream<TouchPoint>({
    ...options,
    project(touch, out) {
      if (!Number.isFinite(touch.clientX) || !Number.isFinite(touch.clientY)) {
        return false
      }
      const scale = getScale()
      out.x = touch.clientX / scale
      out.y = touch.clientY / scale
      return true
    },
    snapshot: ({ identifier, clientX, clientY, force }) => ({ identifier, clientX, clientY, force }),
  })
  const onStart = ({ changedTouches, timeStamp }: GameTouch) => stream.receive('start', changedTouches, timeStamp)
  const onMove = ({ changedTouches, timeStamp }: GameTouch) => stream.receive('move', changedTouches, timeStamp)
  const onEnd = ({ changedTouches, timeStamp }: GameTouch) => stream.receive('end', changedTouches, timeStamp)
  const onCancel = ({ changedTouches, timeStamp }: GameTouch) => stream.receive('cancel', changedTouches, timeStamp)
  return {
    cancel: stream.cancel,
    attach() {
      host.onTouchStart(onStart)
      host.onTouchMove(onMove)
      host.onTouchEnd(onEnd)
      host.onTouchCancel(onCancel)
    },
    detach(release: (operation: () => void) => void) {
      stream.clear()
      release(() => host.offTouchCancel(onCancel))
      release(() => host.offTouchEnd(onEnd))
      release(() => host.offTouchMove(onMove))
      release(() => host.offTouchStart(onStart))
    },
  }
}
