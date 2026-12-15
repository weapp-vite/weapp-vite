import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'

async function verifyAssetDownload(page, origin, platform) {
  const result = await page.evaluate(async ({ origin, platform }) => {
    const { startMiniGame, startAlipayGame, startBaiduGame, startDouyinGame, startXiaohongshuGame, MiniGameDownloadHttpError } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    let assets
    const callbackOnly = platform === 'xhs'
    let downloadRequests = 0
    let imageRequests = 0
    const paths = []
    const progress = []
    const renderer = createRenderer2D(canvas)
    let stop
    let memoryWarning
    const create = (_, context) => {
      assets = context
      return {
        resize: () => renderer.resize(80, 60, 2),
        frame: renderer.render,
        frameMode: 'on-demand',
      }
    }
    const host = {
      getWindowInfo: () => ({ windowWidth: 80, windowHeight: 60, pixelRatio: 2 }),
      createImage() {
        imageRequests++
        return new Image()
      },
      onShow() {},
      offShow() {},
      onHide() {},
      offHide() {},
      getFileSystemManager: () => ({
        readFile(request) {
          if ('encoding' in request) {
            throw new Error('Binary reads must omit encoding')
          }
          if ((platform === 'tt' || platform === 'swan') && ('position' in request || 'length' in request)) {
            throw new Error('This host only provides whole-file reads')
          }
          const { filePath, position = 0, length, success, fail } = request
          void fetch(filePath).then(async (response) => {
            if (platform === 'tt' || platform === 'swan') {
              return response.arrayBuffer()
            }
            const blob = await response.blob()
            return blob.slice(position, length === undefined ? undefined : position + length).arrayBuffer()
          }).then(data => success({ data }), fail)
        },
      }),
      downloadFile({ url, success, fail }) {
        downloadRequests++
        const transport = new AbortController()
        void fetch(url, { signal: transport.signal }).then(async (response) => {
          const body = await response.blob()
          if (platform === 'my' && response.status !== 200) {
            fail({ error: 12, errorMessage: 'Alipay HTTP failure', statusCode: response.status })
            return
          }
          const tempFilePath = URL.createObjectURL(body)
          paths.push(tempFilePath)
          success(platform === 'my' ? { apFilePath: tempFilePath } : { statusCode: response.status, tempFilePath })
        }).catch(fail)
        if (callbackOnly) {
          return { code: 0, data: {}, msg: '' }
        }
        return { abort: () => transport.abort() }
      },
    }
    if (platform === 'custom' || platform === 'my') {
      host.onMemoryWarning = (listener) => {
        memoryWarning = listener
      }
      host.offMemoryWarning = () => {
        memoryWarning = undefined
      }
    }
    async function placeSprite(url) {
      if (callbackOnly) {
        const image = await assets.loadImage({ url })
        renderer.stage.sprite(image, { x: 8, y: 8 })
        renderer.render()
        return
      }
      const path = await assets.downloadAsset(url)
      const { header, image } = await assets.loadBundle({
        header: () => assets.loadBytes(path, { position: 1, length: 3 }),
        image: () => assets.loadImage(path),
      }, { onProgress: ({ loaded, total }) => progress.push([loaded, total]) })
      renderer.stage.sprite(image, { x: 8, y: 8 })
      renderer.render()
      return [...new Uint8Array(header)]
    }
    try {
      if (platform === 'custom') {
        stop = startMiniGame(create, { canvas, host })
      }
      else {
        const sdk = { ...host, getSystemInfoSync: host.getWindowInfo, createCanvas: () => canvas }
        if (callbackOnly) {
          delete sdk.getFileSystemManager
        }
        for (const phase of ['Start', 'Move', 'End', 'Cancel']) {
          sdk[`onTouch${phase}`] = sdk[`offTouch${phase}`] = () => {}
        }
        globalThis[platform] = sdk
        const startGame = { my: startAlipayGame, tt: startDouyinGame, swan: startBaiduGame, xhs: startXiaohongshuGame }[platform]
        stop = startGame(create)
      }
      const header = await placeSprite(`${origin}/tile.png`)
      const context = canvas.getContext('2d')
      const loaded = Array.from(context.getImageData(20, 20, 1, 1).data)
      const missing = await placeSprite(`${origin}/missing.png`).then(
        () => 'unexpected success',
        error => error instanceof MiniGameDownloadHttpError ? error.statusCode : error.message,
      )
      if (memoryWarning) {
        memoryWarning({ level: 10 })
        await assets.loadImage(paths[0])
      }
      // 强制重新绘制，旧画布像素不足以证明场景持有的图片仍可用。
      renderer.render()
      const retained = Array.from(context.getImageData(20, 20, 1, 1).data)
      return { loaded, missing, retained, imageRequests, downloadRequests, header, progress }
    }
    finally {
      stop?.()
      if (platform !== 'custom') {
        delete globalThis[platform]
      }
      paths.forEach(path => URL.revokeObjectURL(path))
    }
  }, { origin, platform })
  assert.deepEqual(result, {
    loaded: [19, 220, 160, 255],
    missing: 404,
    retained: [19, 220, 160, 255],
    imageRequests: platform === 'custom' || platform === 'my' ? 2 : 1,
    downloadRequests: 2,
    header: platform === 'xhs' ? undefined : [80, 78, 71],
    progress: platform === 'xhs' ? [] : [[1, 2], [2, 2]],
  }, `${platform}: native PNG renders and survives failed downloads and cache eviction`)
  console.log(`Downloaded artwork (${platform}): real PNG pixels render; missing image preserves the scene`)
  if (platform === 'custom' || platform === 'my') {
    console.log(`Image cache (${platform}): memory warning reloads the asset without changing pixels of the existing sprite`)
  }
}

