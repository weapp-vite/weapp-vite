import type { ViteDevServer } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForHostWatcherStartup } from './vite'

const sample = vi.hoisted(() => vi.fn<() => Promise<void>>().mockResolvedValue(undefined))
vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof import('node:fs/promises')>()
  return { ...actual, stat: sample }
})

interface HostWatcher {
  options: {
    cwd: string
    usePolling?: boolean
    interval?: number
    awaitWriteFinish?: false | { stabilityThreshold?: number, pollInterval?: number }
  }
  getWatched: () => Record<string, string[]>
  _readyEmitted?: boolean
}

function createServer(watch: Record<string, unknown>, watcher: HostWatcher) {
  return {
    config: { root: '/project', server: { watch } },
    watcher,
  } as unknown as ViteDevServer
}

function createWatcher(ready: boolean | undefined, watched: Record<string, string[]> = {}, options: Partial<HostWatcher['options']> = {}): HostWatcher {
  return {
    options: { cwd: '/project', ...options },
    getWatched: () => watched,
    _readyEmitted: ready,
  }
}

describe('host watcher startup readiness', () => {
  afterEach(() => {
    vi.useRealTimers()
    sample.mockClear()
  })

  it('waits for the initial scan when the host only registered an empty root', async () => {
    vi.useFakeTimers()
    const watcher = createWatcher(undefined)
    const server = createServer({}, watcher)
    let resolved = false
    const waiting = waitForHostWatcherStartup(server).then(() => {
      resolved = true
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(resolved).toBe(false)
    watcher.getWatched = () => ({ '/project': ['page.ts'] })
    await vi.advanceTimersByTimeAsync(20)
    await waiting
    expect(resolved).toBe(true)
  })

  it('fails explicitly when the host watcher never reaches its baseline', async () => {
    vi.useFakeTimers()
    const server = createServer({}, createWatcher(false))
    const waiting = waitForHostWatcherStartup(server)
    const assertion = expect(waiting).rejects.toThrow('未完成首轮文件登记')
    await vi.advanceTimersByTimeAsync(30_000)
    await assertion
  })

  it('does not count a congested filesystem queue as elapsed polling time', async () => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<void>()
    sample.mockReturnValueOnce(pending.promise)
    const server = createServer({}, createWatcher(true, {}, { usePolling: true, interval: 100 }))
    let ready = false
    const startup = waitForHostWatcherStartup(server).then(() => {
      ready = true
    })
    await vi.advanceTimersByTimeAsync(500)
    expect(ready).toBe(false)
    pending.resolve()
    await vi.advanceTimersByTimeAsync(99)
    expect(ready).toBe(false)
    await vi.advanceTimersByTimeAsync(30)
    await startup
    expect(ready).toBe(true)
  })

  it('waits a full polling interval longer than one second after registration', async () => {
    vi.useFakeTimers()
    const server = createServer({ usePolling: true, interval: 1200 }, createWatcher(true))
    let resolved = false
    const waiting = waitForHostWatcherStartup(server).then(() => {
      resolved = true
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(199)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(30)
    await waiting
    expect(resolved).toBe(true)
  })

  it('waits through the polling event throttle and write-settlement window', async () => {
    vi.useFakeTimers()
    const server = createServer(
      { usePolling: true, interval: 5 },
      createWatcher(true, {}, {
        usePolling: true,
        interval: 5,
        awaitWriteFinish: { stabilityThreshold: 50, pollInterval: 10 },
      }),
    )
    let resolved = false
    const waiting = waitForHostWatcherStartup(server).then(() => {
      resolved = true
    })
    await vi.advanceTimersByTimeAsync(79)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await waiting
    expect(resolved).toBe(true)
  })

  it('uses the resolved polling backend when the inline config omits it', async () => {
    vi.useFakeTimers()
    const server = createServer({}, createWatcher(true, {}, { usePolling: true, interval: 5 }))
    let resolved = false
    const waiting = waitForHostWatcherStartup(server).then(() => {
      resolved = true
    })
    await vi.advanceTimersByTimeAsync(69)
    expect(resolved).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await waiting
    expect(resolved).toBe(true)
  })
})
