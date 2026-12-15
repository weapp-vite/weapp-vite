import type { MiniGameFileSystemHost } from './gameAssetFiles'
import type { MiniGameImage } from './gameImages'
import type { MiniGameTouchFrame } from './gameInput'
import type { GraphicsCanvasMeasurement, GraphicsPageOptions, SceneSize } from './page'
import type { GraphicsSceneAssets } from './pageAssets'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSpriteAnimation, loadSpriteAtlas, sliceSpriteSheet, Sprite2D } from './2d'
import { createAnimationSlot } from './animationSlot'
import { createPinchGesture } from './gamePinch'
import { createSwipeGesture } from './gameSwipe'
import { createGraphicsPage } from './page'
import { resolveGraphicsPageHost } from './pageCanvasHost'
import { animateProgress } from './progressAnimation'

function fixture(getWindowInfo = () => ({ pixelRatio: 3 }), options?: GraphicsPageOptions) {
  const lifecycle = new Map<string, () => void>()
  const listen = (name: string) => (callback: () => void) => {
    lifecycle.set(name, callback)
  }
  const fire = (name: string) => lifecycle.get(name)!()
  const queries: ((result: unknown) => void)[] = []
  const node = { width: 300, height: 150, getContext: () => null }
  const page = createGraphicsPage({
    onReady: listen('ready'),
    onShow: listen('show'),
    onHide: listen('hide'),
    onUnload: listen('unload'),
    onResize: listen('resize'),
  }, options ?? {
    host: {
      getWindowInfo,
      createSelectorQuery: () => ({
        select: () => ({ fields: (_fields, callback) => ({ exec() { queries.push(callback) } }) }),
      }),
    },
  })
  async function answer(index: number, layout = {}) {
    queries[index]!({ node, width: 120, height: 80, left: 30, top: 20, ...layout })
    await Promise.resolve()
  }
  return { page, fire, answer, queryCount: () => queries.length }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

type NativeRead = Parameters<ReturnType<NonNullable<MiniGameFileSystemHost['getFileSystemManager']>>['readFile']>[0]

describe('graphics page Canvas hosts', () => {
  it.each([
    { platform: 'weapp', globalName: 'wx', ratio: 1.25 },
    { platform: 'tt', globalName: 'tt', ratio: 1.5 },
    { platform: 'alipay', globalName: 'my', ratio: 1.75 },
  ])('sizes, picks and loads grouped image and JSON assets using the $platform SDK', async ({ platform, globalName, ratio }) => {
    // 非微信宿主也可能同时存在不提供节点查询的同名 SDK。
    vi.stubGlobal('wx', { config: vi.fn() })
    vi.stubGlobal('tt', { createSelectorQuery: null })
    const { page, fire } = fixture(undefined, {})
    const image: MiniGameImage = { width: 12, height: 8, src: '' }
    const node = { width: 600, height: 400, getContext: () => null, createImage: () => image }
    let width = 160
    let dpr = ratio
    const files = {
      readFile: vi.fn(({ success }: NativeRead) => success({ data: '\uFEFF{"name":"潮珠"}' })),
    }
    const sdk = {
      getFileSystemManager: vi.fn(() => files),
      getSystemInfoSync() {
        return { pixelRatio: dpr }
      },
      ...(platform === 'alipay' && {
        getWindowInfo(this: { getSystemInfoSync: () => { pixelRatio: number } }) {
          return this.getSystemInfoSync()
        },
      }),
      createSelectorQuery() {
        return {
          select(selector: string) {
            return {
              fields(fields: { node: boolean, rect: boolean, size: boolean }, callback?: (result: unknown) => void) {
                const result = selector === '#canvas' && fields.node && fields.size && fields.rect
                  ? { node, width, height: 90, left: 12, top: 20 }
                  : null
                return {
                  exec(done?: (results: unknown[]) => void) {
                    if (platform === 'alipay') {
                      done?.([result])
                    }
                    else {
                      callback?.(result)
                    }
                  },
                }
              },
            }
          },
        }
      },
    }
    vi.stubGlobal(globalName, sdk)
    const renderer = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
    const create = vi.fn(() => renderer)
    let assets!: GraphicsSceneAssets
    const surface = page.mount('#canvas', create, (_, scope) => {
      assets = scope
    }, (error) => {
      throw error
    })
    fire('ready')
    await Promise.resolve()
    expect(create).toHaveBeenCalledExactlyOnceWith(node)
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(160, 90, ratio)
    expect(surface.point({ changedTouches: [{ clientX: 32, clientY: 49 }] })).toEqual({ x: 20, y: 29 })
    expect(sdk.getFileSystemManager).not.toHaveBeenCalled()
    const onProgress = vi.fn()
    const bundle = assets.loadBundle({
      level: () => assets.loadJson('assets/level.json'),
      texture: () => assets.loadImage('assets/roof.png'),
    }, { onProgress })
    expect(image.src).toBe('assets/roof.png')
    image.onload?.()
    await expect(bundle).resolves.toEqual({ level: { name: '潮珠' }, texture: image })
    expect(onProgress.mock.calls).toEqual([[{ loaded: 1, total: 2 }], [{ loaded: 2, total: 2 }]])
    expect(sdk.getFileSystemManager.mock.contexts).toEqual([sdk])
    expect(files.readFile.mock.contexts).toEqual([files])
    expect(files.readFile.mock.calls[0]?.[0]).toMatchObject({ filePath: 'assets/level.json', encoding: 'utf8' })

    width = 180
    dpr = 3
    fire('resize')
    await Promise.resolve()
    expect(create).toHaveBeenCalledOnce()
    expect(renderer.resize).toHaveBeenLastCalledWith(180, 90, 2)
    fire('unload')
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it.each(['tt', 'alipay', 'xhs', 'swan', 'jd'])('does not fall back to wx if the compiled %s host is missing or unsupported', (platform) => {
    vi.stubGlobal('wx', { createSelectorQuery: vi.fn() })
    expect(() => resolveGraphicsPageHost(platform)).toThrow(`for ${platform}`)
  })

  it.each([
    ['weapp', 'wx'],
    ['tt', 'tt'],
    ['alipay', 'my'],
  ])('does not switch a compiled %s page to the DOM when its SDK lacks node queries', (platform, sdk) => {
    vi.stubGlobal('window', { devicePixelRatio: 2 })
    vi.stubGlobal('document', { querySelector: vi.fn() })
    vi.stubGlobal(sdk, { createSelectorQuery: null })
    expect(() => resolveGraphicsPageHost(platform)).toThrow(`for ${platform}`)
  })

  it.each([
    { name: 'a standalone browser without wx', platform: undefined, wx: undefined },
    { name: 'a browser with the WeChat JS-SDK', platform: undefined, wx: { config: vi.fn(), ready: vi.fn() } },
    { name: 'a compiled Web page with a native bridge', platform: 'web', wx: { createSelectorQuery: vi.fn() } },
  ])('mounts and remeasures the DOM canvas in $name', async ({ platform, wx }) => {
    vi.stubEnv('PLATFORM', platform)
    vi.stubGlobal('wx', wx)
    const browser = { devicePixelRatio: 1.5 }
    vi.stubGlobal('window', browser)
    const rect = { width: 120, height: 90, left: 12, top: 20 }
    const canvas = {
      localName: 'canvas',
      width: 300,
      height: 150,
      getContext: () => null,
      getBoundingClientRect: () => platform ? { width: 300, height: 150, left: 0, top: 0 } : rect,
    }
    const element = platform
      ? {
          localName: 'weapp-canvas',
          shadowRoot: { querySelector: (selector: string) => selector === 'canvas' ? canvas : null },
          getBoundingClientRect: () => rect,
        }
      : canvas
    const root = { querySelector: (selector: string) => selector === '#scene' ? element : null }
    vi.stubGlobal('getCurrentPages', platform ? () => [{ renderRoot: root }] : undefined)
    vi.stubGlobal('document', platform ? { querySelector: () => null } : root)
    const { page, fire } = fixture(undefined, {})
    const renderer = { resize: vi.fn(), render: vi.fn() }
    const create = vi.fn(() => renderer)
    const surface = page.mount('#scene', create, () => {})

    fire('ready')
    await Promise.resolve()
    expect(create).toHaveBeenCalledExactlyOnceWith(canvas)
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 90, 1.5)
    expect(surface.point({ changedTouches: [{ clientX: 32, clientY: 49 }] })).toEqual({ x: 20, y: 29 })

    rect.width = 160
    rect.left = 20
    browser.devicePixelRatio = 3
    fire('resize')
    await Promise.resolve()
    expect(renderer.resize).toHaveBeenLastCalledWith(160, 90, 2)
    expect(surface.point({ changedTouches: [{ clientX: 32, clientY: 49 }] })).toEqual({ x: 12, y: 29 })
    fire('unload')
  })

  it('applies only the latest custom host measurement and never consults the native query', async () => {
    const replies: ((measurement: GraphicsCanvasMeasurement) => void)[] = []
    const query = vi.fn()
    const { page, fire } = fixture(undefined, {
      resolveCanvas() {
        const { promise, resolve } = Promise.withResolvers<GraphicsCanvasMeasurement>()
        replies.push(resolve)
        return promise
      },
      query,
      get host(): never {
        throw new Error('custom measurement must not read the default host')
      },
    })
    const renderer = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
    const create = vi.fn(() => renderer)
    const surface = page.mount('#scene', create, () => {})
    const node = { width: 300, height: 150, getContext: () => null }
    const measurement = { node, width: 120, height: 80, pixelRatio: 1.25, left: 30, top: 40 }
    fire('ready')
    fire('resize')
    replies[1]!(measurement)
    await Promise.resolve()
    replies[0]!({ ...measurement, width: 90, top: 0 })
    await Promise.resolve()
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 1.25)
    expect(surface.point({ changedTouches: [{ clientX: 50, clientY: 55 }] })).toEqual({ x: 20, y: 15 })
    fire('resize')
    fire('unload')
    replies[2]!({ ...measurement, width: 200 })
    await Promise.resolve()
    expect(query).not.toHaveBeenCalled()
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it.each([
    { width: 0, height: Number.NaN },
    { width: -1, height: 80 },
    { width: 100, height: 80, pixelRatio: Infinity },
    { width: 100, height: 80, node: { width: 100, height: 80 } },
  ])('rejects an invalid custom measurement before creating a scene (%j)', async (overrides) => {
    const node = { width: 300, height: 150, getContext: () => null }
    const { page, fire } = fixture(undefined, {
      resolveCanvas: () => ({ node, pixelRatio: 2, ...overrides }) as GraphicsCanvasMeasurement,
    })
    const onError = vi.fn()
    const create = vi.fn()
    page.mount('#canvas', create, () => {}, onError)
    fire('ready')
    await Promise.resolve()
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(Error))
    expect(create).not.toHaveBeenCalled()
  })

  it('does not start sibling measurements after a resolver synchronously hides the page', async () => {
    const node = { width: 300, height: 150, getContext: () => null }
    const requested: string[] = []
    const session = fixture(undefined, {
      resolveCanvas(selector) {
        requested.push(selector)
        if (requested.length === 1) {
          session.fire('hide')
        }
        return { node, width: 100, height: 80, pixelRatio: 1.5 }
      },
    })
    const flat = vi.fn(() => ({ resize: vi.fn(), render: vi.fn() }))
    const space = vi.fn(() => ({ resize: vi.fn(), render: vi.fn() }))
    session.page.mount('#flat', flat, () => {})
    session.page.mount('#space', space, () => {})
    session.fire('ready')
    await Promise.resolve()
    expect(requested).toEqual(['#flat'])
    expect(flat).not.toHaveBeenCalled()
    expect(space).not.toHaveBeenCalled()
    session.fire('show')
    await Promise.resolve()
    expect(requested).toEqual(['#flat', '#flat', '#space'])
    expect(flat).toHaveBeenCalledOnce()
    expect(space).toHaveBeenCalledOnce()
    session.fire('unload')
  })
})

describe('graphics scene images', () => {
  function imageCanvas() {
    const images: MiniGameImage[] = []
    const node = {
      width: 300,
      height: 150,
      getContext: () => null,
      createImage: vi.fn(() => {
        const image: MiniGameImage = { width: 8, height: 4, src: '' }
        images.push(image)
        return image
      }),
    }
    return { node, images }
  }

  it('bounds the cache independently for each mounted scene', async () => {
    const node = { width: 120, height: 80, getContext: () => null }
    const decode = vi.fn(() => ({ width: 4, height: 4 }))
    const { page, fire } = fixture(undefined, {
      maxCachedImages: 4,
      maxCachedImageBytes: 64,
      resolveCanvas: () => ({ node, width: 120, height: 80, pixelRatio: 1 }),
      loadImage: decode,
    })
    const create = () => ({ resize() {}, render() {} })
    let flat!: GraphicsSceneAssets
    let space!: GraphicsSceneAssets
    page.mount('#flat', create, (_, assets) => {
      flat = assets
    })
    page.mount('#space', create, (_, assets) => {
      space = assets
    })
    fire('ready')
    await Promise.resolve()
    const sprite = await flat.loadImage('first.png')
    const texture = await space.loadImage('first.png')
    expect(texture).not.toBe(sprite)
    await flat.loadImage('second.png')
    expect(await space.loadImage('first.png')).toBe(texture)
    expect(await flat.loadImage('first.png')).not.toBe(sprite)
    expect(decode).toHaveBeenCalledTimes(4)
    fire('unload')
  })

  it('decodes candidates through the owning Canvas, shares concurrent loads and retries failures', async () => {
    const { page, fire, answer } = fixture()
    const { node, images } = imageCanvas()
    let assets!: GraphicsSceneAssets
    page.mount('#sprite', () => ({ resize() {}, render() {} }), (_, scope) => {
      assets = scope
    })
    fire('ready')
    await answer(0, { node })
    const preferred = 'assets/torch.webp'
    const fallback = 'assets/torch.png'
    const loading = assets.loadImage([preferred, fallback])
    expect(images.map(image => image.src)).toEqual([preferred])
    images[0]!.onerror?.(new Error('unsupported'))
    await Promise.resolve()
    const concurrent = assets.loadImage(fallback)
    expect(images.map(image => image.src)).toEqual([preferred, fallback])
    images[1]!.onload?.()
    await expect(loading).resolves.toBe(images[1])
    await expect(concurrent).resolves.toBe(images[1])
    expect(node.createImage.mock.contexts).toEqual([node, node])
    expect(assets.clearImageCache(preferred)).toBe(0)

    await expect(assets.loadImage([''])).rejects.toThrow('Scene image candidates must be non-empty strings')
    const unsupported = { url: 'https://example.org/torch.png' } as unknown as string
    await expect(assets.loadImage([unsupported])).rejects.toThrow('Scene image candidates must be non-empty strings')
    await expect(assets.loadImage(unsupported)).rejects.toThrow('Scene image source must be a string or a list of strings')

    const retry = assets.loadImage(preferred)
    images[2]!.onload?.()
    await expect(retry).resolves.toBe(images[2])
    expect(assets.clearImageCache()).toBe(2)
    fire('unload')
  })

  it('keeps loads alive across hide and cancels the old scope during remount and unload', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const first = imageCanvas()
    const next = imageCanvas()
    const scopes: GraphicsSceneAssets[] = []
    const draw = vi.fn()
    const surface = page.mount('#sprite', () => ({ resize() {}, render: draw }), (_, assets) => {
      scopes.push(assets)
    })
    fire('ready')
    await answer(0, { node: first.node })
    const old = scopes[0]!
    const path = 'assets/torch.png'
    const pending = old.loadImage(path)
    fire('hide')
    expect(old.active).toBe(true)
    first.images[0]!.onload?.()
    await expect(pending).resolves.toBe(first.images[0])
    fire('show')
    await answer(1, { node: first.node })

    const cachedCandidate = expect(old.loadImage([path])).rejects.toThrow('Scene released before delivering image')
    const cachedWithSignal = expect(old.loadImage(path, { signal: new AbortController().signal })).rejects.toThrow('Scene released before delivering image')
    const interrupted = old.loadImage('pending.png')
    const orphanedLoad = first.images[1]!.onload!
    const canceled = expect(interrupted).rejects.toThrow('Scene released before loading image: pending.png')
    surface.remount()
    await Promise.all([cachedCandidate, cachedWithSignal, canceled])
    expect(old.active).toBe(false)
    expect(first.images[1]!.onload).toBeNull()
    orphanedLoad()
    await expect(old.loadImage(path)).rejects.toThrow('after the scene is released')
    expect(old.clearImageCache()).toBe(0)
    old.invalidate()
    expect(vi.getTimerCount()).toBe(0)

    await answer(2, { node: next.node })
    const replacement = scopes[1]!
    const newlyLoading = replacement.loadImage(path)
    expect(next.images[0]?.src).toBe(path)
    const unloading = expect(newlyLoading).rejects.toThrow(path)
    fire('unload')
    await unloading
    expect(replacement.active).toBe(false)
    expect(next.images[0]!.onload).toBeNull()
    expect(draw).toHaveBeenCalledTimes(3)
  })

  it.each(['remount', 'unload'] as const)('rejects a synchronous decode that retires its own scene via %s', async (event) => {
    const { page, fire, answer } = fixture()
    const { node, images } = imageCanvas()
    let pending!: Promise<unknown>
    const draw = vi.fn()
    const surface = page.mount('#sprite', () => ({ resize() {}, render: draw }), (_, assets) => {
      node.createImage.mockImplementationOnce(() => {
        const image: MiniGameImage = {
          width: 8,
          height: 4,
          get src() { return 'synchronous.png' },
          set src(_value) {
            if (event === 'remount') {
              surface.remount()
            }
            else {
              fire('unload')
            }
            expect(assets.active).toBe(false)
            this.onload?.()
          },
        }
        images.push(image)
        return image
      })
      pending = assets.loadImage('synchronous.png')
    })
    fire('ready')
    await answer(0, { node })
    await expect(pending).rejects.toThrow('Scene released before delivering image')
    expect(draw).not.toHaveBeenCalled()
    expect(images[0]!.onload).toBeNull()
    if (event === 'remount') {
      fire('unload')
    }
  })

  it('keeps canceling possible until the signaled scene load settles, without affecting another caller', async () => {
    const { page, fire, answer } = fixture()
    const { node, images } = imageCanvas()
    let assets!: GraphicsSceneAssets
    page.mount('#sprite', () => ({ resize() {}, render() {} }), (_, scope) => {
      assets = scope
    })
    fire('ready')
    await answer(0, { node })

    const before = new AbortController()
    const reason = new Error('caller canceled')
    const canceled = expect(assets.loadImage('torch.png', { signal: before.signal })).rejects.toBe(reason)
    const survivor = assets.loadImage('torch.png')
    images[0]!.onload?.()
    queueMicrotask(() => before.abort(reason))
    await canceled
    await expect(survivor).resolves.toBe(images[0])

    const after = new AbortController()
    const abortAfterDelivery = new Promise<string>((resolve) => {
      after.signal.addEventListener('abort', () => resolve('aborted'))
    })
    const removeListener = after.signal.removeEventListener.bind(after.signal)
    vi.spyOn(after.signal, 'removeEventListener').mockImplementationOnce((...args) => {
      removeListener(...args)
      queueMicrotask(() => after.abort(reason))
    })
    const loaded = assets.loadImage('torch.png', { signal: after.signal })
    await expect(Promise.race([loaded, abortAfterDelivery])).resolves.toBe(images[0])
    await expect(abortAfterDelivery).resolves.toBe('aborted')
    expect(node.createImage).toHaveBeenCalledOnce()
    fire('unload')
  })

  it('lets custom hosts decode against the current canvas and coalesces redraws', async () => {
    vi.useFakeTimers()
    const { node } = imageCanvas()
    const loadImage = vi.fn(() => ({ width: 24, height: 12 }))
    const { page, fire } = fixture(undefined, {
      resolveCanvas: () => ({ node, width: 90, height: 60, pixelRatio: 1 }),
      loadImage,
    })
    let assets!: GraphicsSceneAssets
    const draw = vi.fn()
    page.mount('#mesh', () => ({ resize() {}, render: draw }), (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const image = await assets.loadImage('app://roof.png')
    expect(await assets.loadImage('app://roof.png')).toBe(image)
    expect(loadImage).toHaveBeenCalledExactlyOnceWith(node, 'app://roof.png')
    expect(node.createImage).not.toHaveBeenCalled()
    assets.invalidate()
    assets.invalidate()
    vi.advanceTimersByTime(16)
    expect(draw).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })
})

describe('graphics scene atlases and JSON', () => {
  const node = { width: 100, height: 80, getContext: () => null }
  const resolveCanvas = () => ({ node, width: 100, height: 80, pixelRatio: 1 })
  const renderer = () => ({ resize() {}, render() {} })

  it('uses the same atlas loader as games and keeps the fallback JSON and image paired', async () => {
    const bitmap = { width: 8, height: 8 }
    const readAssetText = vi.fn((path: string) => {
      if (path === 'packs/primary/atlas.json') {
        return '{"meta":'
      }
      return JSON.stringify({
        meta: { image: '../art/torch.png' },
        frames: { flame: { frame: { x: 1, y: 2, w: 3, h: 4 } } },
        animations: { flicker: ['flame'] },
      })
    })
    const loadImage = vi.fn(() => bitmap)
    const { page, fire } = fixture(undefined, { resolveCanvas, readAssetText, loadImage })
    let assets!: GraphicsSceneAssets
    page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const atlas = await loadSpriteAtlas(['packs/primary/atlas.json', 'packs/backup/atlas.json'], assets)
    expect(atlas.animation('flicker')).toEqual([{ image: bitmap, frame: { x: 1, y: 2, width: 3, height: 4 } }])
    expect(readAssetText.mock.calls).toEqual([['packs/primary/atlas.json'], ['packs/backup/atlas.json']])
    expect(loadImage).toHaveBeenCalledExactlyOnceWith(node, 'packs/art/torch.png')
    fire('unload')
  })

  it('retires a bundle during progress without publishing subsequent items or affecting the replacement', async () => {
    const { page, fire } = fixture(undefined, { resolveCanvas })
    const outstanding = Promise.withResolvers<string>()
    const progress = Promise.withResolvers<void>()
    let assets!: GraphicsSceneAssets
    const surface = page.mount('#scene', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const oldAssets = assets
    const updates = vi.fn(() => {
      surface.remount()
      progress.resolve()
    })
    const rejected = expect(assets.loadBundle({
      shape: () => 'first',
      outstanding: () => outstanding.promise,
    }, { onProgress: updates })).rejects.toThrow('Scene released before loading an asset bundle')
    await progress.promise
    await rejected
    const stale = vi.fn()
    await expect(oldAssets.loadBundle({ stale })).rejects.toThrow('after the scene is released')
    expect(stale).not.toHaveBeenCalled()
    await expect(assets.loadBundle({ shape: () => 'replacement' })).resolves.toEqual({ shape: 'replacement' })
    outstanding.resolve('has no consumer')
    await outstanding.promise
    expect(updates).toHaveBeenCalledExactlyOnceWith({ loaded: 1, total: 2 })
    fire('unload')
  })

  it('cancels the group wait without aborting an image shared with another group', async () => {
    const image = Promise.withResolvers<MiniGameImage>()
    const loadImage = vi.fn(() => image.promise)
    const { page, fire } = fixture(undefined, { resolveCanvas, loadImage })
    let assets!: GraphicsSceneAssets
    page.mount('#scene', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const controller = new AbortController()
    const reason = new Error('another level')
    const onProgress = vi.fn()
    const loaders = { texture: () => assets.loadImage('roof.png') }
    const canceled = expect(assets.loadBundle(loaders, { signal: controller.signal, onProgress })).rejects.toBe(reason)
    const live = assets.loadBundle(loaders)
    controller.abort(reason)
    await canceled
    const texture = { width: 8, height: 8, src: 'roof.png' }
    image.resolve(texture)
    await expect(live).resolves.toEqual({ texture })
    expect(loadImage).toHaveBeenCalledOnce()
    expect(onProgress).not.toHaveBeenCalled()
    fire('unload')
  })

  it.each(['remount', 'unload'] as const)('rejects results when a custom abort signal causes %s during detachment', async (retire) => {
    const { page, fire } = fixture(undefined, { resolveCanvas })
    let assets!: GraphicsSceneAssets
    const surface = page.mount('#scene', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const signal = {
      aborted: false,
      addEventListener() {},
      removeEventListener() {
        if (retire === 'remount') {
          surface.remount()
        }
        else {
          fire('unload')
        }
      },
    }
    await expect(assets.loadBundle({ texture: () => 'old texture' }, { signal })).rejects.toThrow('Scene released before loading an asset bundle')
    if (retire === 'remount') {
      await expect(assets.loadBundle({ texture: () => 'current texture' })).resolves.toEqual({ texture: 'current texture' })
      fire('unload')
    }
  })

  it('stops reading linked images when their owning scene is retired', async () => {
    const secondary = Promise.withResolvers<string>()
    const entered = Promise.withResolvers<void>()
    const loadImage = vi.fn(() => ({ width: 8, height: 8 }))
    const readAssetText = vi.fn((path: string) => {
      if (path === 'atlas/second.json') {
        entered.resolve()
        return secondary.promise
      }
      return '{"frames":{"first":{"frame":{"x":0,"y":0,"w":2,"h":2}}},"meta":{"image":"first.png","related_multi_packs":["second.json"]}}'
    })
    const { page, fire } = fixture(undefined, { resolveCanvas, readAssetText, loadImage })
    let assets!: GraphicsSceneAssets
    const layer = page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const oldAssets = assets
    const failed = expect(loadSpriteAtlas('atlas/main.json', assets)).rejects.toThrow('Scene released before loading sprite atlas')
    await entered.promise
    layer.remount()
    await failed
    secondary.resolve('{"frames":{},"meta":{"image":"second.png"}}')
    await Promise.resolve()
    expect(oldAssets.active).toBe(false)
    expect(loadImage).toHaveBeenCalledExactlyOnceWith(node, 'atlas/first.png')
    expect(assets.active).toBe(true)
    fire('unload')
  })

  it('shares the text read, not decoded objects or cancellation, and re-reads after completion', async () => {
    const firstRead = Promise.withResolvers<string>()
    const readAssetText = vi.fn<() => string | Promise<string>>(() => '{"level":2}').mockReturnValueOnce(firstRead.promise)
    const { page, fire } = fixture(undefined, { resolveCanvas, readAssetText })
    let assets!: GraphicsSceneAssets
    page.mount('#space', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()

    const controller = new AbortController()
    const canceledDecoder = vi.fn()
    const stopped = expect(assets.loadJson('level.json', canceledDecoder, { signal: controller.signal })).rejects.toBe('changed level')
    const edited = assets.loadJson('level.json', (value) => {
      const level = value as { level: number }
      level.level++
      return level
    })
    const unedited = assets.loadJson('level.json')
    controller.abort('changed level')
    firstRead.resolve('{"level":1}')
    await stopped
    await expect(edited).resolves.toEqual({ level: 2 })
    await expect(unedited).resolves.toEqual({ level: 1 })
    expect(canceledDecoder).not.toHaveBeenCalled()
    expect(readAssetText).toHaveBeenCalledOnce()
    await expect(assets.loadJson('level.json')).resolves.toEqual({ level: 2 })
    expect(readAssetText).toHaveBeenCalledTimes(2)
    fire('unload')
  })

  it('does not start a fallback read or deliver an asynchronous decode after remount', async () => {
    const progress = Promise.withResolvers<string>()
    const decoded = Promise.withResolvers<number>()
    const decoding = Promise.withResolvers<void>()
    const readAssetText = vi.fn((path: string) => path === 'pending.json' ? progress.promise : '{"level":1}')
    const loadImage = vi.fn()
    const { page, fire } = fixture(undefined, { resolveCanvas, readAssetText, loadImage })
    let assets!: GraphicsSceneAssets
    const surface = page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const oldAssets = assets
    const canceled = expect(loadSpriteAtlas(['pending.json', 'fallback.json'], oldAssets)).rejects.toThrow('Scene released before loading sprite atlas')
    const interrupted = expect(oldAssets.loadJson('level.json', () => {
      decoding.resolve()
      return decoded.promise
    })).rejects.toThrow('Scene released before loading JSON: level.json')
    await decoding.promise
    surface.remount()
    expect(oldAssets.active).toBe(false)
    progress.resolve('{"meta":{"image":"old.png"}}')
    decoded.resolve(1)
    await Promise.all([canceled, interrupted])
    expect(readAssetText.mock.calls).toEqual([['pending.json'], ['level.json']])
    expect(loadImage).not.toHaveBeenCalled()
    await expect(assets.loadJson('level.json')).resolves.toEqual({ level: 1 })
    fire('unload')
  })

  it('rejects if the scene retires during atlas assembly after its image has loaded', async () => {
    let remount!: () => void
    const { page, fire } = fixture(undefined, {
      resolveCanvas,
      readAssetText: () => '{"meta":{"image":"torch.png"},"frames":{"f":{"frame":{"x":0,"y":0,"w":2,"h":2}}}}',
      loadImage: () => ({
        get width() {
          remount()
          return 8
        },
        height: 8,
      }),
    })
    let assets!: GraphicsSceneAssets
    remount = page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    }).remount
    fire('ready')
    await Promise.resolve()
    const oldAssets = assets
    await expect(loadSpriteAtlas('atlas.json', oldAssets)).rejects.toThrow('Scene released before loading sprite atlas')
    expect(oldAssets.active).toBe(false)
    expect(assets.active).toBe(true)
    fire('unload')
  })

  it('stops waiting for a caller-provided bitmap when the page unloads', async () => {
    const { page, fire } = fixture(undefined, { resolveCanvas, readAssetText: () => '{"frames":{}}' })
    let assets!: GraphicsSceneAssets
    page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const bitmap = Promise.withResolvers<{ width: number, height: number }>()
    const pending = expect(loadSpriteAtlas('atlas.json', assets, { image: bitmap.promise })).rejects.toThrow('Scene released before loading sprite atlas')
    fire('unload')
    await pending
    bitmap.reject(new Error('image provider failed later'))
  })

  it('rejects delivery if cleaning up the caller signal retires the scene', async () => {
    const { page, fire } = fixture(undefined, {
      resolveCanvas,
      readAssetText: () => '{"frames":{"a":{"frame":{"x":0,"y":0,"w":2,"h":2}}}}',
    })
    let assets!: GraphicsSceneAssets
    const surface = page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    const oldAssets = assets
    const { signal } = new AbortController()
    const registered = vi.spyOn(signal, 'addEventListener')
    const remove = signal.removeEventListener.bind(signal)
    vi.spyOn(signal, 'removeEventListener').mockImplementation((...args) => {
      remove(...args)
      if (args[1] === registered.mock.calls[0]?.[1]) {
        surface.remount()
      }
    })
    const loading = loadSpriteAtlas('atlas.json', oldAssets, { image: { width: 8, height: 8 }, signal })
    await expect(loading).rejects.toThrow('Scene released before loading sprite atlas')
    expect(oldAssets.active).toBe(false)
    expect(assets.active).toBe(true)
    fire('unload')
  })

  it('rejects a released scene JSON read without accessing its revoked canvas', async () => {
    const canvas = Proxy.revocable(node, {})
    const { page, fire } = fixture(undefined, { resolveCanvas: () => ({ ...resolveCanvas(), node: canvas.proxy }) })
    let assets!: GraphicsSceneAssets
    page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    fire('unload')
    canvas.revoke()
    await expect(assets.loadJson('level.json')).rejects.toThrow('Cannot load JSON after the scene is released: level.json')
  })

  it('reports a missing reader without guessing another host', async () => {
    const { page, fire } = fixture(undefined, { resolveCanvas })
    let assets!: GraphicsSceneAssets
    page.mount('#flat', renderer, (_, scope) => {
      assets = scope
    })
    fire('ready')
    await Promise.resolve()
    await expect(assets.loadJson('level.json')).rejects.toThrow('supply readAssetText: level.json')
    fire('unload')
  })
})

describe('graphics page touch binding', () => {
  const create = () => ({ resize() {}, render() {} })
  const local = (identifier: number, x: number, y: number) => ({ changedTouches: [{ identifier, x, y }] })

  it('reuses swipe input and drops a late release after hiding the canvas', async () => {
    const { page, fire, answer } = fixture()
    const onSwipe = vi.fn()
    const touch = page.mount('#scene', create, () => {}).bindTouch({
      input: createSwipeGesture({ onSwipe }),
    })
    fire('ready')
    await answer(0)
    touch.start(local(7, 4, 9))
    touch.move(local(7, 38, 9))
    fire('hide')
    fire('show')
    await answer(1, { left: 60 })
    touch.end(local(7, 38, 9))
    expect(onSwipe).not.toHaveBeenCalled()
    touch.start(local(7, 4, 9))
    touch.end({ changedTouches: [{ identifier: 7, clientX: 104, clientY: 29 }] })
    expect(onSwipe).toHaveBeenCalledExactlyOnceWith('right', 7)
    fire('unload')
  })

  it('shares the game touch frame with pinch gestures, preserving pointer IDs and logical coordinates', async () => {
    const { page, fire, answer } = fixture()
    const start = vi.fn()
    const zoom = vi.fn()
    const frames: MiniGameTouchFrame[] = []
    const pinch = createPinchGesture({ onPinch: zoom, onPinchStart: start })
    const touch = page.mount('#scene', create, () => {}).bindTouch({
      multiTouch: true,
      touchInput(frame) {
        frames.push(frame)
        pinch(frame)
      },
    })
    fire('ready')
    touch.start(local(7, 2, 9))
    expect(frames).toEqual([])
    await answer(0)
    touch.start({
      timeStamp: 100,
      changedTouches: {
        0: { identifier: 7, x: 2, y: 9, clientX: 42, clientY: 48 },
        1: { identifier: 12, clientX: 42, clientY: 29 },
        length: 2,
      },
    })
    expect(frames[0]).toEqual({
      kind: 'start',
      timeStamp: 100,
      touches: [{ pointerId: 7, x: 2, y: 9 }, { pointerId: 12, x: 12, y: 9 }],
      changedTouches: [{ pointerId: 7, x: 2, y: 9 }, { pointerId: 12, x: 12, y: 9 }],
    })
    expect(start).toHaveBeenCalledOnce()
    touch.move(local(12, 22, 9))
    expect(zoom).toHaveBeenCalledExactlyOnceWith(2, 12, 9)

    touch.end({ changedTouches: [{ identifier: 12 }] })
    expect(frames.at(-1)).toEqual({
      kind: 'end',
      touches: [{ pointerId: 7, x: 2, y: 9 }],
      changedTouches: [{ pointerId: 12, x: 22, y: 9 }],
    })
    touch.cancel({})
    expect(frames.at(-1)).toEqual({ kind: 'cancel', touches: [], changedTouches: [{ pointerId: 7, x: 2, y: 9 }] })
    expect(zoom).toHaveBeenCalledOnce()
    fire('unload')
  })

  it('cancels active gestures on hide, a changed origin, folding and remount without replaying late events', async () => {
    const { page, fire, answer } = fixture()
    const surface = page.mount('#scene', create, () => {})
    const events: string[] = []
    const touch = surface.bindTouch({
      input(kind, x, y, id) {
        events.push(`${kind}/${id}/${x}/${y}`)
      },
    })
    expect(() => surface.bindTouch({})).toThrow(/twice/)
    fire('ready')
    await answer(0)
    touch.start(local(1, 1, 3))
    touch.start(local(2, 5, 6))
    fire('hide')
    fire('show')
    touch.start(local(7, 7, 8))
    touch.end(local(1, 3, 5))
    await answer(1)
    touch.start(local(2, 6, 7))
    fire('resize')
    await answer(2, { left: 45 })
    touch.end(local(2, 6, 7))
    touch.start(local(3, 7, 11))
    page.refresh()
    await answer(3, { height: 0 })
    touch.start(local(4, 0, 0))
    page.refresh()
    await answer(4)
    touch.start(local(4, 8, 12))
    surface.remount()
    await answer(5)
    touch.end(local(4, 9, 12))
    touch.start(local(5, 10, 12))
    touch.dispose()
    touch.end(local(5, 10, 12))
    const replacement = surface.bindTouch({ input: kind => events.push(kind) })
    replacement.start(local(6, 2, 3))
    fire('unload')
    replacement.end(local(6, 2, 3))
    expect(events).toEqual([
      'start/1/1/3',
      'cancel/1/1/3',
      'start/2/6/7',
      'cancel/2/6/7',
      'start/3/7/11',
      'cancel/3/7/11',
      'start/4/8/12',
      'cancel/4/8/12',
      'start/5/10/12',
      'cancel/5/10/12',
      'start',
      'cancel',
    ])
  })

  it('cancels a batch that remounts synchronously from its first contact', async () => {
    const { page, fire, answer } = fixture()
    const renderer = { ...create(), dispose: vi.fn() }
    const surface = page.mount('#scene', () => renderer, () => {})
    const batch = vi.fn()
    const phases: string[] = []
    const touch = surface.bindTouch({
      multiTouch: true,
      input(kind, _x, _y, id) {
        phases.push(`${kind}:${id}`)
        if (kind === 'start') {
          surface.remount()
          expect(renderer.dispose).not.toHaveBeenCalled()
        }
      },
      touchInput: batch,
    })
    fire('ready')
    await answer(0)
    touch.start({ changedTouches: [{ identifier: 1, x: 2, y: 3 }, { identifier: 8, x: 30, y: 40 }] })
    expect(phases).toEqual(['start:1', 'cancel:1'])
    expect(batch).toHaveBeenCalledExactlyOnceWith({
      kind: 'cancel',
      touches: [],
      changedTouches: [{ pointerId: 1, x: 2, y: 3 }],
    })
    expect(renderer.dispose).toHaveBeenCalledOnce()
    await answer(1)
    fire('unload')
  })

  it('rejects pending and reentrant layout input, cancelling a terminal event without using a stale origin', async () => {
    const { page, fire, answer } = fixture()
    let duringLayout: (() => void) | undefined
    const surface = page.mount('#scene', create, () => () => duringLayout?.())
    const input = vi.fn()
    const touch = surface.bindTouch({ input })
    fire('ready')
    await answer(0)
    touch.start(local(1, 2, 3))
    fire('resize')
    touch.start(local(2, 7, 9))
    touch.end({ changedTouches: [{ identifier: 1, clientX: 64, clientY: 24 }] })
    duringLayout = () => touch.start(local(3, 9, 11))
    await answer(1, { left: 60, width: 200 })
    touch.end(local(3, 11, 13))
    touch.start({ changedTouches: [{ identifier: 1, clientX: 64, clientY: 24 }] })
    page.refresh()
    await answer(2, { left: 60, width: 200 })
    touch.end(local(1, 12, 15))
    expect(input.mock.calls.map(([kind, x, y, id]) => [kind, x, y, id])).toEqual([
      ['start', 2, 3, 1],
      ['cancel', 2, 3, 1],
      ['start', 4, 4, 1],
      ['end', 12, 15, 1],
    ])
    fire('unload')
  })

  it.each([
    { phase: 'move', refreshFirst: false },
    { phase: 'end', refreshFirst: false },
    { phase: 'end', refreshFirst: true },
  ] as const)('keeps a coherent batch across queued $phase (refresh first: $refreshFirst)', async ({ phase, refreshFirst }) => {
    const { page, fire, answer } = fixture()
    const surface = page.mount('#scene', create, () => {})
    const frames: MiniGameTouchFrame[] = []
    const touch = surface.bindTouch({
      input(kind) {
        if (kind === 'start') {
          if (refreshFirst) {
            page.refresh()
          }
          touch[phase](local(1, 18, 25))
          if (!refreshFirst) {
            page.refresh()
          }
        }
      },
      touchInput: frame => frames.push(frame),
    })
    fire('ready')
    await answer(0)
    touch.start(local(1, 9, 12))
    await answer(1)
    touch.end({ changedTouches: [{ identifier: 1 }] })
    expect(frames.map(({ kind, changedTouches }) => ({ kind, changedTouches }))).toEqual([
      { kind: 'start', changedTouches: [{ pointerId: 1, x: 9, y: 12 }] },
      { kind: phase === 'end' ? 'cancel' : 'end', changedTouches: [{ pointerId: 1, x: 9, y: 12 }] },
    ])
    fire('unload')
  })

  it('cancels every active touch and detaches when remount cleanup throws', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const report = vi.fn()
    const cancelled: number[] = []
    const releaseError = new Error('scene release')
    const touchError = new Error('gesture cancel')
    const surface = page.mount('#scene', create, () => ({
      dispose() {
        throw releaseError
      },
    }), report)
    const touch = surface.bindTouch({
      multiTouch: true,
      input(kind, _x, _y, id) {
        if (kind === 'cancel') {
          cancelled.push(id)
          if (id === 1) {
            throw touchError
          }
        }
      },
    })
    fire('ready')
    await answer(0)
    touch.start(local(1, 2, 3))
    touch.start(local(2, 5, 6))
    surface.remount()
    expect(cancelled).toEqual([1, 2])
    expect(report).toHaveBeenCalledOnce()
    expect(report.mock.calls[0]![0]).toBeInstanceOf(AggregateError)
    expect(report.mock.calls[0]![0].errors).toEqual([touchError, releaseError])
    expect(queryCount()).toBe(1)
    expect(() => surface.bindTouch({})).toThrow(/released/)
    touch.reset()
    touch.dispose()
    expect(cancelled).toEqual([1, 2])
    fire('unload')
  })
})

describe('createGraphicsPage', () => {
  it.each([0, -1, NaN, Infinity])('rejects maxPixelRatio %s before registering page hooks', (maxPixelRatio) => {
    const register = vi.fn()
    const hooks = { onReady: register, onShow: register, onHide: register, onUnload: register, onResize: register }
    expect(() => createGraphicsPage(hooks, { maxPixelRatio })).toThrow(new RangeError('maxPixelRatio must be positive and finite'))
    expect(register).not.toHaveBeenCalled()
  })

  it('caps the renderer pixel ratio at a positive fraction without changing logical dimensions', async () => {
    const node = { width: 300, height: 150, getContext: () => null }
    const { page, fire } = fixture(undefined, {
      maxPixelRatio: 0.75,
      resolveCanvas: () => ({ node, width: 120, height: 80, pixelRatio: 3 }),
    })
    const renderer = { resize: vi.fn(), render: vi.fn() }
    page.mount('#canvas', () => renderer, () => {})
    fire('ready')
    await Promise.resolve()
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 0.75)
    fire('unload')
  })

  it('keeps one renderer per canvas and only applies current visible layout measurements', async () => {
    const { page, fire, answer } = fixture()
    const sizes: SceneSize[] = []
    const create = vi.fn(() => ({ resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }))
    const touch = page.mount('#ticket', create, () => size => sizes.push(size))

    fire('show')
    fire('ready')
    fire('resize')
    await answer(1, { width: 180 })
    await answer(0)
    expect(sizes).toEqual([{ width: 180, height: 80, pixelRatio: 2 }])
    expect(touch.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 14, y: 7 })

    fire('resize')
    fire('hide')
    await answer(2, { width: 200 })
    expect(touch.point({ changedTouches: [{ x: 8, y: 7 }] })).toBeUndefined()
    fire('show')
    await answer(3, { width: 100 })
    expect(create).toHaveBeenCalledTimes(1)
    expect(sizes.at(-1)).toEqual({ width: 100, height: 80, pixelRatio: 2 })
    expect(touch.point({ changedTouches: [{ x: 8, y: 7 }] })).toEqual({ x: 8, y: 7 })
    fire('unload')
    expect(create.mock.results[0]!.value.dispose).toHaveBeenCalledOnce()
  })

  it('remounts only the replaced canvas and disregards replies for the disposed scene', async () => {
    const { page, fire, answer } = fixture()
    const trace: string[] = []
    const renderer = (id: string) => ({
      resize: vi.fn(),
      render: vi.fn(),
      dispose: () => { trace.push(`renderer:${id}`) },
    })
    const old = renderer('old')
    const replacement = renderer('new')
    const newNode = { width: 300, height: 150, getContext: () => null }
    const create = vi.fn().mockReturnValueOnce(old).mockReturnValueOnce(replacement)
    const setup = (scene: ReturnType<typeof renderer>) => ({
      dispose: () => { trace.push(scene === old ? 'scene:old' : 'scene:new') },
    })
    const surface = page.mount('#replaced', create, setup)
    fire('ready')
    await answer(0)
    fire('resize')
    surface.remount()
    expect(trace).toEqual(['scene:old', 'renderer:old'])
    expect(surface.point({ changedTouches: [{ x: 12, y: 10 }] })).toBeUndefined()
    await answer(1, { width: 150 })
    await answer(2, { node: newNode, width: 0 })
    expect(old.render).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()

    fire('resize')
    await answer(3, { node: newNode, left: 42, top: 25 })
    expect(create).toHaveBeenLastCalledWith(newNode)
    expect(replacement.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 2)
    expect(replacement.render).toHaveBeenCalledOnce()
    expect(surface.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 2, y: 2 })
    fire('unload')
    surface.remount()
    expect(trace).toEqual(['scene:old', 'renderer:old', 'scene:new', 'renderer:new'])
  })

  it('waits for a hidden page to show before measuring the remounted canvas', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const setup = vi.fn()
    const surface = page.mount('#covered', () => ({ resize() {}, render() {} }), setup)
    fire('ready')
    await answer(0)
    fire('hide')
    surface.remount()
    expect(queryCount()).toBe(1)
    fire('show')
    await answer(1)
    expect(setup).toHaveBeenCalledTimes(2)
    fire('unload')
  })

  it.each(['create', 'setup', 'resize', 'layout', 'render'])('releases obsolete resources after %s returns', async (phase) => {
    const { page, fire, answer, queryCount } = fixture()
    const trace: string[] = []
    const onError = vi.fn()
    let remountAndCheckPoint: () => boolean
    function replace(activePhase: string) {
      trace.push(activePhase)
      if (phase === activePhase) {
        trace.push('begin')
        trace.push(remountAndCheckPoint() ? 'still drawable' : 'invalidated')
        trace.push('end')
        if (activePhase === 'render') {
          throw new Error('obsolete render')
        }
      }
    }
    const old = {
      resize: () => replace('resize'),
      render: () => replace('render'),
      dispose: () => trace.push(`renderer dispose at query ${queryCount()}`),
    }
    const newRender = vi.fn()
    const surface = page.mount('#reentrant', vi.fn()
      .mockImplementationOnce(() => {
        replace('create')
        return old
      })
      .mockReturnValueOnce({ resize() {}, render: newRender }), (scene) => {
      if (scene === old) {
        replace('setup')
        return {
          layout: () => replace('layout'),
          dispose: () => trace.push(`scene dispose at query ${queryCount()}`),
        }
      }
    }, onError)
    remountAndCheckPoint = () => {
      surface.remount()
      return surface.point({ changedTouches: [{ x: 3, y: 4 }] }) !== undefined
    }
    fire('ready')
    await answer(0)
    const phases = ['create', 'setup', 'resize', 'layout', 'render']
    expect(trace).toEqual([
      ...phases.slice(0, phases.indexOf(phase) + 1),
      'begin',
      'invalidated',
      'end',
      ...(phase === 'create' ? [] : ['scene dispose at query 1']),
      'renderer dispose at query 1',
    ])
    await answer(1)
    expect(newRender).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()
    fire('unload')
  })

  it.each(['remount', 'unload', 'failure'])('defers release to the outer layout when nested render triggers %s', async (action) => {
    const { page, fire, answer, queryCount } = fixture()
    const trace: string[] = []
    const onError = vi.fn()
    const replacementRender = vi.fn()
    const siblingRender = vi.fn()
    const renderError = new Error('nested render failed')
    let remount: () => void
    const old = {
      resize() {},
      render() {
        trace.push('render begin')
        if (action !== 'failure') {
          remount()
          if (action === 'unload') {
            fire('unload')
          }
        }
        trace.push('render end')
        if (action === 'failure') {
          throw renderError
        }
      },
      dispose: () => trace.push('renderer dispose'),
    }
    const create = vi.fn().mockReturnValueOnce(old).mockReturnValue({ resize() {}, render: replacementRender })
    remount = page.mount('#nested', create, scene => scene === old
      ? {
          layout() {
            trace.push('layout begin')
            page.update(() => {})
            trace.push('layout end')
          },
          dispose: () => trace.push('scene dispose'),
        }
      : undefined, onError).remount
    page.mount('#sibling', () => ({
      resize() {},
      render: siblingRender,
      dispose: () => trace.push('sibling dispose'),
    }), () => {})
    fire('ready')
    await answer(1)
    await answer(0)
    expect(trace).toEqual([
      'layout begin',
      'render begin',
      'render end',
      'layout end',
      'scene dispose',
      'renderer dispose',
      ...(action === 'unload' ? ['sibling dispose'] : []),
    ])
    if (action === 'remount') {
      await answer(2)
      expect(replacementRender).toHaveBeenCalledOnce()
    }
    else {
      expect(queryCount()).toBe(2)
      expect(siblingRender).toHaveBeenCalledTimes(action === 'unload' ? 1 : 2)
    }
    if (action === 'failure') {
      expect(onError).toHaveBeenCalledExactlyOnceWith(renderError)
    }
    else {
      expect(onError).not.toHaveBeenCalled()
    }
    fire('unload')
  })

  it('reports a real cleanup error after unload from render without reviving a stale result', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const cleanupError = new Error('renderer cleanup failed')
    const siblingCleanup = vi.fn()
    const onError = vi.fn()
    page.mount('#nested-unload', () => ({
      resize() {},
      render() {
        fire('unload')
        throw new Error('obsolete render')
      },
      dispose() { throw cleanupError },
    }), () => {}, onError)
    page.mount('#sibling', () => ({ resize() {}, render() {}, dispose: siblingCleanup }), () => {})
    fire('ready')
    await answer(1)
    await answer(0)
    expect(onError).toHaveBeenCalledExactlyOnceWith(cleanupError)
    expect(siblingCleanup).toHaveBeenCalledOnce()
    expect(queryCount()).toBe(2)
  })

  it('checks that the measurement still owns the canvas after reading window info', async () => {
    let remount: () => void
    const { page, fire, answer } = fixture(vi.fn()
      .mockImplementationOnce(() => {
        remount()
        return { pixelRatio: 2 }
      })
      .mockReturnValue({ pixelRatio: 2 }))
    const create = vi.fn(() => ({ resize() {}, render() {} }))
    const surface = page.mount('#host-reentry', create, () => {})
    remount = surface.remount
    const replacement = { width: 2, height: 2, getContext: () => null }

    fire('ready')
    await answer(0)
    await answer(1, { node: replacement })
    expect(create).toHaveBeenCalledExactlyOnceWith(replacement)
    fire('unload')
  })

  it('does not query a replacement if deferred setup cleanup fails', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const error = new Error('deferred cleanup failed')
    const disposeRenderer = vi.fn()
    const onError = vi.fn()
    const surface = page.mount('#failed-candidate', () => ({
      resize() {},
      render() {},
      dispose: disposeRenderer,
    }), () => {
      surface.remount()
      return {
        dispose() { throw error },
      }
    }, onError)
    fire('ready')
    await answer(0)
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(disposeRenderer).toHaveBeenCalledOnce()
    expect(queryCount()).toBe(1)
    fire('unload')
  })

  it('reports an active setup error even when setup queued a newer measurement', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const renderer = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
    const setupError = new Error('setup failed')
    const onError = vi.fn()
    const surface = page.mount('#failed-setup', () => renderer, () => {
      page.refresh()
      throw setupError
    }, onError)
    fire('ready')
    await answer(0)
    await answer(1)
    expect(onError).toHaveBeenCalledExactlyOnceWith(setupError)
    expect(renderer.dispose).toHaveBeenCalledOnce()
    expect(renderer.render).not.toHaveBeenCalled()
    surface.remount()
    expect(queryCount()).toBe(2)
    fire('unload')
  })

  it('reports both cleanup failures without starting a replacement while releasing the scene', async () => {
    const { page, fire, answer, queryCount } = fixture()
    const setupError = new Error('scene cleanup failed')
    const rendererError = new Error('renderer cleanup failed')
    const onError = vi.fn()
    const surface = page.mount('#failed-release', () => ({
      resize() {},
      render() {},
      dispose() { throw rendererError },
    }), () => ({
      dispose() {
        page.refresh()
        surface.remount()
        throw setupError
      },
    }), onError)
    fire('ready')
    await answer(0)
    surface.remount()
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ errors: [setupError, rendererError] }))
    surface.remount()
    expect(queryCount()).toBe(1)
    fire('unload')
  })

  it('releases all renderers on unload even if scene cleanup throws', async () => {
    const { page, fire, answer } = fixture()
    const error = new Error('cleanup failed')
    const one = vi.fn()
    const two = vi.fn()
    page.mount('#one', () => ({ resize() {}, render() {}, dispose: one }), () => ({
      dispose() { throw error },
    }))
    page.mount('#two', () => ({ resize() {}, render() {}, dispose: two }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)

    expect(() => fire('unload')).toThrow(error)
    expect(one).toHaveBeenCalledOnce()
    expect(two).toHaveBeenCalledOnce()
  })

  it('defers a collapsed canvas until it has a drawable layout', async () => {
    const { page, fire, answer } = fixture()
    const renderer = { resize: vi.fn(), render: vi.fn() }
    const create = vi.fn(() => renderer)
    const onError = vi.fn()
    const surface = page.mount('#collapsed', create, () => {}, onError)

    fire('ready')
    await answer(0, { width: 0 })
    expect(create).not.toHaveBeenCalled()
    expect(onError).not.toHaveBeenCalled()

    page.refresh()
    await answer(1)
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 2)
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(surface.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 14, y: 7 })
    fire('unload')
  })

  it('skips a collapsed layer without disturbing siblings and resumes it without resetting its bitmap', async () => {
    const { page, fire, answer } = fixture()
    const renderer = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
    const create = vi.fn(() => renderer)
    const layout = vi.fn()
    const surface = page.mount('#folding', create, () => layout)
    const sibling = vi.fn()
    page.mount('#fixed', () => ({ resize() {}, render: sibling }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)

    fire('resize')
    await answer(2, { height: 0 })
    await answer(3)
    page.update(() => {})
    expect(renderer.render).toHaveBeenCalledOnce()
    expect(sibling).toHaveBeenCalledTimes(3)
    expect(renderer.dispose).not.toHaveBeenCalled()
    expect(surface.point({ changedTouches: [{ x: 14, y: 7 }] })).toBeUndefined()

    page.refresh()
    fire('resize')
    await answer(6, { left: 42, top: 25 })
    await answer(7)
    await answer(4, { width: 0 })
    await answer(5)
    expect(create).toHaveBeenCalledOnce()
    expect(renderer.resize).toHaveBeenCalledExactlyOnceWith(120, 80, 2)
    expect(layout).toHaveBeenCalledOnce()
    expect(renderer.render).toHaveBeenCalledTimes(2)
    expect(surface.point({ changedTouches: [{ clientX: 44, clientY: 27 }] })).toEqual({ x: 2, y: 2 })
    fire('unload')
    expect(renderer.dispose).toHaveBeenCalledOnce()
  })

  it.each([{ node: null, width: 0 }, { height: -1, width: 0 }, { height: Number.NaN, width: 0 }])(
    'reports an invalid query even when a measured dimension is zero (%j)',
    async (invalidLayout) => {
      const { page, fire, answer, queryCount } = fixture()
      const create = vi.fn(() => ({ resize: vi.fn(), render: vi.fn() }))
      const onError = vi.fn()
      const surface = page.mount('#invalid', create, () => {}, onError)

      fire('ready')
      await answer(0, invalidLayout)
      expect(onError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: expect.stringContaining('#invalid') }))
      expect(create).not.toHaveBeenCalled()
      surface.remount()
      expect(queryCount()).toBe(1)
      fire('unload')
    },
  )

  it('disposes a failed layer without affecting siblings and never mounts after unload', async () => {
    const { page, fire, answer } = fixture()
    const dispose = vi.fn()
    const error = new Error('bad mesh')
    const onError = vi.fn()
    const render = vi.fn()
    page.mount('#3d', () => ({ resize() {}, render, dispose }), () => {
      throw error
    }, onError)
    page.mount('#2d', () => ({ resize() {}, render }), () => {})
    const late = vi.fn(() => ({ resize() {}, render }))
    page.mount('#late', late, () => {})

    fire('ready')
    await answer(0)
    expect(dispose).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledWith(error)
    await answer(1)
    expect(render).toHaveBeenCalledOnce()
    fire('unload')
    await answer(2)
    expect(late).not.toHaveBeenCalled()
  })

  it('releases a layer that fails during a redraw and continues to draw the other layer', async () => {
    const { page, fire, answer } = fixture()
    const lost = new Error('context lost')
    const dispose = vi.fn()
    const error = vi.fn()
    const render = vi.fn().mockImplementationOnce(() => {}).mockImplementation(() => {
      throw lost
    })
    const sibling = vi.fn()
    page.mount('#3d', () => ({ resize() {}, render, dispose }), () => {}, error)
    page.mount('#2d', () => ({ resize() {}, render: sibling }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)
    page.update(() => {})
    page.update(() => {})
    expect(dispose).toHaveBeenCalledOnce()
    expect(error).toHaveBeenCalledWith(lost)
    expect(sibling).toHaveBeenCalledTimes(3)
  })

  it.each([0, 32])('paints a nested animate(%s) before it returns to the caller', async (duration) => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const drawn: string[] = []
    let state = 'initial'
    page.mount('#canvas', () => ({
      resize() {},
      render: () => drawn.push(state),
    }), () => {})
    fire('ready')
    await answer(0)
    page.animate(48, (progress) => {
      if (progress > 0) {
        page.animate(duration, () => {
          state = 'inner'
        })
        drawn.push('returned')
        state = 'outer'
      }
    })
    drawn.length = 0
    vi.advanceTimersByTime(16)
    expect(drawn).toEqual(['inner', 'returned', 'outer'])
    fire('unload')
  })

  it('plays sprites and progress animations on one page clock, without advancing a hidden page', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const sprite = new Sprite2D({ width: 8, height: 4 })
    const frames: [number | undefined, number][] = []
    let progress = 0
    let ticker!: GraphicsSceneAssets
    page.mount('#sprite', () => ({
      resize() {},
      render: () => frames.push([sprite.frame?.x, progress]),
    }), (_, assets) => {
      ticker = assets
    })
    fire('ready')
    await answer(0)
    const animation = createSpriteAnimation(sprite, sliceSpriteSheet(sprite.image, 2), {
      ticker,
      fps: 62.5,
      loop: false,
    })
    animation.play()
    page.animate(48, (value) => {
      progress = value
    })
    expect(vi.getTimerCount()).toBe(1)
    const frameCount = frames.length
    vi.advanceTimersByTime(16)
    expect(frames.slice(frameCount)).toEqual([[0, 1 / 3]])
    fire('hide')
    vi.advanceTimersByTime(1000)
    expect(frames).toHaveLength(frameCount + 1)
    expect(vi.getTimerCount()).toBe(0)
    fire('show')
    await answer(1)
    vi.advanceTimersByTime(16)
    expect(frames.at(-1)).toEqual([0, 2 / 3])
    vi.advanceTimersByTime(16)
    expect(frames.at(-1)).toEqual([4, 1])
    vi.advanceTimersByTime(16)
    expect(animation.playing).toBe(false)
    expect(vi.getTimerCount()).toBe(0)

    const beforeSeek = frames.length
    animation.seek(0)
    page.invalidate()
    page.invalidate()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(16)
    expect(frames.slice(beforeSeek)).toEqual([[0, 1]])
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('suspends only the collapsed scene and restarts its first frame at zero', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const folding = vi.fn()
    const fixed = vi.fn()
    let foldedAssets!: GraphicsSceneAssets
    let cancelFixed!: () => void
    const create = () => ({ resize() {}, render() {} })
    page.mount('#folding', create, (_, assets) => {
      foldedAssets = assets
      assets.onFrame(folding)
    })
    page.mount('#fixed', create, (_, assets) => {
      cancelFixed = assets.onFrame(fixed)
    })
    fire('ready')
    await answer(0)
    await answer(1)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(32)
    expect(folding.mock.calls).toEqual([[0], [0.016]])
    expect(fixed.mock.calls).toEqual([[0], [0.016]])

    fire('resize')
    await answer(2, { height: 0 })
    await answer(3)
    vi.advanceTimersByTime(32)
    expect(folding).toHaveBeenCalledTimes(2)
    expect(fixed.mock.calls).toEqual([[0], [0.016], [0.016], [0.016]])
    cancelFixed()
    foldedAssets.invalidate()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)

    fire('resize')
    await answer(4)
    await answer(5)
    vi.advanceTimersByTime(32)
    expect(folding.mock.calls).toEqual([[0], [0.016], [0], [0.016]])
    expect(fixed).toHaveBeenCalledTimes(4)
    fire('unload')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not catch up progress after a background gap or complete a retired canvas animation', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    let progress = 0
    const clips: number[][] = []
    const render = vi.fn(() => progress)
    const complete = vi.fn()
    const surface = page.mount('#clip', () => ({
      resize() {},
      render,
    }), (_, assets) => {
      const values: number[] = []
      clips.push(values)
      animateProgress(assets, 0.064, (value) => {
        progress = value
        values.push(value)
      }, { onComplete: complete })
    })
    fire('ready')
    await answer(0)
    vi.advanceTimersByTime(32)
    expect(clips).toEqual([[0, 0.25]])

    fire('hide')
    vi.advanceTimersByTime(10_000)
    expect(clips).toEqual([[0, 0.25]])
    fire('show')
    await answer(1)
    vi.advanceTimersByTime(32)
    expect(clips).toEqual([[0, 0.25, 0.25, 0.5]])
    expect(complete).not.toHaveBeenCalled()

    surface.remount()
    await answer(2)
    vi.advanceTimersByTime(80)
    expect(clips).toEqual([[0, 0.25, 0.25, 0.5], [0, 0.25, 0.5, 0.75, 1]])
    expect(render).toHaveLastReturnedWith(1)
    expect(complete).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('clears due cues and completion when a cue replaces the animated canvas', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const events: string[] = []
    const surface = page.mount('#clip', () => ({ resize() {}, render() {} }), (_, assets) => {
      if (events.length) {
        return
      }
      animateProgress(assets, 0.016, () => {}, {
        cues: [
          {
            at: 0.5,
            run() {
              events.push('replace')
              surface.remount()
            },
          },
          { at: 1, run() { events.push('late') } },
        ],
        onComplete: () => events.push('done'),
      })
    })
    fire('ready')
    await answer(0)
    vi.advanceTimersByTime(32)
    await answer(1)
    vi.advanceTimersByTime(32)
    expect(events).toEqual(['replace'])
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('cancels retired callbacks during a frame without touching the new scope or the next canvas', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const oldSibling = vi.fn()
    const newFrame = vi.fn(() => false as const)
    const otherCanvas = vi.fn(() => false as const)
    let oldAssets: GraphicsSceneAssets | undefined
    let oldCancel!: () => void
    const create = () => ({ resize() {}, render() {} })
    const layer = page.mount('#replaceable', create, (_, assets) => {
      if (oldAssets) {
        assets.onFrame(newFrame)
        return
      }
      oldAssets = assets
      assets.onFrame(() => {
        layer.remount()
      })
      oldCancel = assets.onFrame(oldSibling)
    })
    page.mount('#stable', create, (_, assets) => {
      assets.onFrame(otherCanvas)
    })
    fire('ready')
    await answer(0)
    await answer(1)
    vi.advanceTimersByTime(16)
    expect(oldSibling).not.toHaveBeenCalled()
    expect(otherCanvas).toHaveBeenCalledExactlyOnceWith(0)
    expect(newFrame).not.toHaveBeenCalled()
    await answer(2)
    oldCancel()
    vi.advanceTimersByTime(16)
    expect(newFrame).toHaveBeenCalledExactlyOnceWith(0)
    const stale = vi.fn()
    oldAssets?.onFrame(stale)
    oldAssets?.invalidate()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(32)
    expect(stale).not.toHaveBeenCalled()
    fire('unload')
  })

  it('routes a frame error through the owning scene and still draws the other canvas', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const error = new Error('scene frame failed')
    const onError = vi.fn()
    const dispose = vi.fn()
    const neverCalled = vi.fn()
    const otherDraw = vi.fn()
    page.mount('#broken', () => ({ resize() {}, render() {}, dispose }), (_, assets) => {
      assets.onFrame(() => {
        throw error
      })
      assets.onFrame(neverCalled)
    }, onError)
    page.mount('#healthy', () => ({ resize() {}, render: otherDraw }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)
    vi.advanceTimersByTime(16)
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(dispose).toHaveBeenCalledOnce()
    expect(neverCalled).not.toHaveBeenCalled()
    expect(otherDraw).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('surfaces a throwing canvas error handler after the other frame callbacks and draw', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const report = new Error('report failed')
    const healthy = vi.fn()
    const after = vi.fn(() => false as const)
    const siblingDraw = vi.fn()
    let remountBroken!: () => void
    page.mount('#healthy', () => ({ resize() {}, render: siblingDraw }), (_, assets) => {
      assets.onFrame((seconds) => {
        healthy(seconds)
        remountBroken()
      })
    })
    const onError = vi.fn(() => {
      throw report
    })
    const cleanupError = new Error('dispose failed')
    remountBroken = page.mount('#broken', () => ({
      resize() {},
      render() {},
      dispose() { throw cleanupError },
    }), () => {}, onError).remount
    fire('ready')
    await answer(0)
    await answer(1)
    page.onFrame(after)
    expect(() => vi.advanceTimersByTime(16)).toThrow(report)
    expect(onError).toHaveBeenCalledExactlyOnceWith(cleanupError)
    expect(after).toHaveBeenCalledExactlyOnceWith(0)
    expect(siblingDraw).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(16)
    expect(healthy.mock.calls).toEqual([[0], [0.016]])
    expect(siblingDraw).toHaveBeenCalledTimes(3)
    fire('unload')
  })

  it('does not dispatch a sibling in the retired frame when a listener hides and shows the page', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const events: string[] = []
    page.mount('#canvas', () => ({
      resize() {},
      render: () => events.push('draw'),
    }), () => {})
    fire('ready')
    await answer(0)
    page.onFrame(() => {
      events.push('first')
      fire('hide')
      fire('show')
      return false
    })
    page.onFrame((seconds) => {
      events.push(`sibling:${seconds}`)
      return false
    })
    events.length = 0
    vi.advanceTimersByTime(16)
    expect(events).toEqual(['first'])
    await answer(1)
    vi.advanceTimersByTime(16)
    expect(events).toEqual(['first', 'draw', 'sibling:0', 'draw'])
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('does not draw the next canvas in a retired frame after the first renderer hides and shows the page', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const drawn: string[] = []
    let reenter = false
    page.mount('#first', () => ({
      resize() {},
      render() {
        drawn.push('first')
        if (reenter) {
          reenter = false
          fire('hide')
          fire('show')
        }
      },
    }), () => {})
    page.mount('#second', () => ({
      resize() {},
      render: () => drawn.push('second'),
    }), () => {})
    fire('ready')
    await answer(0)
    await answer(1)
    drawn.length = 0
    reenter = true
    page.invalidate()
    vi.advanceTimersByTime(16)
    expect(drawn).toEqual(['first'])
    await answer(2)
    await answer(3)
    expect(drawn).toEqual(['first', 'first', 'second'])
    fire('unload')
  })

  it.each(['frame', 'animate', 'loop', 'completion'])('defers disposal until the %s callback returns', async (source) => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const events: string[] = []
    page.mount('#canvas', () => ({
      resize() {},
      render: () => events.push('draw'),
      dispose: () => events.push('dispose'),
    }), () => {})
    fire('ready')
    await answer(0)
    function unload() {
      fire('unload')
      events.push('unload returned')
    }
    if (source === 'frame') {
      page.onFrame(unload)
    }
    else if (source === 'completion') {
      page.animate(16, () => {}, unload)
    }
    else {
      page[source === 'animate' ? 'animate' : 'loop'](32, (progress) => {
        if (progress !== 0) {
          unload()
        }
      })
    }
    events.length = 0
    const later = vi.fn()
    page.onFrame(later)
    vi.advanceTimersByTime(16)
    page.invalidate()
    page.onFrame(later)
    vi.advanceTimersByTime(32)
    expect(events).toEqual(['unload returned', 'dispose'])
    expect(later).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('retires a throwing frame listener without stopping the next subscriber', () => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    const failure = new Error('frame update failed')
    const sibling = vi.fn(() => false as const)
    page.onFrame(() => {
      throw failure
    })
    page.onFrame(sibling)
    fire('ready')
    expect(() => vi.advanceTimersByTime(16)).toThrow(failure)
    expect(sibling).not.toHaveBeenCalled()
    vi.advanceTimersByTime(16)
    expect(sibling).toHaveBeenCalledExactlyOnceWith(0)
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('defers new subscriptions until the next frame and does not draw after an immediate cancellation', () => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    const events: string[] = []
    const ignored = vi.fn()
    page.onFrame(() => {
      page.onFrame(ignored)()
      page.onFrame((seconds) => {
        events.push(`next:${seconds}`)
        return false
      })
      return false
    })
    expect(vi.getTimerCount()).toBe(0)
    fire('ready')
    vi.advanceTimersByTime(16)
    expect(events).toEqual([])
    vi.advanceTimersByTime(16)
    expect(events).toEqual(['next:0'])
    expect(ignored).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    const cancel = page.onFrame(ignored)
    cancel()
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('retires a registration whose first draw fails without dropping its reentrant replacement', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const slot = createAnimationSlot()
    let broken = false
    const failure = new Error('render')
    const reported = new Error('report')
    const retired = vi.fn()
    const replacement = vi.fn()
    page.mount('#canvas', () => ({
      resize() {},
      render() {
        if (broken) {
          throw failure
        }
      },
    }), () => {}, (error) => {
      expect(error).toBe(failure)
      slot.play(finish => page.animate(32, replacement, finish))
      throw reported
    })
    fire('ready')
    await answer(0)
    try {
      broken = true
      expect(() => slot.play(finish => page.animate(32, retired, finish))).toThrow(reported)
      expect(slot.playing).toBe(true)
      vi.advanceTimersByTime(32)
      expect(retired.mock.calls).toEqual([[0]])
      expect(replacement.mock.calls).toEqual([[0], [0.5], [1]])
      expect(slot.playing).toBe(false)
    }
    finally {
      fire('unload')
    }
  })

  it('pauses both layers, honors each animation start time, and stops idle rendering', async () => {
    vi.useFakeTimers()
    const { page, fire, answer } = fixture()
    const drawn: number[] = []
    let first = 0
    let second = 0
    page.mount('#canvas', () => ({ resize() {}, render: () => drawn.push(first + second) }), () => {})
    fire('ready')
    await answer(0)
    const complete = vi.fn()
    page.animate(64, (progress) => {
      first = progress
    }, complete)
    vi.advanceTimersByTime(8)
    const stopSecond = page.animate(32, (progress) => {
      second = progress
    })
    vi.advanceTimersByTime(8)
    expect(drawn.at(-1)).toBe(0.5)
    fire('hide')
    vi.advanceTimersByTime(200)
    expect(drawn.at(-1)).toBe(0.5)
    stopSecond()
    fire('show')
    await answer(1)
    vi.advanceTimersByTime(48)
    expect(drawn.at(-1)).toBe(1.25)
    expect(complete).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    page.animate(0, (progress) => {
      first = 2 * progress
    })
    expect(drawn.at(-1)).toBe(2.25)
    fire('unload')
  })

  it('uses elapsed frame time through wall-clock changes and page suspension', () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout'] })
    const { page, fire } = fixture()
    const samples: number[] = []
    const complete = vi.fn()
    const hour = 60 * 60 * 1000
    const wallTime = Date.now()
    fire('ready')
    page.animate(64, progress => samples.push(progress), complete)

    vi.advanceTimersByTime(16)
    vi.setSystemTime(wallTime + hour)
    vi.advanceTimersByTime(16)
    vi.setSystemTime(wallTime - hour)
    vi.advanceTimersByTime(16)
    expect(samples).toEqual([0, 0.25, 0.5, 0.75])
    expect(complete).not.toHaveBeenCalled()

    fire('hide')
    vi.advanceTimersByTime(1024)
    expect(samples.at(-1)).toBe(0.75)
    expect(vi.getTimerCount()).toBe(0)
    fire('show')
    vi.advanceTimersByTime(16)
    expect(samples.at(-1)).toBe(1)
    expect(complete).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('does not poison page animations when the clock reports an invalid time', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let now = 0
    vi.stubGlobal('performance', { now: () => now })
    const { page, fire } = fixture()
    const progress: number[] = []
    const finished = vi.fn()
    fire('ready')
    page.animate(32, value => progress.push(value), finished)
    for (const time of [16, NaN, 1000, 1016]) {
      now = time
      vi.advanceTimersByTime(16)
    }
    expect(progress).toEqual([0, 0.5, 0.5, 0.5, 1])
    expect(finished).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it.each([undefined, {}])('can finish animations on a host without a monotonic clock (%j)', (performance) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.stubGlobal('performance', performance)
    const { page, fire } = fixture()
    const samples: number[] = []
    const complete = vi.fn()
    fire('ready')
    page.animate(32, progress => samples.push(progress), complete)

    vi.advanceTimersByTime(32)
    expect(samples).toEqual([0, 0.5, 1])
    expect(complete).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
    fire('unload')
  })

  it('wraps progress on the page clock, resumes from the same phase, and stops without another frame', () => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    const samples: number[] = []
    fire('ready')
    const stop = page.loop(48, progress => samples.push(progress))
    vi.advanceTimersByTime(48)
    expect(samples).toEqual([0, 1 / 3, 2 / 3, 0])
    vi.advanceTimersByTime(16)
    fire('hide')
    vi.advanceTimersByTime(1000)
    expect(samples.at(-1)).toBe(1 / 3)
    expect(vi.getTimerCount()).toBe(0)
    fire('show')
    vi.advanceTimersByTime(16)
    expect(samples.at(-1)).toBe(2 / 3)
    stop()
    stop()
    expect(vi.getTimerCount()).toBe(0)
    page.loop(48, progress => samples.push(progress))
    fire('unload')
    vi.advanceTimersByTime(96)
    expect(samples.at(-1)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, -1, Infinity, Number.NaN])('rejects an invalid loop period (%s) without scheduling work', (period) => {
    vi.useFakeTimers()
    const { page, fire } = fixture()
    fire('ready')
    expect(() => page.loop(period, () => {})).toThrow(RangeError)
    expect(vi.getTimerCount()).toBe(0)
  })
})
