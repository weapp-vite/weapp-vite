import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'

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
  await page.route(`${origin}/**`, route => route.fulfill({
    status: route.request().url().endsWith('/tile.png') ? 200 : 404,
    contentType: 'image/png',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: Buffer.from(png, 'base64'),
  }))
  const result = await page.evaluate(async (origin) => {
    const { startMiniGame, MiniGameDownloadHttpError } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    let assets
    let imageRequests = 0
    const paths = []
    const renderer = createRenderer2D(canvas)
    const stop = startMiniGame((_, context) => {
      assets = context
      return {
        resize: () => renderer.resize(80, 60, 2),
        frame: renderer.render,
        frameMode: 'on-demand',
      }
    }, {
      canvas,
      host: {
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
            const { filePath, position = 0, length, success, fail } = request
            void fetch(filePath).then(response => response.blob()).then((blob) => {
              return blob.slice(position, length === undefined ? undefined : position + length).arrayBuffer()
            }).then(data => success({ data }), fail)
          },
        }),
        downloadFile({ url, success, fail }) {
          const transport = new AbortController()
          void fetch(url, { signal: transport.signal }).then(async (response) => {
            const tempFilePath = URL.createObjectURL(await response.blob())
            paths.push(tempFilePath)
            success({ statusCode: response.status, tempFilePath })
          }).catch(fail)
          return { abort: () => transport.abort() }
        },
      },
    })
    async function placeSprite(url) {
      const path = await assets.downloadAsset(url)
      const { header, image } = await assets.loadBundle({
        header: () => assets.loadBytes(path, { position: 1, length: 3 }),
        image: () => assets.loadImage(path),
      })
      renderer.stage.sprite(image, { x: 8, y: 8 })
      renderer.render()
      return [...new Uint8Array(header)]
    }
    try {
      const header = await placeSprite(`${origin}/tile.png`)
      const context = canvas.getContext('2d')
      const loaded = Array.from(context.getImageData(20, 20, 1, 1).data)
      const missing = await placeSprite(`${origin}/missing.png`).then(
        () => 'unexpected success',
        error => error instanceof MiniGameDownloadHttpError ? error.statusCode : error.message,
      )
      const retained = Array.from(context.getImageData(20, 20, 1, 1).data)
      return { loaded, missing, retained, imageRequests, header }
    }
    finally {
      stop()
      paths.forEach(path => URL.revokeObjectURL(path))
    }
  }, origin)
  assert.deepEqual(result, {
    loaded: [19, 220, 160, 255],
    missing: 404,
    retained: [19, 220, 160, 255],
    imageRequests: 1,
    header: [80, 78, 71],
  }, 'loads HTTP artwork through the public asset service; even valid PNG bytes in a 404 response are not decoded')
  console.log('Downloaded artwork bundle: named header and image loaders render matching pixels; HTTP errors preserve the scene')
}
