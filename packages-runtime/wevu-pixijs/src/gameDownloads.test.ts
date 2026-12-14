import type { MiniGameDownloadHost, MiniGameDownloadProgress } from './gameDownloads'
import { describe, expect, it, vi } from 'vitest'
import { createGameDownloads, MiniGameDownloadHttpError } from './gameDownloads'

type NativeDownload = NonNullable<MiniGameDownloadHost['downloadFile']>
type Progress = (progress: MiniGameDownloadProgress) => void
const url = 'https://assets.example/torch.png'
const progress = { progress: 50, totalBytesWritten: 10, totalBytesExpectedToWrite: 20 }

function fixture() {
  const requests: ReturnType<typeof captureRequest>[] = []
  function captureRequest(options: Parameters<NativeDownload>[0]) {
    const listeners = new Set<Progress>()
    return {
      options,
      listeners,
      task: {
        abort: vi.fn(() => options.fail(new Error('abort callback'))),
        onProgressUpdate: (listener: Progress) => listeners.add(listener),
        offProgressUpdate: (listener: Progress) => listeners.delete(listener),
      },
    }
  }
  const host: MiniGameDownloadHost = {
    downloadFile(options) {
      expect(this).toBe(host)
      const request = captureRequest(options)
      requests.push(request)
      return request.task
    },
  }
  return { requests, ...createGameDownloads(host) }
}

