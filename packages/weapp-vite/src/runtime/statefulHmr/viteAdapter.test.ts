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

  it('accepts Vite 8 patch payloads without legacy hmr boundary metadata', () => {
    expect(isSafeJavaScriptPatch(['src/pages/index.ts'], {
      changedIds: ['src/pages/index.ts'],
      code: 'createCjsInitializer("src/pages/index.ts")',
      filename: '__weapp_vite_hmr/update.js',
      seq: 1,
      type: 'Patch',
    })).toBe(true)
  })

  it.each([
    { name: 'legacy host', cwd: undefined, legacy: true },
    { name: 'Rolldown host', cwd: undefined, legacy: false },
    { name: 'explicit engine cwd', cwd: path.resolve('engine-root'), legacy: true },
    { name: 'disabled source watching', cwd: undefined, watch: null, legacy: true },
  ])('starts one stateful DevEngine and forwards watch settings ($name)', async ({ cwd, watch, legacy }) => {
    let registeredClientId = ''
    let legacyListenCalls = 0
    let devOptions: any
    let devInput: any
    const engine = {
      ensureCurrentBuildFinish: async () => {},
      ensureLatestBuildOutput: async () => {},
      getBundleState: async () => ({ lastBuildErrored: false }),
      ...(legacy ? { registerClient: (clientId: string) => { registeredClientId = clientId } } : { renderPatch: async () => ({ type: 'Reload' as const, reason: 'test' }) }),
      run: async () => {},
      triggerFullBuild: () => {},
    }
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project', server: { watch } } as any,
      {
        environments: {
          client: {
            bundledDev: undefined,
          },
        },
      } as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
        waitForInitialBundle: async () => {},
      },
      { compareContentsForPolling: true, pollInterval: 120, usePolling: true },
      (async (input: unknown, _output: unknown, options: unknown) => {
        devInput = input
        devOptions = options
        return engine
      }) as any,
    )
    const bundledDev = {
      getRolldownOptions: async () => ({ cwd }),
      listen: async () => {
        legacyListenCalls += 1
      },
      storeOutputFiles: () => {},
    }

    Reflect.set(adapter as object, 'server', {
      environments: {
        client: {
          bundledDev,
        },
      },
    })

    adapter.install()
    await bundledDev.listen()

    expect(devInput.cwd).toBe(cwd ?? '/project')
    expect(registeredClientId).toBe(legacy ? 'weapp-vite-stateful-hmr' : '')
    expect(legacyListenCalls).toBe(0)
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
      _devEngine: {},
      clients: { setupIfNeeded: () => {} },
      getRolldownOptions: async () => ({}),
      handleHmrOutput: () => {},
      listen: async () => {},
      storeOutputFiles: () => {},
    }
    const adapter = new StatefulHmrViteAdapter(
      { build: { rolldownOptions: {} }, root: '/project' } as any,
      { environments: { client: { bundledDev } } } as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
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
      _devEngine: {},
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
      { environments: { client: { bundledDev } } } as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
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
      { environments: { client: { bundledDev } } } as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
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
    const adapter = new StatefulHmrViteAdapter(
      { root: '/project' } as any,
      {} as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
        waitForInitialBundle: async () => {},
      },
    )
    Reflect.set(adapter as object, 'initialBuildTimeout', 20)
    Reflect.set(adapter as object, 'bundledDev', {
      _devEngine: {
        ensureCurrentBuildFinish: async () => {
          calls.push('current-finished')
        },
        ensureLatestBuildOutput: async () => {
          calls.push('latest-output')
        },
        triggerFullBuild: () => {
          calls.push('trigger-full')
        },
      },
    })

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
      onPatch: () => true,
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
      onPatch: () => true,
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

  it('routes DevEngine no-op updates through the stateful fallback', async () => {
    const fallbackFiles: string[][] = []
    let devOptions: any
    const engine = {
      ensureCurrentBuildFinish: async () => {},
      getBundleState: async () => ({ lastBuildErrored: false }),
      registerClient: async () => {},
      run: async () => {},
    }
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
        onPatch: (files) => {
          fallbackFiles.push(files)
          return false
        },
        waitForInitialBundle: async () => {},
      },
      {},
      (async (_input: unknown, _output: unknown, options: unknown) => {
        devOptions = options
        return engine
      }) as any,
    )

    adapter.install()
    const bundledDev = (adapter as any).bundledDev
    await bundledDev.listen()
    devOptions.onHmrUpdates({
      changedFiles: ['src/pages/index.wxml'],
      updates: [{
        clientId: 'weapp-vite-stateful-hmr',
        update: { type: 'Noop' },
      }],
    })

    expect(fallbackFiles).toEqual([['src/pages/index.wxml']])
  })

  it('keeps Vite 7 module registration compatibility when available', async () => {
    const registeredModules: string[] = []
    const deliveredPayloads: string[] = []
    const adapter = new StatefulHmrViteAdapter(
      { root: '/project' } as any,
      {} as any,
      {
        onError: () => {},
        onOutput: () => {},
        onPatch: () => true,
        waitForInitialBundle: async () => {},
      },
    )
    Reflect.set(adapter as object, 'bundledDev', {
      _devEngine: {
        notifyPayloadDelivered: (filename: string) => {
          deliveredPayloads.push(filename)
        },
        registerModules: (_clientId: string, modules: string[]) => {
          registeredModules.push(...modules)
        },
      },
    })

    await expect(adapter.registerBundleModules([
      {
        code: 'registerModule("src/pages/index.ts")',
        fileName: 'pages/index/index.js',
        modules: {
          '/project/src/components/card.ts': {},
        },
        type: 'chunk',
      },
    ])).resolves.toBe(2)
    expect(deliveredPayloads).toEqual([])
    await adapter.registerPatchModules('createCjsInitializer("src/pages/detail.ts")')
    await adapter.markPayloadDelivered('__weapp_vite_hmr/update.js')

    expect(registeredModules).toEqual([
      'src/pages/index.ts',
      'src/components/card.ts',
      'src/pages/detail.ts',
    ])
    expect(deliveredPayloads).toEqual([
      '__weapp_vite_hmr/update.js',
    ])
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
        onPatch: () => true,
        waitForInitialBundle: async () => {},
      },
      {},
      (async () => ({
        ensureCurrentBuildFinish: () => new Promise<void>(() => {}),
        getBundleState: async () => ({ lastBuildErrored: false }),
        registerClient: async () => {},
        run: async () => {},
      })) as any,
      5,
    )

    adapter.install()
    const bundledDev = (adapter as any).bundledDev
    await expect(bundledDev.listen()).rejects.toThrow('初始构建超时')
  })
})

it('preserves the callback batch and metadata for all patches of the registered client', () => {
  const onBatch = vi.fn()
  const onPatch = vi.fn()
  const adapter = new StatefulHmrViteAdapter({ root: '/project' } as any, {} as any, {
    onBatch,
    onPatch,
    onError: vi.fn(),
    onOutput: vi.fn(),
    waitForInitialBundle: async () => {},
  })
  const updates = ['first', 'second'].map((name, index) => ({
    clientId: 'weapp-vite-stateful-hmr',
    update: { type: 'Patch', code: name, filename: `${name}.js`, seq: index, futureMetadata: { name } },
  }))
  const batch = { changedFiles: ['page.ts'], updates }
  Reflect.get(adapter, 'handleHmrUpdates').call(adapter, batch)
  expect(onBatch).toHaveBeenCalledExactlyOnceWith(batch)
  expect(onPatch).not.toHaveBeenCalled()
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
  } as any, { onError: vi.fn(), onOutput: vi.fn(), onPatch: vi.fn(), waitForInitialBundle: async () => {} })
  adapter.install()
  await container.watchChange('page.vue', { event: 'update' })
  expect(watched).not.toHaveBeenCalled()
})
