interface MousePosition {
  readonly x: number
  readonly y: number
  readonly timeStamp: number
}

/** 游戏逻辑坐标和宿主原始移动量。 */
export interface MiniGameMouseMoveEvent extends MousePosition {
  readonly movementX: number
  readonly movementY: number
}

/** 游戏逻辑坐标和原生键值（微信的 0/1/2 为左/中/右）。 */
export interface MiniGameMouseButtonEvent extends MousePosition {
  readonly button: number
}

/** 滚轮位置派发时使用游戏逻辑坐标，滚动量和时间戳保持宿主原值。 */
export interface MiniGameWheelEvent extends MousePosition {
  readonly deltaX: number
  readonly deltaY: number
  readonly deltaZ: number
  /** 宿主明确提供的滚动单位：浏览器 0 为像素、1 为行、2 为页。未知时省略。 */
  readonly deltaMode?: number
}

type Listener<T> = (event: T) => void
type Subscription<T> = (listener: Listener<T>) => void

/** 只实现需要的鼠标动作，不生成触点或接管帧循环。 */
export interface MiniGameMouseInput {
  move?: Listener<MiniGameMouseMoveEvent>
  down?: Listener<MiniGameMouseButtonEvent>
  up?: Listener<MiniGameMouseButtonEvent>
}

/** 宿主使用窗口坐标上报事件，各能力的监听和解绑需要成对提供。 */
export interface MiniGameMouseHost {
  onMouseMove?: Subscription<MiniGameMouseMoveEvent>
  offMouseMove?: Subscription<MiniGameMouseMoveEvent>
  onMouseDown?: Subscription<MiniGameMouseButtonEvent>
  offMouseDown?: Subscription<MiniGameMouseButtonEvent>
  onMouseUp?: Subscription<MiniGameMouseButtonEvent>
  offMouseUp?: Subscription<MiniGameMouseButtonEvent>
  onWheel?: Subscription<MiniGameWheelEvent>
  offWheel?: Subscription<MiniGameWheelEvent>
}

function mapMove({ x, y, movementX, movementY, timeStamp }: MiniGameMouseMoveEvent, scale: number): MiniGameMouseMoveEvent {
  return { x: x / scale, y: y / scale, movementX, movementY, timeStamp }
}

function mapButton({ x, y, button, timeStamp }: MiniGameMouseButtonEvent, scale: number): MiniGameMouseButtonEvent {
  return { x: x / scale, y: y / scale, button, timeStamp }
}

function mapWheel({ x, y, deltaX, deltaY, deltaZ, deltaMode, timeStamp }: MiniGameWheelEvent, scale: number): MiniGameWheelEvent {
  const mapped: Omit<MiniGameWheelEvent, 'deltaMode'> & { deltaMode?: number } = {
    x: x / scale,
    y: y / scale,
    deltaX,
    deltaY,
    deltaZ,
    timeStamp,
  }
  if (deltaMode !== undefined) {
    mapped.deltaMode = deltaMode
  }
  return mapped
}

export function createGameMouse(
  host: MiniGameMouseHost,
  mouse: MiniGameMouseInput | undefined,
  wheel: Listener<MiniGameWheelEvent> | undefined,
  canDeliver: () => boolean,
  getScale: () => number,
) {
  let disposers: (() => void)[] | undefined
  let listening = true

  function subscribe<T extends MousePosition>(emit: Listener<T>, on: Subscription<T> | undefined, off: Subscription<T> | undefined, map: (event: T, scale: number) => T) {
    if (!on || !off) {
      return
    }
    const listener = (event: T) => {
      if (listening && canDeliver()) {
        emit(map(event, getScale()))
      }
    }
    // 注册抛错前也可能已保存回调；先登记解绑以便启动失败时回收。
    const owned = disposers ??= []
    owned.push(() => off.call(host, listener))
    on.call(host, listener)
  }

  function detach() {
    listening = false
    const owned = disposers
    disposers = undefined
    let failure: { error: unknown } | undefined
    while (owned?.length) {
      try {
        owned.pop()!()
      }
      catch (error) {
        failure ??= { error }
      }
    }
    if (failure) {
      throw failure.error
    }
  }

  return {
    attach() {
      try {
        if (mouse?.move) {
          subscribe(mouse.move.bind(mouse), host.onMouseMove, host.offMouseMove, mapMove)
        }
        if (mouse?.down) {
          subscribe(mouse.down.bind(mouse), host.onMouseDown, host.offMouseDown, mapButton)
        }
        if (mouse?.up) {
          subscribe(mouse.up.bind(mouse), host.onMouseUp, host.offMouseUp, mapButton)
        }
        if (wheel) {
          subscribe(wheel, host.onWheel, host.offWheel, mapWheel)
        }
      }
      catch (error) {
        try {
          detach()
        }
        catch {
          // 先归还输入监听，再由游戏清理宿主；解绑失败不覆盖注册错误。
        }
        throw error
      }
    },
    detach,
  }
}
