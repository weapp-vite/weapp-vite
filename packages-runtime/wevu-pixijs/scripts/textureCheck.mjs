import assert from 'node:assert/strict'

export async function verifyMeshTextures(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer3D } = await import('/3d.mjs')
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl')
    const renderer = createRenderer3D(canvas)
    renderer.resize(100, 80)

    const art = document.createElement('canvas')
    art.width = 15
    art.height = 10
    const ink = art.getContext('2d')
    const decode = async () => {
      const image = new Image()
      image.src = art.toDataURL()
      await image.decode()
      return image
    }
    ink.fillStyle = '#f00'
    ink.fillRect(0, 0, 15, 5)
    ink.fillStyle = '#00f'
    ink.fillRect(0, 5, 15, 5)
    const image = await decode()
    ink.fillStyle = '#0f0'
    ink.fillRect(0, 0, 15, 10)
    const green = await decode()

    const pixel = (x, y) => {
      const data = new Uint8Array(4)
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data)
      return Array.from(data)
    }
    const rejects = (run, match) => {
      try {
        run()
        return false
      }
      catch (error) {
        return match.test(error.message)
      }
    }
    const triangle = new Float32Array([-1, -1, 1, 0.5, 1, 1, 1, -1, 1, 0.5, 1, 1, 0, 1, 1, 0.5, 1, 1])
    const uvs = new Float32Array([0.5, 0.1, 0.5, 0.1, 0.5, 0.1])
    const rejectsUVLength = rejects(() => renderer.createMesh(triangle, { uvs: uvs.subarray(0, 2) }), /one UV pair/)
    const roof = renderer.createMesh(triangle, { uvs })
    renderer.render([roof])
    const plain = pixel(50, 40)
    roof.texture = image
    renderer.render([roof])
    const crop = pixel(50, 40)
    const firstHandle = gl.getParameter(gl.TEXTURE_BINDING_2D)
    const box = renderer.createBox({ size: [2, 2, 2], color: 0xFFFFFF, texture: image })
    renderer.render([box])
    const boxTop = pixel(50, 51)
    const boxBottom = pixel(50, 28)
    const shared = firstHandle === gl.getParameter(gl.TEXTURE_BINDING_2D)
    art.width = gl.getParameter(gl.MAX_TEXTURE_SIZE) + 1
    art.height = 1
    const oversized = await decode()
    const uploadRejected = rejects(() => {
      roof.texture = oversized
    }, /Could not upload WebGL mesh texture/)
    box.dispose()
    box.dispose()
    const disposedMeshRejected = rejects(() => {
      box.texture = image
    }, /Mesh has been disposed/)
    const invalidReplacement = rejects(() => {
      roof.texture = new Image()
    }, /decoded/)
    renderer.render([roof])
    const retained = pixel(50, 40)
    roof.texture = green
    const previousReleased = firstHandle !== null && !gl.isTexture(firstHandle)
    const solid = renderer.createBox({ color: 0xFF00FF, position: [1.55, 0, 0] })
    renderer.render([roof, solid])
    const swapped = pixel(50, 40)
    const point = renderer.project(solid.position)
    const mixedSolid = pixel(Math.floor(point.x), 40)
    const secondHandle = gl.getParameter(gl.TEXTURE_BINDING_2D)
    roof.texture = undefined
    renderer.render([roof])
    const restored = pixel(50, 40)
    const removedReleased = secondHandle !== null && !gl.isTexture(secondHandle)
    roof.texture = green
    renderer.render([roof])
    const lastHandle = gl.getParameter(gl.TEXTURE_BINDING_2D)
    renderer.dispose()
    const disposedReleased = lastHandle !== null && !gl.isTexture(lastHandle)
    return {
      plain,
      crop,
      boxTop,
      boxBottom,
      retained,
      swapped,
      mixedSolid,
      restored,
      rejectsUVLength,
      shared,
      invalidReplacement,
      uploadRejected,
      disposedMeshRejected,
      previousReleased,
      removedReleased,
      disposedReleased,
      error: gl.getError(),
    }
  })

  assert.deepEqual(result, {
    plain: [128, 255, 255, 255],
    crop: [128, 0, 0, 255],
    boxTop: [255, 0, 0, 255],
    boxBottom: [0, 0, 255, 255],
    retained: [128, 0, 0, 255],
    swapped: [0, 255, 0, 255],
    mixedSolid: [255, 0, 255, 255],
    restored: [128, 255, 255, 255],
    uploadRejected: true,
    disposedMeshRejected: true,
    rejectsUVLength: true,
    shared: true,
    invalidReplacement: true,
    previousReleased: true,
    removedReleased: true,
    disposedReleased: true,
    error: 0,
  }, 'non-power-of-two image UVs, mixing color and texture, upload errors, and GPU cleanup')
  console.log('WebGL mesh texture pixels, sharing, and release passed')
}
