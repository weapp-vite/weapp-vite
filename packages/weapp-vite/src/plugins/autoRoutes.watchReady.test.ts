import type { Plugin, PluginContext, ResolvedConfig } from 'vite'
import type { MutableCompilerContext } from '../context'
import { afterEach, expect, it, vi } from 'vitest'
import { createMockFileWatcher } from '../../test/helpers/mockFileWatcher'
import { subscribeAutoRoutesTopology } from '../runtime/autoRoutesPlugin/topology'
import { createRuntimeState } from '../runtime/runtimeState'
import { autoRoutes } from './autoRoutes'

const createFileWatcherMock = vi.hoisted(() => vi.fn())
vi.mock('../runtime/watch/fileWatcher', async importOriginal => ({
  ...await importOriginal<typeof import('../runtime/watch/fileWatcher')>(),
  createFileWatcher: createFileWatcherMock,
}))
vi.mock('../context/shared', () => ({ logger: { info: vi.fn(), error: vi.fn() } }))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

function fixture() {
  const route = '/project/src/pages/restored/index.js'
  const watcher = createMockFileWatcher({ autoReady: false })
  let scanning = true
  let ignoreInitial = true
  createFileWatcherMock.mockImplementation((_config, _targets, options: { ignoreInitial?: boolean }) => {
    ignoreInitial = options.ignoreInitial !== false
    return watcher
  })
  let signature = 'without-restored-page'
  const ctx = {
    runtimeState: createRuntimeState(),
    configService: {
      cwd: '/project',
      absoluteSrcRoot: '/project/src',
      isDev: true,
      relativeCwd: (file: string) => file.replace('/project/', ''),
      weappViteConfig: { autoRoutes: true },
      packageInfo: { rootPath: '/package' },
    },
    scanService: { markDirty: vi.fn() },
    autoRoutesService: {
      isEnabled: () => true,
      getWatchDirectories: () => ['/project/src/pages'],
      isPageDeclarationSource: () => false,
      getPageDeclarationOwners: () => [],
      getSignature: () => signature,
      getSourceFingerprint: () => undefined,
      handleFileChange: vi.fn(async () => {
        signature = 'with-restored-page'
        return true
      }),
    },
  } as unknown as MutableCompilerContext
  const plugin = autoRoutes(ctx)[0] as Plugin
  plugin.configResolved?.({ command: 'build' } as ResolvedConfig)
  return {
    ctx,
    route,
    watcher,
    start: () => plugin.buildStart?.call({ meta: { watchMode: false } } as PluginContext),
    finishScan() {
      scanning = false
      watcher.emit('ready')
    },
    failScan: (error: Error) => watcher.fail(error),
    restoreRoute() {
      // ignoreInitial 把初扫期间发现的文件纳入基线；它不会为该文件补发 create。
      if (!scanning || !ignoreInitial) {
        watcher.send({ event: 'create', file: route, kind: 'file' })
      }
    },
    cleanup: async () => {
      await Promise.all([...ctx.runtimeState.watcher.sidecarWatcherMap.values()].map(controller => controller.close()))
    },
  }
}

it('waits for the physical route watcher before completing development buildStart', async () => {
  const project = fixture()
  let completed = false
  const started = Promise.resolve(project.start()).then(() => {
    completed = true
  })
  try {
    await Promise.resolve()
    expect(completed).toBe(false)
    project.finishScan()
    await started
    expect(completed).toBe(true)
  }
  finally {
    project.finishScan()
    await started
    await project.cleanup()
  }
})

it('propagates the original route watcher initialization error', async () => {
  const project = fixture()
  const error = new Error('route initial crawl failed')
  const started = Promise.resolve(project.start())
  const failed = expect(started).rejects.toBe(error)
  const owner = [...project.ctx.runtimeState.watcher.sidecarWatcherMap.values()][0]!
  try {
    project.failScan(error)
    await failed
    // ready 独占初始化原错；成功收尾可重复等待，但不能再次关闭物理订阅。
    await expect(owner.close()).resolves.toBeUndefined()
    await expect(owner.close()).resolves.toBeUndefined()
    expect(project.watcher.close).toHaveBeenCalledOnce()
    expect(project.ctx.runtimeState.watcher.sidecarWatcherMap.size).toBe(0)
  }
  finally {
    project.finishScan()
    await started.catch(() => {})
    await project.cleanup()
  }
})

it('settles a pending initialization when its owning route watcher closes', async () => {
  const project = fixture()
  const started = Promise.resolve(project.start())
  try {
    await project.cleanup()
    await started
    await project.cleanup()
    expect(project.watcher.close).toHaveBeenCalledOnce()
    expect(project.ctx.runtimeState.watcher.sidecarWatcherMap.size).toBe(0)
  }
  finally {
    project.finishScan()
    await started.catch(() => {})
    await project.cleanup()
  }
})

it('publishes a restored route saved immediately after the initial build hook completes', async () => {
  vi.useFakeTimers()
  const project = fixture()
  const consume = vi.fn()
  const release = subscribeAutoRoutesTopology(project.ctx, consume)
  const published = Promise.resolve(project.start()).then(() => project.restoreRoute())
  try {
    // 保持初扫 gate 关闭一个微任务，让过早完成的构建真实落入 ignoreInitial 窗口。
    await Promise.resolve()
    project.finishScan()
    await published
    await vi.runAllTimersAsync()
    expect(project.ctx.autoRoutesService!.handleFileChange).toHaveBeenCalledWith(project.route, 'rename')
    expect(consume).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ file: project.route, event: 'create', topologyChanged: true }))
  }
  finally {
    release()
    project.finishScan()
    await published
    await project.cleanup()
  }
})
