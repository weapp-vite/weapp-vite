import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'

async function verifyAssetDownload(page, origin, platform) {
  const result = await page.evaluate(async ({ origin, platform }) => {
    const { startMiniGame, startAlipayGame, startBaiduGame, startDouyinGame, MiniGameDownloadHttpError } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    let assets
    let imageRequests = 0
    const paths = []
    const progress = []
    const renderer = createRenderer2D(canvas)
    let stop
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
        return { abort: () => transport.abort() }
      },
    }
    async function placeSprite(url) {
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
        for (const phase of ['Start', 'Move', 'End', 'Cancel']) {
          sdk[`onTouch${phase}`] = sdk[`offTouch${phase}`] = () => {}
        }
        globalThis[platform] = sdk
        const startGame = { my: startAlipayGame, tt: startDouyinGame, swan: startBaiduGame }[platform]
        stop = startGame(create)
      }
      const header = await placeSprite(`${origin}/tile.png`)
      const context = canvas.getContext('2d')
      const loaded = Array.from(context.getImageData(20, 20, 1, 1).data)
      const missing = await placeSprite(`${origin}/missing.png`).then(
        () => 'unexpected success',
        error => error instanceof MiniGameDownloadHttpError ? error.statusCode : error.message,
      )
      const retained = Array.from(context.getImageData(20, 20, 1, 1).data)
      return { loaded, missing, retained, imageRequests, header, progress }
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
    imageRequests: 1,
    header: [80, 78, 71],
    progress: [[1, 2], [2, 2]],
  }, `${platform}: imported PNG renders, ranged header matches, and HTTP errors preserve the scene`)
  console.log(`Downloaded artwork (${platform}): downloaded PNG and bytes match; HTTP error body is not decoded`)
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
    for (const platform of ['custom', 'tt', 'swan', 'my']) {
      await verifyAssetDownload(page, origin, platform)
    }
  }
  finally {
    await page.unroute(routePattern, respond)
  }
}
