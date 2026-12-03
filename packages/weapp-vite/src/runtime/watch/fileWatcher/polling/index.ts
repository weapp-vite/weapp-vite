/* eslint-disable ts/no-use-before-define -- 状态机与轮询调度互为递归，保持自然阅读顺序 */
import type { FileWatchChange, FileWatcher, FileWatchOptions, FileWatchReadiness, FileWatchTargets } from '../types'
import type { Scan, ScanEntry } from './scan'
import path from 'node:path'
import { resolvePollingWatchOptions } from '../../options'
import { createScanner } from './scan'

const DEFAULT_POLL_INTERVAL_MS = 100

interface PendingChange {
  change: FileWatchChange['event']
  signature: string
  since: number
}

function normalizeTargets(targets: FileWatchTargets): string[] {
  return (Array.isArray(targets) ? targets : [targets]).map(target => path.resolve(target))
}

function isWithin(parent: string, child: string) {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

/**
 * 无宿主 watcher 时的轮询实现：按固定间隔扫描目标根，用稳定窗口合并批量变化。
 *
 * 目标可以是文件、目录或尚不存在的路径；缺失目标在后续扫描中重新探测，不会递归无关祖先分支。
 */
export function createPollingFileWatcher(
  config: Parameters<typeof resolvePollingWatchOptions>[0],
  targets: FileWatchTargets,
  options: FileWatchOptions,
): FileWatcher {
  const configuredInterval = resolvePollingWatchOptions(config).interval
  const interval = typeof configuredInterval === 'number' && Number.isFinite(configuredInterval)
    ? Math.max(10, configuredInterval)
    : DEFAULT_POLL_INTERVAL_MS
  const stability = Math.max(0, options.stability?.threshold ?? 0)
  const completion = Promise.withResolvers<FileWatchReadiness>()
  const changeListeners = new Set<(changes: FileWatchChange[]) => void>()
  const errorListeners = new Set<(error: unknown) => void>()
  const reportedErrors = new Set<string>()
  const pending = new Map<string, PendingChange>()
  const pendingKinds = new Map<string, FileWatchChange['kind']>()
  let activeTargets = [...new Set(normalizeTargets(targets))]
  const scan = createScanner(options, () => activeTargets)
  let stable: Scan = new Map()
  let closed = false
  let closing: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let work = Promise.resolve()

  /** 扫描、重基线与定时轮询共用同一队列，避免并发读写 stable/pending。 */
  const run = <T>(task: () => Promise<T> | T): Promise<T> => {
    const next = work.then(task, task)
    work = next.then(() => {}, () => {})
    return next
  }

  const report = (error: unknown) => {
    const failure = error instanceof Error ? error : new Error(String(error))
    const errorPath = (failure as NodeJS.ErrnoException).path ?? ''
    const key = `${failure.name}:${failure.message}:${errorPath}`
    if (reportedErrors.has(key)) {
      return
    }
    reportedErrors.add(key)
    for (const listener of [...errorListeners]) {
      listener(failure)
    }
  }

  const emit = (changes: FileWatchChange[]) => {
    if (closed || changes.length === 0) {
      return
    }
    const sorted = [...changes].sort((left, right) => left.file.localeCompare(right.file) || left.event.localeCompare(right.event))
    for (const listener of [...changeListeners]) {
      listener(sorted)
    }
  }

  const pendingKind = (file: string) => pendingKinds.get(file) ?? 'file'

  const applyChange = (change: FileWatchChange['event'], entry: ScanEntry | undefined, file: string) => {
    if (entry) {
      stable.set(file, entry)
    }
    else {
      stable.delete(file)
    }
    return {
      event: change,
      file,
      kind: entry?.kind ?? stable.get(file)?.kind ?? pendingKind(file),
    } satisfies FileWatchChange
  }

  const pollOnce = async () => {
    const current = await scan()
    if (closed) {
      return
    }
    const now = Date.now()
    const due: FileWatchChange[] = []
    const diff = new Map<string, { change: FileWatchChange['event'], entry?: ScanEntry, kind: FileWatchChange['kind'] }>()
    for (const [file, entry] of current) {
      const previous = stable.get(file)
      if (!previous) {
        diff.set(file, { change: 'create', entry, kind: entry.kind })
      }
      else if (previous.signature !== entry.signature || previous.kind !== entry.kind) {
        diff.set(file, { change: 'update', entry, kind: entry.kind })
      }
    }
    for (const file of stable.keys()) {
      if (!current.has(file)) {
        diff.set(file, { change: 'delete', kind: stable.get(file)!.kind })
      }
    }
    for (const [file, next] of diff) {
      const signature = next.entry?.signature ?? 'missing'
      const previous = pending.get(file)
      if (!previous || previous.change !== next.change || previous.signature !== signature) {
        pending.set(file, { change: next.change, signature, since: now })
      }
      const queued = pending.get(file)!
      if (now - queued.since >= stability) {
        pending.delete(file)
        pendingKinds.set(file, next.kind)
        due.push(applyChange(next.change, next.entry, file))
      }
    }
    for (const file of [...pending.keys()]) {
      if (!diff.has(file)) {
        pending.delete(file)
      }
    }
    for (const file of [...pendingKinds.keys()]) {
      if (!current.has(file) && !due.some(change => change.file === file)) {
        pendingKinds.delete(file)
      }
    }
    emit(due)
  }

  const schedule = () => {
    if (closed) {
      return
    }
    timer = setTimeout(() => {
      timer = undefined
      void tick()
    }, interval)
    if (options.persistent === false) {
      timer.unref?.()
    }
  }

  const tick = () => {
    void run(async () => {
      if (closed) {
        return
      }
      try {
        await pollOnce()
        // 恢复后再次出现的同类错误仍需报告；只抑制连续失败期间的重试噪声。
        reportedErrors.clear()
      }
      catch (error) {
        report(error)
      }
      finally {
        schedule()
      }
    })
  }

  const initial = run(async () => {
    try {
      const current = await scan()
      if (closed) {
        completion.resolve('closed')
        return
      }
      if (options.ignoreInitial !== true) {
        emit([...current.values()].map(entry => ({
          event: 'create',
          file: entry.file,
          kind: entry.kind,
          initial: true,
        })))
      }
      stable = current
      completion.resolve('ready')
      schedule()
    }
    catch (error) {
      completion.reject(error)
      throw error
    }
  })
  // 首轮错误由 ready 与排队的 add/updateTargets 保留；内部队列自身不能产生未处理 rejection。
  const initialSettled = initial.then(() => {}, () => {})

  const pruneToTargets = (nextTargets: string[]) => {
    const retained = (file: string) => nextTargets.some(target => isWithin(target, file))
    for (const file of [...stable.keys()]) {
      if (!retained(file)) {
        stable.delete(file)
      }
    }
    for (const file of [...pending.keys()]) {
      if (!retained(file)) {
        pending.delete(file)
      }
    }
    for (const file of [...pendingKinds.keys()]) {
      if (!retained(file)) {
        pendingKinds.delete(file)
      }
    }
  }

  const reseed = async (nextTargets: string[], mode: 'add' | 'replace') => {
    await initial
    if (closed) {
      return 'closed' as const
    }
    const previousTargets = activeTargets
    if (mode === 'replace') {
      activeTargets = [...new Set(nextTargets)]
      pruneToTargets(activeTargets)
    }
    else {
      activeTargets = [...new Set([...previousTargets, ...nextTargets])]
    }
    const added = nextTargets.filter(target => !previousTargets.some(previous => isWithin(previous, target)))
    if (added.length) {
      const current = await scan(added)
      for (const [file, entry] of current) {
        // 只建立新目标基线；既有目标保留 stable/pending，窗口内的保存不会被重基线吞掉。
        if (!stable.has(file)) {
          stable.set(file, entry)
        }
      }
    }
    return closed ? 'closed' as const : 'ready' as const
  }

  return {
    ready: completion.promise,
    add(targetsToAdd) {
      const additions = normalizeTargets(targetsToAdd)
      return run(() => closed ? 'closed' as const : reseed(additions, 'add'))
    },
    updateTargets(nextTargets) {
      const replacements = normalizeTargets(nextTargets)
      return run(() => closed ? 'closed' as const : reseed(replacements, 'replace'))
    },
    onChange(listener) {
      changeListeners.add(listener)
      return () => {
        changeListeners.delete(listener)
      }
    },
    onError(listener) {
      errorListeners.add(listener)
      return () => {
        errorListeners.delete(listener)
      }
    },
    close() {
      if (!closing) {
        closed = true
        if (timer) {
          clearTimeout(timer)
          timer = undefined
        }
        completion.resolve('closed')
        changeListeners.clear()
        errorListeners.clear()
        // 关闭是资源释放屏障：等待首轮扫描与已排队的扫描结束，期间新增的 add/update 也一并排空。
        closing = (async () => {
          await initialSettled
          let tail: Promise<void>
          do {
            tail = work
            await tail
          } while (tail !== work)
        })()
      }
      return closing
    },
  }
}
