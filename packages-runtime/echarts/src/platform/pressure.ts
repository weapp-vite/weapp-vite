import type { ZRenderInstance } from '../types'

interface MemoryHost {
  onMemoryWarning?: (listener: () => void) => void
  offMemoryWarning?: (listener: () => void) => void
}

interface MemoryTarget {
  isVisible: () => boolean
  release: () => void
  degrade: () => void
}

interface MemoryPool {
  targets: Map<symbol, MemoryTarget>
  warn: () => void
}

const memoryPools = Symbol.for('@wevu/echarts/memory-pools')

function createMemoryPool(): MemoryPool {
  const targets = new Map<symbol, MemoryTarget>()

  function warn() {
    // 回收可能同步卸载其他组件。固定本轮名单，执行前再确认订阅仍有效。
    const hidden: symbol[] = []
    const visible: symbol[] = []
    for (const [id, target] of targets) {
      const queue = target.isVisible() ? visible : hidden
      queue.push(id)
    }
    let failure: unknown
    for (const action of ['release', 'degrade'] as const) {
      for (const id of action === 'release' ? hidden : visible) {
        try {
          targets.get(id)?.[action]()
        }
        catch (error) {
          // 单个实例清理失败不能阻止其他画布释放资源。
          failure ??= error
        }
      }
    }
    if (failure !== undefined) {
      throw failure
    }
  }
  return { targets, warn }
}

/** 同一微信宿主的独立分包共用一个告警监听；不持有已退订组件的回调。 */
export function subscribeMemoryWarning(target: MemoryTarget) {
  const scope = globalThis as typeof globalThis & { wx?: MemoryHost, [memoryPools]?: WeakMap<MemoryHost, MemoryPool> }
  const wx = scope.wx
  if (typeof wx?.onMemoryWarning !== 'function') {
    return
  }
  const pools = scope[memoryPools] ??= new WeakMap<MemoryHost, MemoryPool>()
  let pool = pools.get(wx)
  if (!pool) {
    pool = createMemoryPool()
    wx.onMemoryWarning(pool.warn)
    pools.set(wx, pool)
  }
  const { targets, warn } = pool
  const id = Symbol('canvas-memory-target')
  targets.set(id, target)
  return () => {
    // 没有 off 的旧宿主保留空池供下次复用，避免重复注册。
    if (targets.delete(id) && !targets.size && typeof wx.offMemoryWarning === 'function') {
      wx.offMemoryWarning(warn)
      pools.delete(wx)
    }
  }
}

interface RestoreQueue {
  enqueue: (run: () => void) => () => void
  sample: (elapsedTime: number) => void
}

const restoreQueues = Symbol.for('@wevu/echarts/canvas-restore-queues')
const frameMs = 16
const maxFrames = 4

function createRestoreQueue(): RestoreQueue {
  const pending = new Map<symbol, () => void>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let interval = 1
  let waited = 0
  let lastSlow = 0

  function sample(elapsedTime: number) {
    if (elapsedTime > frameMs) {
      interval = Math.min(maxFrames, Math.ceil(elapsedTime / frameMs))
      lastSlow = Date.now()
    }
    else if (interval > 1) {
      interval--
    }
  }

  function restore() {
    // 逐帧检查，已排队的任务也能响应异步首绘。连续慢帧不重置等待，空闲后旧样本失效。
    if (interval > 1 && Date.now() - lastSlow >= 250) {
      interval = 1
    }
    waited++
    if (waited < interval) {
      timer = setTimeout(restore, frameMs)
      return
    }
    waited = 0
    const [id, run] = pending.entries().next().value!
    pending.delete(id)
    // 先交接定时器，恢复过程中即使取消、重新入队或抛错也不会阻塞其他实例。
    timer = pending.size ? setTimeout(restore, frameMs) : undefined
    run()
  }

  function enqueue(run: () => void) {
    const id = Symbol('canvas-restore')
    pending.set(id, run)
    timer ??= setTimeout(restore, frameMs)
    return () => {
      if (pending.delete(id) && !pending.size) {
        clearTimeout(timer)
        timer = undefined
        waited = 0
      }
    }
  }
  return { enqueue, sample }
}

