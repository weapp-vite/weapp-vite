import type { Stats } from 'node:fs'
import type { CompilerContext, MutableCompilerContext } from '../../context'
import { realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import picomatch from 'picomatch'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMockViteWatcher } from '../../../test/helpers/viteWatcher'
import { createModuleGraphService } from '../../moduleGraph/service'
import { createDevBuildWatcher } from '../buildPlugin/devBuildWatcher'
import { getHmrRuntimeSession } from '../hmrRuntimeSession'
import { createRuntimeState } from '../runtimeState'
import { watchAssetSources } from '../watch/assets'
import { attachStatefulHmrHost, createStatefulHmrHostPlugins } from './hostPlugins'
import { prepareStatefulClassicHandoff, prepareStatefulHmrHost, runStatefulHmrDev } from './session'
import { StatefulHmrTransport } from './transport'

const harness = vi.hoisted(() => ({
  createServer: vi.fn(),
  listen: vi.fn(),
  writeOutput: vi.fn(),
  closeAdapter: vi.fn(),
}))

vi.mock('vite', async importOriginal => ({
  ...await importOriginal<typeof import('vite')>(),
  createServer: harness.createServer,
}))
vi.mock('./outputWriter', () => ({ writeStatefulHmrOutput: harness.writeOutput }))
vi.mock('./viteAdapter', () => ({
  StatefulHmrViteAdapter: class {
    install() {}
    async close() { await harness.closeAdapter() }
    async start() { await harness.listen() }
  },
}))
vi.mock('../watch/assets', () => ({
  watchAssetSources: vi.fn(() => ({ ready: Promise.resolve(), close: async () => {} })),
}))

let root: string

beforeEach(async () => {
  vi.resetAllMocks()
  root = await fs.mkdtemp(path.join(tmpdir(), 'stateful-asset-lease-'))
  harness.createServer.mockImplementation(async (inlineConfig = {}) => ({
    config: { inlineConfig, root, publicDir: false, build: {}, server: {}, logger: { error: vi.fn() } },
    watcher: createMockViteWatcher(),
    middlewares: { use: vi.fn() },
    httpServer: { address: () => undefined },
    listen: harness.listen,
    restart: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  }))
})

it.each([false, true])('hands the asset lease to classic only after every old resource closes: borrowed %s', async (borrowed) => {
  const configPath = path.join(root, 'project.private.config.json')
  const original = '{"setting":{"compileHotReLoad":true}}'
  await fs.writeFile(configPath, original)
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      platform: 'weapp',
      cwd: root,
      absoluteSrcRoot: path.join(root, 'src'),
      outDir: path.join(root, 'dist'),
      projectPrivateConfigPath: configPath,
      multiPlatform: { enabled: false },
      weappViteConfig: {},
    },
  } as unknown as MutableCompilerContext
  const host = borrowed ? await harness.createServer() : undefined
  const detach = host ? attachStatefulHmrHost(ctx as CompilerContext, { server: host, controller: createStatefulHmrHostPlugins(ctx as CompilerContext) }) : undefined
  const watcher = await runStatefulHmrDev(ctx, { root, server: { watch: null } }, async () => {}, {
    entryIds: [],
    initial: { output: [], componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() },
    rebuild: async () => { throw new Error('Unexpected snapshot') },
  }, createDevBuildWatcher())
  if (!borrowed) {
    expect(harness.createServer.mock.calls[0]?.[0].server.watch).toBeNull()
  }
  const runtime = getHmrRuntimeSession(ctx)
  const closing = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  harness.closeAdapter.mockImplementation(async () => {
    closing.resolve()
    await release.promise
  })
  const activate = vi.spyOn(runtime.classicIdeConfig, 'activate')
  const handoff = vi.spyOn(runtime.classicIdeConfig, 'addPendingAssetHandoff')
  prepareStatefulClassicHandoff(ctx)
  const task = watcher.close()
  await closing.promise
  expect(activate).not.toHaveBeenCalled()
  expect(handoff).not.toHaveBeenCalled()
  expect((await fs.readJSON(configPath) as { setting: { compileHotReLoad: boolean } }).setting.compileHotReLoad).toBe(true)
  release.resolve()
  await task
  expect(activate).not.toHaveBeenCalled()
  expect(handoff).toHaveBeenCalledExactlyOnceWith(configPath, { assetOwner: expect.any(String), outDir: ctx.configService!.outDir })
  expect(runtime.classicIdeConfig.hasPendingAssetHandoff(configPath, ctx.configService!.outDir)).toBe(true)
  expect((await fs.readJSON(configPath) as { setting: { compileHotReLoad: boolean } }).setting.compileHotReLoad).toBe(true)
  expect(await runtime.classicIdeConfig.readRequested(configPath)).toBe(original)
  // 完整 classic 原生发布才激活交接；关闭旧 adapter 本身不能提前改变 IDE 重载模式。
  expect(await runtime.classicIdeConfig.activatePendingAssetHandoff(configPath, ctx.configService!.outDir)).toBe(true)
  expect(runtime.classicIdeConfig.hasPendingAssetHandoff(configPath)).toBe(false)
  expect(await fs.readJSON(configPath)).toEqual({ setting: { compileHotReLoad: false } })
  expect(await runtime.classicIdeConfig.readRequested(configPath)).toBe(original)
  await runtime.classicIdeConfig.close()
  expect(await fs.readFile(configPath, 'utf8')).toBe(original)
  detach?.()
})

