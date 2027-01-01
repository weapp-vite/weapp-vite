import type { CompilerContext } from '../../context'
import type { StartDevHotkeysOptions } from '../devHotkeys'
import type { MaybeStartForwardConsoleOptions } from '../forwardConsole'
import type * as OptionsModule from '../options'
import type { RuntimeTargets } from '../runtime'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'pathe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MANAGED_PROJECT_JOURNAL_ENV } from 'weapp-ide-cli'
import { analyzeSubpackages } from '../../analyze/subpackages'
import { createCompilerContext } from '../../createContext'
import { readDashboardFileContent } from '../../dashboard/content'
import { createDevShutdownScope } from '../../devLifecycle/shutdown'
import { createDevBuildWatcher } from '../../runtime/buildPlugin/devBuildWatcher'
import { getHmrRuntimeSession } from '../../runtime/hmrRuntimeSession'
import { startAnalyzeDashboard } from '../analyze/dashboard'
import { registerServeCommand } from './serve'
import { createAnalyzeController } from './serve/analyze'

const filterDuplicateOptionsMock = vi.hoisted(() => vi.fn())
const resolveConfigFileMock = vi.hoisted(() => vi.fn())
const isUiEnabledMock = vi.hoisted(() => vi.fn(() => true))
const resolveRuntimeTargetsMock = vi.hoisted(() => {
  const miniBackend = {
    descriptor: {
      id: 'miniprogram',
      runtime: 'miniprogram',
      aliases: ['weapp'],
      capabilities: {
        build: true,
        dev: true,
        ide: true,
        analyze: true,
        npm: true,
        workers: true,
        lib: true,
      },
    },
    driver: {
      dev: (ctx: any, options: any) => ctx.buildService.build(options),
      close: (ctx: any) => ctx.watcherService.closeAll(),
    },
    platform: 'weapp',
  }
  return vi.fn(() => ({
    kind: 'miniprogram',
    label: 'weapp',
    entries: [miniBackend],
    platform: 'weapp',
    rawPlatform: 'weapp',
    get: (id: string) => id === 'miniprogram' ? miniBackend : undefined,
    has: (capability: string) => Boolean((miniBackend.descriptor.capabilities as any)[capability]),
    select: (capability: string) => (miniBackend.descriptor.capabilities as any)[capability] ? [miniBackend] : [],
  }))
})
const createInlineConfigMock = vi.hoisted(() => vi.fn(() => ({})))
const logRuntimeTargetMock = vi.hoisted(() => vi.fn())
const createCompilerContextMock = vi.hoisted(() => vi.fn())
const analyzeSubpackagesMock = vi.hoisted(() => vi.fn())
const startAnalyzeDashboardMock = vi.hoisted(() => vi.fn())
const logBuildAppFinishMock = vi.hoisted(() => vi.fn())
const maybeStartForwardConsoleMock = vi.hoisted(() => vi.fn())
const closeActiveForwardConsoleMock = vi.hoisted(() => vi.fn())
const detectAiDevelopmentEnvironmentMock = vi.hoisted(() => vi.fn())
const openIdeMock = vi.hoisted(() => vi.fn())
const resolveIdeProjectRootMock = vi.hoisted(() => vi.fn((root: string) => root))
const loggerSuccessMock = vi.hoisted(() => vi.fn())
const loggerWarnMock = vi.hoisted(() => vi.fn())
const loggerErrorMock = vi.hoisted(() => vi.fn())
const devHotkeysCloseMock = vi.hoisted(() => vi.fn())
const devHotkeysRestoreMock = vi.hoisted(() => vi.fn())
const devHotkeysSuspendMock = vi.hoisted(() => vi.fn())
const watcherCloseAllMock = vi.hoisted(() => vi.fn())
const buildServiceBuildMock = vi.hoisted(() => vi.fn())
const syncSupportFileResolverComponentsMock = vi.hoisted(() => vi.fn())
const fakeProcess = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: any[]) => void>>()
  return {
    cwd: vi.fn(() => '/cwd-project'),
    env: {} as Record<string, string | undefined>,
    versions: {
      node: '22.0.0',
    },
    emit(event: string, ...args: any[]) {
      listeners.get(event)?.forEach(listener => listener(...args))
    },
    on(event: string, listener: (...args: any[]) => void) {
      const bucket = listeners.get(event) ?? new Set<(...args: any[]) => void>()
      bucket.add(listener)
      listeners.set(event, bucket)
      return this
    },
    off(event: string, listener: (...args: any[]) => void) {
      listeners.get(event)?.delete(listener)
      return this
    },
    listenerCount(event: string) {
      return listeners.get(event)?.size ?? 0
    },
    removeAllListeners() {
      listeners.clear()
      return this
    },
  }
})
let hotkeysReady: PromiseWithResolvers<StartDevHotkeysOptions>
const startDevHotkeysMock = vi.hoisted(() => vi.fn((options: StartDevHotkeysOptions) => {
  hotkeysReady.resolve(options)
  return {
    close: devHotkeysCloseMock,
    restore: devHotkeysRestoreMock,
    suspend: devHotkeysSuspendMock,
  }
}))

class MockWatcher extends EventEmitter {
  close = vi.fn()
}

function createAnalyzeTestContext(): CompilerContext {
  return {
    configService: {
      absolutePluginRoot: undefined,
      absoluteSrcRoot: '/project/src',
      cwd: '/project',
      mode: 'development',
      outDir: '/project/dist',
      multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
      packageManager: { agent: 'pnpm' },
      weappViteConfig: {
        analyze: {
          history: false,
        },
      },
    },
    runtimeState: {
      build: {
        hmr: {
          recentProfiles: [],
        },
      },
    },
  } as unknown as CompilerContext
}

vi.mock('node:process', () => ({
  default: fakeProcess,
}))

vi.mock('../../logger', () => ({
  default: {
    success: loggerSuccessMock,
    warn: loggerWarnMock,
    error: loggerErrorMock,
  },
}))

