import type { ViteDevServer } from 'vite'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import type { createViteInputRegistration } from './viteRegistration'
import { statSync } from 'node:fs'
import path from 'node:path'
import { isPathInside } from '../../utils/path'
import { createViteInputRegistration as registerViteInputs } from './viteRegistration'

/**
 * 只登记尚未由宿主根或本观察器覆盖的目标。重复 add 会重置轮询基线并吞掉紧随其后的保存，
 * 同一批目标里的父子目录也只保留父目录。
 */
function addUnregisteredTargets(
  watcher: ViteDevServer['watcher'],
  targets: string[],
  registered: Set<string>,
  coveredRoot?: string,
) {
  const resolved = [...new Set(targets.map(target => path.resolve(target)))]
  const missing = resolved
    .filter(target => !isPathInside(coveredRoot, target)
      && ![...registered].some(root => isPathInside(root, target)))
  const roots = missing.filter(target => !missing.some(other => other !== target && isPathInside(other, target)))
  if (roots.length) {
    watcher.add(roots)
  }
  for (const target of roots) {
    registered.add(target)
  }
}

/**
 * 监测补充目标的原始目录变化。Chokidar 在补充目标的初扫期间会按 `ignoreInitial`
 * 吞掉 add/addDir；轮询后端仍会发出目录级 raw 事件，据此触发一次完整重扫。
 */
export function createWatchTargetRawObserver(
  watcher: ViteDevServer['watcher'],
  onChange: (change: DevModuleGraphChange) => void,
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
      addUnregisteredTargets(watcher, paths, targets)
      for (const target of paths) {
        const resolved = path.resolve(target)
        try {
          if (statSync(resolved).isDirectory()) {
            directories.add(resolved)
          }
        }
        catch {
          // 缺失目标由父目录 raw 事件覆盖，登记阶段不额外建立目录身份。
        }
      }
      if (!subscribed) {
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

export interface NativeWatchBridge {
  /** 补充根外目标，由宿主 Vite watcher 登记。 */
  addTargets: (targets: string[]) => void
  /** 订阅宿主 watcher 的原始变化；返回注销器。 */
  subscribe: (listener: (change: NativeWatchChange) => void) => () => void
  /** 等待目标内现存输入已由宿主 watcher 登记；用于替代私有 watcher 的 ready。 */
  createRegistration?: (roots: string[]) => ReturnType<typeof createViteInputRegistration>
}

/** 把 provider 的原生变化转发给插件级发现消费者，不改变既有 owner 的投递。 */
export function createNativeWatchBridge(provider: {
  addWatchTargets?: (targets: string[]) => void
  createInputRegistration?: (roots: string[]) => ReturnType<typeof createViteInputRegistration>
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
  const registeredTargets = new Set<string>()
  const onAll = (event: string, file?: string) => {
    if (!file) {
      return
    }
    const mapped = event === 'add' ? 'create' : event === 'unlink' ? 'delete' : event === 'change' ? 'update' : undefined
    if (!mapped) {
      return
    }
    for (const listener of [...listeners]) {
      listener({ event: mapped, file })
    }
  }
  server.watcher.on('all', onAll)
  return {
    bridge: {
      addTargets(targets: string[]) {
        addUnregisteredTargets(server.watcher, targets, registeredTargets, server.config?.root)
      },
      subscribe(listener: (change: NativeWatchChange) => void) {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      createRegistration: (roots: string[]) => registerViteInputs(server as ViteDevServer, roots),
    } satisfies NativeWatchBridge,
    dispose() {
      server.watcher.off('all', onAll)
      listeners.clear()
      registeredTargets.clear()
    },
  }
}
