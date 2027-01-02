import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import type { HeadlessSession } from '../../mpcore/packages/simulator/src'
import { readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY, WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY, WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE } from '@weapp-core/constants'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchAutomator } from '../utils/automator'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { startDevProcess } from '../utils/dev-process'
import { createDevProcessEnv } from '../utils/dev-process-env'
import { createDomAcceptance } from '../utils/domAcceptance'
import { createIssue1082Project } from '../utils/issue1082Project'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import { installStatefulHmrTransport } from '../utils/statefulHmrTransport'

const routes = ['/pages/home/index']
const root = path.resolve(import.meta.dirname, '../..')
const cliPath = path.join(root, 'packages/weapp-vite/bin/weapp-vite.js')

describe('issue #1082: publication after DevTools replaces the client', { concurrent: false }, () => {
  let directory: string
  let dev: ReturnType<typeof startDevProcess> | undefined
  let host: MiniProgram | undefined
  let headlessRuntime: HeadlessSession | undefined
  let disposeTransport: (() => void) | undefined

  function openRuntime(observeStatefulHmr = true): Promise<MiniProgram> {
    return launchAutomator({
      projectPath: directory,
      bridgeProjectMode: 'direct',
      warmupRoute: routes[0],
      warmupRootSelectors: ['#source'],
      configureHeadlessSession(session) {
        headlessRuntime = session
        if (observeStatefulHmr) {
          // 本用例显式更换 VM 确认 classic 交接，避免配置观察器再创建 companion 抢先确认。
          disposeTransport = installStatefulHmrTransport(session, path.join(directory, 'dist'), false, {
            // 模拟 DevTools 已接收批次但未执行缓存载荷，留给服务端确认看门狗触发完整构建。
            shouldExecutePublishedPayload: () => false,
          })
        }
      },
    })
  }

  async function replaceHeadlessRuntime(observeStatefulHmr = false) {
    const previous = host!
    const previousRuntime = headlessRuntime!
    await expect.poll(() => previous.evaluate((key: string) => {
      const globals = globalThis as any
      return [globals[key], globals.wx?.[key]].every(client => !client || client.getTransportState?.().phase === 'stopped')
    }, WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY), { timeout: 30_000 }).toBe(true)
    await disposeTransport?.()
    disposeTransport = undefined
    await previous.close()
    host = undefined
    expect(previousRuntime.isClosed).toBe(true)
    await expect(previous.currentPage()).rejects.toThrow(/closed/i)
    // 新 VM 可确认旧 AppService 已加载，或消费完整 classic 产物，避免复用旧 VM 缓存。
    host = await openRuntime(observeStatefulHmr)
    return host
  }

  async function buildHeadlessClassicOutput(label: string) {
    const configPath = path.join(directory, 'weapp-vite.config.ts')
    const classicConfigPath = path.join(directory, 'weapp-vite.headless-classic.config.ts')
    const config = await readFile(configPath, 'utf8')
    const classicConfig = config.replace('runtime: \'stateful-experimental\'', 'runtime: \'classic\'')
    expect(classicConfig).not.toBe(config)
    await writeFile(classicConfigPath, classicConfig)
    try {
      // headless 完成旧 AppService 确认后，以 classic 配置模拟 DevTools 的完整编译。
      await runWeappViteBuildWithLogCapture({
        cliPath,
        configFile: classicConfigPath,
        projectRoot: directory,
        platform: 'weapp',
        skipNpm: true,
        label: `ide:issue-1082:headless-classic-rebuild:${label}`,
      })
    }
    finally {
      await rm(classicConfigPath, { force: true })
    }
  }

  beforeAll(async () => {
    directory = await createIssue1082Project()
    dev = startDevProcess(process.execPath, [cliPath, 'dev', '--non-interactive'], {
      cwd: directory,
      env: createDevProcessEnv(),
      all: true,
    })
    await dev.waitForInitialBuild()
    // fixture 关闭 IDE 热重载，刻意覆盖宿主自动重编译造成的客户端更换。
    host = await openRuntime()
  }, 180_000)

  afterAll(async () => {
    await disposeTransport?.()
    await host?.close()
    await dev?.stop()
    if (directory) {
      await rm(directory, { recursive: true, force: true })
    }
  }, 60_000)

  it('rebuilds pending changes when the host cannot re-execute a cached payload module', async (context) => {
    context.onTestFailed(async () => {
      process.stdout.write(dev?.getOutput().slice(-12_000) ?? '')
      const diagnostics = await host?.evaluate((clientKey: string, bridgeKey: string) => {
        const client = (globalThis as any)[clientKey]
        const bridge = (globalThis as any)[bridgeKey]
        const runtime = (globalThis as any).__rolldown_runtime__
        const moduleLoader = typeof require === 'function' ? require as any : undefined
        return {
          moduleLoader: {
            available: Boolean(moduleLoader),
            keys: moduleLoader ? Object.keys(moduleLoader) : [],
            cacheKeys: Object.keys(moduleLoader?.cache ?? {}).filter((key: string) => key.includes('__weapp_vite_hmr')),
          },
          transport: client?.getTransportState(),
          apply: client?.getLastApply(),
          bridge: bridge?.getDebugSnapshot?.(true),
          runtime: {
            version: client?.getVersion?.(),
            pushedGen: runtime?.pushedGen,
            appliedGen: runtime?.appliedGen,
            knownGen: runtime?.knownGen,
            lastPayloadGen: runtime?.lastPayloadGen,
            moduleCache: [...(runtime?.moduleCache?.keys?.() ?? [])],
            factoriesNotRun: [...(runtime?.factoriesNotRun ?? [])],
            pulledPayloads: [...(runtime?.pulledPayloads?.entries?.() ?? [])].map(([nonce, payload]: any) => ({ nonce, ...payload })),
          },
          pages: typeof getCurrentPages === 'function' ? getCurrentPages().map((page: any) => ({ route: page.route, data: page.data, webview: page.__wxWebviewId__ })) : [],
        }
      }, WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY, WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)
      process.stdout.write(JSON.stringify(diagnostics))
      const update = await readFile(path.join(directory, 'dist', WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE), 'utf8').catch(() => '')
      process.stdout.write(update.slice(-8_000))
    })
    let session = host!
    const page = await session.reLaunch(routes[0]!)
    const initialPagePath = page.path
    await expect.poll(() => session.evaluate((key: string) => (globalThis as any)[key].getTransportState().initialReady, WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY), { timeout: 30_000 }).toBe(true)
    const provider = resolveRuntimeProviderName()
    const acceptance = createDomAcceptance(context, 'e2e-apps/github-issues/fixtures/issue-1082-confirmation', ['first', 'second', 'restored'].map(id => ({
      id,
      route: routes[0]!,
      action: '更新业务模块并检查客户端替换后的完整构建回退',
      nodes: [{ selector: '#source', text: `vue-${id}` }],
      ...(id === 'first' && provider === 'headless'
        ? { expectedErrors: [{ source: 'runtime' as const, level: 'error' as const, channel: 'runtime', text: '[weapp-vite] stateful HMR patch failed: HMR payload execution timed out', count: 1 }] }
        : {}),
    })))
    for (const label of ['first', 'second', 'restored']) {
      const update = async () => {
        await writeFile(path.join(directory, 'src/pages/home/label.js'), `export const label = '${label}'\n`)
        if (label === 'first') {
          await expect.poll(() => dev?.getOutput() ?? '', { timeout: 20_000 }).toContain('stateful HMR capability fallback runtime-contract')
        }
        if (provider === 'headless') {
          if (label === 'first') {
            // 让新 VM 加载旧 AppService 并完成 classic 切换确认，再用 CLI 补齐宿主编译。
            session = await replaceHeadlessRuntime(true)
            // 必须由当前 VM 收到退役回执，才能关闭开发服务并进入下一次完整编译。
            await expect.poll(() => session.evaluate((key: string) => (globalThis as any)[key]?.getTransportState(), WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY), { timeout: 30_000 }).toMatchObject({
              phase: 'stopped',
              lastResponse: { action: 'register', statusCode: 410, type: 'retired' },
            })
            await expect.poll(() => dev?.getOutput() ?? '', { timeout: 60_000 }).toContain('HMR classic ready')
            await dev?.stop()
            dev = undefined
          }
          await buildHeadlessClassicOutput(label)
          session = await replaceHeadlessRuntime(false)
        }
      }
      if (label === 'first') {
        await acceptance.act(label, update)
      }
      else {
        await update()
      }
      await expect.poll(async () => (await (await session.currentPage()).$('#source'))?.text(), { timeout: 60_000 }).toBe(`vue-${label}`)
      await acceptance.check(label, session, await session.currentPage())
    }
    const current = await session.currentPage()
    await (await current.$('#increment'))!.tap()
    await expect.poll(async () => (await current.$('#increment'))?.text()).toBe('1')
    expect(initialPagePath).toBe(routes[0]!.slice(1))
  }, 150_000)
})
