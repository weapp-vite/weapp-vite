import assert from 'node:assert/strict'

export async function verifyOffscreenCapture(page) {
  const result = await page.evaluate(async () => {
    const { captureCanvas, startWebGame } = await import('/game.mjs')
    const screen = document.createElement('canvas')
    screen.style.cssText = 'width: 320px; height: 480px; touch-action: none'
    document.body.append(screen)
    let canvas
    const stop = startWebGame((_, context) => {
      canvas = context.createOffscreenCanvas({ type: '2d', width: 16, height: 8 })
      return { resize() {}, frame() {}, frameMode: 'on-demand' }
    }, { canvas: screen })
    try {
      const source = canvas.getContext('2d')
      source.fillStyle = '#ff0000'
      source.fillRect(0, 0, 8, 8)
      source.fillStyle = '#00ff00'
      source.fillRect(8, 0, 8, 8)
      const jpeg = await captureCanvas(canvas, { as: 'blob', format: 'jpg', quality: 1 })
      const png = await captureCanvas(canvas, {
        as: 'blob',
        viewport: { width: 8, height: 4 },
        frame: { x: 4, y: 0, width: 4, height: 4 },
        output: { width: 4, height: 4 },
      })
      const original = await createImageBitmap(jpeg)
      const cropped = await createImageBitmap(png)
      try {
        const decoded = new OffscreenCanvas(cropped.width, cropped.height).getContext('2d')
        decoded.drawImage(cropped, 0, 0)
        return {
          original: [jpeg.type, original.width, original.height],
          cropped: [png.type, cropped.width, cropped.height],
          cropPixel: Array.from(decoded.getImageData(2, 2, 1, 1).data),
          source: [canvas.width, canvas.height, ...source.getImageData(2, 2, 1, 1).data],
        }
      }
      finally {
        original.close()
        cropped.close()
      }
    }
    finally {
      stop()
      screen.remove()
    }
  })
  assert.deepEqual(result, {
    original: ['image/jpeg', 16, 8],
    cropped: ['image/png', 4, 4],
    cropPixel: [0, 255, 0, 255],
    source: [16, 8, 255, 0, 0, 255],
  }, 'offscreen captures encode the original pixels or a scaled logical crop without changing the source')
}

export async function verifyDataUrlCapture(page) {
  const result = await page.evaluate(async () => {
    const { captureCanvas } = await import('/game.mjs')
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 8
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#38b96f'
    ctx.fillRect(8, 0, 8, 4)
    ctx.fillStyle = '#3444cd'
    ctx.fillRect(8, 4, 8, 4)
    const capture = captureCanvas(canvas, { as: 'data-url' })
    const crop = captureCanvas(canvas, {
      as: 'data-url',
      viewport: { width: 8, height: 4 },
      frame: { x: 4, y: 0, width: 4, height: 2 },
      output: { width: 4, height: 2 },
      createOffscreenCanvas: ({ width, height }) => new OffscreenCanvas(width, height),
    })
    ctx.clearRect(0, 0, 16, 8)
    const image = new Image()
    image.src = await capture
    await image.decode()
    const cropped = new Image()
    cropped.src = await crop
    await cropped.decode()
    const decoded = new OffscreenCanvas(cropped.width, cropped.height).getContext('2d')
    decoded.drawImage(cropped, 0, 0)
    ctx.drawImage(image, 0, 0)
    return {
      image: [image.naturalWidth, image.naturalHeight],
      crop: [cropped.naturalWidth, cropped.naturalHeight, ...decoded.getImageData(2, 1, 1, 1).data],
      transparent: [...ctx.getImageData(2, 2, 1, 1).data],
      colored: [...ctx.getImageData(12, 2, 1, 1).data],
    }
  })
  assert.deepEqual(result, {
    image: [16, 8],
    crop: [4, 2, 56, 185, 111, 255],
    transparent: [0, 0, 0, 0],
    colored: [56, 185, 111, 255],
  }, 'an embeddable data URL preserves the entire frame at the moment of capture')
}

export async function verifyWebGLDataUrlCapture(page) {
  const result = await page.evaluate(async () => {
    const { captureCanvas } = await import('/game.mjs')
    const { createScene3D } = await import('/3d.mjs')
    const canvas = document.createElement('canvas')
    const scene = createScene3D(canvas, { camera: { position: [0, 0, 5] } })
    scene.resize(32, 24, 2)
    const faces = [1, 1, 1, 1, 1, 1]
    scene.box({ position: [0, 1.25, 0], color: 0xFF0000, size: [1.5, 1.5, 1.5], faceShade: faces })
    scene.box({ position: [0, -1.25, 0], color: 0x00FF00, size: [1.5, 1.5, 1.5], faceShade: faces })
    try {
      scene.render()
      const encoded = captureCanvas(canvas, {
        as: 'data-url',
        viewport: { width: 32, height: 24 },
        frame: { x: 14, y: 5, width: 4, height: 4 },
        output: { width: 4, height: 4 },
      })
      const gl = canvas.getContext('webgl')
      const belowCrop = new Uint8Array(4)
      gl.readPixels(32, 13, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, belowCrop)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      const image = new Image()
      image.src = await encoded
      await image.decode()
      const decoded = new OffscreenCanvas(image.width, image.height).getContext('2d')
      decoded.drawImage(image, 0, 0)
      return {
        image: [image.width, image.height, ...decoded.getImageData(2, 2, 1, 1).data],
        source: [canvas.width, canvas.height, gl.getContextAttributes().preserveDrawingBuffer, ...belowCrop],
      }
    }
    finally {
      scene.dispose()
    }
  })
  assert.deepEqual(result, { image: [4, 4, 255, 0, 0, 255], source: [64, 48, false, 0, 255, 0, 255] }, 'WebGL capture copies the top crop before clearing, leaving the original pixels and size unchanged')
  console.log('Data URL preview: Canvas 2D and WebGL crop logical regions into the requested pixel dimensions')
}
