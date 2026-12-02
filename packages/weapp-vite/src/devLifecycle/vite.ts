import type { InlineConfig, Plugin, ViteDevServer } from 'vite'
import type { DevServerCloseRecord } from './server'
import path from 'node:path'
import { createServer, mergeConfig, resolveConfig } from 'vite'
import { deduplicateCleanupErrors } from '../runtime/watcher/cleanupErrors'
import { getDevServerCloseRecord } from './server'
import { getDevShutdownScope } from './shutdown'

interface OwnedGeneration {
  record: DevServerCloseRecord
  release: () => void
}

function throwCleanupErrors(errors: unknown[]) {
  const unique = deduplicateCleanupErrors(errors)
  if (unique.length) {
    throw unique.length === 1 ? unique[0] : new AggregateError(unique, 'Vite acquisition and cleanup failed', { cause: unique[0] })
  }
}

async function resolveOwnedConfig(config: InlineConfig, gatePlugin: Plugin) {
  return await resolveConfig(config, 'serve', undefined, undefined, undefined, undefined, (plugins) => {
    // 在 Vite 创建 hook 排序缓存前插入，首次启动与每次原生重启使用同一规则。
    plugins.unshift(gatePlugin)
  })
}

/** 等待宿主 watcher 完成首轮登记；轮询后端还需跨过一个 interval 才具备稳定基线。 */
async function waitForHostWatcherStartup(server: ViteDevServer) {
  const config = server.config as ViteDevServer['config'] | undefined
  const watch = config?.server?.watch
  const watcher = server.watcher as (ViteDevServer['watcher'] & { getWatched?: () => Record<string, string[]> }) | undefined
  if (!watch || !watcher || typeof watcher.getWatched !== 'function') {
    return
  }
  const root = config!.root
  const cwd = watcher.options?.cwd ?? root
  const watchedRoot = () => {
    try {
      return Object.keys(watcher.getWatched()).some((directory) => {
        const relative = path.relative(root, path.resolve(cwd, directory))
        return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
      })
    }
    catch {
      return false
    }
  }
  const deadline = Date.now() + 5000
  while (!watchedRoot() && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  if (typeof watch === 'object' && watch.usePolling) {
    await new Promise(resolve => setTimeout(resolve, Math.min(1000, (watch.interval ?? 100) + 20)))
  }
}

/** 产品自有 Vite 宿主只保留关闭与重启归属；watcher 由 Vite 自身创建。 */
export async function createDevViteServer(inlineConfig: InlineConfig): Promise<ViteDevServer> {
  const scope = getDevShutdownScope()
  const run = <T>(phase: 'startup' | 'restart' | 'cleanup', action: () => T | Promise<T>) => scope ? scope.run(phase, action) : Promise.resolve().then(action)
  const generations = new Set<OwnedGeneration>()
  const retire = (generation: OwnedGeneration) => {
    generation.release()
    generations.delete(generation)
  }
  const closeGeneration = async (generation: OwnedGeneration) => {
    await generation.record.close()
    retire(generation)
  }
  const closeGenerations = async (targets: OwnedGeneration[]) => {
    const results = await Promise.allSettled(targets.map(closeGeneration))
    return results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
  }
  const gatePlugin: Plugin = {
    name: 'weapp-vite:dev-shutdown',
    configureServer: {
      order: 'pre',
      async handler(server) {
        const record = getDevServerCloseRecord(server)
        const generation: OwnedGeneration = { record, release: () => {} }
        if (scope) {
          record.gate = closeLocal => scope.stopping && !scope.isInternalOperation()
            ? scope.done
            : scope.run('cleanup', closeLocal)
        }
        generation.release = scope?.own(() => closeGeneration(generation)) ?? (() => {})
        generations.add(generation)

        const nativeRestart = server.restart.bind(server)
        let restarting: Promise<void> | undefined
        server.restart = force => restarting ??= run('restart', async () => {
          if (scope?.stopping) {
            return
          }
          const previousConfig = server.config
          const previousGeneration = getDevServerCloseRecord(server)
          const existing = new Set(generations)
          // 每代重新读取用户配置及依赖；不能让文件配置中的 pre hook 抢在退出 gate 前。
          const nextConfig = force
            ? mergeConfig(previousConfig.inlineConfig, { forceOptimizeDeps: true })
            : previousConfig.inlineConfig
          const resolved = await resolveOwnedConfig(nextConfig, gatePlugin)
          // 此槽位的类型仍是 InlineConfig，但 Vite 的创建入口明确接受 ResolvedConfig。
          const restartConfig = { ...previousConfig, inlineConfig: resolved as unknown as InlineConfig }
          server.config = restartConfig
          const errors: unknown[] = []
          try {
            // Vite 支持 ResolvedConfig；原生重启仍负责环境交接与服务器对象替换。
            await nativeRestart(force)
          }
          catch (error) {
            errors.push(error)
          }
          finally {
            if (server.config === restartConfig) {
              server.config = previousConfig
            }
            const active = getDevServerCloseRecord(server)
            if (active !== previousGeneration) {
              // 交接后旧 native close 已指向新宿主；旧代已由 Vite 关闭，只注销其归属。
              for (const previous of existing) {
                retire(previous)
              }
            }
            // Vite 会记录并吞掉 replacement 初始化错误，这些未接管的代仍由我们释放。
            const abandoned = [...generations].filter(current => !existing.has(current) && current.record !== active)
            const cleanupErrors = await closeGenerations(abandoned)
            if (!errors.length && abandoned.length && scope?.stopping) {
              errors.push(new Error('Vite replacement server initialization failed during development shutdown'))
            }
            errors.push(...cleanupErrors)
          }
          throwCleanupErrors(errors)
        }).finally(() => {
          restarting = undefined
        })
      },
    },
  }

  return run('startup', async () => {
    try {
      const server = await createServer(await resolveOwnedConfig(inlineConfig, gatePlugin))
      await waitForHostWatcherStartup(server)
      return server
    }
    catch (error) {
      const errors = [...new Set([error, ...await closeGenerations([...generations])])]
      throwCleanupErrors(errors)
      throw error
    }
  })
}