export async function verifyDownloadedArtwork(page) {
  const png = await page.evaluate(() => {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 8
    const context = tile.getContext('2d')
    context.fillStyle = '#13dca0'
    context.fillRect(0, 0, 8, 8)
    return tile.toDataURL().split(',')[1]
  })
  const origin = 'https://assets.wevu.test'
  const routePattern = `${origin}/**`
  const respond = route => route.fulfill({
    status: route.request().url().endsWith('/tile.png') ? 200 : 404,
    contentType: 'image/png',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: Buffer.from(png, 'base64'),
  })
  await page.route(routePattern, respond)
  try {
    for (const platform of ['custom', 'tt', 'swan', 'my', 'xhs']) {
      await verifyAssetDownload(page, origin, platform)
    }
  }
  finally {
    await page.unroute(routePattern, respond)
  }
}

export async function verifySharedTextRead(page) {
  const url = 'https://assets.wevu.test/level.json'
  let requests = 0
  const respond = (route) => {
    const revision = ++requests
    return route.fulfill({
      status: revision === 1 ? 503 : 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ revision }),
    })
  }
  await page.route(url, respond)
  try {
    const result = await page.evaluate(async (url) => {
      const { createGameAbortController, startWebGame } = await import('/game.mjs')
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'width: 32px; height: 32px; display: block'
      document.body.append(canvas)
      let assets
      const stop = startWebGame((_, context) => {
        assets = context
        return { resize() {}, frame() {}, frameMode: 'on-demand' }
      }, { canvas })
      try {
        const errors = await Promise.all([
          assets.loadText({ url }).catch(error => error.statusCode),
          assets.loadJson({ url }).catch(error => error.statusCode),
        ])
        const controller = createGameAbortController()
        let parsedObsolete = false
        const obsolete = assets.loadJson({ url }, () => {
          parsedObsolete = true
        }, { signal: controller.signal }).then(() => 'unexpected success', reason => reason)
        const group = assets.loadBundle({ level: () => assets.loadJson({ url }) }, { signal: controller.signal })
          .then(() => 'unexpected success', reason => reason)
        const sharedText = assets.loadText({ url })
        const sharedRevision = assets.loadJson({ url }, value => value.revision)
        controller.abort('left stage')
        const [canceled, canceledBundle, text, metadata] = await Promise.all([obsolete, group, sharedText, sharedRevision])
        const fresh = await assets.loadJson({ url })
        return { errors, canceled, canceledBundle, text, metadata, fresh, parsedObsolete }
      }
      finally {
        stop()
        canvas.remove()
      }
    }, url)
    assert.deepEqual(result, {
      errors: [503, 503],
      canceled: 'left stage',
      canceledBundle: 'left stage',
      text: '{"revision":2}',
      metadata: 2,
      fresh: { revision: 3 },
      parsedObsolete: false,
    }, 'H5 concurrent consumers share a fetch without caching a failed or previous response')
    assert.equal(requests, 3)
    console.log('H5 text assets: canceled JSON skips its decoder and leaves shared Fetch running; failure and fresh reads do not cache')
  }
  finally {
    await page.unroute(url, respond)
  }
}

