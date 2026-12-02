import type { ViteDevServer } from 'vite'
import type { CompilerContext } from '../../context'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import path from 'pathe'
import { createViteInputRegistration } from '../../runtime/watch/viteRegistration'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { isWxmlDependency, observeWxmlDependencies } from './dependencies'

type WatchContext = Pick<CompilerContext, 'runtimeState'> & Partial<Pick<CompilerContext, 'configService'>>
const externalOwners = new WeakMap<WatchContext, Set<string>>()

export function ownsExternalWxmlWatch(ctx: WatchContext, file: string) {
  const normalized = normalizeFsResolvedId(file)
  return (externalOwners.get(ctx)?.has(normalized) ?? false) && isWxmlDependency(ctx, normalized)
}

/** 根外输入登记到宿主 watcher；根内输入继续由 Vite 递归观察。 */
export function bindWxmlDependencyWatch(ctx: WatchContext, server: ViteDevServer, onChange: (change: DevModuleGraphChange) => void) {
  const root = server.config?.root ?? ctx.configService?.cwd
  const external = new Set<string>()
  const parents = new Set<string>()
  const ownedParents = new Set<string>()
  let closed = false
  let listening = false
  let closing: Promise<void> | undefined
  let registration: ReturnType<typeof createViteInputRegistration> | undefined
  externalOwners.set(ctx, external)
  const releaseOwnership = () => {
    if (externalOwners.get(ctx) === external) {
      externalOwners.delete(ctx)
    }
    external.clear()
  }
  const watchedDirectories = () => new Set(Object.keys(server.watcher.getWatched()).map(file => normalizeFsResolvedId(file)))
  const onHostEvent = (event: string, file?: string) => {
    if (closed || !file) {
      return
    }
    if (event !== 'add' && event !== 'change' && event !== 'unlink') {
      return
    }
    const normalized = normalizeFsResolvedId(file)
    if (!external.has(normalized) || !isWxmlDependency(ctx, normalized)) {
      return
    }
    onChange({
      event: event === 'add' ? 'create' : event === 'unlink' ? 'delete' : 'update',
      file: normalized,
    })
  }
  const observeDependencies = (files: string[]) => {
    // 初始通知是快照，后续通知仅包含新增路径；有效性始终以引用账本为准。
    for (const file of files) {
      const relative = root ? path.relative(root, file) : ''
      if (root && (relative === '..' || relative.startsWith('../') || path.isAbsolute(relative))) {
        external.add(file)
      }
    }
    // 根内输入已由 Vite 递归观察；只补充根外父目录，避免重复登记。
    if (!external.size || server.config?.server.watch === null) {
      return
    }
    const additions: string[] = []
    for (const file of external) {
      const parent = path.dirname(file)
      if (!parents.has(parent)) {
        parents.add(parent)
        additions.push(parent)
      }
    }
    if (!additions.length) {
      return
    }
    if (!listening) {
      server.watcher.on('all', onHostEvent)
      listening = true
    }
    const existing = watchedDirectories()
    for (const parent of additions) {
      if (!existing.has(normalizeFsResolvedId(parent))) {
        ownedParents.add(parent)
      }
    }
    server.watcher.add(additions)
  }
  let unobserve: () => void
  try {
    unobserve = observeWxmlDependencies(ctx, observeDependencies)
  }
  catch (error) {
    if (listening) {
      server.watcher.off('all', onHostEvent)
    }
    releaseOwnership()
    throw error
  }
  const ready = (async (): Promise<'ready' | 'closed'> => {
    if (!external.size || !server.config || server.config.server?.watch === null || server.config.experimental?.bundledDev) {
      return 'ready'
    }
    // 现存根外输入由宿主 watcher 的原生登记屏障确认，替代私有 watcher 的 ready 事件。
    registration = createViteInputRegistration(server, [...external])
    const state = await registration.ready
    return state === 'closed' ? 'closed' : 'ready'
  })()
  const close = () => {
    closing ??= (async () => {
      closed = true
      unobserve()
      releaseOwnership()
      if (listening) {
        server.watcher.off('all', onHostEvent)
      }
      await registration?.close()
      if (ownedParents.size) {
        void server.watcher.unwatch([...ownedParents])
      }
    })()
    return closing
  }
  return Object.assign(close, { ready })
}
