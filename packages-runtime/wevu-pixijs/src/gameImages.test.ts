import type { ImageCacheOptions, MiniGameImage } from './gameImages'
import { describe, expect, it, vi } from 'vitest'
import { createGameAbortController } from './gameAbort'
import { createGameImages } from './gameImages'

function fixture(maxCachedImages?: number, maxCachedImageBytes?: number) {
  const pending: MiniGameImage[] = []
  const create = vi.fn(() => {
    const image: MiniGameImage = { width: 32, height: 32, src: '' }
    pending.push(image)
    return image
  })
  return { create, pending, ...createGameImages(create, undefined, { maxCachedImages, maxCachedImageBytes }) }
}

const sprite = 'assets/torch.png'

describe('game images', () => {
  it('deduplicates pending and loaded paths and returns the original native image', async () => {
    const loader = fixture()
    const first = loader.assets.loadImage(sprite)
    const same = loader.assets.loadImage(sprite)
    const different = loader.assets.loadImage('assets/gate.png')
    expect(loader.create).toHaveBeenCalledTimes(2)
    expect(same).toBe(first)
    expect(loader.pending.map(image => image.src)).toEqual([sprite, 'assets/gate.png'])
    for (const image of loader.pending) {
      image.onload?.()
    }
    await expect(first).resolves.toBe(loader.pending[0])
    await expect(different).resolves.toBe(loader.pending[1])
    expect(loader.assets.loadImage(sprite)).toBe(first)
    expect(loader.pending[0]?.onload).toBeNull()
    expect(loader.pending[0]?.onerror).toBeNull()
  })

  it.each<ImageCacheOptions>([{ maxCachedImages: 0 }, { maxCachedImageBytes: 0 }])('disables decoded caching with %o without duplicating a pending decode', async (options) => {
    const loader = fixture(options.maxCachedImages, options.maxCachedImageBytes)
    const first = loader.assets.loadImage(sprite)
    expect(loader.assets.loadImage(sprite)).toBe(first)
    loader.pending[0].onload?.()
    const original = await first
    expect(loader.assets.clearImageCache()).toBe(0)
    const next = loader.assets.loadImage(sprite)
    loader.pending[1].onload?.()
    await expect(next).resolves.not.toBe(original)
    expect(original).toMatchObject({ width: 32, height: 32, src: sprite })
  })

  it.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects an invalid image cache limit %s', (maxCachedImages) => {
    expect(() => fixture(maxCachedImages)).toThrow('non-negative safe integer')
  })

  it.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects an invalid decoded byte budget %s', (limit) => {
    expect(() => fixture(undefined, limit)).toThrow('maxCachedImageBytes must be a non-negative safe integer')
  })

  it('measures source pixels, evicts multiple LRU entries and leaves an oversized decode outside the cache', async () => {
    const remotePath = { url: 'https://cdn.example/gate.png' }
    const local = vi.fn((path: string) => {
      const naturalWidth = path === 'large.png' ? 16 : path === sprite ? 4 : 8
      return Promise.resolve({ width: 1, height: 1, naturalWidth, naturalHeight: path === sprite ? 4 : 8 })
    })
    const remote = vi.fn(() => ({ width: 4, height: 8 }))
    const { assets, dispose } = createGameImages(vi.fn(), local, { loadRemoteImage: remote, maxCachedImageBytes: 448 })
    try {
      const torch = await assets.loadImage(sprite)
      await assets.loadImage(remotePath)
      await assets.loadImage('first-wall.png')
      expect(await assets.loadImage(sprite)).toBe(torch)
      const second = await assets.loadImage('second-wall.png')
      expect(assets.clearImageCache(remotePath)).toBe(0)
      expect(assets.clearImageCache('first-wall.png')).toBe(0)
      const oversized = assets.loadImage('large.png')
      expect(assets.loadImage('large.png')).toBe(oversized)
      await oversized
      expect(assets.clearImageCache('large.png')).toBe(0)
      expect(await assets.loadImage('second-wall.png')).toBe(second)
      expect(await assets.loadImage(sprite)).toBe(torch)
      expect(local).toHaveBeenCalledTimes(4)
    }
    finally {
      dispose()
    }
  })

  it('accounts for explicit clears, applies both limits and clears pending decode retention on a warning', async () => {
    const loader = fixture(2, 3 * 4096)
    const first = loader.assets.loadImage(sprite)
    loader.pending[0]!.onload?.()
    const second = loader.assets.loadImage('gate.png')
    loader.pending[1]!.onload?.()
    expect(loader.assets.clearImageCache(sprite)).toBe(1)
    const third = loader.assets.loadImage('wall.png')
    loader.pending[2]!.width = 64
    loader.pending[2]!.onload?.()
    expect(loader.assets.loadImage('gate.png')).toBe(second)
    const fourth = loader.assets.loadImage('floor.png')
    loader.pending[3]!.onload?.()
    expect(loader.assets.clearImageCache('wall.png')).toBe(0)
    expect(loader.assets.loadImage('gate.png')).toBe(second)
    const fifth = loader.assets.loadImage('sky.png')
    loader.releaseImageCacheOnWarning()
    loader.pending[4]!.onload?.()
    await Promise.all([first, second, third, fourth, fifth])
    expect(loader.assets.clearImageCache()).toBe(0)
    const after = loader.assets.loadImage('sky.png')
    loader.pending[5]!.onload?.()
    await expect(after).resolves.toBe(loader.pending[5])
    expect(loader.assets.clearImageCache()).toBe(1)
    loader.dispose()
  })

  it('delivers images with unknown dimensions without evicting valid cached images', async () => {
    const loader = fixture(undefined, 4096)
    const cached = loader.assets.loadImage(sprite)
    loader.pending[0]!.onload?.()
    const unknown = loader.assets.loadImage('unknown.png')
    const unknownImage = loader.pending[1]!
    unknownImage.width = 0
    unknownImage.onload?.()
    await expect(unknown).resolves.toBe(unknownImage)
    expect(loader.assets.loadImage(sprite)).toBe(cached)
    expect(loader.assets.clearImageCache('unknown.png')).toBe(0)
    loader.dispose()
  })

  it('does not recache a decode if reading its dimensions triggers a native memory warning', async () => {
    const loader = fixture(undefined, 8192)
    const first = loader.assets.loadImage(sprite)
    const original = loader.pending[0]!
    const warn = vi.fn(loader.releaseImageCacheOnWarning)
    Object.defineProperty(original, 'width', {
      get() {
        warn()
        return 32
      },
    })
    original.onload?.()
    expect(await first === original).toBe(true)
    expect(warn).toHaveBeenCalledOnce()
    expect(loader.assets.clearImageCache()).toBe(0)
    const next = loader.assets.loadImage(sprite)
    loader.pending[1]!.onload?.()
    expect(await next !== original).toBe(true)
    expect(loader.assets.clearImageCache()).toBe(1)
    loader.dispose()
  })

  it('keeps the successful native decode when measuring it reenters the image error handler', async () => {
    const loader = fixture(undefined, 4096)
    const first = loader.assets.loadImage([sprite, 'fallback.png'])
    const original = loader.pending[0]!
    Object.defineProperty(original, 'width', {
      get() {
        original.onerror?.(new Error('stale native notification'))
        return 32
      },
    })
    original.onload?.()
    expect(await first === original).toBe(true)
    expect(loader.create).toHaveBeenCalledOnce()
    expect(loader.assets.clearImageCache()).toBe(1)
    loader.dispose()
  })

  it('still cancels a pending decode when measuring it stops the loader', async () => {
    const loader = fixture(undefined, 4096)
    const pending = loader.assets.loadImage(sprite)
    const rejected = expect(pending).rejects.toThrow('Game stopped before loading image')
    const original = loader.pending[0]!
    Object.defineProperty(original, 'width', {
      get() {
        loader.dispose()
        return 32
      },
    })
    original.onload?.()
    await rejected
    expect(loader.assets.clearImageCache()).toBe(0)
    expect(original.onload).toBeNull()
    expect(original.onerror).toBeNull()
  })

  it('evicts the least recently reused decoded image across local and remote paths', async () => {
    const source = { url: 'https://cdn.example/gate.png' }
    const local = vi.fn(() => ({ width: 8, height: 4 }))
    const remote = vi.fn(() => ({ width: 6, height: 3 }))
    const { assets, dispose } = createGameImages(() => {
      throw new Error('expected the supplied decoder')
    }, local, { loadRemoteImage: remote, maxCachedImages: 2 })
    try {
      const original = await assets.loadImage(sprite)
      const firstRemote = await assets.loadImage(source)
      expect(await assets.loadImage(sprite)).toBe(original)
      await assets.loadImage('wall.png')
      expect(assets.clearImageCache(source)).toBe(0)
      expect(assets.clearImageCache(sprite)).toBe(1)
      expect(await assets.loadImage(source)).not.toBe(firstRemote)
      expect(remote).toHaveBeenCalledTimes(2)
      await assets.loadImage('floor.png')
      expect(assets.clearImageCache(source)).toBe(1)
      expect(assets.clearImageCache()).toBe(1)
      const reloaded = await assets.loadImage('floor.png')
      await assets.loadImage(source)
      expect(await assets.loadImage('floor.png')).toBe(reloaded)
      expect(original.width).toBe(8)
    }
    finally {
      dispose()
    }
  })

  it('leaves other pending images in place even when the decoded cache is full', async () => {
    const loader = fixture(1)
    const first = loader.assets.loadImage(sprite)
    const wait = loader.assets.loadImage('gate.png')
    const latest = loader.assets.loadImage('roof.png')
    loader.pending[0].onload?.()
    loader.pending[2].onload?.()
    await Promise.all([first, latest])
    expect(loader.assets.loadImage('gate.png')).toBe(wait)
    expect(loader.assets.clearImageCache()).toBe(1)
    loader.pending[1].onload?.()
    await expect(wait).resolves.toBe(loader.pending[1])
  })

  it('tries alternatives in order, skips a duplicate, and shares the successful path cache', async () => {
    const loader = fixture()
    const preferred = 'assets/torch.webp'
    const alternatives = [preferred, preferred, sprite, 'assets/unused.png']
    const loaded = loader.assets.loadImage(alternatives)
    expect(loader.pending.map(image => image.src)).toEqual([preferred])
    alternatives[2] = 'assets/changed.png'
    loader.pending[0].onerror?.(new Error('unsupported image'))
    await Promise.resolve()
    expect(loader.pending.map(image => image.src)).toEqual([preferred, sprite])
    const direct = loader.assets.loadImage(sprite)
    loader.pending[1].onload?.()
    const image = await loaded
    await expect(direct).resolves.toBe(image)
    expect(image).toBe(loader.pending[1])
    expect(loader.assets.clearImageCache(preferred)).toBe(0)
    expect(loader.assets.clearImageCache([preferred, sprite, 'assets/unused.png'])).toBe(1)
    expect(loader.pending.map(image => image.src)).toEqual([preferred, sprite])
  })

  it('snapshots and deduplicates mixed candidates without trying paths after the first success', async () => {
    const oldUrl = 'https://cdn.example/torch.webp'
    const pngUrl = 'https://cdn.example/torch.png'
    const candidate = { url: pngUrl }
    const missing = new Error('unsupported image')
    const expected = { width: 8, height: 6 }
    const local = vi.fn(() => expected)
    let failPreferred!: (error: Error) => void
    const decode = vi.fn((url: string) => {
      if (url === oldUrl) {
        return new Promise<never>((_, reject) => {
          failPreferred = reject
        })
      }
      return expected
    })
    const { assets } = createGameImages(() => {
      throw new Error('unexpected native decoder')
    }, local, { loadRemoteImage: decode })
    const pending = assets.loadImage([{ url: oldUrl }, { url: oldUrl }, candidate, sprite])
    expect(decode.mock.calls).toEqual([[oldUrl]])
    candidate.url = 'https://cdn.example/replaced.png'
    failPreferred(missing)
    await expect(pending).resolves.toBe(expected)
    expect(decode.mock.calls).toEqual([[oldUrl], [pngUrl]])
    expect(local).not.toHaveBeenCalled()
  })

  it('shares remote cache by URL without conflating source modes, and clears them independently', async () => {
    const url = 'https://cdn.example/torch.png'
    const remote = { width: 16, height: 12 }
    const local = { width: 8, height: 6 }
    const { assets } = createGameImages(() => {
      throw new Error('unexpected native decoder')
    }, () => local, { loadRemoteImage: () => remote })
    const pending = assets.loadImage({ url })
    expect(assets.loadImage({ url })).toBe(pending)
    expect(assets.clearImageCache({ url })).toBe(0)
    await expect(pending).resolves.toBe(remote)
    const original = assets.loadImage(url)
    await expect(original).resolves.toBe(local)
    expect(assets.clearImageCache({ url })).toBe(1)
    expect(assets.loadImage(url)).toBe(original)
    const newRequest = assets.loadImage({ url })
    expect(newRequest).not.toBe(pending)
    await expect(newRequest).resolves.toBe(remote)
    expect(assets.clearImageCache()).toBe(2)
  })

  it('clears only the loaded entries named by a mixed candidate list', async () => {
    const url = 'https://cdn.example/torch.png'
    const gate = 'assets/gate.png'
    const backdrop = 'assets/backdrop.png'
    let finishGate!: (image: Readonly<{ width: number, height: number }>) => void
    const gateDecode = new Promise<{ width: number, height: number }>((resolve) => {
      finishGate = resolve
    })
    const decode = (path: string) => path === gate ? gateDecode : { width: 8, height: 6 }
    const { assets, dispose } = createGameImages(() => {
      throw new Error('unexpected native decoder')
    }, decode, { loadRemoteImage: () => ({ width: 16, height: 12 }) })
    const sources = [url, { url }, { url }, gate] as const
    const local = assets.loadImage(url)
    const remote = assets.loadImage({ url })
    const pending = assets.loadImage(gate)
    const unrelated = assets.loadImage(backdrop)
    await Promise.all([local, remote, unrelated])

    expect(assets.clearImageCache([])).toBe(0)
    expect(assets.clearImageCache(sources)).toBe(2)
    expect(assets.clearImageCache(sources)).toBe(0)
    expect(assets.loadImage(gate)).toBe(pending)
    expect(assets.loadImage(backdrop)).toBe(unrelated)
    await expect(assets.loadImage(url)).resolves.not.toBe(await local)
    await expect(assets.loadImage({ url })).resolves.not.toBe(await remote)
    finishGate({ width: 2, height: 3 })
    await expect(pending).resolves.toEqual({ width: 2, height: 3 })
    dispose()
  })

  it('reports every failed candidate and its decoder error in order without caching misses', async () => {
    const noCodec = new Error('unsupported codec')
    const missing = new Error('file not found')
    const decode = vi.fn<(path: string) => Promise<{ width: number, height: number }>>()
      .mockRejectedValueOnce(noCodec)
      .mockRejectedValueOnce(missing)
      .mockResolvedValueOnce({ width: 4, height: 8 })
    const { assets } = createGameImages(() => {
      throw new Error('must use the configured decoder')
    }, decode)
    await expect(assets.loadImage(['a.webp', 'a.png'])).rejects.toMatchObject({
      message: expect.stringContaining('a.webp, a.png'),
      cause: [noCodec, missing],
    })
    await expect(assets.loadImage(['a.webp', 'a.png'])).resolves.toEqual({ width: 4, height: 8 })
    expect(decode.mock.calls).toEqual([['a.webp'], ['a.png'], ['a.webp']])
  })

  it('rejects empty candidate lists and fails before requesting anything if one path is empty', async () => {
    const loader = fixture()
    await expect(loader.assets.loadImage([])).rejects.toThrow('candidates must not be empty')
    await expect(loader.assets.loadImage([sprite, ''])).rejects.toThrow('non-empty strings')
    await expect(loader.assets.loadImage([sprite, { url: 'http://cdn.example/torch.png' }])).rejects.toThrow('absolute HTTPS URL')
    expect(loader.pending).toEqual([])
  })

  it('does not start a fallback after the game has stopped', async () => {
    const loader = fixture()
    const preferred = 'assets/torch.webp'
    const loading = loader.assets.loadImage([preferred, sprite])
    loader.dispose()
    await expect(loading).rejects.toThrow(`Game stopped before loading image: ${preferred}`)
    await expect(loader.assets.loadImage([preferred, sprite])).rejects.toThrow('Cannot load image after the game stops')
    expect(loader.pending.map(image => image.src)).toEqual([preferred])
  })

  it('cancels only one candidate list, keeps the shared native load and does not start a fallback', async () => {
    const loader = fixture()
    const preferred = 'assets/torch.webp'
    const controller = createGameAbortController()
    const failure = new Error('unsupported format')
    const abandoned = expect(loader.assets.loadImage([preferred, sprite], { signal: controller.signal })).rejects.toBeNull()
    const shared = expect(loader.assets.loadImage(preferred, { signal: createGameAbortController().signal })).rejects.toHaveProperty('cause', failure)
    loader.pending[0].onerror?.(failure)
    controller.abort(null)
    await abandoned
    await shared
    expect(loader.pending.map(image => image.src)).toEqual([preferred])
  })

  it('can retry after an orphaned shared decode fails following cancellation', async () => {
    const loader = fixture()
    const controller = createGameAbortController()
    const obsolete = expect(loader.assets.loadImage([sprite, 'assets/fallback.png'], { signal: controller.signal })).rejects.toThrow('image loading canceled')
    controller.abort()
    await obsolete
    loader.pending[0].onerror?.(new Error('late native failure'))

    const retry = loader.assets.loadImage(sprite)
    loader.pending[1].onload?.()
    await expect(retry).resolves.toBe(loader.pending[1])
    expect(loader.pending.map(image => image.src)).toEqual([sprite, sprite])
  })

  it('does not allocate an image when canceled before loading or while resolving the remote URL', async () => {
    const create = vi.fn<() => MiniGameImage>()
    const decode = vi.fn()
    const { assets } = createGameImages(create, undefined, { loadRemoteImage: decode })
    const controller = createGameAbortController()
    const reason = new Error('player left the scene')
    const source = {
      get url() {
        controller.abort(reason)
        return 'https://cdn.example/torch.png'
      },
    }
    await expect(assets.loadImage(source, { signal: controller.signal })).rejects.toBe(reason)
    await expect(assets.loadImage([sprite], { signal: controller.signal })).rejects.toBe(reason)
    expect(decode).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('drops only decoded cache entries and leaves previously handed-out images intact', async () => {
    const loader = fixture()
    const gate = 'assets/gate.png'
    const first = loader.assets.loadImage(sprite)
    const pending = loader.assets.loadImage(gate)
    loader.pending[0].onload?.()
    const original = await first
    expect(loader.assets.clearImageCache(gate)).toBe(0)
    expect(loader.assets.clearImageCache(sprite)).toBe(1)
    expect(loader.assets.clearImageCache(sprite)).toBe(0)
    expect(loader.assets.loadImage(gate)).toBe(pending)
    const next = loader.assets.loadImage(sprite)
    loader.pending[1].onload?.()
    expect(loader.assets.clearImageCache()).toBe(1)
    expect(loader.assets.loadImage(sprite)).toBe(next)
    loader.pending[2].onload?.()
    await expect(next).resolves.not.toBe(original)
    await expect(pending).resolves.toBe(loader.pending[1])
    expect(original).toMatchObject({ width: 32, height: 32, src: sprite })
    expect(loader.assets.clearImageCache()).toBe(1)
    loader.dispose()
    expect(loader.assets.clearImageCache()).toBe(0)
  })

  it('evicts failures and does not let a late signal from the first request replace a successful retry', async () => {
    const loader = fixture()
    const first = loader.assets.loadImage(sprite)
    const cause = new Error('cannot decode image')
    const failed = expect(first).rejects.toMatchObject({ message: expect.stringContaining(sprite), cause })
    const old = loader.pending[0]!
    const late = old.onload
    old.onerror?.(cause)
    await failed
    expect(old.onerror).toBeNull()
    const retried = loader.assets.loadImage(sprite)
    expect(retried).not.toBe(first)
    late?.()
    const fresh = loader.pending[1]!
    fresh.onload?.()
    await expect(retried).resolves.toBe(fresh)
    expect(loader.assets.loadImage(sprite)).toBe(retried)
  })

  it('shares a synchronous load and rejects synchronous failures without retaining the path', async () => {
    const failure = new Error('bad src')
    const create = vi.fn((): MiniGameImage => ({
      width: 32,
      height: 32,
      get src() { return sprite },
      set src(value) {
        if (value === 'bad') {
          throw failure
        }
        this.onload?.()
      },
    }))
    const { assets } = createGameImages(create)
    const loaded = assets.loadImage(sprite)
    await expect(loaded).resolves.toMatchObject({ width: 32, height: 32 })
    expect(assets.loadImage(sprite)).toBe(loaded)
    const failed = assets.loadImage('bad')
    await expect(failed).rejects.toBe(failure)
    const retry = assets.loadImage('bad')
    expect(retry).not.toBe(failed)
    await expect(retry).rejects.toBe(failure)
    expect(create).toHaveBeenCalledTimes(3)
  })

  it('rejects an empty source without relying on a host image event', async () => {
    const loader = fixture()
    await expect(loader.assets.loadImage('')).rejects.toThrow('must not be empty')
    expect(loader.create).not.toHaveBeenCalled()
  })

  it('rejects pending images on shutdown, detaches callbacks and allows another game to load its own image', async () => {
    const loader = fixture()
    const first = loader.assets.loadImage(sprite)
    const failure = expect(first).rejects.toThrow(sprite)
    const image = loader.pending[0]!
    const late = image.onload
    loader.dispose()
    loader.dispose()
    late?.()
    await failure
    expect(image.onload).toBeNull()
    expect(image.onerror).toBeNull()
    await expect(loader.assets.loadImage(sprite)).rejects.toThrow('game stops')
    expect(loader.create).toHaveBeenCalledOnce()
    const next = fixture()
    const second = next.assets.loadImage(sprite)
    next.pending[0]?.onload?.()
    await expect(second).resolves.toBe(next.pending[0])
  })

  it.each(['load', 'error'] as const)('rejects both images as stopped if the first detach emits the second image event: %s', async (event) => {
    const second: MiniGameImage = { width: 1, height: 1, src: '' }
    const first: MiniGameImage = {
      width: 1,
      height: 1,
      src: '',
      get onload() {
        return null
      },
      set onload(callback: MiniGameImage['onload']) {
        if (callback === null) {
          if (event === 'load') {
            second.onload?.()
          }
          else {
            second.onerror?.(new Error('reentrant decode failure'))
          }
        }
      },
    }
    const { assets, dispose } = createGameImages(path => path === sprite ? first : second)
    const firstRejected = expect(assets.loadImage(sprite)).rejects.toThrow('Game stopped before loading image: assets/torch.png')
    const secondRejected = expect(assets.loadImage('gate.png')).rejects.toThrow('Game stopped before loading image: gate.png')
    dispose()
    await firstRejected
    await secondRejected
    expect(second.onload).toBeNull()
    expect(second.onerror).toBeNull()
  })

  it.each(['success', 'error', 'stop'] as const)('settles %s and attempts both detachments when the host rejects null callbacks', async (result) => {
    let loaded: (() => void) | null = null
    let failed: MiniGameImage['onerror']
    let detachedErrors = 0
    const image: MiniGameImage = {
      width: 1,
      height: 1,
      src: '',
      get onload() {
        return loaded
      },
      set onload(callback: MiniGameImage['onload']) {
        if (callback == null) {
          throw new Error('host refused onload detach')
        }
        loaded = callback
      },
      get onerror() {
        return failed
      },
      set onerror(callback: MiniGameImage['onerror']) {
        if (callback == null) {
          detachedErrors++
        }
        failed = callback
      },
    }
    const other: MiniGameImage = { width: 1, height: 1, src: '' }
    const { assets, dispose } = createGameImages(path => path === sprite ? image : other)
    const target = assets.loadImage(sprite)
    const lateLoad = image.onload
    const lateError = image.onerror
    const otherPending = assets.loadImage('gate.png')
    const otherRejected = expect(otherPending).rejects.toThrow('Game stopped before loading image: gate.png')
    if (result === 'success') {
      lateLoad?.()
      await expect(target).resolves.toBe(image)
    }
    else if (result === 'error') {
      lateError?.(new Error('decode failure'))
      await expect(target).rejects.toThrow('Failed to load game image: assets/torch.png')
    }
    else {
      dispose()
      await expect(target).rejects.toThrow('Game stopped before loading image: assets/torch.png')
    }
    lateLoad?.()
    lateError?.(new Error('late signal'))
    dispose()
    await otherRejected
    expect(detachedErrors).toBe(1)
    expect(other.onload).toBeNull()
  })

  it('rejects partial native registration and retries without a stale listener settling the new request', async () => {
    const error = new Error('registration rejected')
    const broken: MiniGameImage = {
      width: 1,
      height: 1,
      src: '',
      get onerror() {
        return null
      },
      set onerror(callback: MiniGameImage['onerror']) {
        if (callback) {
          throw error
        }
      },
    }
    const next: MiniGameImage = { width: 1, height: 1, src: '' }
    let attempts = 0
    const { assets, dispose } = createGameImages(() => attempts++ === 0 ? broken : next)
    await expect(assets.loadImage(sprite)).rejects.toBe(error)
    expect(broken.onload).toBeNull()
    const retried = assets.loadImage(sprite)
    next.onload?.()
    await expect(retried).resolves.toBe(next)
    dispose()
  })

  it('deduplicates reentrant providers, retries failures and ignores late decoded images after stop', async () => {
    const image = { width: 22, height: 34 }
    const failed = new Error('decoder unavailable')
    let attempts = 0
    let reentrant: Promise<unknown> | undefined
    let finish!: (result: typeof image) => void
    const { assets, dispose } = createGameImages(() => {
      throw new Error('expected the decoded provider')
    }, (src) => {
      reentrant = assets.loadImage(src)
      if (attempts++ === 0) {
        throw failed
      }
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    const first = assets.loadImage(sprite)
    expect(reentrant).toBe(first)
    await expect(first).rejects.toBe(failed)
    const retry = assets.loadImage(sprite)
    expect(reentrant).toBe(retry)
    expect(assets.clearImageCache()).toBe(0)
    dispose()
    finish(image)
    await expect(retry).rejects.toThrow('Game stopped before loading image: assets/torch.png')
    await expect(assets.loadImage(sprite)).rejects.toThrow('after the game stops')
    expect(attempts).toBe(2)
  })
})
