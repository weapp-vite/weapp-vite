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

type RestoreQueue = (run: () => void) => () => void

const restoreQueues = Symbol.for('@wevu/echarts/canvas-restore-queues')

function createRestoreQueue(): RestoreQueue {
  const pending = new Map<symbol, () => void>()
  let timer: ReturnType<typeof setTimeout> | undefined

  function restore() {
    const [id, run] = pending.entries().next().value!
    pending.delete(id)
    // 先交接定时器，恢复过程中即使取消、重新入队或抛错也不会阻塞其他实例。
    timer = pending.size ? setTimeout(restore, 16) : undefined
    run()
  }

  return (run: () => void) => {
    const id = Symbol('canvas-restore')
    pending.set(id, run)
    timer ??= setTimeout(restore, 16)
    return () => {
      if (pending.delete(id) && !pending.size) {
        clearTimeout(timer)
        timer = undefined
      }
    }
  }
}

/** 回收后可能已无告警订阅。独立分包按宿主共享恢复队列，每 16ms 只启动一个画布。 */
export function enqueueCanvasRestore(run: () => void): () => void {
  const scope = globalThis as typeof globalThis & { wx?: MemoryHost, [restoreQueues]?: WeakMap<object, RestoreQueue> }
  const host = scope.wx ?? scope
  const queues = scope[restoreQueues] ??= new WeakMap<object, RestoreQueue>()
  let enqueue = queues.get(host)
  if (!enqueue) {
    enqueue = createRestoreQueue()
    queues.set(host, enqueue)
  }
  return enqueue(run)
}

export type PressureLevel = 0 | 1 | 2

/** 只观察实际绘制耗时。等级和冷却属于组件，替换渲染器不重启降级策略。 */
export function createRenderPressure(onChange: (level: PressureLevel) => void) {
  let zr: ZRenderInstance | undefined
  let level: PressureLevel = 0
  let locked = false
  let slow = 0
  let fast = 0
  let cooldown = 0

  function change(next: PressureLevel, hold = 30) {
    slow = fast = 0
    cooldown = hold
    if (level !== next) {
      level = next
      onChange(next)
    }
  }

  function rendered({ elapsedTime }: { elapsedTime: number }) {
    if (!Number.isFinite(elapsedTime) || elapsedTime < 0) {
      slow = fast = 0
      return
    }
    if (cooldown) {
      cooldown--
      return
    }
    // 连续超出 60 帧预算才降一级；恢复要求更长时间、至少一半预算的余量。
    slow = level < 2 && elapsedTime > 1000 / 60 ? slow + 1 : 0
    fast = level > 0 && elapsedTime <= 1000 / 120 ? fast + 1 : 0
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
