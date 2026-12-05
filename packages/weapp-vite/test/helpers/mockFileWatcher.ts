import type { FileWatchChange, FileWatcher, FileWatchReadiness, FileWatchTargets } from '../../src/runtime/watch/fileWatcher/types'
import { EventEmitter } from 'node:events'
import { vi } from 'vitest'

type MockEvent = 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir' | 'ready' | 'error'

/**
 * FileWatcher 测试替身：消费方走 onChange/onError，旧套件仍可按 chokidar 事件名注入。
 */
export function createMockFileWatcher(options: { autoReady?: boolean, resolveReadyOnClose?: boolean } = {}) {
  const events = new EventEmitter()
  // 替身把 emit 覆盖为注入入口，必须保留原始派发引用，否则会自递归。
  const emitEvent = EventEmitter.prototype.emit.bind(events)
  const completion = Promise.withResolvers<FileWatchReadiness>()
  const changeListeners = new Set<(changes: FileWatchChange[]) => void>()
  const errorListeners = new Set<(error: unknown) => void>()
  const pendingAdds: Array<(state: FileWatchReadiness) => void> = []
  let deferNextAdd = false
  let closed = false

  let closing: Promise<void> | undefined
  const settlePendingAdds = (state: FileWatchReadiness) => {
    for (const resolve of pendingAdds.splice(0)) {
      resolve(state)
    }
  }

  const watcher = Object.assign(events, {
    ready: completion.promise,
    addedTargets: [] as FileWatchTargets[],
    updatedTargets: [] as FileWatchTargets[],
    onChange(listener: (changes: FileWatchChange[]) => void) {
      changeListeners.add(listener)
      return () => {
        changeListeners.delete(listener)
      }
    },
    onError(listener: (error: unknown) => void) {
      errorListeners.add(listener)
      return () => {
        errorListeners.delete(listener)
      }
    },
    add: vi.fn(async (targets: FileWatchTargets) => {
      watcher.addedTargets.push(targets)
      if (deferNextAdd && !closed) {
        deferNextAdd = false
        return await new Promise<FileWatchReadiness>((resolve) => {
          pendingAdds.push(resolve)
        })
      }
      return closed ? 'closed' as const : 'ready' as const
    }),
    deferNextAdd() {
      deferNextAdd = true
    },
    updateTargets: vi.fn(async (targets: FileWatchTargets) => {
      watcher.updatedTargets.push(targets)
      return closed ? 'closed' as const : 'ready' as const
    }),
    close: vi.fn(() => {
      // 逻辑关闭必须幂等并复用同一 promise，重复关闭不能产生第二次副作用。
      closing ??= (async () => {
        closed = true
        settlePendingAdds('closed')
        if (options.resolveReadyOnClose !== false) {
          completion.resolve('closed')
        }
        changeListeners.clear()
        errorListeners.clear()
        events.removeAllListeners()
      })()
      return closing
    }),
    emit(event: MockEvent, filePath?: string) {
      emitEvent(event, filePath)
    },
    send(...changes: FileWatchChange[]) {
      for (const listener of [...changeListeners]) {
        listener(changes)
      }
    },
    fail(error: unknown) {
      completion.reject(error)
      for (const listener of [...errorListeners]) {
        listener(error)
      }
    },
  })

  // Object.assign 会求值 getter；关闭状态必须在挂载后定义为访问器。
  Object.defineProperty(watcher, 'isClosed', { get: () => closed })

  const mapEvent = (event: 'add' | 'change' | 'unlink'): FileWatchChange['event'] =>
    event === 'add' ? 'create' : event === 'unlink' ? 'delete' : 'update'
  // 预注册监听，让按 chokidar 事件名检索 handler 的套件保持可用。
  watcher.on('add', (filePath?: string) => {
    if (filePath) {
      for (const listener of [...changeListeners]) {
        listener([{ event: mapEvent('add'), file: filePath, kind: 'file' }])
      }
    }
  })
  watcher.on('change', (filePath?: string) => {
    if (filePath) {
      for (const listener of [...changeListeners]) {
        listener([{ event: mapEvent('change'), file: filePath, kind: 'file' }])
      }
    }
  })
  watcher.on('unlink', (filePath?: string) => {
    if (filePath) {
      for (const listener of [...changeListeners]) {
        listener([{ event: mapEvent('unlink'), file: filePath, kind: 'file' }])
      }
    }
  })
  watcher.on('ready', () => {
    completion.resolve(closed ? 'closed' : 'ready')
    settlePendingAdds(closed ? 'closed' : 'ready')
  })
  watcher.on('error', (error: unknown) => {
    // 首次扫描错误即初始化失败；ready 之后仍只作为运行时错误通知。
    completion.reject(error)
    for (const listener of [...errorListeners]) {
      listener(error)
    }
  })
  if (options.autoReady !== false) {
    queueMicrotask(() => {
      if (!closed) {
        emitEvent('ready')
      }
    })
  }
  return watcher as typeof watcher & FileWatcher
}
