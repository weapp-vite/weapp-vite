import type { DevEngine } from 'rolldown/experimental'
import type { ResolvedConfig, ViteDevServer } from 'vite'
import path from 'pathe'
import { describe, expect, it, vi } from 'vitest'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { isSafeJavaScriptPatch } from './session'
import { createStatefulHmrBanner, createStatefulHmrFooter, StatefulHmrViteAdapter, toStableModuleId } from './viteAdapter'

describe('stateful HMR Vite adapter', () => {
  it('installs native page registration and flushes component definitions for entry chunks', () => {
    const banner = createStatefulHmrBanner({ fileName: 'pages/index/index.js', isEntry: true })

    expect(banner).toContain('installNative(\'Page\', definition => Page(definition))')
    expect(banner).toContain('installNative(\'Component\', definition => Component(definition))')
    expect(createStatefulHmrFooter({ fileName: 'pages/index/index.js', isEntry: true }))
      .toContain('takeNativeDefinitions(\'Component\')')
  })

  it('keeps virtual ids stable and normalizes source ids relative to root', () => {
    expect(toStableModuleId('\0virtual:entry', '/project')).toBe('\0virtual:entry')
    expect(toStableModuleId('/project/src/pages/index.ts', '/project')).toBe('src/pages/index.ts')
    expect(toStableModuleId('C:\\project\\src\\pages\\index.ts', 'C:\\project')).toBe('src/pages/index.ts')
  })

  it('accepts rendered patches without boundary metadata', () => {
    expect(isSafeJavaScriptPatch(['src/pages/index.ts'], {
      changedIds: ['src/pages/index.ts'],
      code: 'createCjsInitializer("src/pages/index.ts")',
      filename: '__weapp_vite_hmr/update.js',
      type: 'Patch',
    })).toBe(true)
  })

  it.each([
    { name: 'Rolldown host', cwd: undefined },
    { name: 'explicit engine cwd', cwd: path.resolve('engine-root') },
    { name: 'disabled source watching', cwd: undefined, watch: null },
  ])('starts one stateful DevEngine and forwards watch settings ($name)', async ({ cwd, watch }) => {
    const originalListen = vi.fn(async () => {})
    const bundledDev = {
      _devEngine: undefined as unknown,
      getRolldownOptions: async () => ({ cwd }),
      listen: originalListen,
      storeOutputFiles: () => {},
    }
    let devOptions: any
    let devInput: any
    const engine = {
      ensureCurrentBuildFinish: async () => {},
      ensureLatestBuildOutput: async () => {},
      getBundleState: async () => ({ lastBuildErrored: false }),
      renderPatch: vi.fn(),
      run: async () => {},
      triggerFullBuild: () => {},
    }
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project', server: { watch } } as any,
      { environments: { client: { bundledDev } } } as unknown as ViteDevServer,
      {
        onError: () => {},
        onOutput: () => {},
        onBatch: vi.fn(),
        waitForInitialBundle: async () => {},
      },
      { compareContentsForPolling: true, pollInterval: 120, usePolling: true },
      (async (input: unknown, _output: unknown, options: unknown) => {
        devInput = input
        devOptions = options
        return engine
      }) as any,
    )

    adapter.install()
    await bundledDev.listen()

    expect(devInput.cwd).toBe(cwd ?? '/project')
    expect(originalListen).not.toHaveBeenCalled()
    expect(bundledDev._devEngine).toBe(engine)
    expect(devOptions.watch).toEqual({
      ...(watch === null ? { enabled: false } : {}),
      exclude: [],
      skipWrite: true,
      watcher: {
        compareContentsForPolling: true,
        pollInterval: 120,
        usePolling: true,
      },
    })
  })

  it('passes one complete runtime and disables Rolldown implicit injection', async () => {
    const bundledDev = {
      getRolldownOptions: async () => ({}),
      listen: async () => {},
      storeOutputFiles: () => {},
    }
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project' } as any,
      { environments: { client: { bundledDev } } } as unknown as ViteDevServer,
      {
        onError: () => {},
        onOutput: () => {},
        onBatch: vi.fn(),
        waitForInitialBundle: async () => {},
      },
    )

    adapter.install()
    const options = await bundledDev.getRolldownOptions() as any

    expect(options.experimental.devMode.skipCommonRuntimeInjection).toBe(true)
    expect(options.output.format).toBe('esm')
    expect(options.experimental.devMode.implement.match(/class\s+DevRuntime|(?:var|let|const)\s+DevRuntime\s*=/g)).toHaveLength(1)
    expect(options.experimental.devMode.implement).toContain('class WeappViteDevRuntime')
  })

  it('passes resolved Vite string aliases to the Rolldown DevEngine', async () => {
    const bundledDev = {
      getRolldownOptions: async () => ({ resolve: { alias: { existing: '/existing' } } }),
      listen: async () => {},
      storeOutputFiles: () => {},
    }
    const adapter = new StatefulHmrViteAdapter(
      {
        root: '/project',
        resolve: {
          alias: [
            { find: '@', replacement: '/project/src' },
            { find: /^virtual:/, replacement: '/project/virtual' },
          ],
        },
        build: { rolldownOptions: {} },
      } as any,
      { environments: { client: { bundledDev } } } as unknown as ViteDevServer,
      {
        onError: () => {},
        onOutput: () => {},
        onBatch: vi.fn(),
        waitForInitialBundle: async () => {},
      },
    )

    adapter.install()
    const options = await bundledDev.getRolldownOptions() as any

    expect(options.resolve.alias).toEqual({
      'existing': '/existing',
      '@': '/project/src',
    })
  })

  it('only validates the common runtime on the initial full output', () => {
    const stored: any[][] = []
    const bundledDev = {
      getRolldownOptions: async () => ({}),
      listen: async () => {},
      storeOutputFiles: (output: any[]) => stored.push(output),
    }
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project' } as any,
      { environments: { client: { bundledDev } } } as unknown as ViteDevServer,
      {
        onError: () => {},
        onOutput: () => {},
        onBatch: vi.fn(),
        waitForInitialBundle: async () => {},
      },
    )

    adapter.install()
    bundledDev.storeOutputFiles([
      { type: 'chunk', fileName: 'app.js', code: 'App({})' },
      { type: 'chunk', fileName: 'rolldown-runtime.js', code: createStatefulHmrRolldownRuntimeSource() },
    ])
    expect(() => bundledDev.storeOutputFiles([
      { type: 'chunk', fileName: 'app.js', code: 'App({ changed: true })' },
    ])).not.toThrow()
    expect(stored).toHaveLength(2)
  })

  it('prepares fallback assets before triggering and awaiting a full rebuild', async () => {
    const calls: string[] = []
    const bundledDev = {
      getRolldownOptions: async () => ({}),
      listen: async () => {},
      storeOutputFiles: vi.fn(),
    }
    const engine = {
      run: async () => {},
      renderPatch: vi.fn(),
      getBundleState: async () => ({ lastBuildErrored: false }),
      ensureCurrentBuildFinish: async () => {
        calls.push('current-finished')
      },
      ensureLatestBuildOutput: async () => {
        calls.push('latest-output')
      },
      triggerFullBuild: () => {
        calls.push('trigger-full')
      },
    }
    const adapter = new StatefulHmrViteAdapter(
      { root: '/project', build: { rolldownOptions: {} } } as unknown as ResolvedConfig,
      { environments: { client: { bundledDev } } } as unknown as ViteDevServer,
      { onError: vi.fn(), onOutput: vi.fn(), onBatch: vi.fn(), waitForInitialBundle: async () => {} },
      {},
      // Only the rebuild methods are exercised by this in-memory engine.
      async () => engine as unknown as DevEngine,
      20,
    )
    adapter.install()
    await adapter.start()
    calls.length = 0

    await expect(adapter.rebuild(async () => {
      calls.push('prepare')
    })).rejects.toThrow('完整输出')

    expect(calls).toEqual(['current-finished', 'prepare', 'trigger-full', 'latest-output'])
  })

  it('stops a retired DevEngine once before topology handoff', async () => {
    const close = vi.fn(async () => {})
    const engine = { close }
    const bundledDev = { _devEngine: engine }
    const adapter = new StatefulHmrViteAdapter({ root: '/project' } as any, {} as any, {
      onError: () => {},
      onOutput: () => {},
      onBatch: vi.fn(),
      waitForInitialBundle: async () => {},
    })
    Reflect.set(adapter as object, 'bundledDev', bundledDev)
    Reflect.set(adapter as object, 'engine', engine)

    await Promise.all([adapter.stopEngineForRestart(), adapter.stopEngineForRestart()])

    expect(close).toHaveBeenCalledOnce()
    expect(bundledDev._devEngine).toBeUndefined()

    const replacementClose = vi.fn(async () => {})
    const replacement = { close: replacementClose }
    bundledDev._devEngine = replacement
    Reflect.set(adapter as object, 'engine', replacement)
    await adapter.stopEngineForRestart()

    expect(replacementClose).toHaveBeenCalledOnce()
    expect(bundledDev._devEngine).toBeUndefined()
  })

  it.each(['sync', 'async'] as const)('preserves a %s failed engine stop for final shutdown and never closes the same engine twice', async (kind) => {
    const stopping = Promise.withResolvers<void>()
    const failure = new Error('native engine close failed')
    const close = vi.fn(() => {
      if (kind === 'sync') {
        throw failure
      }
      return stopping.promise
    })
    const engine = { close }
    const bundledDev = { _devEngine: engine }
    const adapter = new StatefulHmrViteAdapter({ root: '/project' } as any, {} as any, {
      onError: () => {},
      onOutput: () => {},
      onBatch: vi.fn(),
      waitForInitialBundle: async () => {},
    })
    Reflect.set(adapter, 'bundledDev', bundledDev)
    Reflect.set(adapter, 'engine', engine)
    const stopped = expect(adapter.stopEngineForRestart()).rejects.toBe(failure)
    const closed = expect(adapter.close()).rejects.toBe(failure)
    if (kind === 'async') {
      stopping.reject(failure)
    }
    await Promise.all([stopped, closed])
    expect(bundledDev._devEngine).toBeUndefined()
    await expect(adapter.close()).rejects.toBe(failure)
    expect(close).toHaveBeenCalledOnce()
  })

  it('fails a hung initial build instead of keeping the dev command alive', async () => {
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project' } as any,
      {
        environments: {
          client: {
            bundledDev: {
              getRolldownOptions: async () => ({}),
              listen: async () => {},
              storeOutputFiles: () => {},
            },
          },
        },
      } as any,
      {
        onError: () => {},
        onOutput: () => {},
        onBatch: vi.fn(),
        waitForInitialBundle: async () => {},
      },
      {},
      (async () => ({
        ensureCurrentBuildFinish: () => new Promise<void>(() => {}),
        getBundleState: async () => ({ lastBuildErrored: false }),
        renderPatch: vi.fn(),
        run: async () => {},
      })) as any,
      5,
    )

    adapter.install()
    const bundledDev = (adapter as any).bundledDev
    await expect(bundledDev.listen()).rejects.toThrow('初始构建超时')
  })
})

it('keeps invalidation owned by DevEngine instead of replaying Vite container watch hooks', async () => {
  const watched = vi.fn()
  const container = { watchChange: watched }
  const adapter = new StatefulHmrViteAdapter({ build: { rolldownOptions: {} }, root: '/project' } as any, {
    environments: { client: { pluginContainer: container, bundledDev: {
      getRolldownOptions: async () => ({}),
      storeOutputFiles() {},
      listen: async () => {},
    } } },
  } as any, { onError: vi.fn(), onOutput: vi.fn(), onBatch: vi.fn(), waitForInitialBundle: async () => {} })
  adapter.install()
  await container.watchChange('page.vue', { event: 'update' })
  expect(watched).not.toHaveBeenCalled()
})