vi.mock('../options', async importOriginal => ({
  ...await importOriginal<typeof OptionsModule>(),
  filterDuplicateOptions: filterDuplicateOptionsMock,
  resolveConfigFile: resolveConfigFileMock,
  isUiEnabled: isUiEnabledMock,
}))

vi.mock('../runtime', async importOriginal => ({
  ...await importOriginal<typeof import('../runtime')>(),
  resolveRuntimeTargets: resolveRuntimeTargetsMock,
  createInlineConfig: createInlineConfigMock,
  logRuntimeTarget: logRuntimeTargetMock,
}))

vi.mock('../../createContext', () => ({
  createCompilerContext: createCompilerContextMock,
}))

vi.mock('../../aiEnvironment', () => ({
  detectAiDevelopmentEnvironment: detectAiDevelopmentEnvironmentMock,
}))

vi.mock('../../analyze/subpackages', () => ({
  analyzeSubpackages: analyzeSubpackagesMock,
}))

vi.mock('../analyze/dashboard', () => ({
  startAnalyzeDashboard: startAnalyzeDashboardMock,
}))

vi.mock('../logBuildAppFinish', () => ({
  logBuildAppFinish: logBuildAppFinishMock,
}))

vi.mock('../forwardConsole', () => ({
  closeActiveForwardConsole: closeActiveForwardConsoleMock,
  maybeStartForwardConsole: maybeStartForwardConsoleMock,
}))

vi.mock('../openIde', () => ({
  openIde: openIdeMock,
  resolveIdeProjectRoot: resolveIdeProjectRootMock,
}))

vi.mock('../devHotkeys', () => ({
  startDevHotkeys: startDevHotkeysMock,
}))

function createServeActionHandler() {
  let actionHandler: ((root: string, options: any) => Promise<void>) | undefined
  const chain = {
    alias: vi.fn(() => chain),
    option: vi.fn(() => chain),
    action: vi.fn((handler: (root: string, options: any) => Promise<void>) => {
      actionHandler = handler
      return chain
    }),
  }
  const cli = {
    command: vi.fn(() => chain),
  }

  registerServeCommand(cli as any)
  if (!actionHandler) {
    throw new Error('failed to capture serve action handler')
  }
  return actionHandler
}