function getRestoreQueue() {
  const scope = globalThis as typeof globalThis & { wx?: MemoryHost, [restoreQueues]?: WeakMap<object, RestoreQueue> }
  const host = scope.wx ?? scope
  const queues = scope[restoreQueues] ??= new WeakMap<object, RestoreQueue>()
  let queue = queues.get(host)
  if (!queue) {
    queue = createRestoreQueue()
    queues.set(host, queue)
  }
  return queue
}

/** 记录当前宿主同步初始化和首次设置配置的总耗时（毫秒），不含等待画布或分包的时间。 */
export function recordCanvasCreation(elapsedTime: number): void {
  if (Number.isFinite(elapsedTime) && elapsedTime >= 0) {
    getRestoreQueue().sample(elapsedTime)
  }
}

/** 独立分包按宿主共享恢复队列，按近期创建和绘制耗时每 1 到 4 帧启动一个画布。 */
export function enqueueCanvasRestore(run: () => void): () => void {
  return getRestoreQueue().enqueue(run)
}

export type PressureLevel = 0 | 1 | 2

/** 结合绘制成本与连续帧节奏判定压力，换画布只清除当前采样窗口。 */
export function createRenderPressure(onChange: (level: PressureLevel) => void) {
  const queue = getRestoreQueue()
  let zr: ZRenderInstance | undefined
  let level: PressureLevel = 0
  let locked = false
  let slow = 0
  let fast = 0
  let cooldown = 0
  let previous = 0
  let frames = 0
  let duration = 0
  let late = 0
  let onTime = 0

  function resetCadence() {
    previous = frames = duration = late = onTime = 0
  }

  function change(next: PressureLevel, hold = 30) {
    slow = fast = 0
    cooldown = hold
    resetCadence()
    if (level !== next) {
      level = next
      onChange(next)
    }
  }

  function rendered({ elapsedTime }: { elapsedTime: number }) {
    if (!Number.isFinite(elapsedTime) || elapsedTime < 0) {
      slow = fast = 0
      resetCadence()
      return
    }
    queue.sample(elapsedTime)
    if (cooldown) {
      cooldown--
      return
    }
    const now = Date.now()
    const gap = previous ? now - previous : 0
    previous = now
    // 按本级目标帧率判断。要求同时出现正常帧与掉帧，避免把低频数据源误认作卡顿。
    const target = level === 0 ? 1000 / 60 : level === 1 ? 1000 / 30 : 50
    if (gap < 0 || gap >= 250) {
      resetCadence()
      previous = now
      fast = slow = 0
    }
    // 限帧后，宿主帧源与目标时钟之间的抖动不代表像素压力，不据此重建画布。
    else if (level === 0 && gap > 0) {
      frames++
      duration += gap
      if (gap <= target * 1.2) {
        onTime++
      }
      else if (gap >= target * 1.75) {
        late++
      }
      if (frames === 24) {
        const fps = 1000 * frames / duration
        const stalled = onTime >= 6 && late >= 3 && fps < 60 * 0.82
        frames = duration = late = onTime = 0
        if (stalled) {
          change(1)
          return
        }
      }
    }
    // 即便单次绘制便宜，持续丢帧时也不能升档。
    slow = level < 2 && elapsedTime > 1000 / 60 ? slow + 1 : 0
    fast = level > 0 && gap <= target * 1.65 && elapsedTime <= 1000 / 120 ? fast + 1 : 0
    if (slow === 8) {
      change(level === 0 ? 1 : 2)
    }
    else if (fast === 120) {
      change(level === 2 ? 1 : 0)
    }
  }

  function bind(next?: ZRenderInstance) {
    if (next === zr) {
      return
    }
    slow = fast = 0
    resetCadence()
    if (!locked) {
      zr?.off('rendered', rendered)
      next?.on('rendered', rendered)
    }
    zr = next
  }

  function memoryWarning() {
    if (!locked) {
      // 绘制变快不代表内存已经恢复，等显式重置后再采样。
      locked = true
      zr?.off('rendered', rendered)
      change(2)
    }
  }

  function reset() {
    if (locked) {
      locked = false
      zr?.on('rendered', rendered)
    }
    change(0, 0)
  }

  return {
    get level() { return level },
    bind,
    memoryWarning,
    reset,
  }
}