it('touches the existing App stylesheet after disabling script hot reload to confirm the classic handoff', async () => {
  const configPath = path.join(root, 'project.private.config.json')
  const outDir = path.join(root, 'dist')
  const original = '{"setting":{"compileHotReLoad":true}}'
  const appStylePath = path.join(outDir, 'app.wxss')
  const appStyle = '.app { color: red; }'
  await fs.writeFile(configPath, original)
  await fs.outputFile(appStylePath, appStyle)
  await fs.utimes(appStylePath, new Date(0), new Date(0))
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      platform: 'weapp',
      cwd: root,
      absoluteSrcRoot: path.join(root, 'src'),
      outDir,
      projectPrivateConfigPath: configPath,
      multiPlatform: { enabled: false },
      weappViteConfig: {},
    },
  } as unknown as MutableCompilerContext
  const watcher = await runStatefulHmrDev(ctx, { root, server: { watch: null } }, async () => {}, {
    entryIds: [],
    initial: { output: [], componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() },
    rebuild: async () => { throw new Error('Unexpected snapshot') },
  }, createDevBuildWatcher())
  const runtime = getHmrRuntimeSession(ctx)
  vi.spyOn(StatefulHmrTransport.prototype, 'hasLoadedPage', 'get').mockReturnValue(true)
  const handoff = vi.spyOn(StatefulHmrTransport.prototype, 'waitForClassicReload').mockImplementation(async (triggerReload) => {
    expect(await triggerReload()).toBe(true)
  })
  prepareStatefulClassicHandoff(ctx)
  try {
    await watcher.close()

    expect(handoff).toHaveBeenCalledOnce()
    expect((await fs.readJSON(configPath) as { setting: { compileHotReLoad: boolean } }).setting.compileHotReLoad).toBe(false)
    expect(await fs.readFile(appStylePath, 'utf8')).toBe(appStyle)
    expect((await fs.stat(appStylePath)).mtimeMs).toBeGreaterThan(0)
  }
  finally {
    await runtime.classicIdeConfig.close()
  }
  expect(await fs.readFile(configPath, 'utf8')).toBe(original)
})

it.each(['failed-resource', 'terminal-started', 'different-project'] as const)('does not transfer an unsafe or unrelated close: %s', async (kind) => {
  const configPath = path.join(root, 'project.private.config.json')
  const original = '{"setting":{"compileHotReLoad":true}}'
  await fs.writeFile(configPath, original)
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      platform: 'weapp',
      cwd: root,
      absoluteSrcRoot: path.join(root, 'src'),
      outDir: path.join(root, 'dist'),
      projectPrivateConfigPath: configPath,
      multiPlatform: { enabled: false },
      weappViteConfig: {},
    },
  } as unknown as MutableCompilerContext
  const watcher = await runStatefulHmrDev(ctx, { root }, async () => {}, {
    entryIds: [],
    initial: { output: [], componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() },
    rebuild: async () => { throw new Error('Unexpected snapshot') },
  }, createDevBuildWatcher())
  const runtime = getHmrRuntimeSession(ctx)
  const activate = vi.spyOn(runtime.classicIdeConfig, 'activate')
  const handoff = vi.spyOn(runtime.classicIdeConfig, 'addPendingAssetHandoff')
  const failure = new Error('old adapter close failed')
  const entered = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  if (kind === 'terminal-started') {
    harness.closeAdapter.mockImplementation(async () => {
      entered.resolve()
      await release.promise
    })
  }
  if (kind === 'failed-resource') {
    harness.closeAdapter.mockRejectedValueOnce(failure)
    prepareStatefulClassicHandoff(ctx)
  }
  if (kind === 'different-project') {
    prepareStatefulClassicHandoff({})
  }
  const task = watcher.close()
  if (kind === 'terminal-started') {
    // standalone host 在 microtask 中关闭会话；等待 adapter 进入关闭，锁住 terminal 意图。
    await entered.promise
    prepareStatefulClassicHandoff(ctx)
    release.resolve()
  }
  if (kind === 'failed-resource') {
    await expect(task).rejects.toBe(failure)
    await expect(watcher.close()).rejects.toBe(failure)
  }
  else {
    await task
  }
  expect(activate).not.toHaveBeenCalled()
  expect(handoff).not.toHaveBeenCalled()
  expect(runtime.classicIdeConfig.hasPendingAssetHandoff(configPath)).toBe(false)
  expect(await fs.readFile(configPath, 'utf8')).toBe(original)
  await runtime.classicIdeConfig.close()
})

