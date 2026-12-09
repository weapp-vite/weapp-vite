import type { MiniGameSubpackageHost, MiniGameSubpackageProgress } from './gameSubpackages'
import { describe, expect, it, vi } from 'vitest'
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