export async function verifyBoundedImageCache(page) {
  const result = await page.evaluate(async () => {
    const { createGameAbortController, startWebGame } = await import('/game.mjs')
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'width: 80px; height: 80px; display: block'
    document.body.append(canvas)
    let assets
    const stop = startWebGame((_, context) => {
      assets = context
      return { resize() {}, frame() {}, frameMode: 'on-demand' }
    }, { canvas, maxCachedImages: 1 })
    try {
      const ctx = canvas.getContext('2d')
      function pixelSource(color) {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 4, 4)
        return canvas.toDataURL()
      }
      const red = pixelSource('#ff0000')
      const green = pixelSource('#00ff00')
      const controller = createGameAbortController()
      const abandoned = assets.loadImage(red, { signal: controller.signal }).then(() => 'unexpected success', reason => reason)
      const shared = assets.loadImage(red)
      controller.abort('left scene')
      const canceled = await abandoned
      const first = await shared
      const reused = await assets.loadImage(red) === first
      await assets.loadImage(green)
      const reloaded = await assets.loadImage(red) !== first
      ctx.clearRect(0, 0, 4, 4)
      ctx.drawImage(first, 0, 0)
      return { canceled, reused, reloaded, retained: assets.clearImageCache(), pixels: [...ctx.getImageData(2, 2, 1, 1).data] }
    }
    finally {
      stop()
      canvas.remove()
    }
  })
  assert.deepEqual(result, {
    canceled: 'left scene',
    reused: true,
    reloaded: true,
    retained: 1,
    pixels: [255, 0, 0, 255],
  }, 'H5 abandons a single decode waiter while still drawing the shared image after cache eviction')
  console.log('H5 images: canceled waiter preserves the shared native image and its draw pixels')
}

export async function verifyDecodedImageBudget(page) {
  const results = await page.evaluate(async () => {
    const { startWebGame, startMiniGame, startDouyinGame, startAlipayGame, startBaiduGame, startJdGame, startXiaohongshuGame } = await import('/game.mjs')
    const { createScene3D } = await import('/3d.mjs')
    function swatch(size, color) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(0, 0, size, size)
      return canvas.toDataURL()
    }
    const red = swatch(4, '#ff0000')
    const green = swatch(4, '#00ff00')
    const oversized = swatch(8, '#1100ff')
    const starters = { web: startWebGame, wx: startMiniGame, tt: startDouyinGame, my: startAlipayGame, swan: startBaiduGame, jd: startJdGame, xhs: startXiaohongshuGame }
    const observed = []
    for (const [platform, start] of Object.entries(starters)) {
      const canvas = document.createElement('canvas')
      const previous = globalThis[platform]
      let assets
      let stop
      let scene
      let gl
      try {
        if (platform === 'web') {
          canvas.style.cssText = 'width: 40px; height: 40px; display: block'
          document.body.append(canvas)
        }
        else {
          const sdk = {
            createCanvas: () => canvas,
            createImage: () => new Image(),
            getWindowInfo: () => ({ windowWidth: 40, windowHeight: 40, pixelRatio: 1 }),
          }
          sdk.getSystemInfoSync = sdk.getWindowInfo
          for (const event of ['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide']) {
            sdk[`on${event}`] = sdk[`off${event}`] = () => {}
          }
          globalThis[platform] = sdk
        }
        stop = start((_, context) => {
          assets = context
          return { resize() {}, frame() {}, frameMode: 'on-demand' }
        }, { canvas, maxCachedImageBytes: 64 })
        const first = await assets.loadImage(red)
        if (platform === 'web') {
          const glCanvas = document.createElement('canvas')
          scene = createScene3D(glCanvas)
          scene.resize(32, 32)
          scene.plane({ width: 2, height: 2, texture: first })
          scene.render()
          gl = glCanvas.getContext('webgl')
        }
        const large = await assets.loadImage(oversized)
        const preservesSmall = (await assets.loadImage(red)) === first
        const skippedLarge = (await assets.loadImage(oversized)) !== large
        await assets.loadImage(green)
        const evicted = (await assets.loadImage(red)) !== first
        const ctx = canvas.getContext('2d')
        ctx.drawImage(first, 0, 0)
        const pixels = [...ctx.getImageData(2, 2, 1, 1).data]
        let texturePixels
        if (scene && gl) {
          scene.render()
          const rgba = new Uint8Array(4)
          gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
          texturePixels = [...rgba]
        }
        observed.push({ platform, preservesSmall, skippedLarge, evicted, pixels, texturePixels })
      }
      finally {
        scene?.dispose()
        stop?.()
        canvas.remove()
        if (platform !== 'web') {
          if (previous === undefined) {
            delete globalThis[platform]
          }
          else {
            globalThis[platform] = previous
          }
        }
      }
    }
    return observed
  })
  for (const { platform, ...result } of results) {
    assert.deepEqual(result, {
      preservesSmall: true,
      skippedLarge: true,
      evicted: true,
      pixels: [255, 0, 0, 255],
      texturePixels: platform === 'web' ? [255, 0, 0, 255] : undefined,
    }, `${platform}: limits original decoded bytes without invalidating a previously delivered image`)
  }
  console.log(`Decoded-byte budgets: ${results.map(({ platform }) => platform).join(', ')} evict by source size and keep the delivered 2D image/WebGL texture drawable`)
}
