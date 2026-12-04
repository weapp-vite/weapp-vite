import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  contents: new Map<string, string>(),
  dependencies: [] as string[],
  build: vi.fn(async () => undefined),
}))

vi.mock('./inputs', async (importOriginal) => {
  const original = await importOriginal<typeof import('./inputs')>()
  return {
    ...original,
    fingerprintPaths: vi.fn(async (paths: Iterable<string>) => JSON.stringify(
      [...new Set(paths)].sort().map(file => [file, state.contents.get(file) ?? null]),
    )),
  }
})

vi.mock('../runtime/compilerSession', () => ({
  CompilerSession: class {
    async initialize(options: { cwd: string, outputRoot: string }) {
      return {
        buildService: { build: state.build },
        configService: {
          absoluteSrcRoot: path.join(options.cwd, 'src'),
          configFileDependencies: [...state.dependencies],
          inlineConfig: {},
          outDir: options.outputRoot,
        },
      }
    }

    async close() {}

    run(task: () => Promise<unknown>) {
      return task()
    }
  },
}))

const cwd = path.resolve('artifact-fixture')
const source = path.join(cwd, 'src')
const watchers: Array<{ close: () => Promise<void>, rebuild: () => Promise<unknown> }> = []

beforeEach(() => {
  vi.useFakeTimers()
  state.contents.clear()
  state.contents.set(source, 'one')
  state.dependencies = []
  state.build.mockReset().mockResolvedValue(undefined)
})

afterEach(async () => {
  await Promise.all(watchers.splice(0).map(watcher => watcher.close().catch(() => {})))
  vi.useRealTimers()
})

async function poll(ms = 200) {
  await vi.advanceTimersByTimeAsync(ms)
  await vi.advanceTimersByTimeAsync(0)
}

describe('test artifact content polling', () => {
  it('rebuilds once per content change and publishes the new artifact', async () => {
    const { watchTestArtifact } = await import('../testArtifact')
    const onRebuilt = vi.fn()
    const watcher = await watchTestArtifact({ cwd, onRebuilt })
    watchers.push(watcher)
    expect(state.build).toHaveBeenCalledOnce()

    await poll()
    expect(state.build).toHaveBeenCalledOnce()

    state.contents.set(source, 'two')
    await poll()
    expect(state.build).toHaveBeenCalledTimes(2)
    expect(onRebuilt).toHaveBeenCalledOnce()

    await poll()
    expect(state.build).toHaveBeenCalledTimes(2)
  })

  it('rebuilds again when content changes during an active generation', async () => {
    const { watchTestArtifact } = await import('../testArtifact')
    const watcher = await watchTestArtifact({ cwd })
    watchers.push(watcher)
    const gate = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    state.build.mockImplementationOnce(() => {
      started.resolve()
      return gate.promise
    })
    state.contents.set(source, 'two')
    await vi.advanceTimersByTimeAsync(200)
    await started.promise
    state.contents.set(source, 'three')
    gate.resolve()
    await poll()
    expect(state.build).toHaveBeenCalledTimes(3)
  })

  it('keeps explicit rebuilds forced for unchanged inputs', async () => {
    const { watchTestArtifact } = await import('../testArtifact')
    const watcher = await watchTestArtifact({ cwd })
    watchers.push(watcher)
    await watcher.rebuild()
    expect(state.build).toHaveBeenCalledTimes(2)
  })

  it('retries a failed build on the next poll without another edit', async () => {
    const { watchTestArtifact } = await import('../testArtifact')
    const onError = vi.fn()
    const watcher = await watchTestArtifact({ cwd, onError })
    watchers.push(watcher)
    const failure = new Error('artifact build failed')
    state.build.mockRejectedValueOnce(failure)
    state.contents.set(source, 'two')
    await poll()
    expect(onError).toHaveBeenCalledWith(failure)
    await poll()
    expect(state.build).toHaveBeenCalledTimes(3)
  })

  it('drains an active build on close and preserves its failure', async () => {
    const { watchTestArtifact } = await import('../testArtifact')
    const watcher = await watchTestArtifact({ cwd })
    watchers.push(watcher)
    const gate = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    const failure = new Error('artifact build failed while closing')
    state.build.mockImplementationOnce(() => {
      started.resolve()
      return gate.promise
    })
    state.contents.set(source, 'two')
    await vi.advanceTimersByTimeAsync(200)
    await started.promise
    const closing = watcher.close()
    gate.reject(failure)
    await expect(closing).rejects.toBe(failure)
    await vi.advanceTimersByTimeAsync(400)
    expect(state.build).toHaveBeenCalledTimes(2)
  })
})
