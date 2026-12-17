import type { RolldownOutput } from 'rolldown'
import type { DevOptions } from 'rolldown/experimental'
import type { StatefulHmrOutputFile } from './outputWriter'
import { describe, expect, it, vi } from 'vitest'
import { HmrRuntimeCapabilityError } from '../hmrRuntimeCapabilities'
import { createStatefulHmrRolldownRuntimeSource } from './commonRuntime'
import { StatefulHmrViteAdapter } from './viteAdapter'

function full() {
  return { output: [
    { type: 'chunk', fileName: 'app.js', code: 'App({})', modules: {} },
    { type: 'chunk', fileName: 'rolldown-runtime.js', code: createStatefulHmrRolldownRuntimeSource(), modules: {} },
  ] as StatefulHmrOutputFile[] }
}
const additional = () => ({ output: [{ type: 'chunk', fileName: 'pages/index.js', code: 'Page({})', modules: {} }] as StatefulHmrOutputFile[] })

const initialGraph: StatefulHmrOutputFile[] = [{
  type: 'chunk',
  fileName: 'app.js',
  modules: {},
  code: '__rolldown_runtime__.registerGraph({ ids: ["app.js"], localCount: 1, edges: [[]], nums: [0], epoch: 0x10 });',
}]

function changed(id: string, gen: number) {
  return { changedFiles: [`/project/${id}`], update: { type: 'Changed' as const, changedIds: [id], staleIds: [id], gen } }
}

type Publish = (output: StatefulHmrOutputFile[], source: string, graphSource?: 'full' | 'partial') => void | Promise<void>

function fixture(publish: Publish = () => {}) {
  let callbacks: DevOptions
  const calls: string[] = []
  const engine = {
    ensureCurrentBuildFinish: vi.fn(async () => { calls.push('current-finished') }),
    ensureLatestBuildOutput: vi.fn(async () => { callbacks.onOutput!(full() as any) }),
    getBundleState: vi.fn(async () => ({ lastBuildErrored: false })),
    renderPatch: vi.fn(),
    close: async () => {},
    run: async () => {},
    triggerFullBuild: vi.fn(() => { calls.push('trigger') }),
  }
  const bundled = { getRolldownOptions: async () => ({}), storeOutputFiles: vi.fn(), listen: async () => {} }
  const onError = vi.fn()
  const onNativeError = vi.fn<(error: Error) => void>()
  const onBatch = vi.fn()
  const onPatch = vi.fn(() => true)
  const adapter = new StatefulHmrViteAdapter(
    { root: '/project', build: { rolldownOptions: {} } } as any,
    { environments: { client: { bundledDev: bundled } } } as any,
    { onError, onNativeError, onBatch, onOutput: publish, onPatch, waitForInitialBundle: async () => {} },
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
    onPatch,
    start: () => bundled.listen(),
  }
}

