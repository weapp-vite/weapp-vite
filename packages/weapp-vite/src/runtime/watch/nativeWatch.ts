import type { ViteDevServer } from 'vite'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import type { createViteInputRegistration } from './viteRegistration'
import fs from 'node:fs'
import process from 'node:process'
import path from 'pathe'
import { isPathInside } from '../../utils/path'
import { resolveWatchIdentity } from './fileWatcher/paths'
import { compileIgnored } from './ignored'
import { resolveEnvWatchFiles } from './options'
import { createViteInputRegistration as registerViteInputs } from './viteRegistration'

type WatchHost = Pick<ViteDevServer, 'watcher'> & Partial<Pick<ViteDevServer, 'config'>>
const hostOwner = Symbol('host')
interface HostRegistrations {
  roots: Map<string, Set<symbol>>
  released: Set<string>
  finiteScope?: {
    targets: Map<string, Set<symbol>>
    releasedRoots: Set<string>
  }
  forget: (directory: string) => void
}
const registrations = new WeakMap<ViteDevServer['watcher'], HostRegistrations>()

function getViteWatchInputs(config: WatchHost['config']) {
  return {
    directories: [config?.experimental?.bundledDev ? undefined : config?.root, config?.publicDir],
    files: [
      ...(config?.configFileDependencies ?? []),
      ...resolveEnvWatchFiles(config?.envDir ?? false, config?.mode ?? 'development'),
    ],
  }
}

function recursiveHostRoot({ config, watcher }: WatchHost) {
  return config?.root && !config.experimental?.bundledDev && watcher.options?.depth === undefined
    ? resolveWatchIdentity(config.root)
    : undefined
}