it('does not re-register the host root when asset watch starts', async () => {
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      platform: 'weapp',
      cwd: root,
      absoluteSrcRoot: path.join(root, 'src'),
      outDir: path.join(root, 'dist'),
      multiPlatform: { enabled: false },
      weappViteConfig: {},
    },
  } as unknown as MutableCompilerContext
  const host = await prepareStatefulHmrHost(ctx, { root })
  const watcher = await runStatefulHmrDev(ctx, { root }, async () => {}, {
    entryIds: [],
    initial: { output: [], componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() },
    rebuild: async () => { throw new Error('Unexpected snapshot') },
  }, createDevBuildWatcher())
  const added = host.server.watcher.add.mock.calls.flatMap(([targets]) => targets as string[])
  expect(added.map(target => path.normalize(target))).not.toContain(path.normalize(root))
  await watcher.close()
})

it.each([
  { kind: 'glob', ignored: '**/generated' },
  { kind: 'directory stats', ignored: (file: string, stats?: Stats) => path.basename(file) === 'generated' && stats?.isDirectory() === true, needsIgnoredCandidate: true },
])('delivers root copy assets through a real bundled-dev sidecar with $kind ignores', async ({ ignored, needsIgnoredCandidate }) => {
  const vite = await vi.importActual<typeof import('vite')>('vite')
  const assets = await vi.importActual<typeof import('../watch/assets')>('../watch/assets')
  vi.mocked(watchAssetSources).mockImplementationOnce(assets.watchAssetSources)
  root = await realpath(root)
  const src = path.join(root, 'src')
  const image = path.join(src, 'icon.png')
  const ignoredImage = path.join(src, 'generated', 'logo.png')
  const formerlyMissingImage = path.join(src, 'generated', 'new.png')
  const entry = path.join(root, 'entry.js')
  await fs.writeFile(entry, 'export default 1')
  await fs.outputFile(image, 'before')
  await fs.outputFile(ignoredImage, 'before')
  const watch = { usePolling: true, interval: 25, binaryInterval: 25, ignored }
  const ctx = {
    runtimeState: createRuntimeState(),
    moduleGraphService: createModuleGraphService(),
    configService: {
      cwd: root,
      absoluteSrcRoot: src,
      outDir: path.join(root, 'dist'),
      platform: 'weapp',
      multiPlatform: { enabled: false },
      inlineConfig: { server: { watch } },
      weappViteConfig: needsIgnoredCandidate
        ? { copy: { filter: (_file: string, _index: number, candidates: string[]) => candidates.includes(ignoredImage) } }
        : {},
    },
  } as unknown as CompilerContext
  const host = await vite.createServer({
    root,
    configFile: false,
    publicDir: false,
    // 缺失的 .env 文件会让 Chokidar 自行 add(root, basename)，与资产侧车登记无关。
    envDir: false,
    build: { rolldownOptions: { input: entry } },
    experimental: { bundledDev: true },
    server: { middlewareMode: true, ws: false, watch },
  })
  const detach = attachStatefulHmrHost(ctx, { server: host, controller: createStatefulHmrHostPlugins(ctx) })
  const add = vi.spyOn(host.watcher, 'add')
  const initial = { output: [], componentPageGlobalStyleRoutes: [], glassEaselAnalysisByOwner: new Map() }
  const rebuild = vi.fn(async () => initial)
  const record = vi.spyOn(ctx.moduleGraphService, 'recordChangedFile')
  let watcher
  try {
    await prepareStatefulHmrHost(ctx, { root })
    const bridge = ctx.runtimeState.watcher.nativeWatch!
    const nativeChanges = vi.fn()
    bridge.subscribe(nativeChanges)
    bridge.addTargets([entry])
    watcher = await runStatefulHmrDev(ctx, { root }, async () => {}, { entryIds: [], initial, rebuild }, createDevBuildWatcher())
    await vi.waitFor(() => expect(host.watcher.getWatched()[root]).toContain(path.basename(entry)))
    await fs.writeFile(entry, 'export default 22')
    await vi.waitFor(() => expect(nativeChanges).toHaveBeenCalledWith({ file: entry, event: 'update' }))
    await fs.writeFile(ignoredImage, 'changed ignored image')
    await fs.writeFile(formerlyMissingImage, 'new ignored image')
    await fs.writeFile(image, 'after edit')
    await vi.waitFor(() => expect(record).toHaveBeenCalledWith(image, 'update'))
    await vi.waitFor(() => expect(rebuild).toHaveBeenCalledWith([image]))
    expect(record).not.toHaveBeenCalledWith(ignoredImage, expect.anything())
    expect(record).not.toHaveBeenCalledWith(formerlyMissingImage, expect.anything())
    expect(rebuild).toHaveBeenCalledOnce()
    expect(add.mock.calls.flat(2)).not.toContain(root)
  }
  finally {
    await watcher?.close()
    detach()
    await host.close()
  }
})

