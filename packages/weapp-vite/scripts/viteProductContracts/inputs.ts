import type { ViteDevServer } from 'vite'
import type { ProductFailure } from './support'
import assert from 'node:assert/strict'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createLogger } from 'vite'
import { createDevViteServer } from '../../src/devLifecycle/vite'
import { closeServers, event, fixture, serverConfig, waitFor } from './support'

type Watcher = ViteDevServer['watcher']

function sameFile(first: string, second: string) {
  const normalize = (file: string) => {
    const absolute = path.resolve(file).replaceAll('\\', '/')
    return process.platform === 'win32' ? absolute.toLowerCase() : absolute
  }
  return normalize(first) === normalize(second)
}

function watched(watcher: Watcher, file: string) {
  const base = watcher.options.cwd ?? process.cwd()
  return Object.entries(watcher.getWatched()).some(([directory, children]) => children.some(child => sameFile(path.resolve(base, directory, child), file)))
}

async function settle(backend: 'native' | 'polling', interval = 10) {
  // 轮询 watcher 需要跨过一个 interval 才建立稳定基线；原生后端只让事件循环完成注册。
  await new Promise(resolve => setTimeout(resolve, backend === 'polling' ? interval + 120 : 220))
}

/** 两种宿主后端都只验证单 server、真实外部输入和可观察的新语义。 */
export async function watcherInputs() {
  for (const backend of ['native', 'polling'] as const) {
    await fixture({
      'project/package.json': '{"name":"product-inputs","type":"module"}',
      'project/source.js': 'export const marker = "initial-input"; export const dependency = "__product_dependency__"',
      'project/ignored.js': 'export const ignored = "initial-ignored"',
      'plugin/dependency.txt': 'plugin-input-initial',
      'dynamic/source.txt': 'dynamic-input-initial',
    }, async (workspace) => {
      const root = path.join(workspace, 'project')
      const source = path.join(root, 'source.js')
      const ignoredFile = path.join(root, 'ignored.js')
      const dependency = path.join(workspace, 'plugin/dependency.txt')
      const dynamic = path.join(workspace, 'dynamic/source.txt')
      const envDir = path.join(workspace, 'environment')
      const envFile = path.join(envDir, '.env')
      const envKey = 'VITE_WEAPP_VITE_PRODUCT_INPUT'
      const errors: unknown[] = []
      let marker = 'initial-input'
      let dependencyValue = 'plugin-input-initial'
      let dynamicChanges = 0
      let ignoredEvents = 0
      let retiredWatcher: Watcher | undefined
      let retiredChanges = 0
      let server: ViteDevServer | undefined
      let failure: ProductFailure | undefined
      try {
        const logger = createLogger('silent')
        const originalError = logger.error.bind(logger)
        logger.error = (message, options) => {
          errors.push(message)
          originalError(message, options)
        }
        // envDir 与 env 文件需在宿主启动前存在，Vite 才会建立稳定的 change 观察；随后改值验证重启。
        await mkdir(envDir, { recursive: true })
        await writeFile(envFile, `${envKey}=initial-external-environment
`)
        server = await createDevViteServer({
          ...serverConfig(root),
          customLogger: logger,
          envDir,
          plugins: [{
            name: 'product:third-party-external-input',
            configureServer(host) {
              host.watcher.on('all', (kind, file) => {
                if (kind === 'change' && sameFile(file, dynamic)) {
                  dynamicChanges++
                }
                if (sameFile(file, ignoredFile)) {
                  ignoredEvents++
                }
                if (host.watcher === retiredWatcher && kind === 'change' && sameFile(file, source)) {
                  retiredChanges++
                }
              })
              host.watcher.on('error', error => errors.push(error))
            },
            async transform(code, id) {
              if (sameFile(id.split('?')[0]!, source)) {
                this.addWatchFile(dependency)
                return code.replace('"__product_dependency__"', JSON.stringify(await readFile(dependency, 'utf8')))
              }
            },
          }],
          server: {
            ...serverConfig(root).server,
            // Vite 仅在启用 HMR 时响应 env 文件自动重启；端口由系统分配。
            hmr: { port: 0 },
            fs: { allow: [workspace] },
            watch: { useFsEvents: false, usePolling: backend === 'polling', interval: 10, ignored: ['**/ignored.js'] },
          },
        })
        await waitFor(() => watched(server!.watcher, source), Boolean, 'Product startup must register source')
        await settle(backend)

        const transformed = async () => {
          const result = await waitFor(async () => {
            if (errors.length) {
              throw errors[0]
            }
            return await server!.transformRequest('/source.js')
          }, output => output?.code.includes(marker) === true && output.code.includes(dependencyValue), 'Product transform did not publish the current source and dependency')
          assert.ok(result?.code.includes(marker) && result.code.includes(dependencyValue))
        }
        const save = async (next: string, atomic = false) => {
          try {
            // 宿主 watcher 会合并过近的保存；每次观察前先跨过本轮批次窗口。
            await settle(backend)
            const write = async () => {
              marker = next
              const code = `export const marker = ${JSON.stringify(marker)}; export const dependency = "__product_dependency__"`
              if (atomic) {
                await writeFile(`${source}.next`, code)
                await rename(`${source}.next`, source)
              }
              else {
                await writeFile(source, code)
              }
            }
            if (atomic) {
              // 原子替换可能以 add/unlink 交付；新语义只要求最终内容生效。
              await write()
            }
            else {
              await event(server!, source, write)
            }
            await transformed()
          }
          catch (error) {
            throw new Error(`save:${next}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
          }
        }

        await save(`${backend}-startup-save`)

        await waitFor(() => watched(server!.watcher, dependency), Boolean, 'External addWatchFile input must register')
        await settle(backend)
        dependencyValue = 'plugin-input-updated'
        await event(server, dependency, () => writeFile(dependency, dependencyValue))
        await transformed()

        assert.equal(server.watcher.add(dynamic), server.watcher)
        await waitFor(() => watched(server.watcher, dynamic), Boolean, 'Dynamic input must register')
        await settle(backend)
        await event(server, dynamic, () => writeFile(dynamic, 'dynamic-input-first-save'))
        assert.ok(dynamicChanges > 0, 'Dynamic input must deliver changes')

        assert.equal(server.watcher.unwatch(dynamic), server.watcher)
        await waitFor(() => watched(server.watcher, dynamic), value => !value, 'Dynamic input must be unwatched')
        const unwatched = dynamicChanges
        await writeFile(dynamic, 'dynamic-input-unwatched-save')
        await save(`${backend}-unwatch-sentinel`)
        assert.equal(dynamicChanges, unwatched, 'Unwatched external input must not publish changes')

        assert.equal(server.watcher.add(dynamic), server.watcher)
        await waitFor(() => watched(server.watcher, dynamic), Boolean, 'Dynamic input must be re-registered')
        await settle(backend)
        await event(server, dynamic, () => writeFile(dynamic, 'dynamic-input-restored-save'))
        assert.ok(dynamicChanges > unwatched, 'Re-registered input must deliver changes again')

        const ignoredBefore = ignoredEvents
        await writeFile(ignoredFile, 'export const ignored = "changed-ignored"')
        await save(`${backend}-ignored-sentinel`)
        assert.equal(ignoredEvents, ignoredBefore, 'Ignored input must remain silent')

        await save(`${backend}-atomic-replacement`, true)

        const previous = server.config
        retiredWatcher = server.watcher
        await mkdir(envDir, { recursive: true })
        await writeFile(envFile, `${envKey}=created-external-environment\n`)
        let restartState: Record<string, unknown> = {}
        await waitFor(() => {
          if (errors.length) {
            throw errors[0]
          }
          restartState = {
            backend,
            configChanged: server!.config !== previous,
            watcherChanged: server!.watcher !== retiredWatcher,
            sourceRegistered: watched(server!.watcher, source),
            env: server!.config.env[envKey] ?? null,
          }
          return restartState.configChanged && restartState.watcherChanged && restartState.sourceRegistered && restartState.env === 'created-external-environment'
        }, Boolean, 'Environment edit must replace the watcher and register source inputs').catch((error) => {
          throw new Error(`Environment restart state: ${JSON.stringify(restartState)}`, { cause: error })
        })
        await settle(backend)
        const stopped = retiredChanges
        await save(`${backend}-env-restarted-save`)
        assert.equal(retiredChanges, stopped, 'Retired watcher must not receive saves after restart')
        await rm(envDir, { recursive: true, force: true })
      }
      catch (error) { failure = { error } }
      finally {
        await closeServers(server ? [server] : [], failure)
      }
    })
  }
  return {
    backends: ['native', 'polling'],
    startupSave: true,
    externalPluginInput: true,
    dynamicAddUnwatchAndRestore: true,
    atomicReplacement: true,
    ignoredInputSilent: true,
    environmentRestart: true,
    retiredOwnersStopped: true,
  }
}
