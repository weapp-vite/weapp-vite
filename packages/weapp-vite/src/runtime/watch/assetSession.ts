import type { Stats } from 'node:fs'
import type { BuildTarget } from '../../context'
import type { PublicAssetOptions } from '../../plugins/asset/publicSources'
import type { ChangeEvent } from '../../types'
import { existsSync, statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'pathe'
import { createPublicAssetSourcePlan } from '../../plugins/asset/publicSources'
import { createAssetSourcePlan } from '../../plugins/asset/sources'
import { normalizePath } from '../../utils/path'

export interface AssetSourceSessionOptions {
  target?: BuildTarget
  publicAssets?: PublicAssetOptions
  ignored?: (file: string, stats?: Stats) => boolean
  isGenerated?: (file: string) => boolean
  isModule?: (file: string) => boolean
  onChange: (file: string, event: ChangeEvent) => void
  onError: (error: Error) => void
}

export interface AssetSourceChange {
  file: string
  event: ChangeEvent
}

export interface AssetSourceSession {
  ready: Promise<'ready' | 'closed'>
  /** 该路径是否应交由资产会话判定；非资产 owner 的路径必须留给模块图/快照路由。 */
  claims: (file: string) => boolean
  /** 观察目标（计划根的可存在父目录）。 */
  watchTargets: string[]
  /** watcher ignored 选项：目录级剪枝与文件级过滤。 */
  shouldIgnore: NonNullable<AssetSourceSessionOptions['ignored']>
  /** 提交一批原始变化；初始化前与关闭后丢弃，一批只做一次完整扫描。 */
  push: (changes: AssetSourceChange[]) => void
  start: () => void
  cancel: () => void
  fail: (error: unknown) => void
  close: () => Promise<void>
}

/** 资产归属的最终判定：任何触发都重扫计划文件并与上次快照求差，不逐事件推断。 */
export function createAssetSourceSession(
  config: Parameters<typeof createAssetSourcePlan>[0],
  options: AssetSourceSessionOptions,
): AssetSourceSession {
  const { ignored } = options
  const ignoreDirectory = ignored && ((directory: string) => {
    const file = path.resolve(directory)
    return ignored(file) || ignored(file, statSync(file, { throwIfNoEntry: false }))
  })
  const copied = createAssetSourcePlan(config, config.outDir, options.target ?? 'app', options.isGenerated)
  const publicAssets = createPublicAssetSourcePlan(options.publicAssets, config.outDir, ignoreDirectory)
  const plan = {
    roots: [...new Set([...copied.roots, ...publicAssets.roots])],
    matchesPath: (file: string) => copied.matchesPath(file) || publicAssets.matchesPath(file),
    ignoresDirectory: (file: string) => copied.ignoresDirectory(file) && !publicAssets.matchesPath(file),
  }
  const contains = (root: string, file: string) => {
    const relative = path.relative(root, file)
    return relative === '' || (relative !== '..' && !relative.startsWith('../') && !path.isAbsolute(relative))
  }
  const watchTargets = plan.roots.map((root) => {
    let parent = path.dirname(root)
    while (!existsSync(parent) && path.dirname(parent) !== parent) {
      parent = path.dirname(parent)
    }
    return parent
  })
  async function scan() {
    const files = new Set([...(await copied.scan(ignoreDirectory)), ...(await publicAssets.scan())])
    if (!ignored) {
      return files
    }
    for (const file of files) {
      const info = await stat(file).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
          throw error
        }
      })
      if (!info || ignored(file, info)) {
        files.delete(file)
      }
    }
    return files
  }
  let watched = new Set<string>()
  let pending = Promise.resolve()
  let initialized = false
  let closed = false
  let closeSettled = false
  let closing: Promise<void> | undefined
  const closingFailures = new Set<unknown>()
  const ready = Promise.withResolvers<'ready' | 'closed'>()
  const fail = (error: unknown) => {
    const failure = error instanceof Error ? error : new Error(String(error))
    if (closed) {
      if (closeSettled) {
        options.onError(failure)
      }
      else {
        closingFailures.add(failure)
      }
    }
    else if (!initialized) {
      ready.reject(failure)
    }
    else {
      options.onError(failure)
    }
  }
  const reconcile = async (changedFiles?: Map<string, ChangeEvent>) => {
    if (closed) {
      return
    }
    // filter 的 index/array 也是公开契约；每批只做一次完整扫描，统一计算最终归属。
    const next = await scan()
    if (closed) {
      return
    }
    const changed = new Map<string, ChangeEvent>()
    for (const previous of watched) {
      if (!next.has(previous)) {
        changed.set(previous, 'delete')
      }
    }
    for (const current of next) {
      if (!watched.has(current)) {
        changed.set(current, 'create')
      }
    }
    for (const [file, event] of changedFiles ?? []) {
      if (watched.has(file) && next.has(file)) {
        changed.set(file, event === 'create' ? 'create' : 'update')
      }
    }
    watched = next
    for (const [file, event] of changed) {
      if (publicAssets.matchesPath(file) || !options.isModule?.(file)) {
        options.onChange(file, event)
      }
    }
  }
  const enqueue = (work: () => Promise<void>) => {
    pending = pending.then(work).catch(fail)
  }
  return {
    ready: ready.promise,
    claims(file) {
      if (closed) {
        return false
      }
      const normalized = normalizePath(file)
      if (!plan.roots.some(root => contains(root, normalized) || contains(normalized, root))) {
        return false
      }
      if (publicAssets.matchesPath(normalized)) {
        return true
      }
      // 目录恢复依赖无扩展名路径触发重扫；已由模块图拥有的复制资产更新留给模块图。
      return plan.matchesPath(normalized)
        ? !options.isModule?.(normalized)
        : path.extname(normalized) === ''
    },
    watchTargets,
    shouldIgnore(file, stats) {
      if (options.ignored?.(file, stats) || !plan.roots.some(root => contains(root, file) || contains(file, root))) {
        return true
      }
      // filter 可以依赖内容或文件是否存在；不能用它从 watcher 永久移除路径。
      return stats?.isFile?.() === true ? !plan.matchesPath(file) : plan.ignoresDirectory(file)
    },
    push(changes) {
      if (closed || !initialized || !changes.length) {
        return
      }
      // 与 watcher 的批次契约一致：每个交付批次各做一次完整扫描，串行执行。
      const batch = new Map<string, ChangeEvent>()
      for (const change of changes) {
        const file = normalizePath(change.file)
        if (!ignored?.(file)) {
          batch.set(file, change.event)
        }
      }
      if (batch.size) {
        enqueue(async () => await reconcile(batch))
      }
    },
    start() {
      if (initialized || closed) {
        return
      }
      initialized = true
      enqueue(async () => {
        // 初始快照只建立归属基线，不发布 create。
        const next = await scan()
        if (closed) {
          ready.resolve('closed')
          return
        }
        watched = next
        ready.resolve('ready')
      })
    },
    cancel() {
      if (!initialized) {
        ready.resolve('closed')
      }
    },
    fail,
    close() {
      if (!closing) {
        closed = true
        ready.resolve('closed')
        closing = (async () => {
          await Promise.allSettled([pending])
          watched.clear()
          closeSettled = true
          if (closingFailures.size) {
            const errors = [...closingFailures]
            closingFailures.clear()
            throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Asset watcher cleanup failed', { cause: errors[0] })
          }
        })()
      }
      return closing
    },
  }
}