afterEach(async () => {
  await fs.remove(root)
})

it.each([
  { multiPlatform: false, failStartup: false },
  { multiPlatform: true, failStartup: false },
  { multiPlatform: false, failStartup: true },
].flatMap(options => [false, true].map(borrowed => ({ ...options, borrowed }))))('owns and restores the IDE asset rule: $multiPlatform / startup failure $failStartup / borrowed $borrowed', async ({ multiPlatform, failStartup, borrowed }) => {
  const sourceConfigPath = path.join(root, 'project.private.config.json')
  const outDir = path.join(root, multiPlatform ? 'dist/weapp' : 'dist')
  const configPath = multiPlatform ? path.join(root, 'dist/project.private.config.json') : sourceConfigPath
  const original = '{"setting":{"compileHotReLoad":true},"watchOptions":{"ignore":["scratch/**"]}}\n'
  await fs.outputFile(configPath, original)
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      platform: 'weapp',
      cwd: root,
      absoluteSrcRoot: path.join(root, 'src'),
      outDir,
      projectPrivateConfigPath: sourceConfigPath,
      multiPlatform: { enabled: multiPlatform },
      weappViteConfig: {},
    },
  } as unknown as MutableCompilerContext
  const assertRule = async () => {
    const config = await fs.readJSON(configPath) as { watchOptions: { ignore: string[] } }
    const ignored = picomatch(config.watchOptions.ignore)
    const prefix = multiPlatform ? 'weapp' : 'dist'
    expect(ignored(`${prefix}/resources/changed.png`)).toBe(true)
    expect(ignored(`${prefix}/tab.png`)).toBe(false)
    expect(ignored(`${prefix}/pages/index.js`)).toBe(false)
  }
  harness.listen.mockImplementation(async () => {
    await assertRule()
    if (failStartup) {
      throw new Error('Host startup failed')
    }
  })
  harness.writeOutput.mockImplementation(assertRule)
  const hostServer = borrowed ? await harness.createServer() : undefined
  const detach = hostServer
    ? attachStatefulHmrHost(ctx as CompilerContext, {
        server: hostServer,
        controller: createStatefulHmrHostPlugins(ctx as CompilerContext),
      })
    : undefined
  const start = runStatefulHmrDev(ctx, { root }, async () => {}, {
    entryIds: [],
    initial: {
      output: [{ type: 'asset', fileName: 'app.json', source: JSON.stringify({ tabBar: { list: [{ iconPath: 'tab.png' }] } }) }],
      componentPageGlobalStyleRoutes: [],
      glassEaselAnalysisByOwner: new Map(),
    },
    rebuild: async () => { throw new Error('Unexpected snapshot') },
  }, createDevBuildWatcher())
  if (failStartup) {
    await expect(start).rejects.toThrow('Host startup failed')
  }
  else {
    const watcher = await start
    await assertRule()
    if (!borrowed) {
      // Vite 的信号退出直接关闭服务器，不一定经过公开 watcher。
      const server = await harness.createServer.mock.results[0]!.value
      await server.close()
    }
    await watcher.close()
    await watcher.close()
  }
  expect(await fs.readFile(configPath, 'utf8')).toBe(original)
  expect(await fs.pathExists(path.join(path.dirname(configPath), '.weapp-vite/ide-asset-watch.json'))).toBe(false)
  if (hostServer) {
    expect(hostServer.close).not.toHaveBeenCalled()
  }
  detach?.()
})
