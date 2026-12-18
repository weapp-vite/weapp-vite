import { describe, expect, it, vi } from 'vitest'
import { StatefulHmrViteAdapter } from './viteAdapter'

function fixture(waitForInitialBundle = async () => {}, timeout?: number) {
  const engine = {
    close: vi.fn(async () => {}),
    ensureCurrentBuildFinish: vi.fn(async () => {}),
    getBundleState: vi.fn(async () => ({ lastBuildErrored: false })),
    renderPatch: vi.fn(),
    run: vi.fn(async () => {}),
  }
  const createEngine = vi.fn(async () => engine)
  const bundledDev = {
    _devEngine: undefined as unknown,
    getRolldownOptions: async () => ({}),
    listen: vi.fn(async () => {}),
    storeOutputFiles: vi.fn(),
  }
  const client = { bundledDev, pluginContainer: { watchChange: vi.fn() } }
  const ssr = { pluginContainer: { watchChange: vi.fn() } }
  const original = { ...bundledDev, watchChange: client.pluginContainer.watchChange }
  const adapter = new StatefulHmrViteAdapter(
    { root: '/project', build: { rolldownOptions: {} } } as any,
    { environments: { client, ssr } } as any,
    { onError: vi.fn(), onOutput: vi.fn(), onBatch: vi.fn(), waitForInitialBundle },
    {},
    createEngine as any,
    timeout,
  )
  return { adapter, engine, createEngine, bundledDev, client, ssr, original }
}

