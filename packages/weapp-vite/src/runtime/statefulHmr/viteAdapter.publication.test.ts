import type { RolldownOutput } from 'rolldown'
import type { DevEngine, DevOptions } from 'rolldown/experimental'
import type { StatefulHmrOutputFile } from './outputWriter'
import { describe, expect, it, vi } from 'vitest'
import { HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { StatefulHmrViteAdapter } from './viteAdapter'

// The adapter only consumes chunk fields, not the rest of the native bundle metadata.
function full() {
  return { output: [
    { type: 'chunk', fileName: 'app.js', code: 'App({})', modules: {} },
    { type: 'chunk', fileName: 'rolldown-runtime.js', code: createStatefulHmrRolldownRuntimeSource(), modules: {} },
  ] } as RolldownOutput
}
const additional = () => ({ output: [{ type: 'chunk', fileName: 'pages/index.js', code: 'Page({})', modules: {} }] } as RolldownOutput)

function changed(gen: number) {
  return {
    changedFiles: ['src/page.ts'],
    update: { type: 'Changed' as const, gen, changedIds: ['src/page.ts'], staleIds: ['src/page.ts', 'src/helper.ts'] },
  }
}

function fixture(publish: (output: StatefulHmrOutputFile[], source: string) => void | Promise<void> = () => {}) {
  let callbacks: DevOptions
  const calls: string[] = []
  const engine = {
    ensureCurrentBuildFinish: vi.fn(async () => { calls.push('current-finished') }),
    ensureLatestBuildOutput: vi.fn(async () => { callbacks.onOutput!(full()) }),
    getBundleState: vi.fn(async () => ({ lastBuildErrored: false })),
    renderPatch: vi.fn<DevEngine['renderPatch']>(),
    close: async () => {},
    run: async () => {},
    triggerFullBuild: vi.fn(() => { calls.push('trigger') }),
  }
  const bundled = { _devEngine: undefined as unknown, getRolldownOptions: async () => ({}), storeOutputFiles: vi.fn(), listen: async () => {} }
  const onError = vi.fn()
  const onNativeError = vi.fn<(error: Error) => void>()
  const onBatch = vi.fn()
  const adapter = new StatefulHmrViteAdapter(
    { root: '/project', build: { rolldownOptions: {} } } as any,
    { environments: { client: { bundledDev: bundled } } } as any,
    { onError, onNativeError, onBatch, onOutput: publish, waitForInitialBundle: async () => {} },
    {},
    (async (_input, _output, options) => {
      callbacks = options!
      return engine
    }) as any,
    30,
  )
  adapter.install()
  return {
    adapter,
    engine,
    get callbacks() {
      return callbacks!
    },
    calls,
    onError,
    onNativeError,
    onBatch,
    bundled,
    start: () => bundled.listen(),
  }
}

async function setup(publish?: (output: StatefulHmrOutputFile[], source: string) => void | Promise<void>) {
  const state = fixture(publish)
  await state.start()
  state.calls.length = 0
  return state
}

describe('stateful adapter output publication', () => {
  it('includes additional output persistence, retains failure, and recovers on a later full baseline', async () => {
    const published = Promise.withResolvers<void>()
    const failure = new Error('additional output write failed')
    const publish = vi.fn().mockImplementationOnce(() => published.promise).mockResolvedValue(undefined)
    const state = await setup(publish)
    state.callbacks.onAdditionalAssets!(additional())
    let settled = false
    const rejected = expect(state.adapter.whenSettled().finally(() => {
      settled = true
    })).rejects.toBe(failure)
    await Promise.resolve()
    expect(settled).toBe(false)
    published.reject(failure)
    await rejected
    expect(state.onError).toHaveBeenCalledExactlyOnceWith(failure.message)
    expect(state.onNativeError).not.toHaveBeenCalled()
    await expect(state.adapter.whenSettled()).rejects.toBe(failure)
    state.callbacks.onAdditionalAssets!(additional())
    await expect(state.adapter.whenSettled()).rejects.toBe(failure)
    state.callbacks.onOutput!(full())
    await expect(state.adapter.whenSettled()).resolves.toBeUndefined()
    expect(publish).toHaveBeenCalledTimes(3)
    await state.adapter.close()
  })

  it('retains an output capability rejection without reporting it as an additional build error', async () => {
    const capability = new HmrRuntimeCapabilityError({ code: 'stylesheet-output', message: 'stylesheet publication requires classic' })
    const state = await setup(() => {
      throw capability
    })
    state.callbacks.onAdditionalAssets!(additional())

    await expect(state.adapter.whenSettled()).rejects.toBe(capability)
    expect(state.onError).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('rejects startup with the original output capability error without replacing it with a generic report', async () => {
    const capability = new HmrRuntimeCapabilityError({ code: 'runtime-contract', message: 'initial publication requires classic' })
    const state = fixture(() => {
      throw capability
    })
    state.engine.ensureCurrentBuildFinish.mockImplementation(async () => {
      state.callbacks.onOutput!(full())
    })

    await expect(state.start()).rejects.toBe(capability)
    await expect(state.adapter.whenSettled()).rejects.toBe(capability)
    expect(state.onError).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('times out a hung run without querying the engine when it eventually starts', async () => {
    const running = Promise.withResolvers<void>()
    const state = fixture()
    state.engine.run = () => running.promise
    await expect(state.start()).rejects.toThrow('初始构建超时')
    running.resolve()
    await state.adapter.close()
    expect(state.engine.ensureCurrentBuildFinish).not.toHaveBeenCalled()
  })

  it('rejects a failed native build and recovers from the current successful bundle state', async () => {
    const state = await setup()
    state.engine.getBundleState.mockResolvedValue({ lastBuildErrored: true })
    state.callbacks.onHmrUpdates!(new Error('invalid native source'))
    await expect(state.adapter.waitForNativeUpdates()).rejects.toThrow('当前原生构建失败')
    state.engine.getBundleState.mockResolvedValue({ lastBuildErrored: false })
    await expect(state.adapter.waitForNativeUpdates()).resolves.toBeUndefined()
    await state.adapter.close()
  })

  it.each([false, true])('observes the original native error without producing a batch (diagnostic throws: %s)', async (diagnosticThrows) => {
    const state = await setup()
    const failure = Object.assign(new Error('invalid native source'), { id: 'src/a.ts', errors: [new SyntaxError('invalid token')] })
    if (diagnosticThrows) {
      state.onNativeError.mockImplementation(() => {
        throw new Error('diagnostic sink failed')
      })
    }
    expect(() => state.callbacks.onHmrUpdates!(failure)).not.toThrow()
    expect(state.onNativeError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(state.onNativeError.mock.calls[0]![0]).toBe(failure)
    expect(state.onError).toHaveBeenCalledExactlyOnceWith(failure.message)
    expect(state.onBatch).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it.each([{ type: 'Noop' as const }, { type: 'FullReload' as const, reason: 'not accepted' }])('routes $type through the stateful fallback with its original files', async (update) => {
    const state = await setup()
    const changedFiles = ['src/pages/index.wxml']
    state.callbacks.onHmrUpdates!({ changedFiles, update })
    expect(state.onBatch).toHaveBeenCalledExactlyOnceWith({
      changedFiles,
      updates: [{ clientId: 'weapp-vite-stateful-hmr', update }],
    })
    expect(state.engine.renderPatch).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('notifies each changed generation without rendering until the client pulls with its own query', async () => {
    const state = await setup()
    state.callbacks.onOutput!(full(), { hmrGeneration: 3 })
    for (const gen of [4, 5]) {
      state.callbacks.onHmrUpdates!(changed(gen))
      expect(state.onBatch).toHaveBeenNthCalledWith(gen - 3, {
        changedFiles: ['src/page.ts'],
        updates: [{
          clientId: 'weapp-vite-stateful-hmr',
          update: {
            type: 'Patch',
            changedIds: ['src/page.ts'],
            generation: gen,
            filename: `__weapp_vite_hmr/notification-${gen}.js`,
            code: `globalThis.__rolldown_runtime__.markStale(["src/page.ts","src/helper.ts"], ${gen});`,
          },
        }],
      })
    }
    expect(state.adapter.outputGeneration).toBe(3)
    const query = 's=1&g=3&u=bAQ&l=d&e=d&f=d&n=2'
    await expect(state.adapter.renderPatch(query, 4)).resolves.toBeUndefined()
    expect(state.engine.renderPatch).not.toHaveBeenCalled()
    const patch = { type: 'Patch' as const, code: 'updated()', sourcemap: '{"version":3}' }
    state.engine.renderPatch.mockResolvedValueOnce(patch).mockResolvedValueOnce({ type: 'Reload', reason: 'invalid query' })
    await expect(state.adapter.renderPatch(query, 5)).resolves.toEqual({ ...patch, filename: '__weapp_vite_hmr/pull.js' })
    expect(state.engine.renderPatch).toHaveBeenCalledExactlyOnceWith(query)
    await expect(state.adapter.renderPatch('bad query', 5)).resolves.toBeUndefined()
    await state.adapter.close()
  })

  it.each([2, 1, undefined])('keeps a client pull across additional assets and partial output at generation %s', async (generation) => {
    const state = await setup()
    state.callbacks.onOutput!(full(), { hmrGeneration: 1 })
    state.callbacks.onHmrUpdates!(changed(2))
    state.engine.renderPatch.mockImplementationOnce(async () => {
      state.callbacks.onAdditionalAssets!(additional())
      state.callbacks.onOutput!(additional(), generation === undefined ? undefined : { hmrGeneration: generation })
      return { type: 'Patch', code: 'updated()' }
    })

    await expect(state.adapter.renderPatch('g=1&n=1', 2)).resolves.toMatchObject({ code: 'updated()' })
    expect(state.adapter.isCurrentGeneration(2)).toBe(true)
    expect(state.adapter.outputGeneration).toBe(1)
    await state.adapter.close()
  })

  it.each(['close', 'retire', 'replace', 'full', 'promoted partial', 'changed'] as const)('drops an in-flight client pull after %s', async (action) => {
    const state = await setup()
    const entered = Promise.withResolvers<void>()
    const pull = Promise.withResolvers<{ type: 'Patch', code: string }>()
    state.engine.renderPatch.mockImplementationOnce(() => {
      entered.resolve()
      return pull.promise
    })
    state.callbacks.onOutput!(full(), { hmrGeneration: 1 })
    const pending = state.adapter.renderPatch('g=1&n=1')
    await entered.promise
    if (action === 'close') {
      await state.adapter.close()
    }
    else if (action === 'retire') {
      await state.adapter.stopEngineForRestart()
    }
    else if (action === 'replace') {
      state.bundled._devEngine = {}
    }
    else if (action === 'changed') {
      state.callbacks.onHmrUpdates!(changed(2))
      state.callbacks.onOutput!(additional(), { hmrGeneration: 1 })
    }
    else if (action === 'promoted partial') {
      state.engine.ensureLatestBuildOutput.mockImplementationOnce(async () => {
        state.callbacks.onOutput!(additional(), { hmrGeneration: 1 })
      })
      await state.adapter.rebuild()
    }
    else {
      state.callbacks.onOutput!(full(), { hmrGeneration: 1 })
    }
    pull.resolve({ type: 'Patch', code: 'old()' })
    await expect(pending).resolves.toBeUndefined()
    expect(state.adapter.isCurrentGeneration(1)).toBe(action === 'full' || action === 'promoted partial')
    await state.adapter.close()
  })

  it('rechecks the generation after persisting assets from a client pull', async () => {
    const written = Promise.withResolvers<void>()
    const entered = Promise.withResolvers<void>()
    const state = await setup(() => written.promise)
    state.callbacks.onHmrUpdates!(changed(1))
    state.engine.renderPatch.mockImplementationOnce(async () => {
      state.callbacks.onAdditionalAssets!(additional())
      entered.resolve()
      return { type: 'Patch', code: 'old()' }
    })
    const pending = state.adapter.renderPatch('g=0&n=1', 1)
    await entered.promise
    await Promise.resolve()
    state.callbacks.onHmrUpdates!(changed(2))
    written.resolve()
    await expect(pending).resolves.toBeUndefined()
    await state.adapter.close()
  })

  it.each(['retire', 'replace'] as const)('ignores callbacks and pull failures from an old engine after %s', async (action) => {
    const state = await setup()
    state.callbacks.onHmrUpdates!(changed(1))
    const failure = new Error('pull failed')
    state.engine.renderPatch.mockRejectedValueOnce(failure)
    await expect(state.adapter.renderPatch('g=0&n=1', 1)).rejects.toBe(failure)
    const current = Promise.withResolvers<void>()
    state.engine.ensureCurrentBuildFinish.mockReturnValueOnce(current.promise)
    const pending = state.adapter.renderPatch('g=0&n=2', 1)
    if (action === 'retire') {
      await state.adapter.stopEngineForRestart()
    }
    else {
      state.bundled._devEngine = {}
    }
    current.reject(failure)
    await expect(pending).resolves.toBeUndefined()
    state.bundled.storeOutputFiles = vi.fn()
    state.callbacks.onAdditionalAssets!(additional())
    state.callbacks.onOutput!(full(), { hmrGeneration: 2 })
    state.callbacks.onHmrUpdates!(changed(2))
    state.callbacks.onHmrUpdates!(failure)
    expect(state.engine.renderPatch).toHaveBeenCalledOnce()
    expect(state.onBatch).toHaveBeenCalledOnce()
    expect(state.onError).not.toHaveBeenCalled()
    expect(state.bundled.storeOutputFiles).not.toHaveBeenCalled()
    expect(state.adapter.outputGeneration).toBeUndefined()
    await state.adapter.close()
  })

  it('preserves the native full/additional distinction and waits for current work before triggering', async () => {
    const received: string[] = []
    const state = await setup((_output, source) => {
      received.push(source)
    })
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onAdditionalAssets!(additional())
      state.callbacks.onOutput!(full())
    })
    await state.adapter.rebuild()
    expect(received).toEqual(['additional', 'full'])
    expect(state.calls).toEqual(['current-finished', 'trigger'])
  })

  it('allows native partial output before and after full publication without consuming it', async () => {
    const received: string[] = []
    const state = await setup((_output, source) => {
      received.push(source)
    })
    state.engine.ensureCurrentBuildFinish.mockImplementationOnce(async () => {
      // 这是显式完整请求之前遗留的 partial，不能被新的请求重分类。
      state.callbacks.onOutput!(additional())
    })
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onOutput!(full())
      state.callbacks.onOutput!(additional())
    })
    await state.adapter.rebuild()
    expect(received).toEqual(['partial', 'full', 'partial'])
    expect(state.onError).not.toHaveBeenCalled()
  })

  it('promotes a partial callback from the requested full build without replacing chunk tracking', async () => {
    const received: string[] = []
    const state = await setup((_output, source) => {
      received.push(source)
    })
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      // Rolldown 可能在完整重建中只交付受影响 chunk；该回调仍是完整快照提交边界。
      state.callbacks.onOutput!(additional())
    })
    await state.adapter.rebuild()
    expect(received).toEqual(['full'])
    expect(state.onError).not.toHaveBeenCalled()
  })

  it('waits for actual full delivery even when the native state read has already completed', async () => {
    const latest = Promise.withResolvers<void>()
    const state = await setup()
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onOutput!(additional())
      latest.resolve()
    })
    let settled = false
    const result = state.adapter.rebuild().finally(() => {
      settled = true
    })
    await latest.promise
    await Promise.resolve()
    const early = settled
    state.callbacks.onOutput!(full())
    await result
    expect(early).toBe(false)
  })

  it('drains an old native full callback and its pending write before preparing a new snapshot', async () => {
    const arrived = Promise.withResolvers<void>()
    const written = Promise.withResolvers<void>()
    let prepared = false
    let old = true
    const state = await setup(() => {
      if (old) {
        arrived.resolve()
        return written.promise
      }
    })
    state.engine.ensureCurrentBuildFinish.mockImplementationOnce(async () => {
      state.callbacks.onOutput!(full())
    })
    const rebuild = state.adapter.rebuild(() => {
      prepared = true
      old = false
    })
    await arrived.promise
    const preparedBeforeWrite = prepared
    written.resolve()
    await rebuild
    expect(preparedBeforeWrite).toBe(false)
    expect(prepared).toBe(true)
  })

  it('rejects an additional-only completion instead of acknowledging a full refresh', async () => {
    const state = await setup()
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onAdditionalAssets!(additional())
    })
    await expect(state.adapter.rebuild()).rejects.toThrow('完整输出')
  })

  it('waits for full output persistence and propagates its exact failure', async () => {
    const gate = Promise.withResolvers<void>()
    const failure = new Error('write rejected')
    const entered = Promise.withResolvers<void>()
    const state = await setup((_output, source) => {
      if (source === 'full') {
        entered.resolve()
        return gate.promise
      }
    })
    let settled = false
    const result = state.adapter.rebuild().then(() => ({ ok: true }), error => ({ error })).finally(() => {
      settled = true
    })
    await entered.promise
    const settledBeforeWrite = settled
    gate.reject(failure)
    expect(await result).toEqual({ error: failure })
    expect(settledBeforeWrite).toBe(false)
  })

  it('bounds a hung native rebuild', async () => {
    const state = await setup()
    state.engine.ensureLatestBuildOutput.mockImplementation(() => new Promise(() => {}))
    await expect(state.adapter.rebuild()).rejects.toThrow('完整重建超时')
  })
  it('does not trigger a late rebuild after the current native build times out', async () => {
    const state = await setup()
    const current = Promise.withResolvers<void>()
    state.engine.ensureCurrentBuildFinish.mockImplementation(() => current.promise)
    await expect(state.adapter.rebuild()).rejects.toThrow('完整重建超时')
    current.resolve()
    await Promise.resolve()
    expect(state.engine.triggerFullBuild).not.toHaveBeenCalled()
  })
})