function watchTargetStat(file: string) {
  try {
    return fs.statSync(file, { throwIfNoEntry: false })
  }
  catch (error) {
    if (!['EACCES', 'EPERM', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      throw error
    }
  }
}

/** getWatched 已产生目录快照；只对本次请求且尚未展开的目标做文件类型检查。 */
function getHostWatchCoverage({ watcher, config }: WatchHost) {
  const base = watcher.options?.cwd ?? config?.root ?? process.cwd()
  const watched = new Map(Object.entries(watcher.getWatched?.() ?? {}).map(([dir, children]) => [resolveWatchIdentity(dir, base), children]))
  const recursiveRoot = recursiveHostRoot({ watcher, config })
  return {
    directories: watched,
    covers(target: string) {
      // Chokidar 也索引递归根的祖先，以便观察该根被移除；祖先索引不代表其兄弟目录已被递归监听。
      if (recursiveRoot && target !== recursiveRoot && isPathInside(target, recursiveRoot)) {
        return false
      }
      if (!watched.get(path.dirname(target))?.includes(path.basename(target))) {
        return false
      }
      if (watched.has(target)) {
        // Chokidar 会索引超过 depth 的目录，即使尚未扫描该目录的子项。
        return watcher.options?.depth === undefined && !(config?.experimental?.bundledDev && target === config.root)
      }
      const info = watchTargetStat(target)
      return info !== undefined && !info.isDirectory()
    },
  }
}

function coversDirectoryAtDepth(root: string, directory: string, depth: number) {
  const relative = path.relative(root, directory)
  if (relative === '') {
    return true
  }
  const segments = relative.split('/')
  return !path.isAbsolute(relative) && segments[0] !== '..' && segments.length <= depth
}

/** 只恢复当前登记目标在有限深度内能够覆盖的已释放子目录。 */
function canRestoreReleasedTarget(target: string, released: string, depth: number | undefined) {
  if (target === released || isPathInside(released, target)) {
    return true
  }
  if (!isPathInside(target, released)) {
    return false
  }
  if (depth === undefined) {
    return true
  }
  const info = watchTargetStat(released)
  if (!info) {
    return false
  }
  return coversDirectoryAtDepth(target, info.isDirectory() ? released : path.dirname(released), depth)
}

/** 宿主为解除 unwatch 的忽略会重新 add 旧根。事件仍须按当前登记的根计算深度。 */
export function isHostWatchEventInScope({ watcher, config }: WatchHost, file: string) {
  const depth = watcher.options?.depth
  const scope = registrations.get(watcher)?.finiteScope
  if (depth === undefined || !scope?.releasedRoots.size) {
    return true
  }
  const base = watcher.options?.cwd ?? config?.root ?? process.cwd()
  const absolute = resolveWatchIdentity(file, base)
  if (!scope.releasedRoots.values().some(root => isPathInside(root, absolute))) {
    return true
  }
  const parent = path.dirname(absolute)
  const covers = (root: string | false | undefined) => {
    if (!root) {
      return false
    }
    const normalized = resolveWatchIdentity(root, base)
    return path.relative(normalized, absolute) === '' || coversDirectoryAtDepth(normalized, parent, depth)
  }
  const hostInputs = getViteWatchInputs(config)
  return scope.targets.keys().some(covers)
    || hostInputs.directories.some(covers)
    || hostInputs.files.some(input => input !== undefined && resolveWatchIdentity(input, base) === absolute)
}

/** 按宿主共享增量登记；已有观察目标可被多个插件借用，不能重复 add 重置基线。 */
export function addHostWatchTargets(server: WatchHost, targets: readonly string[], owner = hostOwner) {
  if (!targets.length || server.config?.server?.watch === null) {
    return
  }
  const { watcher } = server
  const root = recursiveHostRoot(server)
  let state = registrations.get(watcher)
  let covered: ReturnType<typeof getHostWatchCoverage> | undefined
  const requested = [...new Set(targets.map(file => resolveWatchIdentity(file)))].sort((a, b) => a.length - b.length)
  // Chokidar unwatch 会忽略整棵子树并保留部分目录索引，必须重新 add 原路径才能解除忽略。
  const restored = [...(state?.released ?? [])].filter(file => requested.some(target => canRestoreReleasedTarget(target, file, watcher.options?.depth)))
  const missing = [...restored]
  const recursive = watcher.options?.depth === undefined
  for (const target of requested) {
    if (isPathInside(root, target) || (!server.config?.experimental?.bundledDev && target === server.config?.root)) {
      continue
    }
    const exact = state?.roots.get(target)
    const ancestor = state?.roots.entries().find(([parent]) => isPathInside(parent, target))
    const shared = exact ?? (recursive ? ancestor?.[1] : undefined)
    if (shared) {
      shared.add(owner)
      continue
    }
    if (missing.some(parent => parent === target || (recursive && isPathInside(parent, target)))) {
      continue
    }
    covered ??= getHostWatchCoverage(server)
    if (restored.some(parent => isPathInside(parent, target)) || !covered.covers(target)) {
      missing.push(target)
    }
    else {
      // 有限 depth 下，已被追加目录索引的文件仍依赖该目录的监听。
      ancestor?.[1].add(owner)
    }
  }
  if (!missing.length && recursive) {
    return
  }
  if (!state) {
    const roots = new Map<string, Set<symbol>>()
    const forget = (directory: string) => {
      const removed = resolveWatchIdentity(directory, watcher.options?.cwd ?? process.cwd())
      for (const file of roots.keys()) {
        if (isPathInside(removed, file)) {
          roots.delete(file)
        }
      }
      if (!roots.size) {
        watcher.off('unlinkDir', forget)
      }
    }
    state = {
      roots,
      released: new Set(),
      ...(!recursive ? { finiteScope: { targets: new Map(), releasedRoots: new Set() } } : {}),
      forget,
    }
    registrations.set(watcher, state)
  }
  const { roots, released, finiteScope } = state
  if (finiteScope) {
    for (const target of requested) {
      let owners = finiteScope.targets.get(target)
      if (!owners) {
        owners = new Set()
        finiteScope.targets.set(target, owners)
      }
      owners.add(owner)
    }
  }
  if (!missing.length) {
    return
  }
  watcher.add(missing)
  if (!state.roots.size) {
    watcher.on('unlinkDir', state.forget)
  }
  const hostInputs = getViteWatchInputs(server.config)
  const initialInputs = [...hostInputs.directories, ...hostInputs.files]
  const managedPaths = [...roots.keys(), ...released]
  for (const file of missing) {
    const owners = new Set([owner])
    // unwatch 会忽略整个子树。保护宿主原有监听，也覆盖启动时尚未索引的配置输入。
    if (owner !== hostOwner && (
      initialInputs.some(input => input && isPathInside(file, input))
      || covered?.directories.keys().some(directory => isPathInside(file, directory)
        && !managedPaths.some(managed => isPathInside(managed, directory)))
    )) {
      owners.add(hostOwner)
    }
    roots.set(file, owners)
    released.delete(file)
  }
}

/** 只释放最后一个借用者离开的追加目标；有重叠的活跃根时保留物理观察。 */
export function releaseHostWatchTargets({ watcher }: WatchHost, owner: symbol) {
  const state = registrations.get(watcher)
  if (!state) {
    return
  }
  const { finiteScope } = state
  if (finiteScope) {
    for (const [target, owners] of finiteScope.targets) {
      if (owners.delete(owner) && !owners.size) {
        finiteScope.targets.delete(target)
        finiteScope.releasedRoots.add(target)
      }
    }
  }
  const active: string[] = []
  const unused: string[] = []
  for (const [file, owners] of state.roots) {
    owners.delete(owner)
    ;(owners.size ? active : unused).push(file)
  }
  const drop = unused.filter(file => !active.some(other => isPathInside(file, other) || isPathInside(other, file)))
  if (drop.length) {
    watcher.unwatch(drop)
    for (const file of drop) {
      state.roots.delete(file)
      state.released.add(file)
    }
  }
  if (!state.roots.size) {
    watcher.off('unlinkDir', state.forget)
  }
}

/**
 * 监测补充目标的原始目录变化。Chokidar 在补充目标的初扫期间会按 `ignoreInitial`
 * 吞掉 add/addDir；轮询后端仍会发出目录级 raw 事件，据此触发一次完整重扫。
 */
export function createWatchTargetRawObserver(
  watcher: ViteDevServer['watcher'],
  onChange: (change: DevModuleGraphChange) => void,
  server?: Pick<ViteDevServer, 'watcher' | 'config'>,
) {
  const host: WatchHost = server ?? { watcher }
  const owner = Symbol('raw')
  const directories = new Set<string>()
  let ignored: ReturnType<typeof compileIgnored> | undefined
  let subscribed = false
  const onRaw = (event: string, rawPath?: string, details?: unknown) => {
    if (!rawPath || !['change', 'rename', 'created', 'modified', 'moved'].includes(event)) {
      return
    }
    const base = details && typeof details === 'object' && 'watchedPath' in details && typeof details.watchedPath === 'string'
      ? details.watchedPath
      : ''
    const resolved = resolveWatchIdentity(rawPath, base)
    if (!isHostWatchEventInScope(host, resolved)) {
      return
    }
    for (const target of directories) {
      if (!isPathInside(target, resolved) && !isPathInside(resolved, target)) {
        continue
      }
      // polling 的文件 change 交给 all；原生 rename 可能在临时文件已消失后才送达。
      const info = watchTargetStat(resolved)
      ignored ??= compileIgnored(watcher.options?.ignored, watcher.options?.cwd)
      if (ignored(resolved, info)) {
        return
      }
      if (info?.isDirectory() || (event !== 'change' && isPathInside(target, resolved)
        && (info || watchTargetStat(path.dirname(resolved))?.isDirectory()))) {
        onChange({ event: 'update', file: resolved })
      }
      return
    }
  }
  return {
    add(paths: string[]) {
      if (!paths.length || host.config?.server?.watch === null) {
        return
      }
      const root = recursiveHostRoot(host)
      addHostWatchTargets(host, paths, owner)
      for (const target of paths) {
        const resolved = resolveWatchIdentity(target)
        if (directories.has(resolved) || isPathInside(root, resolved)) {
          continue
        }
        if (watchTargetStat(resolved)?.isDirectory()) {
          directories.add(resolved)
        }
      }
      if (directories.size && !subscribed) {
        subscribed = true
        watcher.on('raw', onRaw)
      }
    },
    dispose() {
      if (subscribed) {
        subscribed = false
        watcher.off('raw', onRaw)
      }
      releaseHostWatchTargets(host, owner)
      directories.clear()
    },
  }
}

export interface NativeWatchChange {
  event: 'create' | 'update' | 'delete'
  file: string
}

export interface NativeWatchCreate {
  event: 'create'
  file: string
  kind: 'file' | 'directory'
}

export interface NativeWatchBridge {
  /** 补充根外目标，由宿主 Vite watcher 登记。 */
  addTargets: (targets: string[]) => void
  /** 订阅宿主 watcher 的原始变化；返回注销器。 */
  subscribe: (listener: (change: NativeWatchChange) => void) => () => void
  /** 订阅没有经过 module-graph hotUpdate 的新增文件。 */
  subscribeNewInputs: (listener: (change: NativeWatchCreate) => void) => () => void
  /** 等待目标内现存输入已由宿主 watcher 登记；用于替代私有 watcher 的 ready。 */
  createRegistration?: (roots: string[]) => ReturnType<typeof createViteInputRegistration>
}

/** 把 provider 的原生变化转发给插件级发现消费者，不改变既有 owner 的投递。 */
export function createNativeWatchBridge(provider: {
  addWatchTargets?: (targets: string[]) => void
  createInputRegistration?: (roots: string[]) => ReturnType<typeof createViteInputRegistration>
  subscribeNewInputs?: (listener: (change: NativeWatchCreate) => void) => () => void
}) {
  const listeners = new Set<(change: NativeWatchChange) => void>()
  return {
    bridge: {
      addTargets(targets: string[]) {
        if (targets.length) {
          provider.addWatchTargets?.(targets)
        }
      },
      subscribe(listener: (change: NativeWatchChange) => void) {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      subscribeNewInputs(listener: (change: NativeWatchCreate) => void) {
        if (provider.subscribeNewInputs) {
          return provider.subscribeNewInputs(listener)
        }
        const fallback = (change: NativeWatchChange) => {
          if (change.event === 'create') {
            listener({ event: 'create', file: change.file, kind: 'file' })
          }
        }
        listeners.add(fallback)
        return () => {
          listeners.delete(fallback)
        }
      },
      ...(provider.createInputRegistration
        ? { createRegistration: (roots: string[]) => provider.createInputRegistration!(roots) }
        : {}),
    } satisfies NativeWatchBridge,
    dispatch(change: DevModuleGraphChange) {
      const file = resolveWatchIdentity(change.file)
      for (const listener of [...listeners]) {
        listener({ event: change.event, file })
      }
    },
  }
}

/** 直接从 Vite 宿主 watcher 提供事件桥（stateful 等无 provider 的宿主）。 */
export function createViteWatchBridge(server: Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>) {
  const listeners = new Set<(change: NativeWatchChange) => void>()
  const newInputListeners = new Set<(change: NativeWatchCreate) => void>()
  const owner = Symbol('bridge')
  let subscribed = false
  const onAll = (event: string, file?: string) => {
    if (!file) {
      return
    }
    const identity = resolveWatchIdentity(file, server.watcher.options?.cwd ?? server.config?.root)
    if (!isHostWatchEventInScope(server, identity)) {
      return
    }
    // 目录新增只用于结构发现；普通订阅者会把输入当作可编译文件。
    if (event === 'addDir') {
      for (const listener of [...newInputListeners]) {
        listener({ event: 'create', file: identity, kind: 'directory' })
      }
      return
    }
    const mapped = event === 'add' ? 'create' : event === 'unlink' ? 'delete' : event === 'change' ? 'update' : undefined
    if (!mapped) {
      return
    }
    for (const listener of [...listeners]) {
      listener({ event: mapped, file: identity })
    }
    if (event === 'add') {
      for (const listener of [...newInputListeners]) {
        listener({ event: 'create', file: identity, kind: 'file' })
      }
    }
  }
  const ensureSubscribed = () => {
    if (!subscribed) {
      subscribed = true
      server.watcher.on('all', onAll)
    }
  }
  const releaseIfIdle = () => {
    if (subscribed && listeners.size === 0 && newInputListeners.size === 0) {
      subscribed = false
      server.watcher.off('all', onAll)
    }
  }
  return {
    bridge: {
      addTargets(targets: string[]) {
        addHostWatchTargets(server, targets, owner)
      },
      subscribe(listener: (change: NativeWatchChange) => void) {
        ensureSubscribed()
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
          releaseIfIdle()
        }
      },
      subscribeNewInputs(listener: (change: NativeWatchCreate) => void) {
        ensureSubscribed()
        newInputListeners.add(listener)
        return () => {
          newInputListeners.delete(listener)
          releaseIfIdle()
        }
      },
      createRegistration: (roots: string[]) => registerViteInputs(server as ViteDevServer, roots),
    } satisfies NativeWatchBridge,
    dispose() {
      if (subscribed) {
        subscribed = false
        server.watcher.off('all', onAll)
      }
      listeners.clear()
      newInputListeners.clear()
      releaseHostWatchTargets(server, owner)
    },
  }
}
