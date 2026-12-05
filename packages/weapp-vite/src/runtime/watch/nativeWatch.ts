import type { ViteDevServer } from 'vite'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import type { createViteInputRegistration } from './viteRegistration'
import { statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { isPathInside } from '../../utils/path'
import { createViteInputRegistration as registerViteInputs } from './viteRegistration'

/** 只登记尚未由宿主或本观察器覆盖的目标，重复 add 会重置轮询基线并吞掉紧随其后的保存。 */
interface HostWatchCoverage {
  exactPaths: ReadonlySet<string>
  recursiveRoots: readonly string[]
}

function addUnregisteredTargets(
  watcher: ViteDevServer['watcher'],
  targets: string[],
  registered: Set<string>,
  covered: HostWatchCoverage = { exactPaths: new Set(), recursiveRoots: [] },
) {
  const normalized = [...new Set(targets.map(target => path.resolve(target)))].sort((left, right) => left.length - right.length)
  const missing: string[] = []
  for (const target of normalized) {
    if (
      covered.exactPaths.has(target)
      || covered.recursiveRoots.some(root => isPathInside(root, target))
      || [...registered].some(root => isPathInside(root, target))
    ) {
      continue
    }
    if (missing.some(root => isPathInside(root, target))) {
      continue
    }
    missing.push(target)
  }
  if (missing.length) {
    watcher.add(missing)
    missing.forEach(target => registered.add(target))
  }
  return missing
}

function getHostWatchCoverage(server: Pick<ViteDevServer, 'watcher' | 'config'>): HostWatchCoverage {
  const exactPaths = new Set<string>()
  const recursiveRoots = new Set<string>()
  const { watcher, config } = server
  if (config?.server?.watch !== null && config?.root) {
    const root = path.resolve(config.root)
    exactPaths.add(root)
    if (watcher.options?.depth === undefined) {
      recursiveRoots.add(root)
    }
  }
  try {
    const cwd = watcher.options?.cwd ?? config?.root ?? process.cwd()
    const watched = watcher.getWatched()
    const directories = new Set(Object.keys(watched).map(directory => path.resolve(cwd, directory)))
    for (const directory of directories) {
      exactPaths.add(directory)
    }
    for (const [directory, children] of Object.entries(watched)) {
      const parent = path.resolve(cwd, directory)
      for (const child of children) {
        const file = path.resolve(parent, child)
        if (directories.has(file)) {
          continue
        }
        try {
          if (!statSync(file).isDirectory()) {
            exactPaths.add(file)
          }
        }
        catch {
          // Removed entries are no longer covered by the host watcher.
        }
      }
    }
  }
  catch {
    // A host watcher without getWatched support still uses the configured root above.
  }
  return { exactPaths, recursiveRoots: [...recursiveRoots] }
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
  const targets = new Set<string>()
  const directories = new Set<string>()
  let subscribed = false
  const onRaw = (event: string, file?: string) => {
    if (event !== 'change' || !file) {
      return
    }
    const resolved = path.resolve(file)
    if (![...directories].some(target => isPathInside(target, resolved) || isPathInside(resolved, target))) {
      return
    }
    try {
      if (!statSync(resolved).isDirectory()) {
        return
      }
    }
    catch {
      return
    }
    onChange({ event: 'update', file: resolved })
  }
  return {
    add(paths: string[]) {
      if (!paths.length) {
        return
      }
      const covered = server ? getHostWatchCoverage(server) : undefined
      addUnregisteredTargets(watcher, paths, targets, covered)
      for (const target of paths) {
        const resolved = path.resolve(target)
        if (covered?.recursiveRoots.some(root => isPathInside(root, resolved))) {
          continue
        }
        try {
          if (statSync(resolved).isDirectory()) {
            directories.add(resolved)
          }
        }
        catch {
          // 缺失目标由父目录 raw 事件覆盖，登记阶段不额外建立目录身份。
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
      targets.clear()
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
      for (const listener of [...listeners]) {
        listener({ event: change.event, file: change.file })
      }
    },
  }
}

/** 直接从 Vite 宿主 watcher 提供事件桥（stateful 等无 provider 的宿主）。 */
export function createViteWatchBridge(server: Pick<ViteDevServer, 'watcher'> & Pick<ViteDevServer, 'config'>) {
  const listeners = new Set<(change: NativeWatchChange) => void>()
  const newInputListeners = new Set<(change: NativeWatchCreate) => void>()
  const registeredTargets = new Set<string>()
  let subscribed = false
  const onAll = (event: string, file?: string) => {
    if (!file) {
      return
    }
    if (event === 'addDir') {
      for (const listener of [...newInputListeners]) {
        listener({ event: 'create', file, kind: 'directory' })
      }
      return
    }
    const mapped = event === 'add' ? 'create' : event === 'unlink' ? 'delete' : event === 'change' ? 'update' : undefined
    if (!mapped) {
      return
    }
    for (const listener of [...listeners]) {
      listener({ event: mapped, file })
    }
    if (event === 'add') {
      for (const listener of [...newInputListeners]) {
        listener({ event: 'create', file, kind: 'file' })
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
        addUnregisteredTargets(server.watcher, targets, registeredTargets, getHostWatchCoverage(server))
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
      registeredTargets.clear()
    },
  }
}
