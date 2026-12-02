import type { ViteDevServer } from 'vite'
import type { DevModuleGraphChange } from '../../moduleGraph/devProvider'
import type { createViteInputRegistration } from './viteRegistration'
import { createViteInputRegistration as registerViteInputs } from './viteRegistration'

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
        if (targets.length) {
          server.watcher.add(targets)
        }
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
    },
  }
}