async function setup(publish?: Publish) {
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
    state.callbacks.onAdditionalAssets!(additional() as any)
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
    state.callbacks.onAdditionalAssets!(additional() as any)
    await expect(state.adapter.whenSettled()).rejects.toBe(failure)
    state.callbacks.onOutput!(full() as any)
    await expect(state.adapter.whenSettled()).resolves.toBeUndefined()
    expect(publish).toHaveBeenCalledTimes(3)
    await state.adapter.close()
  })

  it('retains an output capability rejection without reporting it as an additional build error', async () => {
    const capability = new HmrRuntimeCapabilityError({ code: 'stylesheet-output', message: 'stylesheet publication requires classic' })
    const state = await setup(() => {
      throw capability
    })
    state.callbacks.onAdditionalAssets!(additional() as any)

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
      state.callbacks.onOutput!(full() as any)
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
    await state.callbacks.onHmrUpdates!(new Error('invalid native source'))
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
    await state.callbacks.onHmrUpdates!(failure)
    expect(state.onNativeError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(state.onNativeError.mock.calls[0]![0]).toBe(failure)
    expect(state.onError).toHaveBeenCalledExactlyOnceWith(failure.message)
    expect(state.onBatch).not.toHaveBeenCalled()
    expect(state.onPatch).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('serializes pulls before publishing batches so a later edit can use a newly discovered module', async () => {
    const state = await setup()
    state.adapter.indexBundleModules(initialGraph)
    const first = Promise.withResolvers<{ type: 'Patch', code: string }>()
    state.engine.renderPatch.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ type: 'Reload', reason: 'stale engine' })
    const notify = state.callbacks.onHmrUpdates!
    const pending = notify(changed('app.js', 1))
    const next = notify(changed('child.js', 2))
    const settled = state.adapter.whenSettled()
    await Promise.resolve()
    expect(state.onBatch).not.toHaveBeenCalled()
    first.resolve({
      type: 'Patch',
      code: '__rolldown_payload__.registerGraph({ids:["app.js","child.js"], localCount:2, edges:[[1],[]], nums:[0,1]});',
    })
    await settled
    expect(state.onBatch.mock.calls.map(([batch]) => batch)).toEqual([
      {
        changedFiles: ['/project/app.js'],
        updates: [{
          clientId: 'weapp-vite-stateful-hmr',
          update: expect.objectContaining({ type: 'Patch', changedIds: ['app.js'], seq: 1, code: expect.stringContaining('child.js') }),
        }],
      },
      {
        changedFiles: ['/project/child.js'],
        updates: [{ clientId: 'weapp-vite-stateful-hmr', update: { type: 'FullReload', reason: 'stale engine' } }],
      },
    ])
    expect(state.onPatch).not.toHaveBeenCalled()
    await Promise.all([pending, next])
    await state.adapter.close()
  })

  it('reports failed pulls through native diagnostics and settlement without blocking the next pull', async () => {
    const state = await setup()
    state.adapter.indexBundleModules(initialGraph)
    const failure = new Error('failed native pull')
    state.engine.renderPatch.mockRejectedValueOnce(failure).mockResolvedValueOnce({ type: 'Reload', reason: 'rebuild' })
    await state.callbacks.onHmrUpdates!(changed('app.js', 1))
    await expect(state.adapter.whenSettled()).rejects.toBe(failure)
    expect(state.onNativeError).toHaveBeenCalledExactlyOnceWith(failure)
    expect(state.onError).toHaveBeenCalledExactlyOnceWith(failure.message)
    expect(state.onBatch).not.toHaveBeenCalled()
    await state.callbacks.onHmrUpdates!(changed('app.js', 2))
    await state.adapter.whenSettled()
    expect(state.onBatch.mock.calls[0]![0].updates[0].update).toEqual({ type: 'FullReload', reason: 'rebuild' })
    await state.adapter.close()
  })

  it.each(['retire', 'replace', 'partial'] as const)('drops an in-flight patch when the output changes (%s)', async (action) => {
    const state = await setup()
    state.adapter.indexBundleModules(initialGraph)
    const pull = Promise.withResolvers<{ type: 'Patch', code: string }>()
    state.engine.renderPatch.mockReturnValue(pull.promise)
    const pending = state.callbacks.onHmrUpdates!(changed('app.js', 1))
    await Promise.resolve()
    expect(state.engine.renderPatch).toHaveBeenCalledOnce()
    if (action === 'retire') {
      await state.adapter.stopEngineForRestart()
    }
    else {
      state.adapter.indexBundleModules(initialGraph, action === 'partial' ? 'partial' : 'full')
    }
    pull.resolve({ type: 'Patch', code: 'old()' })
    await pending
    expect(state.onBatch).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('drops callbacks covered by a full output but waits for its published graph before pulling newer edits', async () => {
    const written = Promise.withResolvers<void>()
    const state = await setup(async () => {
      await written.promise
      state.adapter.indexBundleModules(initialGraph)
    })
    state.callbacks.onOutput!(full() as RolldownOutput, { hmrGeneration: 2 })
    await state.callbacks.onHmrUpdates!(changed('app.js', 2))
    expect(state.onBatch).not.toHaveBeenCalled()
    state.engine.renderPatch.mockResolvedValue({ type: 'Reload', reason: 'new graph' })
    const update = state.callbacks.onHmrUpdates!(changed('app.js', 3))
    await Promise.resolve()
    expect(state.engine.renderPatch).not.toHaveBeenCalled()
    written.resolve()
    await update
    expect(state.onBatch.mock.calls[0]![0].updates[0].update).toEqual({ type: 'FullReload', reason: 'new graph' })
    await state.adapter.close()
  })

  it('hands edits after a failed full publication to reload until a new baseline commits', async () => {
    const failure = new Error('full output write failed')
    const publish = vi.fn<Publish>().mockRejectedValueOnce(failure)
    const state = await setup(publish)
    state.adapter.indexBundleModules(initialGraph)
    await expect(state.adapter.rebuild()).rejects.toBe(failure)
    await state.callbacks.onHmrUpdates!(changed('app.js', 1))
    expect(state.onBatch).toHaveBeenCalledExactlyOnceWith({
      changedFiles: ['/project/app.js'],
      updates: [{ clientId: 'weapp-vite-stateful-hmr', update: expect.objectContaining({ type: 'FullReload' }) }],
    })
    expect(state.engine.renderPatch).not.toHaveBeenCalled()
    await expect(state.adapter.whenSettled()).rejects.toBe(failure)
    publish.mockImplementationOnce((_output, _source, graphSource) => {
      state.adapter.indexBundleModules(initialGraph, graphSource)
    })
    await state.adapter.rebuild()
    state.engine.renderPatch.mockResolvedValue({ type: 'Patch', code: 'recovered()' })
    await state.callbacks.onHmrUpdates!(changed('app.js', 2))
    await state.adapter.whenSettled()
    expect(state.onBatch.mock.calls[1]![0].updates[0].update).toMatchObject({ type: 'Patch', seq: 2 })
    await state.adapter.close()
  })

  it.each(['close', 'retire', 'replace'] as const)('ignores edits waiting on a failed output after %s', async (action) => {
    const written = Promise.withResolvers<void>()
    const state = await setup(vi.fn().mockReturnValueOnce(written.promise).mockResolvedValue(undefined))
    state.callbacks.onOutput!(full() as RolldownOutput, { hmrGeneration: 1 })
    const pending = state.callbacks.onHmrUpdates!(changed('app.js', 2))
    await Promise.resolve()
    if (action === 'replace') {
      state.callbacks.onOutput!(full() as RolldownOutput, { hmrGeneration: 2 })
    }
    else if (action === 'retire') {
      await state.adapter.stopEngineForRestart()
    }
    else {
      await state.adapter.close()
    }
    written.reject(new Error('superseded publication'))
    await pending
    expect(state.onBatch).not.toHaveBeenCalled()
    expect(state.engine.renderPatch).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('preserves the native full/additional distinction and waits for current work before triggering', async () => {
    const received: string[] = []
    const state = await setup((_output, source) => {
      received.push(source)
    })
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onAdditionalAssets!(additional() as any)
      state.callbacks.onOutput!(full() as any)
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
      state.callbacks.onOutput!(additional() as any)
    })
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onOutput!(full() as any)
      state.callbacks.onOutput!(additional() as any)
    })
    await state.adapter.rebuild()
    expect(received).toEqual(['partial', 'full', 'partial'])
    expect(state.onError).not.toHaveBeenCalled()
  })

  it('promotes a partial callback for publication but retains unchanged modules across a queued graph commit', async () => {
    const received: string[] = []
    const state = await setup(async (output, source, graphSource) => {
      received.push(source)
      await Promise.resolve()
      if (source === 'full') {
        state.adapter.indexBundleModules(output, graphSource)
      }
    })
    state.adapter.indexBundleModules(initialGraph)
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      // 提交排队时又收到普通 partial，不能改变上一批次的原生索引范围。
      state.callbacks.onOutput!(additional() as RolldownOutput)
      state.callbacks.onOutput!(additional() as RolldownOutput)
    })
    await state.adapter.rebuild()
    expect(received).toEqual(['full', 'partial'])
    state.engine.renderPatch.mockResolvedValue({ type: 'Patch', code: 'changed()' })
    await state.callbacks.onHmrUpdates!(changed('app.js', 1))
    expect(state.onBatch.mock.calls[0]![0].updates[0].update).toMatchObject({ type: 'Patch', seq: 1 })
    expect(state.onError).not.toHaveBeenCalled()
    await state.adapter.close()
  })

  it('waits for actual full delivery even when the native state read has already completed', async () => {
    const latest = Promise.withResolvers<void>()
    const state = await setup()
    state.engine.ensureLatestBuildOutput.mockImplementation(async () => {
      state.callbacks.onOutput!(additional() as any)
      latest.resolve()
    })
    let settled = false
    const result = state.adapter.rebuild().finally(() => {
      settled = true
    })
    await latest.promise
    await Promise.resolve()
    const early = settled
    state.callbacks.onOutput!(full() as any)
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
      state.callbacks.onOutput!(full() as any)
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
      state.callbacks.onAdditionalAssets!(additional() as any)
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