describe('borrowed stateful host lifecycle', () => {
  it('starts once across host listen and explicit startup, then restores only the client', async () => {
    const f = fixture()
    const ssrWatchChange = f.ssr.pluginContainer.watchChange
    f.adapter.install()
    await Promise.all([f.adapter.start(), f.bundledDev.listen(), f.adapter.start()])
    expect(f.createEngine).toHaveBeenCalledOnce()
    expect(f.engine.run).toHaveBeenCalledOnce()
    expect(f.original.listen).not.toHaveBeenCalled()
    expect(f.ssr.pluginContainer.watchChange).toBe(ssrWatchChange)
    await Promise.all([f.adapter.close(), f.adapter.close()])
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(f.bundledDev._devEngine).toBeUndefined()
    expect(f.bundledDev.listen).toBe(f.original.listen)
    expect(f.bundledDev.getRolldownOptions).toBe(f.original.getRolldownOptions)
    expect(f.bundledDev.storeOutputFiles).toBe(f.original.storeOutputFiles)
    expect(f.client.pluginContainer.watchChange).toBe(f.original.watchChange)
    await expect(f.adapter.start()).rejects.toThrow('已经关闭')
  })

  it('propagates the original startup failure before querying an unstarted engine', async () => {
    const f = fixture()
    const failure = new Error('watcher initialization failed')
    f.engine.run.mockRejectedValueOnce(failure)
    f.adapter.install()
    await expect(f.adapter.start()).rejects.toBe(failure)
    expect(f.engine.ensureCurrentBuildFinish).not.toHaveBeenCalled()
    await f.adapter.close()
    expect(f.engine.close).toHaveBeenCalledOnce()
  })

  it.each(['close', 'stopEngineForRestart'] as const)('interrupts pending run on %s and observes its late rejection', async (stop) => {
    const entered = Promise.withResolvers<void>()
    const running = Promise.withResolvers<void>()
    const f = fixture()
    f.engine.run.mockImplementation(() => {
      entered.resolve()
      return running.promise
    })
    f.adapter.install()
    const rejected = expect(f.adapter.start()).rejects.toThrow('已关闭')
    await entered.promise
    await f.adapter[stop]()
    await rejected
    running.reject(new Error('watcher stopped during startup'))
    await f.adapter.close()
    expect(f.engine.ensureCurrentBuildFinish).not.toHaveBeenCalled()
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(f.bundledDev.listen).toBe(f.original.listen)
  })

  it('shares one startup deadline across run, build state and publication', async () => {
    vi.useFakeTimers()
    const publish = vi.fn(async () => {})
    const f = fixture(publish, 30)
    const running = Promise.withResolvers<void>()
    const state = Promise.withResolvers<{ lastBuildErrored: boolean }>()
    f.engine.run.mockReturnValueOnce(running.promise)
    f.engine.getBundleState.mockReturnValueOnce(state.promise)
    f.adapter.install()
    try {
      const rejected = expect(f.adapter.start()).rejects.toThrow('初始构建超时')
      await vi.advanceTimersByTimeAsync(20)
      expect(f.engine.ensureCurrentBuildFinish).not.toHaveBeenCalled()
      running.resolve()
      await vi.advanceTimersByTimeAsync(10)
      expect(f.engine.getBundleState).toHaveBeenCalledOnce()
      await rejected
      state.resolve({ lastBuildErrored: false })
      await f.adapter.close()
      expect(publish).not.toHaveBeenCalled()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('cancels unresolved host options without waiting for an engine that was never requested', async () => {
    const f = fixture()
    const options = Promise.withResolvers<Record<string, unknown>>()
    f.bundledDev.getRolldownOptions = () => options.promise
    f.adapter.install()
    const rejected = expect(f.adapter.start()).rejects.toThrow('已关闭')
    await f.adapter.close()
    await rejected
    expect(f.createEngine).not.toHaveBeenCalled()
    expect(f.bundledDev.listen).toBe(f.original.listen)
  })

  it.each([false, true])('joins late engine cleanup on restart and close without disturbing the next host (failure: %s)', async (fails) => {
    const f = fixture()
    const creating = Promise.withResolvers<typeof f.engine>()
    const entered = Promise.withResolvers<void>()
    const closing = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    f.createEngine.mockImplementationOnce(() => {
      entered.resolve()
      return creating.promise
    })
    f.engine.close.mockImplementationOnce(() => {
      closing.resolve()
      return release.promise
    })
    f.adapter.install()
    const rejected = expect(f.adapter.start()).rejects.toThrow('已关闭')
    await entered.promise
    const settled = vi.fn()
    const stopped = f.adapter.stopEngineForRestart().finally(settled)
    const closed = f.adapter.close().finally(settled)
    await rejected
    const replacement = { close: vi.fn() }
    f.bundledDev._devEngine = replacement
    creating.resolve(f.engine)
    await closing.promise
    expect(settled).not.toHaveBeenCalled()
    if (fails) {
      const failure = new Error('late engine close failed')
      release.reject(failure)
      await expect(stopped).rejects.toBe(failure)
      await expect(closed).rejects.toBe(failure)
      await expect(f.adapter.close()).rejects.toBe(failure)
    }
    else {
      release.resolve()
      await Promise.all([stopped, closed])
    }
    expect(f.bundledDev.listen).toBe(f.original.listen)
    expect(f.engine.run).not.toHaveBeenCalled()
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(replacement.close).not.toHaveBeenCalled()
    expect(f.bundledDev._devEngine).toBe(replacement)
  })

  it('cancels a pending initial publication without waiting for the startup timeout', async () => {
    const reached = Promise.withResolvers<void>()
    const neverPublished = Promise.withResolvers<void>()
    const f = fixture(async () => {
      reached.resolve()
      await neverPublished.promise
    })
    f.adapter.install()
    const starting = f.adapter.start()
    const rejected = expect(starting).rejects.toThrow('已关闭')
    await reached.promise
    await f.adapter.close()
    await rejected
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(f.bundledDev.listen).toBe(f.original.listen)
  })

  it('keeps a second host active when the first closes and rejects duplicate installation', async () => {
    const first = fixture()
    const second = fixture()
    first.adapter.install()
    second.adapter.install()
    expect(() => first.adapter.install()).toThrow('不能重复安装')
    await Promise.all([first.adapter.start(), second.adapter.start()])
    await first.adapter.close()
    expect(second.engine.close).not.toHaveBeenCalled()
    expect(second.bundledDev._devEngine).toBe(second.engine)
    await second.adapter.close()
  })

  it('fails capability probing before changing the host', () => {
    const f = fixture()
    Reflect.deleteProperty(f.bundledDev, 'listen')
    expect(() => f.adapter.install()).toThrow('私有 API')
    expect(f.client.pluginContainer.watchChange).toBe(f.original.watchChange)
    expect(f.bundledDev.getRolldownOptions).toBe(f.original.getRolldownOptions)
  })

  it('rejects an engine without renderPatch before it starts and releases it on close', async () => {
    const f = fixture()
    Reflect.deleteProperty(f.engine, 'renderPatch')
    f.adapter.install()
    await expect(f.adapter.start()).rejects.toMatchObject({
      name: 'HmrRuntimeCapabilityError',
      fallback: { code: 'runtime-contract', message: expect.stringContaining('renderPatch') },
    })
    expect(f.engine.run).not.toHaveBeenCalled()
    await f.adapter.close()
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(f.bundledDev._devEngine).toBeUndefined()
    expect(f.bundledDev.listen).toBe(f.original.listen)
  })

  it('closes its own engine without undoing a later host replacement', async () => {
    const f = fixture()
    f.adapter.install()
    await f.adapter.start()
    const replacement = { close: vi.fn() }
    const listen = vi.fn(async () => {})
    const watchChange = vi.fn()
    f.bundledDev._devEngine = replacement
    f.bundledDev.listen = listen
    f.client.pluginContainer.watchChange = watchChange
    await f.adapter.close()
    expect(f.engine.close).toHaveBeenCalledOnce()
    expect(replacement.close).not.toHaveBeenCalled()
    expect(f.bundledDev._devEngine).toBe(replacement)
    expect(f.bundledDev.listen).toBe(listen)
    expect(f.client.pluginContainer.watchChange).toBe(watchChange)
  })
})