describe('mini-game asset downloads', () => {
  it('keeps independent same-URL requests, uses the native paths and detaches only owned progress', async () => {
    const { requests, downloadAsset, dispose } = fixture()
    const firstProgress = vi.fn()
    const secondProgress = vi.fn()
    const first = downloadAsset(url, { header: { Authorization: 'Session A' }, onProgress: firstProgress })
    const second = downloadAsset(url, { filePath: 'wxfile://usr/torch.png', header: { Authorization: 'Session B' }, timeout: 500, onProgress: secondProgress })
    const [a, b] = requests
    const external = vi.fn()
    a.listeners.add(external)
    for (const listener of a.listeners) {
      listener(progress)
    }
    a.options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/torch.png' })
    b.options.success({ statusCode: 206, filePath: 'wxfile://usr/torch.png' })
    expect(a.options.header).toEqual({ Authorization: 'Session A' })
    expect(b.options).toMatchObject({ url, timeout: 500, filePath: 'wxfile://usr/torch.png', header: { Authorization: 'Session B' } })
    await expect(first).resolves.toBe('wxfile://tmp/torch.png')
    await expect(second).resolves.toBe('wxfile://usr/torch.png')
    expect(firstProgress).toHaveBeenCalledExactlyOnceWith(progress)
    expect(secondProgress).not.toHaveBeenCalled()
    expect([...a.listeners]).toEqual([external])
    expect(b.listeners.size).toBe(0)
    dispose()
    expect(a.task.abort).not.toHaveBeenCalled()
    expect(b.task.abort).not.toHaveBeenCalled()
  })

  it('rejects a native success for an HTTP error, missing paths and native failure without poisoning retries', async () => {
    const { downloadAsset, requests } = fixture()
    const invalidStatus = downloadAsset(url)
    requests[0].options.success({ statusCode: 404, tempFilePath: 'wxfile://tmp/error-body' })
    await expect(invalidStatus).rejects.toBeInstanceOf(MiniGameDownloadHttpError)
    await expect(invalidStatus).rejects.toMatchObject({ statusCode: 404 })
    const noPath = downloadAsset(url)
    requests[1].options.success({ statusCode: 204 })
    await expect(noPath).rejects.toThrow('no local path')
    const nativeError = { errMsg: 'downloadFile:fail connection interrupted' }
    const failed = downloadAsset(url)
    requests[2].options.fail(nativeError)
    await expect(failed).rejects.toBe(nativeError)
    const retry = downloadAsset(url)
    requests[3].options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/loaded' })
    await expect(retry).resolves.toBe('wxfile://tmp/loaded')
  })

  it('honors AbortSignal without starting a pre-aborted request or affecting its concurrent sibling', async () => {
    const { downloadAsset, requests } = fixture()
    const controller = new AbortController()
    const failure = new Error('player closed the panel')
    const rejected = downloadAsset(url, { signal: controller.signal })
    const instead = downloadAsset(url)
    controller.abort(failure)
    await expect(rejected).rejects.toBe(failure)
    await expect(downloadAsset(url, { signal: controller.signal })).rejects.toBe(failure)
    expect(requests).toHaveLength(2)
    requests[0].options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/stale' })
    expect(requests[0].task.abort).toHaveBeenCalledTimes(1)
    expect(requests[1].task.abort).not.toHaveBeenCalled()
    requests[1].options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/remaining' })
    await expect(instead).resolves.toBe('wxfile://tmp/remaining')
  })

  it('stop settles all requests even if aborting one synchronously succeeds another', async () => {
    const { downloadAsset, dispose, requests } = fixture()
    const first = downloadAsset(url)
    const moved = vi.fn()
    const second = downloadAsset(url, { onProgress: moved })
    const [a, b] = requests
    const stale = [...b.listeners][0]
    a.task.abort.mockImplementationOnce(() => {
      stale(progress)
      b.options.success({ statusCode: 200, tempFilePath: 'wxfile://tmp/raced' })
    })
    dispose()
    await expect(first).rejects.toThrow('Game stopped')
    await expect(second).rejects.toThrow('Game stopped')
    await expect(downloadAsset(url)).rejects.toThrow('after the game stops')
    expect(a.task.abort).toHaveBeenCalledTimes(1)
    expect(b.task.abort).toHaveBeenCalledTimes(1)
    expect(moved).not.toHaveBeenCalled()
    expect(b.listeners.size).toBe(0)
  })

  it.each([false, true])('aborts late handles only for cancellation, not completion (%s)', async (cancel) => {
    const abort = vi.fn()
    const register = vi.fn()
    const game = createGameDownloads({
      downloadFile({ success }) {
        if (cancel) {
          game.dispose()
        }
        success({ statusCode: 200, tempFilePath: 'wxfile://tmp/sync' })
        return { abort, onProgressUpdate: register, offProgressUpdate() {} }
      },
    })
    const asset = game.downloadAsset(url, { onProgress() {} })
    if (cancel) {
      await expect(asset).rejects.toThrow('Game stopped')
    }
    else {
      await expect(asset).resolves.toBe('wxfile://tmp/sync')
    }
    expect(register).not.toHaveBeenCalled()
    expect(abort).toHaveBeenCalledTimes(Number(cancel))
  })

  it('detaches a progress listener when registration synchronously cancels its request', async () => {
    const controller = new AbortController()
    const abort = vi.fn()
    const live = new Set<Progress>()
    const game = createGameDownloads({
      downloadFile() {
        return {
          abort,
          onProgressUpdate(listener) {
            listener(progress)
            live.add(listener)
          },
          offProgressUpdate: listener => live.delete(listener),
        }
      },
    })
    const request = game.downloadAsset(url, {
      signal: controller.signal,
      onProgress() {
        controller.abort()
      },
    })
    await expect(request).rejects.toBe(controller.signal.reason)
    expect(abort).toHaveBeenCalledTimes(1)
    expect(live.size).toBe(0)
  })

  it('stops progress delivery on success even when the task cannot detach listeners', async () => {
    const onProgress = vi.fn()
    let notify!: Progress
    let succeed!: Parameters<NativeDownload>[0]['success']
    const game = createGameDownloads({
      downloadFile({ success }) {
        succeed = success
        return {
          onProgressUpdate(listener) {
            notify = listener
          },
        }
      },
    })
    const result = game.downloadAsset(url, { onProgress })
    notify(progress)
    succeed({ statusCode: 200, tempFilePath: 'fixture/success.png' })
    notify({ ...progress, progress: 100 })
    await expect(result).resolves.toBe('fixture/success.png')
    expect(onProgress).toHaveBeenCalledExactlyOnceWith(progress)
  })

  it('records an async progress rejection without failing a successful download', async () => {
    const game = fixture()
    const error = new Error('async download UI failed')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const result = game.downloadAsset(url, {
        async onProgress() {
          await Promise.resolve()
          throw error
        },
      })
      const [request] = game.requests
      request.listeners.forEach(listener => listener(progress))
      request.options.success({ statusCode: 200, tempFilePath: 'fixture/success.png' })
      await expect(result).resolves.toBe('fixture/success.png')
      await Promise.resolve()
      expect(log).toHaveBeenCalledExactlyOnceWith('Mini-game download progress listener failed', error)
    }
    finally {
      log.mockRestore()
      game.dispose()
    }
  })

  it('rejects all requests at stop even if one native abort accessor throws', async () => {
    const accessorError = new Error('task unavailable')
    const abort = vi.fn()
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    let calls = 0
    try {
      const game = createGameDownloads({
        downloadFile() {
          if (calls++ === 0) {
            return {
              get abort(): () => void {
                throw accessorError
              },
            }
          }
          return { abort }
        },
      })
      const rejected = Promise.allSettled([game.downloadAsset(url), game.downloadAsset(url)])
      game.dispose()
      const results = await rejected
      expect(results.map(result => result.status === 'rejected' && result.reason.message)).toEqual([
        'Game stopped before finishing the asset download',
        'Game stopped before finishing the asset download',
      ])
      expect(abort).toHaveBeenCalledTimes(1)
      expect(report).toHaveBeenCalledWith(expect.any(String), accessorError)
    }
    finally {
      report.mockRestore()
    }
  })

  it.each(['onProgressUpdate', 'offProgressUpdate'] as const)('still receives the downloaded path if the native %s accessor throws', async (property) => {
    const accessorError = new Error('progress not available')
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let succeed!: Parameters<NativeDownload>[0]['success']
      const task = { onProgressUpdate() {}, offProgressUpdate() {} }
      Object.defineProperty(task, property, {
        get() {
          throw accessorError
        },
      })
      const game = createGameDownloads({
        downloadFile({ success }) {
          succeed = success
          return task
        },
      })
      const request = game.downloadAsset(url, { onProgress() {} })
      succeed({ statusCode: 200, tempFilePath: 'wxfile://tmp/torch.png' })
      await expect(request).resolves.toBe('wxfile://tmp/torch.png')
      expect(report).toHaveBeenCalledWith(expect.any(String), accessorError)
    }
    finally {
      report.mockRestore()
    }
  })

  it('rejects a native download accessor error asynchronously and preserves a null signal reason', async () => {
    const failure = new Error('download API unavailable')
    const game = createGameDownloads({
      get downloadFile(): NativeDownload {
        throw failure
      },
    })
    await expect(game.downloadAsset(url)).rejects.toBe(failure)
    const controller = new AbortController()
    controller.abort(null)
    await expect(game.downloadAsset(url, { signal: controller.signal })).rejects.toBeNull()
  })
})
