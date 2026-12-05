import type { MiniGameImage } from './gameImages'
import { describe, expect, it, vi } from 'vitest'
import { createGameImages } from './gameImages'

function fixture() {
  const pending: MiniGameImage[] = []
  const create = vi.fn(() => {
    const image: MiniGameImage = { width: 32, height: 32, src: '' }
    pending.push(image)
    return image
  })
  return { create, pending, ...createGameImages(create) }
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
    const failed = expect(first).rejects.toThrow(sprite)
    const old = loader.pending[0]!
    const late = old.onload
    old.onerror?.(new Error('cannot decode image'))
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
})
