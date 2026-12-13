import type { MiniGameAssetSource } from '../gameAssetSource'
import { describe, expect, it, vi } from 'vitest'
import { createGameAbortController } from '../gameAbort'
import { loadSpriteAtlas } from './index'

const bitmap = { width: 8, height: 6 }
const frames = { flame: { frame: { x: 0, y: 1, w: 3, h: 4 } } }
const animations = { flicker: ['flame'] }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('loadSpriteAtlas', () => {
  it.each([
    ['assets/maps/torch.json', 'torch.png', 'assets/maps/torch.png'],
    ['./sprites/maps/torch.json', '../art/./torch.png', 'sprites/art/torch.png'],
    ['/atlas.json', 'torch.png', '/torch.png'],
    ['wxfile://usr/packs/maps/torch.json', '../images/torch.png', 'wxfile://usr/packs/images/torch.png'],
    ['https://cdn.example.test/packs/torch.json?private=meta#entry', '../images/torch.png?scale=2#art', 'https://cdn.example.test/images/torch.png?scale=2#art'],
    ['https://cdn.example.test/packs/torch.json', '/textures/torch.png', 'https://cdn.example.test/textures/torch.png'],
    ['https://cdn.example.test/packs//atlas.json', './torch.png', 'https://cdn.example.test/packs//torch.png'],
    ['/packs//atlas.json', './torch.png', '/packs//torch.png'],
    ['packs//atlas.json', './torch.png', 'packs//torch.png'],
    ['/packs/atlas.json', './img/..', '/packs/'],
    ['https://cdn.example.test/packs/atlas.json', './img/..', 'https://cdn.example.test/packs/'],
    ['https://cdn.example.test/packs/atlas.json', '../../torch.png', 'https://cdn.example.test/torch.png'],
    ['../art/atlas.json', 'torch.png', '../art/torch.png'],
    ['art/atlas.json', '../../torch.png', '../torch.png'],
    ['assets/maps/torch.json', '//cdn.example.test/torch.png', '//cdn.example.test/torch.png'],
    ['assets/maps/torch.json', 'data:image/png;base64,abc', 'data:image/png;base64,abc'],
  ])('loads %s and resolves image %s as %s', async (source, image, expected) => {
    const loadJson = vi.fn(() => ({ meta: { image }, frames, animations }))
    const loadImage = vi.fn(() => Promise.resolve(bitmap))
    const atlas = await loadSpriteAtlas(source, { loadJson, loadImage })
    expect(loadJson).toHaveBeenCalledExactlyOnceWith(source)
    expect(loadImage).toHaveBeenCalledExactlyOnceWith(expected)
    expect(atlas.image).toBe(bitmap)
    expect(atlas.animation('flicker')[0]).toEqual({ image: bitmap, frame: { x: 0, y: 1, width: 3, height: 4 } })
  })

  it.each([
    ['../images/torch.png?scale=2', 'https://cdn.example.test/images/torch.png?scale=2'],
    ['/textures/torch.png', 'https://cdn.example.test/textures/torch.png'],
    ['//art.example.test/torch.png', 'https://art.example.test/torch.png'],
  ])('loads remote atlas image %s through the explicit HTTPS source', async (image, expected) => {
    const source = { url: 'https://cdn.example.test/level/torch.json?key=manifest#entry' }
    const loadJson = vi.fn(() => ({ meta: { image }, frames }))
    const loadImage = vi.fn(() => bitmap)
    const atlas = await loadSpriteAtlas(source, { loadJson, loadImage })
    expect(loadJson).toHaveBeenCalledExactlyOnceWith(source)
    expect(loadImage).toHaveBeenCalledExactlyOnceWith({ url: expected })
    expect(atlas.image).toBe(bitmap)
    expect(atlas.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4 })
  })

  it('uses the original requested URL even if the caller changes the source while loading metadata', async () => {
    const source = { url: 'https://cdn.example.test/level/torch.json' }
    const metadata = deferred<unknown>()
    const loadJson = vi.fn(() => metadata.promise)
    const loadImage = vi.fn(() => bitmap)
    const pending = loadSpriteAtlas(source, { loadJson, loadImage })
    source.url = 'https://other.example.test/wrong/torch.json'
    metadata.resolve({ meta: { image: 'torch.png' }, frames })
    await pending
    expect(loadJson).toHaveBeenCalledExactlyOnceWith({ url: 'https://cdn.example.test/level/torch.json' })
    expect(loadImage).toHaveBeenCalledExactlyOnceWith({ url: 'https://cdn.example.test/level/torch.png' })
  })

  it('loads a linked pack once per declared sheet and resolves a root animation across their images', async () => {
    const otherImage = { width: 12, height: 10 }
    const loadJson = vi.fn((path: string) => {
      if (path === './assets/root.json') {
        return {
          frames,
          meta: { image: 'root.png', related_multi_packs: ['./root.json', 'sub/second.json', './sub/second.json'] },
          animations: { flicker: ['flash', 'flame', 'flash'] },
        }
      }
      if (path !== 'assets/sub/second.json') {
        throw new Error(`Unexpected JSON: ${path}`)
      }
      return {
        frames: { flash: { frame: { x: 4, y: 0, w: 2, h: 4 }, duration: 150 } },
        meta: { image: '../art/next.png', scale: '2', related_multi_packs: ['../root.json', 'not-in-root.json'] },
        animations: { cross: ['flame', 'flash'] },
      }
    })
    const loadImage = vi.fn((path: string) => path === 'assets/root.png' ? bitmap : otherImage)
    const atlas = await loadSpriteAtlas('./assets/root.json', { loadJson, loadImage })
    const flash = { image: otherImage, frame: { x: 4, y: 0, width: 2, height: 4, resolution: 2 }, duration: 0.15 }
    expect(loadJson.mock.calls).toEqual([['./assets/root.json'], ['assets/sub/second.json']])
    expect(loadImage.mock.calls).toEqual([['assets/root.png'], ['assets/art/next.png']])
    expect(atlas.frameSource('flash')).toEqual(flash)
    expect(atlas.frameSource('flash').image).toBe(otherImage)
    expect(atlas.animation('flicker')).toEqual([flash, atlas.frameSource('flame'), flash])
    expect(atlas.linkedSheets[0]?.animation('cross')).toEqual([atlas.frameSource('flame'), flash])
    expect(atlas.linkedSheets[0]?.frame('flash')).toBe(atlas.frameSource('flash').frame)
    expect(atlas.linkedSheets[0]?.linkedSheets).toEqual([])
    expect(() => atlas.frame('flash')).toThrow('Unknown sprite atlas frame: flash')
  })

  it('keeps each remote address in HTTPS asset mode without inheriting the parent query', async () => {
    const origin = 'https://cdn.example.test'
    const loadJson = vi.fn(({ url }: { url: string }) => url.endsWith('main.json?key=main')
      ? { frames, meta: { image: 'main.png', related_multi_packs: ['sheets/next.json?key=next'] } }
      : { frames: { next: frames.flame }, meta: { image: '../next.png' } })
    const loadImage = vi.fn(() => bitmap)
    const atlas = await loadSpriteAtlas({ url: `${origin}/level/main.json?key=main` }, { loadJson, loadImage })
    expect(loadJson.mock.calls).toEqual([[{ url: `${origin}/level/main.json?key=main` }], [{ url: `${origin}/level/sheets/next.json?key=next` }]])
    expect(loadImage.mock.calls).toEqual([[{ url: `${origin}/level/main.png` }], [{ url: `${origin}/level/next.png` }]])
    expect(atlas.linkedSheets[0]?.frame('next')).toBe(atlas.frameSource('next').frame)
  })

  it.each([
    ['root.json#entry', './root.json'],
    ['root.json?v=1#entry', './root.json'],
    ['?v=1#entry', './'],
  ])('deduplicates HTTPS self and fragment aliases when the entry ends in %s', async (entry, self) => {
    const directory = 'https://assets.example.test/pack/'
    const original = `${directory}${entry}`
    const primaryLink = `${directory}sub/second.json?variant=a#first`
    const secondaryLink = `${directory}sub/second.json?variant=b`
    const loadJson = vi.fn(({ url }: { url: string }) => {
      if (url === original) {
        return {
          frames,
          meta: {
            image: 'main.png',
            related_multi_packs: [self, 'sub/second.json?variant=a#first', 'sub/%2e/second.json?variant=a#other', 'sub/second.json?variant=b'],
          },
        }
      }
      if (url === primaryLink || url === secondaryLink) {
        const name = url === primaryLink ? 'first' : 'second'
        return { frames: { [name]: frames.flame }, meta: { image: `${name}.png` } }
      }
      throw new Error(`Unexpected atlas page: ${url}`)
    })
    const atlas = await loadSpriteAtlas({ url: original }, { loadJson, loadImage: () => bitmap })
    expect(loadJson.mock.calls).toEqual([[{ url: original }], [{ url: primaryLink }], [{ url: secondaryLink }]])
    expect(atlas.linkedSheets[0]?.frame('first')).toBe(atlas.frameSource('first').frame)
    expect(atlas.linkedSheets[1]?.frame('second')).toBe(atlas.frameSource('second').frame)
  })

  it('resolves a linked image relative to the requested page after HTTPS encoded dot segments', async () => {
    const origin = 'https://assets.example.test'
    const loadJson = vi.fn(({ url }: { url: string }) => url.endsWith('/root.json')
      ? { frames, meta: { image: 'red.png', related_multi_packs: ['sub/%2e/next.json'] } }
      : { frames: { flash: frames.flame }, meta: { image: '../blue.png' } })
    const loadImage = vi.fn(() => bitmap)
    const atlas = await loadSpriteAtlas({ url: `${origin}/pack/root.json` }, { loadJson, loadImage })
    expect(loadJson.mock.calls).toEqual([[{ url: `${origin}/pack/root.json` }], [{ url: `${origin}/pack/sub/%2e/next.json` }]])
    expect(loadImage.mock.calls).toEqual([[{ url: `${origin}/pack/red.png` }], [{ url: `${origin}/pack/blue.png` }]])
    expect(atlas.frameSource('flash').image).toBe(bitmap)
  })

  it.each([
    'https://foreign.example/sheet.json',
    ' //foreign.example/sheet.json',
    '\u0000//foreign.example/sheet.json',
    'https:/\n/foreign.example/sheet.json',
    '/sheet.json',
    '\\sheet.json',
    '?only-query',
  ])(
    'rejects malformed or nonrelative sibling links before starting any sibling request: %s',
    async (link) => {
      const loadJson = vi.fn(() => ({ frames, meta: { image: 'main.png', related_multi_packs: ['safe.json', link] } }))
      await expect(loadSpriteAtlas('main.json', { loadJson, loadImage: () => bitmap })).rejects.toThrow(/relative paths|linked sheet.*path/)
      expect(loadJson).toHaveBeenCalledExactlyOnceWith('main.json')
    },
  )

  it('tries the next independent pack after a linked page fails and does not return a partial pack', async () => {
    const loadJson = vi.fn((path: string) => path === 'remote/main.json'
      ? { frames, meta: { image: 'entry.png', related_multi_packs: ['duplicate.json', 'never.json'] } }
      : { frames, meta: { image: 'entry.png' } })
    const loadImage = vi.fn(() => bitmap)
    const atlas = await loadSpriteAtlas(['remote/main.json', 'backup/main.json'], { loadJson, loadImage })
    expect(atlas.linkedSheets).toEqual([])
    expect(atlas.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4 })
    expect(loadJson.mock.calls).toEqual([['remote/main.json'], ['remote/duplicate.json'], ['backup/main.json']])
    expect(loadImage.mock.calls).toEqual([['remote/entry.png'], ['backup/entry.png']])
  })

  it.each([{ invalid: [] }, { invalid: [1] }])('skips linked I/O for an invalid animation sequence $invalid', async ({ invalid }) => {
    const loadJson = vi.fn((path: string) => path === 'unstable/main.json'
      ? { frames, animations: { invalid }, meta: { image: 'entry.png', related_multi_packs: ['blocked.json'] } }
      : { frames, meta: { image: 'entry.png' } })
    const loadImage = vi.fn(() => bitmap)
    const atlas = await loadSpriteAtlas(['unstable/main.json', 'backup/main.json'], { loadJson, loadImage })
    expect(atlas.frameSource('flame').image).toBe(bitmap)
    expect(loadJson.mock.calls).toEqual([['unstable/main.json'], ['backup/main.json']])
    expect(loadImage).toHaveBeenCalledExactlyOnceWith('backup/entry.png')
  })

  it('allows loading only the primary sheet with an already decoded image', async () => {
    const loadJson = vi.fn(() => ({ frames, animations, meta: { related_multi_packs: ['disabled.json'] } }))
    const primaryOnly = await loadSpriteAtlas('main.json', { loadJson }, { image: bitmap, ignoreMultiPack: true })
    expect(primaryOnly.linkedSheets).toEqual([])
    expect(primaryOnly.frameSource('flame')).toBe(primaryOnly.animation('flicker')[0])
    expect(loadJson).toHaveBeenCalledExactlyOnceWith('main.json')
    await expect(loadSpriteAtlas('main.json', { loadJson }, { image: bitmap })).rejects.toThrow('needs an image loader')
    expect(loadJson.mock.calls).toEqual([['main.json'], ['main.json']])
  })

  it('abandons a linked page without starting an image, further pages or the next pack', async () => {
    const controller = createGameAbortController()
    const secondary = deferred<unknown>()
    const started = deferred<void>()
    const loadJson = vi.fn((path: string) => {
      if (path === 'packs/second.json') {
        started.resolve()
        return secondary.promise
      }
      return { frames, meta: { image: 'main.png', related_multi_packs: ['second.json', 'third.json'] } }
    })
    const loadImage = vi.fn(() => bitmap)
    const failed = expect(loadSpriteAtlas(['packs/main.json', 'backup.json'], { loadJson, loadImage }, {
      signal: controller.signal,
    })).rejects.toBe('closed')
    await started.promise
    controller.abort('closed')
    await failed
    secondary.resolve({ frames: { other: frames.flame }, meta: { image: 'second.png' } })
    await Promise.resolve()
    expect(loadJson.mock.calls.map(([path]) => path)).toEqual(['packs/main.json', 'packs/second.json'])
    expect(loadImage).toHaveBeenCalledExactlyOnceWith('packs/main.png', { signal: controller.signal })
  })

  it('loads an explicit remote image in parallel and preserves a decoded image override', async () => {
    const source = { url: 'https://cdn.example.test/level/torch.json' }
    const metadata = deferred<unknown>()
    const loadJson = vi.fn(() => metadata.promise)
    const loadImage = vi.fn(() => bitmap)
    const pending = loadSpriteAtlas(source, { loadJson, loadImage }, { image: '../fallback.png' })
    expect(loadJson).toHaveBeenCalledWith(source)
    expect(loadImage).toHaveBeenCalledExactlyOnceWith({ url: 'https://cdn.example.test/fallback.png' })
    metadata.resolve({ frames })
    await expect(pending).resolves.toHaveProperty('image', bitmap)
    await expect(loadSpriteAtlas(source, { loadJson }, { image: Promise.resolve(bitmap) })).resolves.toHaveProperty('image', bitmap)
  })

  it('rejects non-HTTPS remote references before giving them to the host loaders', async () => {
    const source = { url: 'https://cdn.example.test/torch.json' }
    const loadJson = vi.fn(() => ({ meta: { image: 'http://cdn.example.test/torch.png' }, frames }))
    const loadImage = vi.fn(() => bitmap)
    const loaders = { loadJson, loadImage }
    await expect(loadSpriteAtlas({ url: 'http://cdn.example.test/torch.json' }, loaders)).rejects.toThrow('absolute HTTPS URL')
    await expect(loadSpriteAtlas(source, loaders, { image: 'data:image/png;base64,abc' })).rejects.toThrow('absolute HTTPS URL')
    expect(loadJson).not.toHaveBeenCalled()
    await expect(loadSpriteAtlas(source, loaders)).rejects.toThrow('absolute HTTPS URL')
    expect(loadJson).toHaveBeenCalledExactlyOnceWith(source)
    expect(loadImage).not.toHaveBeenCalled()
  })

  it('falls back to a complete packaged atlas if the remote image fails, using the original candidates and options', async () => {
    const first = { url: 'https://cdn.example.test/level/torch.json' }
    const sources = [first, 'assets/offline/torch.json', 'unused.json']
    const options = { resolution: 2 }
    const remoteImage = deferred<typeof bitmap>()
    const packaged = { width: 5, height: 3 }
    const loadJson = vi.fn((source: MiniGameAssetSource) => typeof source === 'string'
      ? { meta: { image: 'small.png' }, frames: { flame: { frame: { x: 1, y: 0, w: 4, h: 2 } } } }
      : { meta: { image: 'hd.png' }, frames })
    const loadImage = vi.fn((source: MiniGameAssetSource) => typeof source === 'string' ? packaged : remoteImage.promise)
    const pending = loadSpriteAtlas(sources, { loadJson, loadImage }, options)
    await Promise.resolve()
    expect(loadJson.mock.calls).toEqual([[first]])
    expect(loadImage.mock.calls).toEqual([[{ url: 'https://cdn.example.test/level/hd.png' }]])
    sources.splice(1)
    Object.assign(options, { resolution: 4, image: 'unrelated.png' })
    remoteImage.reject(new Error('Image fetch failed'))
    const atlas = await pending
    expect(loadJson.mock.calls).toEqual([[first], ['assets/offline/torch.json']])
    expect(loadImage.mock.calls).toEqual([[{ url: 'https://cdn.example.test/level/hd.png' }], ['assets/offline/small.png']])
    expect(atlas.image).toBe(packaged)
    expect(atlas.frame('flame')).toEqual({ x: 1, y: 0, width: 4, height: 2, resolution: 2 })
  })

  it('tries the next complete atlas when decoded pixels do not contain the declared frame', async () => {
    const smaller = { width: 2, height: 2 }
    const result = await loadSpriteAtlas(['wrong/torch.json', 'correct/torch.json'], {
      loadJson: () => ({ meta: { image: 'torch.png' }, frames }),
      loadImage: path => path.startsWith('wrong/') ? smaller : bitmap,
    })
    expect(result.image).toBe(bitmap)
    expect(result.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4 })
  })

  it('skips duplicate sources and preserves each failed candidate’s error in attempt order', async () => {
    const url = 'https://cdn.example.test/torch.json'
    const remoteError = new Error('offline')
    const localError = new Error('missing image')
    const loadJson = vi.fn()
      .mockRejectedValueOnce(remoteError)
      .mockReturnValue({ meta: { image: 'torch.png' }, frames })
    const loadImage = vi.fn().mockRejectedValue(localError)
    const pending = loadSpriteAtlas([{ url }, { url }, 'torch.json', 'torch.json'], { loadJson, loadImage })
    await expect(pending).rejects.toMatchObject({ message: expect.stringContaining(`${url}, torch.json`), cause: [remoteError, localError] })
    expect(loadJson.mock.calls).toEqual([[{ url }], ['torch.json']])
    expect(loadImage).toHaveBeenCalledExactlyOnceWith('torch.png')
  })

  it('validates the whole candidate list and shared resolution before starting requests', async () => {
    const loadJson = vi.fn()
    const loadImage = vi.fn()
    const loaders = { loadJson, loadImage }
    await expect(loadSpriteAtlas([], loaders)).rejects.toThrow('candidates must not be empty')
    const insecure = loadSpriteAtlas(['torch.json', { url: 'http://cdn.example.test/torch.json' }], loaders)
    await expect(insecure).rejects.toThrow('absolute HTTPS URL')
    await expect(loadSpriteAtlas(['torch.json'], loaders, { resolution: 0 })).rejects.toThrow('resolution')
    expect(loadJson).not.toHaveBeenCalled()
    expect(loadImage).not.toHaveBeenCalled()
  })

  it('does not start loaders when the signal is already canceled', async () => {
    const controller = createGameAbortController()
    const loadJson = vi.fn()
    const loadImage = vi.fn()
    controller.abort(null)
    await expect(loadSpriteAtlas(['atlas.json'], { loadJson, loadImage }, { signal: controller.signal })).rejects.toBeNull()
    expect(loadJson).not.toHaveBeenCalled()
    expect(loadImage).not.toHaveBeenCalled()
  })

  it('handles an already rejected image override even if the atlas was canceled before the call', async () => {
    const controller = createGameAbortController()
    controller.abort('left')
    const loadJson = vi.fn()
    const image = Promise.reject(new Error('image canceled separately'))
    await expect(loadSpriteAtlas('atlas.json', { loadJson }, { image, signal: controller.signal })).rejects.toBe('left')
    expect(loadJson).not.toHaveBeenCalled()
  })

  it('skips the image and candidate fallback while another caller reads the same metadata', async () => {
    const controller = createGameAbortController()
    const metadata = deferred<unknown>()
    const loadJson = vi.fn(() => metadata.promise)
    const loadImage = vi.fn(() => bitmap)
    const loaders = { loadJson, loadImage }
    const abandoned = expect(loadSpriteAtlas(['atlas.json', 'backup.json'], loaders, { signal: controller.signal })).rejects.toBe('left')
    const live = loadSpriteAtlas('atlas.json', loaders)
    controller.abort('left')
    await abandoned
    metadata.resolve({ meta: { image: 'torch.png' }, frames })
    await expect(live).resolves.toHaveProperty('image', bitmap)
    expect(loadJson.mock.calls).toEqual([['atlas.json', { signal: controller.signal }], ['atlas.json']])
    expect(loadImage).toHaveBeenCalledExactlyOnceWith('torch.png')
  })

  it('cancels an explicit pending image Promise without leaving its late rejection unhandled', async () => {
    const controller = new AbortController()
    const picture = deferred<typeof bitmap>()
    const loadJson = vi.fn(() => ({ frames }))
    const result = expect(loadSpriteAtlas('atlas.json', { loadJson }, { image: picture.promise, signal: controller.signal })).rejects.toBe('closed')
    controller.abort('closed')
    await result
    picture.reject(new Error('late failure'))
    await Promise.resolve()
    expect(loadJson).toHaveBeenCalledExactlyOnceWith('atlas.json', { signal: controller.signal })
  })

  it('waits for metadata when it needs the image reference and preserves loader receivers', async () => {
    const metadata = deferred<unknown>()
    const loaders = {
      pending: metadata.promise,
      images: [] as string[],
      loadJson() { return this.pending },
      loadImage(path: string) {
        this.images.push(path)
        return bitmap
      },
    }
    const pending = loadSpriteAtlas('atlas.json', loaders)
    expect(loaders.images).toEqual([])
    metadata.resolve({ meta: { image: 'torch.png', scale: 1.5 }, frames })
    const atlas = await pending
    expect(atlas.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4, resolution: 1.5 })
    expect(loaders.images).toEqual(['torch.png'])
  })

  it('starts both resources together when given a literal image override', async () => {
    const metadata = deferred<unknown>()
    const image = deferred<typeof bitmap>()
    const loadJson = vi.fn(() => metadata.promise)
    const loadImage = vi.fn(() => image.promise)
    const pending = loadSpriteAtlas('pack/torch.json', { loadJson, loadImage }, { image: 'virtual:decoded/sheet?quality=2', resolution: 3 })
    expect(loadJson).toHaveBeenCalledExactlyOnceWith('pack/torch.json')
    expect(loadImage).toHaveBeenCalledExactlyOnceWith('virtual:decoded/sheet?quality=2')
    image.resolve(bitmap)
    metadata.resolve({ meta: { image: 'unused.png', scale: '2' }, frames })
    const atlas = await pending
    expect(atlas.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4, resolution: 3 })
  })

  it('accepts an already decoded image without requiring an image loader or meta.image', async () => {
    const atlas = await loadSpriteAtlas('legacy.json', { loadJson: () => ({ meta: { scale: '2' }, frames }) }, { image: bitmap, resolution: 1 })
    expect(atlas.image).toBe(bitmap)
    expect(atlas.frame('flame')).toEqual({ x: 0, y: 1, width: 3, height: 4 })
  })

  it('combines an in-flight decoded image with metadata without reading meta.image', async () => {
    const metadata = deferred<unknown>()
    const image = deferred<typeof bitmap>()
    const loaders = {
      loadJson: vi.fn(() => metadata.promise),
      loadImage() { throw new Error('explicit image should be reused') },
    }
    const pending = loadSpriteAtlas('pack/torch.json', loaders, { image: image.promise })
    expect(loaders.loadJson).toHaveBeenCalledExactlyOnceWith('pack/torch.json')
    metadata.resolve({ meta: { image: 'unused.png', scale: '2' }, frames, animations })
    image.resolve(bitmap)
    const atlas = await pending
    expect(atlas.image).toBe(bitmap)
    expect(atlas.animation('flicker')[0]).toEqual({
      image: bitmap,
      frame: { x: 0, y: 1, width: 3, height: 4, resolution: 2 },
    })
  })

  it.each(['metadata', 'image'] as const)('preserves the first %s failure and observes the other rejection', async (first) => {
    const failure = new Error(`failed to load ${first}`)
    const image = deferred<typeof bitmap>()
    const metadata = deferred<unknown>()
    const atlas = loadSpriteAtlas('torch.json', {
      loadJson() {
        if (first === 'metadata') {
          throw failure
        }
        return metadata.promise
      },
    }, { image: image.promise })
    if (first === 'image') {
      image.reject(failure)
    }
    await expect(atlas).rejects.toBe(failure)
    if (first === 'metadata') {
      image.reject(new Error('image loading also failed'))
    }
    else {
      metadata.reject(new Error('metadata read also failed'))
    }
  })

  it.each([undefined, 18, '  ', '?size=2', '../outside.png'])('rejects invalid image metadata or a rooted package escape before starting a request (%s)', async (image) => {
    const loadImage = vi.fn()
    const pending = loadSpriteAtlas('/torch.json', { loadJson: () => ({ meta: { image }, frames }), loadImage })
    await expect(pending).rejects.toThrow(/meta\.image|escapes its root/)
    expect(loadImage).not.toHaveBeenCalled()
  })

  it.each([
    ['/packs/atlas.json', '..//elsewhere/torch.png'],
    ['packs/atlas.json', '../custom:torch.png'],
  ])('does not reinterpret a resolved local path as a different root (%s, %s)', async (source, image) => {
    const loadImage = vi.fn()
    await expect(loadSpriteAtlas(source, { loadJson: () => ({ meta: { image }, frames }), loadImage })).rejects.toThrow('changes its root')
    expect(loadImage).not.toHaveBeenCalled()
  })

  it('does not swallow metadata or frame errors, or cache a failed load', async () => {
    const unavailable = new Error('failed to read atlas')
    const loadJson = vi.fn().mockRejectedValueOnce(unavailable).mockReturnValueOnce({ meta: { image: 'sheet.png' }, frames })
    const loadImage = vi.fn(() => bitmap)
    const loaders = { loadJson, loadImage }
    await expect(loadSpriteAtlas('pack/atlas.json', loaders)).rejects.toBe(unavailable)
    expect(loadImage).not.toHaveBeenCalled()
    await expect(loadSpriteAtlas('pack/atlas.json', loaders)).resolves.toHaveProperty('image', bitmap)
    await expect(loadSpriteAtlas('broken.json', { loadJson: () => ({ frames }) }, { image: { width: 1, height: 1 } })).rejects.toThrow('outside the image')
  })

  it('observes both rejections even when one parallel loader throws synchronously', async () => {
    const metadata = deferred<unknown>()
    const unavailable = new Error('failed to start image decoding')
    const pending = loadSpriteAtlas('torch.json', {
      loadJson: () => metadata.promise,
      loadImage() { throw unavailable },
    }, { image: 'torch.png' })
    await expect(pending).rejects.toBe(unavailable)
    metadata.reject(new Error('metadata read also failed'))
  })
})
