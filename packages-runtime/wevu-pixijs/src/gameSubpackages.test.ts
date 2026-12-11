import type { MiniGameSubpackageHost, MiniGameSubpackageProgress } from './gameSubpackages'
import { describe, expect, it, vi } from 'vitest'
import { createGameAbortController } from './gameAbort'
import { createGameSubpackages } from './gameSubpackages'

function fixture() {
  type Load = NonNullable<MiniGameSubpackageHost['loadSubpackage']>
  const requests: Array<Parameters<Load>[0] & { progress?: (event: MiniGameSubpackageProgress) => void }> = []
  const game = createGameSubpackages({
    loadSubpackage(options) {
      const request: typeof requests[number] = options
      requests.push(request)
      return {
        onProgressUpdate(handler) {
          request.progress = handler
        },
      }
    },
  })
  return { ...game, requests }
}

const finished: MiniGameSubpackageProgress = {
  progress: 100,
  totalBytesWritten: 129,
  totalBytesExpectedToWrite: 129,
}

describe('mini-game subpackages', () => {
  it('shares one native load while reporting progress to each caller and waiting for actual execution', async () => {
    const game = fixture()
    const first: number[] = []
    const second: Readonly<MiniGameSubpackageProgress>[] = []
    const roof = game.loadSubpackage('roof', { onProgress: event => first.push(event.progress) })
    const duplicate = game.loadSubpackage('roof', { onProgress: event => second.push(event) })
    const other = game.loadSubpackage('/sound/')
    expect(game.requests.map(request => request.name)).toEqual(['roof', '/sound/'])
    let ready = false
    void roof.then(() => {
      ready = true
    })
    game.requests[0].progress?.(finished)
    await Promise.resolve()
    expect(ready).toBe(false)
    expect(first).toEqual([100])
    expect(second).toEqual([finished])
    game.requests[0].success()
    game.requests[1].success()
    await Promise.all([roof, duplicate, other])
    await game.loadSubpackage('roof', { onProgress: event => first.push(event.progress) })
    game.requests[0].progress?.(finished)
    expect(ready).toBe(true)
    expect(first).toEqual([100])
    expect(game.requests).toHaveLength(2)
  })

  it('passes the original native failure to each caller and reopens just that package on retry', async () => {
    const game = fixture()
    const error = { errMsg: 'loadSubpackage:fail offline', errCode: 41 }
    const first = game.loadSubpackage('roof')
    const second = game.loadSubpackage('roof')
    game.requests[0].fail(error)
    await expect(first).rejects.toBe(error)
    await expect(second).rejects.toBe(error)
    const again = game.loadSubpackage('roof')
    let retried = false
    void again.then(() => {
      retried = true
    })
    expect(game.requests.map(request => request.name)).toEqual(['roof', 'roof'])
    game.requests[0].success()
    await Promise.resolve()
    expect(retried).toBe(false)
    game.requests[1].success()
    await again
  })

  it('rejects pending and subsequent loads after stop and ignores unabortable native events', async () => {
    const game = fixture()
    const events: number[] = []
    const pending = game.loadSubpackage('roof', { onProgress: event => events.push(event.progress) })
    const rejected = expect(pending).rejects.toThrow('Game stopped before loading subpackage: roof')
    game.dispose()
    game.dispose()
    game.requests[0].progress?.(finished)
    game.requests[0].success()
    await rejected
    await expect(game.loadSubpackage('roof')).rejects.toThrow(/after the game stops/)
    expect(events).toEqual([])
    expect(game.requests).toHaveLength(1)
  })

  it('cancels one waiter during native progress without disturbing shared or newly added waiters', async () => {
    const game = fixture()
    const first = createGameAbortController()
    const second = createGameAbortController()
    const onCanceledProgress = vi.fn()
    const onOtherProgress = vi.fn()
    const reason = new Error('left loading page')
    let replacement!: Promise<void>
    const shared = game.loadSubpackage('roof', {
      onProgress(event) {
        if (event.progress === 50) {
          first.abort(reason)
          replacement = game.loadSubpackage('roof', { signal: second.signal, onProgress: onOtherProgress })
        }
      },
    })
    const obsolete = expect(game.loadSubpackage('roof', {
      signal: first.signal,
      onProgress: onCanceledProgress,
    })).rejects.toBe(reason)
    game.requests[0].progress?.({ ...finished, progress: 50 })
    expect(onCanceledProgress).not.toHaveBeenCalled()
    expect(onOtherProgress).not.toHaveBeenCalled()
    await obsolete
    game.requests[0].progress?.(finished)
    expect(onOtherProgress).toHaveBeenCalledExactlyOnceWith(finished)
    game.requests[0].success()
    await Promise.all([shared, replacement])
    expect(game.requests.map(({ name }) => name)).toEqual(['roof'])
  })

  it('does not start a package if cancellation is already set, fires during subscription, or reenters a status read', async () => {
    const game = fixture()
    const controller = createGameAbortController()
    controller.abort(null)
    await expect(game.loadSubpackage('roof', { signal: controller.signal })).rejects.toBeNull()

    const listeners = new Set<() => void>()
    const reason = new Error('canceled during setup')
    for (const cancelDuringSubscription of [true, false]) {
      let reads = 0
      const signal = {
        get aborted() {
          if (++reads === 2 && !cancelDuringSubscription) {
            listeners.forEach(listener => listener())
          }
          return false
        },
        reason,
        addEventListener(_type: 'abort', listener: () => void) {
          if (cancelDuringSubscription) {
            listener()
          }
          listeners.add(listener)
        },
        removeEventListener(_type: 'abort', listener: () => void) {
          listeners.delete(listener)
        },
      }
      await expect(game.loadSubpackage('roof', { signal })).rejects.toBe(reason)
      expect(listeners.size).toBe(0)
    }
    expect(game.requests).toHaveLength(0)
  })

  it('can retry a native failure after its only waiter canceled, and detaches the new waiter on game stop', async () => {
    const game = fixture()
    const early = createGameAbortController()
    const canceled = expect(game.loadSubpackage('roof', { signal: early.signal })).rejects.toThrow('loading canceled')
    early.abort()
    await canceled
    game.requests[0].fail(new Error('native download failed after cancellation'))

    const controller = new AbortController()
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    const retry = expect(game.loadSubpackage('roof', { signal: controller.signal })).rejects.toThrow('Game stopped before loading subpackage: roof')
    expect(game.requests).toHaveLength(2)
    game.dispose()
    await retry
    game.requests[1].success()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('keeps a successful package ready even when its only caller abandoned the wait', async () => {
    const game = fixture()
    const obsolete = createGameAbortController()
    const first = expect(game.loadSubpackage('roof', { signal: obsolete.signal })).rejects.toThrow('loading canceled')
    obsolete.abort()
    await first
    game.requests[0].success()

    const other = createGameAbortController()
    const onProgress = vi.fn()
    await game.loadSubpackage('roof', { signal: other.signal, onProgress })
    await game.loadSubpackage('roof')
    expect(game.requests).toHaveLength(1)
    expect(onProgress).not.toHaveBeenCalled()
    game.dispose()
  })

  it('isolates an observer that throws during synchronous progress registration', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let complete: (() => void) | undefined
      let requests = 0
      const error = new Error('invalid loading UI')
      const game = createGameSubpackages({
        loadSubpackage({ success }) {
          requests++
          complete = success
          return { onProgressUpdate: listener => listener(finished) }
        },
      })
      const pending = game.loadSubpackage('roof', {
        onProgress() {
          throw error
        },
      })
      const again = game.loadSubpackage('roof')
      expect(requests).toBe(1)
      complete?.()
      await Promise.all([pending, again])
      expect(log).toHaveBeenCalledWith(expect.any(String), error)
    }
    finally {
      log.mockRestore()
    }
  })

  it('records an async progress rejection without interrupting another subscriber or package completion', async () => {
    const game = fixture()
    const error = new Error('async subpackage UI failed')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onProgress = vi.fn()
    try {
      const pending = game.loadSubpackage('roof', {
        async onProgress() {
          await Promise.resolve()
          throw error
        },
      })
      const shared = game.loadSubpackage('roof', { onProgress })
      game.requests[0].progress?.(finished)
      expect(onProgress).toHaveBeenCalledExactlyOnceWith(finished)
      game.requests[0].success()
      await Promise.all([pending, shared])
      await Promise.resolve()
      expect(log).toHaveBeenCalledExactlyOnceWith('Mini-game subpackage progress listener failed', error)
    }
    finally {
      log.mockRestore()
      game.dispose()
    }
  })

  it('only sends later events to callers subscribing during progress dispatch', async () => {
    const game = fixture()
    const received: number[] = []
    const onProgress = (event: MiniGameSubpackageProgress) => received.push(event.progress)
    const pending = game.loadSubpackage('roof', {
      onProgress: () => void game.loadSubpackage('roof', { onProgress }),
    })
    game.requests[0].progress?.({ ...finished, progress: 60 })
    game.requests[0].progress?.(finished)
    game.requests[0].success()
    await pending
    expect(received).toEqual([100])
  })

  it('leaves a synchronous host error retryable, and needs no progress task from a custom host', async () => {
    const error = new Error('no connection')
    let offline = true
    const game = createGameSubpackages({
      loadSubpackage({ success }) {
        if (offline) {
          throw error
        }
        success()
      },
    })
    await expect(game.loadSubpackage('entry.js')).rejects.toBe(error)
    offline = false
    await game.loadSubpackage('entry.js')
  })

  it('does not start or subscribe to native work when looking up that method stops the game', async () => {
    const dispatch = vi.fn()
    const atLookup = createGameSubpackages({
      get loadSubpackage() {
        atLookup.dispose()
        return dispatch
      },
    })
    await expect(atLookup.loadSubpackage('roof')).rejects.toThrow('Game stopped before loading subpackage: roof')
    expect(dispatch).not.toHaveBeenCalled()

    const subscribe = vi.fn()
    const atProgress = createGameSubpackages({
      loadSubpackage: () => ({
        get onProgressUpdate() {
          atProgress.dispose()
          return subscribe
        },
      }),
    })
    await expect(atProgress.loadSubpackage('roof')).rejects.toThrow('Game stopped before loading subpackage: roof')
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('accepts the official completion callback without confusing it with native success', async () => {
    const unavailable = { errMsg: 'subpackage unavailable' }
    const game = createGameSubpackages({
      loadSubpackage({ name, success, complete }) {
        if (name === 'roof') {
          success()
          complete({ errMsg: 'loadSubpackage:ok' })
        }
        else {
          complete(unavailable)
        }
      },
    })
    await game.loadSubpackage('roof')
    await expect(game.loadSubpackage('extras')).rejects.toBe(unavailable)
    game.dispose()
  })

  it('invokes native methods with their receivers even when their call property is shadowed', async () => {
    let ready!: () => void
    const task = {
      onProgressUpdate(listener: (event: MiniGameSubpackageProgress) => void) {
        expect(this).toBe(task)
        listener(finished)
        ready()
      },
    }
    const host: MiniGameSubpackageHost = {
      loadSubpackage({ success }) {
        expect(this).toBe(host)
        ready = success
        return task
      },
    }
    for (const handle of [host.loadSubpackage!, task.onProgressUpdate]) {
      Object.defineProperty(handle, 'call', { value: undefined })
    }
    const game = createGameSubpackages(host)
    const onProgress = vi.fn()
    await game.loadSubpackage('roof', { onProgress })
    expect(onProgress).toHaveBeenCalledWith(finished)
    game.dispose()
  })
})