describe('serve cli command', () => {
  beforeEach(() => {
    delete fakeProcess.env[MANAGED_PROJECT_JOURNAL_ENV]
    vi.clearAllMocks()
    isUiEnabledMock.mockReset().mockReturnValue(true)
    hotkeysReady = Promise.withResolvers<StartDevHotkeysOptions>()
    devHotkeysCloseMock.mockReset()
    devHotkeysRestoreMock.mockReset()
    devHotkeysSuspendMock.mockReset()
    maybeStartForwardConsoleMock.mockReset()
    closeActiveForwardConsoleMock.mockReset()
    closeActiveForwardConsoleMock.mockResolvedValue(undefined)
    detectAiDevelopmentEnvironmentMock.mockReset()
    detectAiDevelopmentEnvironmentMock.mockResolvedValue({
      agentName: 'codex',
      isAgent: true,
    })
    resolveConfigFileMock.mockReturnValue(undefined)
    resolveIdeProjectRootMock.mockReset()
    resolveIdeProjectRootMock.mockImplementation((root: string) => root)
    const emitRuntimeEvents = vi.fn()
    const update = vi.fn().mockResolvedValue(undefined)
    buildServiceBuildMock.mockReset()
    buildServiceBuildMock.mockResolvedValue({})
    createCompilerContextMock
      .mockReset()
      .mockResolvedValueOnce({
        buildService: {
          build: buildServiceBuildMock,
        },
        autoImportService: {
          syncSupportFileResolverComponents: syncSupportFileResolverComponentsMock,
        },
        configService: {
          platform: 'weapp',
          cwd: '/project',
          mode: 'development',
          outDir: '/project/dist',
          mpDistRoot: '/project/dist',
          multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
          packageManager: { agent: 'pnpm' },
          weappViteConfig: {
            analyze: {
              history: false,
            },
          },
        },
        webService: undefined,
        watcherService: {
          closeAll: watcherCloseAllMock,
        },
      })
      .mockResolvedValue({
        configService: {
          cwd: '/project',
          mode: 'development',
          multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        },
      })
    analyzeSubpackagesMock.mockReset()
    analyzeSubpackagesMock
      .mockResolvedValueOnce({
        packages: [{ id: 'initial', label: 'initial', files: [] }],
        modules: [],
        subPackages: [],
      })
      .mockResolvedValueOnce({
        packages: [{ id: 'refresh', label: 'refresh', files: [] }],
        modules: [{ id: 'm1', source: 'src/a.ts', sourceType: 'src', packages: [] }],
        subPackages: [],
      })
    startAnalyzeDashboardMock.mockResolvedValue({
      emitRuntimeEvents,
      update,
      waitForExit: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      urls: ['http://127.0.0.1:4173/'],
    })
    watcherCloseAllMock.mockReset()
    syncSupportFileResolverComponentsMock.mockReset()
    syncSupportFileResolverComponentsMock.mockResolvedValue(undefined)
    fakeProcess.removeAllListeners()
  })

  it.each([false, true])('restores classic config only after all backends close successfully: failure %s', async (failClose) => {
    isUiEnabledMock.mockReturnValueOnce(false)
    const events: string[] = []
    const failure = new Error('owned backend close failed')
    watcherCloseAllMock.mockImplementation(async () => {
      events.push('backend')
      if (failClose) {
        throw failure
      }
    })
    const action = createServeActionHandler()('/project', {})
    await vi.waitFor(() => expect(logBuildAppFinishMock).toHaveBeenCalled())
    const ctx = await createCompilerContextMock.mock.results[0]!.value as CompilerContext
    const restore = vi.spyOn(getHmrRuntimeSession(ctx).classicIdeConfig, 'close').mockImplementation(async () => {
      events.push('restore')
    })
    try {
      fakeProcess.emit('SIGINT')
      if (failClose) {
        await expect(action).rejects.toBe(failure)
      }
      else {
        await action
      }
      expect(events).toEqual(failClose ? ['backend'] : ['backend', 'restore'])
    }
    finally {
      restore.mockRestore()
    }
  })

  it('handles cancellation during command loading before acquiring a compiler context', async () => {
    const action = createServeActionHandler()('/project', { ui: true, open: true })
    fakeProcess.emit('SIGINT')
    await action
    expect(createCompilerContextMock).not.toHaveBeenCalled()
    expect(fakeProcess.listenerCount('SIGINT')).toBe(0)
  })

  it('cancels before the initial build and releases the acquired context backend', async () => {
    const detection = Promise.withResolvers<void>()
    detectAiDevelopmentEnvironmentMock.mockReturnValueOnce(detection.promise)
    const action = createServeActionHandler()('/project', { ui: true, open: true })
    await vi.waitFor(() => expect(detectAiDevelopmentEnvironmentMock).toHaveBeenCalledOnce())
    fakeProcess.emit('SIGINT')
    detection.resolve()
    await action
    expect(buildServiceBuildMock).not.toHaveBeenCalled()
    expect(startAnalyzeDashboardMock).not.toHaveBeenCalled()
    expect(openIdeMock).not.toHaveBeenCalled()
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
  })

  it('cancels during the initial build without starting dashboard or opening IDE', async () => {
    const startup = Promise.withResolvers<void>()
    buildServiceBuildMock.mockReturnValueOnce(startup.promise)
    const action = createServeActionHandler()('/project', { ui: true, open: true })
    await vi.waitFor(() => expect(buildServiceBuildMock).toHaveBeenCalledTimes(1))
    fakeProcess.emit('SIGINT')
    startup.resolve()
    await action
    expect(startAnalyzeDashboardMock).not.toHaveBeenCalled()
    expect(openIdeMock).not.toHaveBeenCalled()
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
    expect(devHotkeysCloseMock).toHaveBeenCalledTimes(1)
    expect(fakeProcess.listenerCount('SIGINT')).toBe(0)
  })

  it('cancels during analysis without starting the dashboard or opening IDE', async () => {
    const analyzed = Promise.withResolvers<any>()
    analyzeSubpackagesMock.mockReset().mockReturnValueOnce(analyzed.promise)
    const action = createServeActionHandler()('/project', { ui: true, open: true })
    await vi.waitFor(() => expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(1))
    fakeProcess.emit('SIGINT')
    analyzed.resolve({ packages: [{ id: 'main', files: [] }], modules: [], subPackages: [] })
    await action
    expect(startAnalyzeDashboardMock).not.toHaveBeenCalled()
    expect(openIdeMock).not.toHaveBeenCalled()
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
  })

  it('waits for the close of a dashboard acquired after the shutdown request', async () => {
    const startup = Promise.withResolvers<any>()
    const cleanup = Promise.withResolvers<void>()
    const close = vi.fn(() => cleanup.promise)
    startAnalyzeDashboardMock.mockReturnValueOnce(startup.promise)
    const action = createServeActionHandler()('/project', { ui: true, open: true })
    await vi.waitFor(() => expect(startAnalyzeDashboardMock).toHaveBeenCalledTimes(1))
    fakeProcess.emit('SIGTERM')
    startup.resolve({ close, emitRuntimeEvents: vi.fn(), waitForExit: vi.fn(), urls: [] })
    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1))
    expect(watcherCloseAllMock).not.toHaveBeenCalled()
    expect(fakeProcess.listenerCount('SIGINT')).toBe(1)
    fakeProcess.emit('SIGINT')
    cleanup.resolve()
    await action
    expect(openIdeMock).not.toHaveBeenCalled()
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
    expect(fakeProcess.listenerCount('SIGINT')).toBe(0)
  })

  it('keeps cleaning remaining owners after startup and forward-console failures', async () => {
    const startupError = new Error('initial build failed')
    const cleanupError = new Error('forward console close failed')
    buildServiceBuildMock.mockRejectedValueOnce(startupError)
    closeActiveForwardConsoleMock.mockRejectedValueOnce(cleanupError)
    await expect(createServeActionHandler()('/project', {})).rejects.toMatchObject({
      errors: [startupError, cleanupError],
    })
    expect(devHotkeysCloseMock).toHaveBeenCalledTimes(1)
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
    expect(loggerErrorMock).toHaveBeenCalledWith(expect.objectContaining({ errors: [startupError, cleanupError] }))
  })

  it('emits initial analyze lifecycle events when ui mode is enabled in serve', async () => {
    const action = createServeActionHandler()

    await action('/project', {
      platform: 'weapp',
      ui: true,
    })

    expect(createCompilerContext).toHaveBeenCalledTimes(3)
    expect(analyzeSubpackages).toHaveBeenCalledTimes(2)
    expect(startAnalyzeDashboard).toHaveBeenCalledTimes(1)
    const resolvedHandle = await vi.mocked(startAnalyzeDashboard).mock.results[0]?.value

    expect(resolvedHandle?.emitRuntimeEvents).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'command',
        level: 'success',
        title: 'dev ui session ready',
      }),
    ])
    expect(resolvedHandle?.emitRuntimeEvents).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'build',
        level: 'info',
        title: 'initial analyze started',
      }),
    ])
    expect(resolvedHandle?.emitRuntimeEvents).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'build',
        level: 'success',
        title: 'initial analyze completed',
        durationMs: expect.any(Number),
      }),
    ])
    expect(resolvedHandle?.update).toHaveBeenCalledWith(
      {
        packages: [{ id: 'refresh', label: 'refresh', files: [] }],
        modules: [{ id: 'm1', source: 'src/a.ts', sourceType: 'src', packages: [] }],
        subPackages: [],
      },
      expect.any(Map),
      null,
    )
    expect(startDevHotkeysMock).toHaveBeenCalledWith({
      cwd: '/project',
      agentName: 'codex',
      isAgent: true,
      mcpConfig: undefined,
      openIde: expect.any(Function),
      platform: 'weapp',
      projectPath: '/project/dist',
      rebuild: expect.any(Function),
      silentStartupHint: true,
      weappViteConfig: {
        analyze: {
          history: false,
        },
      },
    })
    expect(devHotkeysRestoreMock).toHaveBeenCalledTimes(1)
    expect(createCompilerContextMock).toHaveBeenCalledWith(expect.objectContaining({
      syncAutoImportSupportFiles: false,
    }))
    expect(syncSupportFileResolverComponentsMock).toHaveBeenCalledTimes(1)
  })

  it('waits for an active analyze refresh and ignores build events after shutdown', async () => {
    const shutdown = createDevShutdownScope()
    const analyzed = Promise.withResolvers<any>()
    analyzeSubpackagesMock.mockReturnValueOnce(analyzed.promise)
    const controller = createAnalyzeController({
      configFile: undefined,
      ctx: createAnalyzeTestContext(),
      options: {},
      targets: resolveRuntimeTargetsMock() as unknown as RuntimeTargets,
      shutdown,
    })
    await controller.startDashboard(startAnalyzeDashboard)
    const handle = controller.getHandle()!
    shutdown.own(handle.close)
    const watcher = new MockWatcher()
    await controller.bindWatcher(watcher).runInitialUpdate()
    watcher.emit('event', { code: 'END' })
    await vi.waitFor(() => expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(3))
    shutdown.request('SIGTERM')
    watcher.emit('event', { code: 'END' })
    await Promise.resolve()
    expect(handle.close).not.toHaveBeenCalled()
    analyzed.resolve({ packages: [{ id: 'main', files: [] }], modules: [], subPackages: [] })
    await shutdown.close()
    expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(3)
    expect(handle.update).toHaveBeenCalledTimes(1)
    expect(handle.close).toHaveBeenCalledTimes(1)
  })

  it('shares one initial analyze update between a queued build END and the explicit startup update', async () => {
    const controller = createAnalyzeController({
      configFile: undefined,
      ctx: createAnalyzeTestContext(),
      options: {},
      targets: resolveRuntimeTargetsMock() as unknown as RuntimeTargets,
    })
    await controller.startDashboard(startAnalyzeDashboard)
    const buildEvents = createDevBuildWatcher()
    buildEvents.emitEvent({ code: 'END' })

    const watcherControl = controller.bindWatcher(buildEvents.watcher)
    await watcherControl.runInitialUpdate()
    const resolvedHandle = await vi.mocked(startAnalyzeDashboard).mock.results[0]?.value

    expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(2)
    expect(resolvedHandle?.update).toHaveBeenCalledTimes(1)
  })

  it('runs one latest analyze refresh when another END arrives during an active refresh', async () => {
    const activeRefresh = Promise.withResolvers<{
      packages: Array<{ id: string, label: string, files: never[] }>
      modules: never[]
      subPackages: never[]
    }>()
    analyzeSubpackagesMock.mockReset()
      .mockResolvedValueOnce({ packages: [{ id: 'dashboard', label: 'dashboard', files: [] }], modules: [], subPackages: [] })
      .mockResolvedValueOnce({ packages: [{ id: 'initial', label: 'initial', files: [] }], modules: [], subPackages: [] })
      .mockImplementationOnce(() => activeRefresh.promise)
      .mockResolvedValueOnce({ packages: [{ id: 'latest', label: 'latest', files: [] }], modules: [], subPackages: [] })
    const controller = createAnalyzeController({
      configFile: undefined,
      ctx: createAnalyzeTestContext(),
      options: {},
      targets: resolveRuntimeTargetsMock() as unknown as RuntimeTargets,
    })
    await controller.startDashboard(startAnalyzeDashboard)
    const watcher = new MockWatcher()
    const watcherControl = controller.bindWatcher(watcher)
    await watcherControl.runInitialUpdate()
    const resolvedHandle = await vi.mocked(startAnalyzeDashboard).mock.results[0]?.value

    watcher.emit('event', { code: 'END' })
    await vi.waitFor(() => expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(3))
    watcher.emit('event', { code: 'END' })
    activeRefresh.resolve({ packages: [{ id: 'active', label: 'active', files: [] }], modules: [], subPackages: [] })

    await vi.waitFor(() => {
      expect(analyzeSubpackagesMock).toHaveBeenCalledTimes(4)
      expect(resolvedHandle?.update).toHaveBeenCalledTimes(3)
    })
    expect(resolvedHandle?.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        packages: [expect.objectContaining({ id: 'latest' })],
      }),
      expect.any(Map),
      null,
    )
  })

  it('reports watcher errors without replacing the last successful analyze result', async () => {
    const controller = createAnalyzeController({
      configFile: undefined,
      ctx: createAnalyzeTestContext(),
      options: {},
      targets: resolveRuntimeTargetsMock() as unknown as RuntimeTargets,
    })
    await controller.startDashboard(startAnalyzeDashboard)
    const watcher = new MockWatcher()
    const watcherControl = controller.bindWatcher(watcher)
    await watcherControl.runInitialUpdate()
    const resolvedHandle = await vi.mocked(startAnalyzeDashboard).mock.results[0]?.value

    watcher.emit('event', { code: 'ERROR', error: new Error('snapshot rebuild failed') })

    expect(resolvedHandle?.emitRuntimeEvents).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'diagnostic',
        level: 'error',
        title: 'mini hmr rebuild failed',
        detail: 'snapshot rebuild failed',
        tags: ['hmr', 'rebuild'],
      }),
    ])
    expect(resolvedHandle?.update).toHaveBeenCalledTimes(1)
  })

  it('discards partial full-analysis artifacts before capturing fallback files', async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), 'weapp-vite-serve-artifacts-'))
    const outDir = path.join(cwd, 'dist')
    await mkdir(outDir)
    await writeFile(path.join(outDir, 'app.js'), 'fallback artifact')

    const ctx = {
      configService: {
        absolutePluginRoot: undefined,
        absoluteSrcRoot: path.join(cwd, 'src'),
        cwd,
        mode: 'development',
        outDir,
        multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        packageManager: { agent: 'pnpm' },
        relativeCwd: (file: string) => path.relative(cwd, file),
        weappViteConfig: {
          analyze: {
            history: false,
          },
        },
      },
      runtimeState: {
        glassEasel: {
          analysisByOwner: new Map(),
        },
      },
      scanService: {
        loadAppEntry: vi.fn(),
        loadSubPackages: vi.fn(() => []),
      },
    } as unknown as CompilerContext

    createCompilerContextMock.mockReset()
    createCompilerContextMock.mockResolvedValue({})
    analyzeSubpackagesMock.mockReset()
    analyzeSubpackagesMock.mockImplementationOnce(async (
      _ctx: unknown,
      options?: { onArtifact?: (fileName: string, content: string | Uint8Array) => void },
    ) => {
      options?.onArtifact?.('stale.js', 'partial artifact')
      throw new Error('analysis failed')
    })

    try {
      const controller = createAnalyzeController({
        configFile: undefined,
        ctx,
        options: {},
        targets: resolveRuntimeTargetsMock() as unknown as RuntimeTargets,
      })
      await controller.startDashboard(startAnalyzeDashboard)

      const [report, options] = vi.mocked(startAnalyzeDashboard).mock.calls[0]!
      expect(report.packages.flatMap(pkg => pkg.files.map(file => file.file))).toEqual(['app.js'])
      expect(options.artifacts.has('stale.js')).toBe(false)
      await rm(outDir, { recursive: true })
      const artifact = await readDashboardFileContent(
        { kind: 'artifact', path: 'app.js' },
        { projectRoot: cwd },
        report,
        options.artifacts,
      )
      expect(artifact.content).toBe('fallback artifact')
      expect(artifact.size).toBe(17)
    }
    finally {
      await rm(cwd, { recursive: true, force: true })
    }
  })

  it('forces mcp config for dev hotkeys with --mcp', async () => {
    const action = createServeActionHandler()

    await action('/project', {
      mcp: true,
      platform: 'weapp',
    })

    expect(startDevHotkeysMock).toHaveBeenCalledWith(expect.objectContaining({
      agentName: 'codex',
      isAgent: true,
      mcpConfig: {
        autoStart: true,
        enabled: true,
      },
    }))
  })

  it('disables mcp config for dev hotkeys with --no-mcp', async () => {
    const action = createServeActionHandler()

    await action('/project', {
      mcp: false,
      platform: 'weapp',
    })

    expect(startDevHotkeysMock).toHaveBeenCalledWith(expect.objectContaining({
      agentName: 'codex',
      isAgent: true,
      mcpConfig: false,
    }))
  })

  it('emits hmr profile events to dashboard after mini rebuilds', async () => {
    const watcher = new MockWatcher()
    const emitRuntimeEvents = vi.fn()
    const waitForExit = vi.fn(async () => {
      watcher.emit('event', { code: 'END' })
    })
    analyzeSubpackagesMock.mockReset()
    analyzeSubpackagesMock.mockResolvedValue({
      packages: [{ id: 'hmr', label: 'hmr', files: [] }],
      modules: [],
      subPackages: [],
    })
    buildServiceBuildMock.mockResolvedValue(watcher)
    createCompilerContextMock.mockReset()
    createCompilerContextMock
      .mockResolvedValueOnce({
        buildService: {
          build: buildServiceBuildMock,
        },
        configService: {
          platform: 'weapp',
          cwd: '/project',
          mode: 'development',
          outDir: '/project/dist',
          mpDistRoot: '/project/dist',
          multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
          packageManager: { agent: 'pnpm' },
          weappViteConfig: {
            analyze: {
              history: false,
            },
          },
        },
        runtimeState: {
          build: {
            hmr: {
              recentProfiles: [
                {
                  totalMs: 128,
                  sourceRootFile: 'src/pages/index.vue',
                  event: 'update',
                  dirtyCount: 1,
                  pendingCount: 2,
                  emittedCount: 1,
                },
              ],
            },
          },
        },
        webService: undefined,
        watcherService: {
          closeAll: watcherCloseAllMock,
        },
      })
      .mockResolvedValue({
        configService: {
          cwd: '/project',
          mode: 'development',
          multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        },
      })
    startAnalyzeDashboardMock.mockResolvedValue({
      emitRuntimeEvents,
      update: vi.fn().mockResolvedValue(undefined),
      waitForExit,
      close: vi.fn().mockResolvedValue(undefined),
      urls: ['http://127.0.0.1:4173/'],
    })
    const action = createServeActionHandler()

    await action('/project', {
      platform: 'weapp',
      ui: true,
    })

    expect(emitRuntimeEvents).toHaveBeenCalledWith([
      expect.objectContaining({
        kind: 'hmr',
        level: 'success',
        title: 'mini hmr rebuild completed',
        durationMs: 128,
        profile: expect.objectContaining({
          sourceRootFile: 'src/pages/index.vue',
          totalMs: 128,
        }),
      }),
    ])
  })

  it('forwards trust-project setting when opening ide in serve mode', async () => {
    const action = createServeActionHandler()

    const actionPromise = action('/project', {
      platform: 'weapp',
      open: true,
      loginRetry: 'never',
      loginRetryTimeout: '1000',
      nonInteractive: true,
      trustProject: false,
    })
    await actionPromise

    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', {
      loginRetry: 'never',
      loginRetryTimeout: '1000',
      nonInteractive: true,
      openRecovery: false,
      openStrategy: 'cli',
      prepareAutomatorSession: false,
      reuseOpenedProject: true,
      skipAutomatorCompile: true,
      skipPostOpenHealthCheck: true,
      trustProject: false,
      useAutomatorOpen: false,
    })
    expect(devHotkeysSuspendMock).toHaveBeenCalledTimes(1)
    expect(devHotkeysRestoreMock).toHaveBeenCalledTimes(2)
  })

  it('suspends dev hotkeys while opening ide during serve startup', async () => {
    const action = createServeActionHandler()
    const order: string[] = []
    devHotkeysSuspendMock.mockImplementation(() => {
      order.push('suspend')
    })
    openIdeMock.mockImplementation(async () => {
      order.push('open')
    })
    devHotkeysRestoreMock.mockImplementation(() => {
      order.push('restore')
    })

    const actionPromise = action('/project', {
      platform: 'weapp',
      open: true,
      trustProject: true,
    })
    await actionPromise

    expect(order).toEqual([
      'restore',
      'suspend',
      'open',
      'restore',
    ])
  })

  it.each([undefined, '', ' \t\n '])('attaches forward console after opening ide with unmanaged journal=%j', async (journal) => {
    fakeProcess.env[MANAGED_PROJECT_JOURNAL_ENV] = journal
    const action = createServeActionHandler()
    maybeStartForwardConsoleMock.mockResolvedValueOnce(true)

    const actionPromise = action('/project', {
      platform: 'weapp',
      open: true,
      trustProject: true,
    })
    await actionPromise

    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', {
      loginRetry: undefined,
      loginRetryTimeout: undefined,
      nonInteractive: undefined,
      openRecovery: false,
      openStrategy: 'cli',
      prepareAutomatorSession: false,
      reuseOpenedProject: true,
      skipAutomatorCompile: true,
      skipPostOpenHealthCheck: true,
      trustProject: true,
      useAutomatorOpen: false,
    })
    expect(maybeStartForwardConsoleMock).toHaveBeenCalledWith({
      platform: 'weapp',
      mpDistRoot: '/project/dist',
      cwd: '/project',
      preferOpenedSession: false,
      recoverAutomatorSession: expect.any(Function),
      weappViteConfig: {
        analyze: {
          history: false,
        },
      },
    })
  })

  it('keeps serve startup ide open reusable', async () => {
    const action = createServeActionHandler()

    const actionPromise = action('/project', {
      platform: 'weapp',
      open: true,
      trustProject: true,
    })
    await actionPromise

    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', {
      loginRetry: undefined,
      loginRetryTimeout: undefined,
      nonInteractive: undefined,
      openRecovery: false,
      openStrategy: 'cli',
      prepareAutomatorSession: false,
      reuseOpenedProject: true,
      skipAutomatorCompile: true,
      skipPostOpenHealthCheck: true,
      trustProject: true,
      useAutomatorOpen: false,
    })
  })

  it.each([false, true])('keeps the automator open owner exclusive when console connection fails=%s', async (connectionFails) => {
    const action = createServeActionHandler()
    if (connectionFails) {
      maybeStartForwardConsoleMock.mockRejectedValueOnce(new Error('automator log connection failed'))
    }
    else {
      maybeStartForwardConsoleMock.mockResolvedValueOnce(true)
    }

    await action('/project', {
      platform: 'weapp',
      open: true,
      ideOpenStrategy: 'automator',
    })

    expect(openIdeMock).toHaveBeenCalledTimes(1)
    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', expect.objectContaining({
      openStrategy: 'automator',
      prepareAutomatorSession: true,
      useAutomatorOpen: true,
    }))
    expect(maybeStartForwardConsoleMock).toHaveBeenCalledTimes(1)
    expect(maybeStartForwardConsoleMock).toHaveBeenCalledWith({
      openedOnly: true,
      preferOpenedSession: true,
      platform: 'weapp',
      mpDistRoot: '/project/dist',
      cwd: '/project',
      weappViteConfig: { analyze: { history: false } },
    })
    expect(openIdeMock.mock.invocationCallOrder[0]).toBeLessThan(maybeStartForwardConsoleMock.mock.invocationCallOrder[0])
    if (connectionFails) {
      expect(loggerWarnMock).toHaveBeenCalledWith('[forwardConsole] 后台启动失败：automator log connection failed')
    }
  })

  it.each([
    { strategy: 'cli', connectionFails: false },
    { strategy: 'cli', connectionFails: true },
    { strategy: 'automator', connectionFails: false },
    { strategy: 'automator', connectionFails: true },
  ] as const)('keeps the managed $strategy open owner exclusive when console connection fails=$connectionFails', async ({ strategy, connectionFails }) => {
    fakeProcess.env[MANAGED_PROJECT_JOURNAL_ENV] = path.join(tmpdir(), 'weapp-vite-serve-managed-journal')
    const action = createServeActionHandler()
    const opened = Promise.withResolvers<void>()
    openIdeMock.mockReturnValueOnce(opened.promise)
    maybeStartForwardConsoleMock.mockImplementationOnce(async (options: MaybeStartForwardConsoleOptions) => {
      if (connectionFails) {
        await options.recoverAutomatorSession?.()
        throw new Error('automator log connection failed')
      }
      return true
    })

    const actionPromise = action('/project', {
      platform: 'weapp',
      open: true,
      ideOpenStrategy: strategy,
    })

    await vi.waitFor(() => expect(openIdeMock).toHaveBeenCalledTimes(1))
    expect(maybeStartForwardConsoleMock).not.toHaveBeenCalled()
    opened.resolve()
    await actionPromise

    if (connectionFails) {
      await vi.waitFor(() => expect(loggerWarnMock).toHaveBeenCalledWith('[forwardConsole] 后台启动失败：automator log connection failed'))
    }
    expect(openIdeMock).toHaveBeenCalledTimes(1)
    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', expect.objectContaining({
      openStrategy: strategy,
      prepareAutomatorSession: strategy === 'automator',
      useAutomatorOpen: strategy === 'automator',
    }))
    expect(maybeStartForwardConsoleMock).toHaveBeenCalledTimes(1)
    expect(maybeStartForwardConsoleMock).toHaveBeenCalledWith({
      openedOnly: true,
      preferOpenedSession: true,
      platform: openIdeMock.mock.calls[0]?.[0],
      mpDistRoot: openIdeMock.mock.calls[0]?.[1],
      cwd: '/project',
      weappViteConfig: { analyze: { history: false } },
    })
    expect(openIdeMock.mock.invocationCallOrder[0]).toBeLessThan(maybeStartForwardConsoleMock.mock.invocationCallOrder[0])
  })

  it('keeps dev hotkeys session alive until serve shutdown signal arrives', async () => {
    isUiEnabledMock.mockReturnValueOnce(false)
    const action = createServeActionHandler()

    const actionPromise = action('/project', {
      platform: 'weapp',
    })

    await vi.waitFor(() => expect(logBuildAppFinishMock).toHaveBeenCalled())

    expect(devHotkeysCloseMock).not.toHaveBeenCalled()

    fakeProcess.emit('SIGINT')
    await actionPromise

    expect(devHotkeysCloseMock).toHaveBeenCalledTimes(1)
    expect(closeActiveForwardConsoleMock).toHaveBeenCalledTimes(1)
    expect(watcherCloseAllMock).toHaveBeenCalledTimes(1)
    expect(openIdeMock).not.toHaveBeenCalled()
    expect(maybeStartForwardConsoleMock).not.toHaveBeenCalled()
  })

  it('uses process cwd when serve root argument is omitted', async () => {
    const action = createServeActionHandler()

    const actionPromise = action(undefined as any, {
      platform: 'weapp',
    })

    await hotkeysReady.promise
    fakeProcess.emit('SIGINT')
    await actionPromise

    expect(createCompilerContextMock).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/cwd-project',
      preloadAppEntry: false,
    }))
  })

  it('starts and closes a web-only dev backend without mini build actions', async () => {
    const webServer = {}
    const webDev = vi.fn().mockResolvedValue(webServer)
    const webClose = vi.fn().mockResolvedValue(undefined)
    const webBackend = {
      descriptor: {
        id: 'web',
        capabilities: { dev: true, ide: false },
      },
      driver: {
        dev: webDev,
        close: webClose,
      },
      platform: 'web',
    }
    resolveRuntimeTargetsMock.mockReturnValueOnce({
      kind: 'web',
      label: 'web',
      entries: [webBackend],
      rawPlatform: 'web',
      get: (id: string) => id === 'web' ? webBackend : undefined,
      has: (capability: string) => capability === 'dev',
      select: (capability: string) => capability === 'dev' ? [webBackend] : [],
    })
    createCompilerContextMock.mockReset()
    createCompilerContextMock.mockResolvedValueOnce({
      buildService: { build: buildServiceBuildMock },
      configService: {
        platform: 'weapp',
        cwd: '/project',
        mode: 'development',
        outDir: '/project/dist',
        mpDistRoot: '/project/dist',
        multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        packageManager: { agent: 'pnpm' },
        weappViteConfig: {},
      },
      webService: { startDevServer: vi.fn(), close: vi.fn() },
      watcherService: { closeAll: watcherCloseAllMock },
    })
    const action = createServeActionHandler()

    const actionPromise = action('/project', { platform: 'web' })
    await vi.waitFor(() => expect(logBuildAppFinishMock).toHaveBeenCalled())
    expect(webDev).toHaveBeenCalledTimes(1)
    expect(fakeProcess.listenerCount('SIGINT')).toBeGreaterThan(0)
    fakeProcess.emit('SIGINT')
    await actionPromise

    expect(buildServiceBuildMock).not.toHaveBeenCalled()
    expect(webClose).toHaveBeenCalledTimes(1)
    expect(logBuildAppFinishMock).toHaveBeenCalledWith(expect.anything(), webServer, { skipMini: true })
  })

  it('reports web dev startup failures and closes the backend', async () => {
    const startupError = new Error('web dev failed')
    const webClose = vi.fn().mockResolvedValue(undefined)
    const webBackend = {
      descriptor: { id: 'web', capabilities: { dev: true } },
      driver: {
        dev: vi.fn().mockRejectedValue(startupError),
        close: webClose,
      },
      platform: 'web',
    }
    resolveRuntimeTargetsMock.mockReturnValueOnce({
      kind: 'web',
      label: 'web',
      entries: [webBackend],
      rawPlatform: 'web',
      get: (id: string) => id === 'web' ? webBackend : undefined,
      has: (capability: string) => capability === 'dev',
      select: (capability: string) => capability === 'dev' ? [webBackend] : [],
    })
    createCompilerContextMock.mockReset()
    createCompilerContextMock.mockResolvedValueOnce({
      configService: {
        platform: 'weapp',
        cwd: '/project',
        mpDistRoot: '/project/dist',
        multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        weappViteConfig: {},
      },
    })
    const action = createServeActionHandler()

    await expect(action('/project', { platform: 'web' })).rejects.toThrow(startupError)

    expect(loggerErrorMock).toHaveBeenCalledWith(startupError)
    expect(webClose).toHaveBeenCalledTimes(1)
  })

  it('stringifies non-error web dev failures', async () => {
    const webClose = vi.fn()
    const webBackend = {
      descriptor: { id: 'web', capabilities: { dev: true } },
      driver: {
        dev: vi.fn().mockRejectedValue('web dev failed'),
        close: webClose,
      },
      platform: 'web',
    }
    resolveRuntimeTargetsMock.mockReturnValueOnce({
      kind: 'web',
      label: 'web',
      entries: [webBackend],
      rawPlatform: 'web',
      get: (id: string) => id === 'web' ? webBackend : undefined,
      has: () => true,
      select: (capability: string) => capability === 'dev' ? [webBackend] : [],
    })
    createCompilerContextMock.mockReset()
    createCompilerContextMock.mockResolvedValueOnce({
      configService: {
        platform: 'weapp',
        cwd: '/project',
        mpDistRoot: '/project/dist',
        multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        weappViteConfig: {},
      },
    })

    await expect(createServeActionHandler()('/project', { platform: 'web' })).rejects.toBe('web dev failed')
    expect(loggerErrorMock).toHaveBeenCalledWith('web dev failed')
    expect(webClose).toHaveBeenCalledTimes(1)
  })

  it('skips unknown dev backends and closes them at shutdown', async () => {
    const customDev = vi.fn()
    const customClose = vi.fn()
    const customBackend = {
      descriptor: { id: 'custom', capabilities: { dev: true } },
      driver: { dev: customDev, close: customClose },
    }
    resolveRuntimeTargetsMock.mockReturnValueOnce({
      kind: 'miniprogram',
      label: 'custom',
      entries: [customBackend],
      rawPlatform: 'custom',
      get: () => undefined,
      has: () => false,
      select: (capability: string) => capability === 'dev' ? [customBackend] : [],
    })
    const action = createServeActionHandler()

    await action('/project', {})

    expect(customDev).not.toHaveBeenCalled()
    expect(customClose).toHaveBeenCalledTimes(1)
  })

  it('warns when background support-file synchronization fails', async () => {
    syncSupportFileResolverComponentsMock.mockRejectedValueOnce(new Error('readonly support dir'))
    const action = createServeActionHandler()

    const actionPromise = action('/project', { platform: 'weapp' })
    await vi.waitFor(() => expect(logBuildAppFinishMock).toHaveBeenCalled())
    fakeProcess.emit('SIGINT')
    await actionPromise
    await Promise.resolve()

    expect(loggerWarnMock).toHaveBeenCalledWith(
      '[prepare] 后台同步 .weapp-vite 支持文件失败：readonly support dir',
    )
  })

  it('skips analyze when the UI is disabled', async () => {
    isUiEnabledMock.mockReturnValueOnce(false)
    syncSupportFileResolverComponentsMock.mockRejectedValueOnce('support sync failed')
    const action = createServeActionHandler()

    const actionPromise = action('/project', { platform: 'weapp' })
    await vi.waitFor(() => expect(logBuildAppFinishMock).toHaveBeenCalled())
    fakeProcess.emit('SIGINT')
    await actionPromise
    await Promise.resolve()

    expect(startAnalyzeDashboardMock).not.toHaveBeenCalled()
    expect(loggerWarnMock).toHaveBeenCalledWith(
      '[prepare] 后台同步 .weapp-vite 支持文件失败：support sync failed',
    )
  })

  it('injects rebuild and reopen callbacks into dev hotkeys session', async () => {
    const action = createServeActionHandler()

    const actionPromise = action('/project', {
      platform: 'weapp',
      trustProject: true,
    })

    const hotkeyOptions = await hotkeysReady.promise
    expect(hotkeyOptions).toBeDefined()

    const rebuildResult = await hotkeyOptions.rebuild!()
    expect(buildServiceBuildMock).toHaveBeenCalledWith({
      platform: 'weapp',
      trustProject: true,
    })
    expect(rebuildResult).toBe('已手动重新构建当前小程序产物')

    maybeStartForwardConsoleMock.mockResolvedValueOnce(false)
    const openResult = await hotkeyOptions.openIde!()
    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/dist', {
      loginRetry: undefined,
      loginRetryTimeout: undefined,
      nonInteractive: undefined,
      openRecovery: false,
      openStrategy: 'cli',
      prepareAutomatorSession: false,
      reuseOpenedProject: false,
      skipAutomatorCompile: false,
      skipPostOpenHealthCheck: true,
      trustProject: true,
      useAutomatorOpen: false,
    })
    expect(openResult).toBe('已重新打开微信开发者工具项目')

    fakeProcess.emit('SIGINT')
    await actionPromise
  })

  it('reuses resolved ide project root for hotkeys compile target and reopen callback', async () => {
    resolveIdeProjectRootMock.mockReturnValue('/project/ide-root')
    createCompilerContextMock.mockReset()
    createCompilerContextMock.mockResolvedValueOnce({
      buildService: {
        build: buildServiceBuildMock,
      },
      configService: {
        platform: 'weapp',
        cwd: '/project',
        mode: 'development',
        outDir: '/project/dist',
        mpDistRoot: '/project/dist/miniprogram',
        multiPlatform: { enabled: false, projectConfigRoot: 'config', targets: ['weapp'] },
        packageManager: { agent: 'pnpm' },
        weappViteConfig: {
          analyze: {
            history: false,
          },
        },
      },
      webService: undefined,
      watcherService: {
        closeAll: watcherCloseAllMock,
      },
    })
    const action = createServeActionHandler()

    const actionPromise = action('/project', {
      platform: 'weapp',
      trustProject: true,
    })

    const hotkeyOptions = await hotkeysReady.promise
    expect(hotkeyOptions?.projectPath).toBe('/project/ide-root')

    maybeStartForwardConsoleMock.mockResolvedValueOnce(false)
    const openResult = await hotkeyOptions.openIde!()
    expect(openIdeMock).toHaveBeenCalledWith('weapp', '/project/ide-root', {
      loginRetry: undefined,
      loginRetryTimeout: undefined,
      nonInteractive: undefined,
      openRecovery: false,
      openStrategy: 'cli',
      prepareAutomatorSession: false,
      reuseOpenedProject: false,
      skipAutomatorCompile: false,
      skipPostOpenHealthCheck: true,
      trustProject: true,
      useAutomatorOpen: false,
    })
    expect(openResult).toBe('已重新打开微信开发者工具项目')

    fakeProcess.emit('SIGINT')
    await actionPromise
  })
})
