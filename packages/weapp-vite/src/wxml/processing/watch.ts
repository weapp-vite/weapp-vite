import type { ViteDevServer } from 'vite'
import type { CompilerContext } from '../../context'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import { lstat } from 'node:fs/promises'
import path from 'pathe'
import { createViteInputRegistration } from '../../runtime/watch/viteRegistration'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { isWxmlDependency, observeWxmlDependencies } from './dependencies'

type WatchContext = Pick<CompilerContext, 'runtimeState'> & Partial<Pick<CompilerContext, 'configService'>>
type InputRegistration = ReturnType<typeof createViteInputRegistration>
const externalOwners = new WeakMap<WatchContext, Set<string>>()

async function statSignature(file: string) {
  try {
    const info = await lstat(file)
    return `${info.mtimeMs}:${info.size}`
  }
  catch {
    return null
  }
}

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
  let initialRegistration: InputRegistration | undefined
  const dynamicRegistrations = new Set<InputRegistration>()
  // 新增根外目录登记完成前发生的保存不会经过宿主事件，登记后按修改签名补一次最终状态。
  const pendingFirstSeen = new Map<string, Promise<string | null>>()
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
    // 宿主已经交付的事件优先，不再由登记核对合成重复更新。
    pendingFirstSeen.delete(normalized)
    onChange({
      event: event === 'add' ? 'create' : event === 'unlink' ? 'delete' : 'update',
      file: normalized,
    })
  }
  const trackRegistration = (registration: InputRegistration, files: string[]) => {
    dynamicRegistrations.add(registration)
    void (async () => {
      try {
        await registration.ready
        for (const file of files) {
          const before = pendingFirstSeen.get(file)
          if (closed || !before || !isWxmlDependency(ctx, file)) {
            continue
          }
          const [previous, current] = await Promise.all([before, statSignature(file)])
          if (closed || pendingFirstSeen.get(file) !== before || !isWxmlDependency(ctx, file)) {
            continue
          }
          pendingFirstSeen.delete(file)
          if (previous === current) {
            continue
          }
          onChange({ event: current === null ? 'delete' : 'update', file })
        }
      }
      catch (error) {
        if (!closed) {
          server.config.logger.error(`[weapp-vite] 根外 WXML 监听登记失败：${error instanceof Error ? error.message : String(error)}`)
        }
      }
      finally {
        await registration.close().catch(() => {})
        dynamicRegistrations.delete(registration)
      }
    })()
  }
  const observeDependencies = (files: string[]) => {
    const previous = new Set(external)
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
    // 新增父目录下首次出现的输入先记录签名，再登记目录；登记期间发生的保存由后续核对补齐。
    const newFiles = [...external].filter(file => !previous.has(file) && additions.includes(path.dirname(file)))
    for (const file of newFiles) {
      pendingFirstSeen.set(file, statSignature(file))
    }
    server.watcher.add(additions)
    if (newFiles.length) {
      trackRegistration(createViteInputRegistration(server, newFiles), newFiles)
    }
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
    initialRegistration = createViteInputRegistration(server, [...external])
    const state = await initialRegistration.ready
    return state === 'closed' ? 'closed' : 'ready'
  })()
  const close = () => {
    closing ??= (async () => {
      closed = true
      unobserve()
      releaseOwnership()
      pendingFirstSeen.clear()
      if (listening) {
        server.watcher.off('all', onHostEvent)
      }
      for (const registration of dynamicRegistrations) {
        registration.cancel()
      }
      await Promise.allSettled([...dynamicRegistrations].map(registration => registration.close()))
      dynamicRegistrations.clear()
      await initialRegistration?.close()
      if (ownedParents.size) {
        void server.watcher.unwatch([...ownedParents])
      }
    })()
    return closing
  }
  return Object.assign(close, { ready })
}
