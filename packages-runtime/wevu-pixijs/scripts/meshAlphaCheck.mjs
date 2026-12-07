import assert from 'node:assert/strict'

export async function verifyMeshAlpha(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer3D } = await import('/3d.mjs')
    const canvas = document.createElement('canvas')
    const renderer = createRenderer3D(canvas)
    renderer.resize(40, 40, 1.5)
    const gl = canvas.getContext('webgl')
    const rgba = new Uint8Array(4)
    function triangle(z, r, g, b) {
      return new Float32Array([-2, -2, z, r, g, b, 2, -2, z, r, g, b, 0, 2, z, r, g, b])
    }
    function sample(meshes) {
      renderer.render(meshes)
      gl.readPixels(30, 30, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      return [...rgba]
    }

    const red = renderer.createMesh(triangle(1, 1, 0, 0))
    const green = renderer.createMesh(triangle(-1, 0, 1, 0))
    const blue = renderer.createMesh(triangle(0, 0, 0, 1))
    red.alpha = green.alpha = 0.5
    const overOpaque = sample([red, green, blue])
    const redThenGreen = sample([red, green])
    const greenThenRed = sample([green, red])
    const blendRestored = !gl.isEnabled(gl.BLEND) && gl.getParameter(gl.DEPTH_WRITEMASK) === true
    const retainedDpr = [canvas.width, canvas.height]
    red.alpha = Number.NaN
    const hidden = sample([red, blue])
    red.alpha = undefined
    const opaqueAgain = sample([blue, red])

    const source = document.createElement('canvas')
    source.width = source.height = 2
    const paint = source.getContext('2d')
    // 纹理 alpha 不参与计算；同一张半透明图只使用网格的 alpha。
    paint.fillStyle = '#00ff0040'
    paint.fillRect(0, 0, 2, 2)
    const textured = renderer.createMesh(triangle(0, 1, 1, 1), {
      uvs: new Float32Array([0, 0, 1, 0, 0.5, 1]),
      texture: source,
      alpha: 0.25,
    })
    red.alpha = 0.5
    const texturedWithPlain = sample([textured, red])
    const output = document.createElement('canvas')
    output.width = output.height = 60
    const outputContext = output.getContext('2d')
    outputContext.drawImage(canvas, 0, 0)
    const composited = [...outputContext.getImageData(30, 30, 1, 1).data]
    const box = renderer.createBox({ alpha: 0 })
    const zeroBox = renderer.pickBox(20, 20, [box]) === undefined
    box.alpha = 0.25
    const translucentBox = renderer.pickBox(20, 20, [box]) === box
    renderer.dispose()

    const customCanvas = document.createElement('canvas')
    const straight = customCanvas.getContext('webgl', { premultipliedAlpha: false })
    const custom = createRenderer3D(customCanvas)
    const customBox = custom.createBox()
    custom.render([customBox])
    customBox.alpha = 0.5
    let unsupportedCaught = false
    try {
      custom.render([customBox])
    }
    catch (error) {
      unsupportedCaught = error.message.includes('premultiplied')
    }
    customBox.alpha = undefined
    custom.render([customBox])
    const customOpaque = straight.getError() === straight.NO_ERROR
    custom.dispose()
    return { overOpaque, redThenGreen, greenThenRed, blendRestored, retainedDpr, hidden, opaqueAgain, texturedWithPlain, composited, zeroBox, translucentBox, unsupportedCaught, customOpaque }
  })
  function pixel(name, expected) {
    assert.ok(result[name].every((byte, i) => Math.abs(byte - expected[i]) <= 1), `${name}: ${result[name]} != ${expected}`)
  }
  pixel('overOpaque', [128, 0, 127, 255])
  pixel('redThenGreen', [64, 128, 0, 192])
  pixel('greenThenRed', [128, 64, 0, 192])
  pixel('hidden', [0, 0, 255, 255])
  pixel('opaqueAgain', [255, 0, 0, 255])
  pixel('texturedWithPlain', [128, 32, 0, 160])
  pixel('composited', [204, 51, 0, 160])
  assert.deepEqual(result.retainedDpr, [60, 60])
  for (const key of ['blendRestored', 'zeroBox', 'translucentBox', 'unsupportedCaught', 'customOpaque']) {
    assert.equal(result[key], true, key)
  }
  console.log('3D mesh alpha: opaque depth, caller ordering, texture composition and premultiplied canvas pixels agree')
}
