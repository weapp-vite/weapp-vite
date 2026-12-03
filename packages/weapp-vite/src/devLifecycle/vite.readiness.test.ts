import type { ViteDevServer } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForHostWatcherStartup } from './vite'

interface HostWatcher {
  options: { cwd: string }
  getWatched: () => Record<string, string[]>
  _readyEmitted?: boolean
}

function createServer(watch: Record<string, unknown>, watcher: HostWatcher) {
  return {
    config: { root: '/project', server: { watch } },
    watcher,
  } as unknown as ViteDevServer
}

function createWatcher(ready: boolean | undefined, watched: Record<string, string[]> = {}): HostWatcher {
  return {
    options: { cwd: '/project' },
    getWatched: () => watched,
    _readyEmitted: ready,
  }
}

describe('host watcher startup readiness', () => {
  afterEach(() => {
    vi.useRealTimers()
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
})
