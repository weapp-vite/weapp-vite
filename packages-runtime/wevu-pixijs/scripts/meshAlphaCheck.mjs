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

    const red = renderer.createMesh(triangle(1, 1, 0, 0), { alpha: 0.5 })
    const green = renderer.createMesh(triangle(-1, 0, 1, 0), { alpha: 0.5 })
    const blue = renderer.createMesh(triangle(0, 0, 0, 1))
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
    const cutoutBox = renderer.createBox({ texture: source, color: 0xFFFFFF, alphaCutoff: 0.5 })
    const holeInDepth = sample([cutoutBox, blue])
    const uvs = new Float32Array([0, 0, 1, 0, 0.5, 1])
    const maskedNear = renderer.createMesh(triangle(1, 1, 0, 0), { uvs, texture: source, alphaCutoff: 0.5 })
    const retainedFar = renderer.createMesh(triangle(0, 1, 1, 1), { uvs, texture: source, alphaCutoff: 0.25 })
    const mixedCutoffs = sample([maskedNear, retainedFar, blue])
    retainedFar.alpha = 0.5
    const fadedCutout = sample([retainedFar])
    const cutoutHandle = gl.getParameter(gl.CURRENT_PROGRAM)
    renderer.dispose()
    const releasedCutout = gl.getParameter(gl.CURRENT_PROGRAM) === null && !gl.isProgram(cutoutHandle)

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
    return { overOpaque, redThenGreen, greenThenRed, blendRestored, retainedDpr, hidden, opaqueAgain, texturedWithPlain, composited, zeroBox, translucentBox, unsupportedCaught, customOpaque, holeInDepth, mixedCutoffs, fadedCutout, releasedCutout }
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
  pixel('holeInDepth', [0, 0, 255, 255])
  pixel('mixedCutoffs', [0, 255, 0, 255])
  pixel('fadedCutout', [0, 128, 0, 128])
  assert.deepEqual(result.retainedDpr, [60, 60])
  for (const key of ['blendRestored', 'zeroBox', 'translucentBox', 'unsupportedCaught', 'customOpaque', 'releasedCutout']) {
    assert.equal(result[key], true, key)
  }
  console.log('3D mesh alpha: opaque depth, caller ordering, texture composition and premultiplied canvas pixels agree')
}

export async function verifyTransparentSort(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer3D } = await import('/3d.mjs')
    function sampleScene(options) {
      const canvas = document.createElement('canvas')
      const renderer = createRenderer3D(canvas, options)
      renderer.resize(40, 40, 1.5)
      const gl = canvas.getContext('webgl')
      const rgba = new Uint8Array(4)
      const triangle = (r, g) => new Float32Array([-3, -3, 0, r, g, 0, 3, -3, 0, r, g, 0, 0, 3, 0, r, g, 0])
      const near = renderer.createMesh(triangle(1, 0))
      const far = renderer.createMesh(triangle(0, 1))
      const background = renderer.createMesh(triangle(0, 0))
      background.alpha = 0
      background.position[2] = -2
      near.alpha = far.alpha = 0.5
      near.position[2] = 1
      far.position[2] = -1
      const meshes = Object.freeze([near, far, background])
      function sample(camera) {
        renderer.render(meshes, camera)
        gl.readPixels(30, 30, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
        return [...rgba]
      }
      const front = sample()
      const back = sample({ position: [0, 0, -5] })
      far.position[2] = 2
      const moved = sample()
      // z 相同但离相机的直线距离不同，应按输入顺序，而不是按球面距离。
      far.position[2] = near.position[2]
      far.position[0] = 0.5
      const equal = sample()
      near.position[2] = 0
      far.position = [-0.25, 0, 0.75]
      near.rotation[1] = far.rotation[1] = Math.atan2(3, 1)
      // [3,0,1] 与两个原点之差垂直；用 float32 矩阵系数会打破等深。
      const obliqueEqual = sample({ position: [3, 0, 1] })
      far.alpha = 0
      const afterHide = sample({ position: [3, 0, 1] })
      near.position[2] = 1
      far.position = [0, 0, -1]
      near.rotation[1] = far.rotation[1] = 0
      far.alpha = background.alpha = 0.5
      const grew = sample()
      background.alpha = 0
      const shrank = sample()
      renderer.dispose()
      return { front, back, moved, equal, obliqueEqual, afterHide, grew, shrank }
    }
    return { untouched: sampleScene(), sorted: sampleScene({ transparentSort: 'back-to-front' }) }
  })
  function match(actual, expected) {
    assert.ok(actual.every((byte, i) => Math.abs(byte - expected[i]) <= 1), `${actual} != ${expected}`)
  }
  const greenOnTop = [64, 128, 0, 192]
  match(result.untouched.front, greenOnTop)
  match(result.sorted.front, [128, 64, 0, 192])
  match(result.sorted.back, greenOnTop)
  match(result.sorted.moved, greenOnTop)
  match(result.sorted.equal, greenOnTop)
  match(result.sorted.obliqueEqual, greenOnTop)
  match(result.sorted.afterHide, [128, 0, 0, 128])
  match(result.sorted.grew, [128, 64, 0, 224])
  match(result.sorted.shrank, [128, 64, 0, 192])
  console.log('3D transparent order: optional depth sorting follows camera and mesh changes without rewriting input')
}

export async function verifySteppedMotion(page) {
  const result = await page.evaluate(async () => {
    const { animateProgress, createStepsEasing } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const { createRenderer3D } = await import('/3d.mjs')
    const flat = document.createElement('canvas')
    const space = document.createElement('canvas')
    const canvas = createRenderer2D(flat)
    const world = createRenderer3D(space)
    canvas.resize(32, 32, 1)
    world.resize(32, 32, 1)
    const rect = canvas.stage.rect({ width: 32, height: 32, color: '#f00' })
    const mesh = world.createPlane({ width: 2, height: 2, color: 0xFF0000 })
    const gl = space.getContext('webgl')
    const ctx = flat.getContext('2d')
    const rgba = new Uint8Array(4)
    const phases = [0, 0.249, 0.25, 0.49, 0.5, 0.749, 0.75, 0.999, 1]
    const pixels = []
    let tick
    let cue
    animateProgress({
      onFrame(update) {
        tick = update
        return () => {
          tick = undefined
        }
      },
    }, 1, (phase) => {
      rect.alpha = mesh.alpha = phase
      canvas.render()
      world.render([mesh])
      gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      pixels.push([ctx.getImageData(16, 16, 1, 1).data[3], rgba[3]])
    }, {
      ease: createStepsEasing(4),
      cues: [{
        at: 0.625,
        run() {
          cue = { pixel: pixels.at(-1), samples: pixels.length }
        },
      }],
    })
    let previous = 0
    for (const time of phases) {
      tick(time - previous)
      previous = time
    }
    const css = []
    for (const position of ['jump-start', 'jump-end', 'jump-none', 'jump-both', 'start', 'end']) {
      const sample = createStepsEasing(4, position)
      const motion = flat.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000, fill: 'both', easing: `steps(4, ${position})` })
      motion.pause()
      for (const input of phases) {
        motion.currentTime = input * 1000
        css.push({ position, input, library: sample(input), browser: motion.effect.getComputedTiming().progress })
      }
      motion.cancel()
    }
    world.dispose()
    return { pixels, css, cue }
  })
  const expected = [0, 0, 64, 64, 128, 128, 191, 191, 255]
  assert.equal(result.pixels.length, expected.length)
  for (const [index, pair] of result.pixels.entries()) {
    assert.ok(pair.every(alpha => Math.abs(alpha - expected[index]) <= 1), `stepped opacity ${index}: ${pair} != ${expected[index]}`)
  }
  assert.equal(result.cue?.samples, 6, 'the cue waits until the crossing frame is drawn')
  assert.ok(result.cue.pixel.every(alpha => Math.abs(alpha - 128) <= 1), 'the 62.5% cue is dispatched while both renderers still sample 50% opacity')
  for (const { position, input, library, browser } of result.css) {
    assert.ok(Number.isFinite(browser) && Math.abs(library - browser) < 1e-12, `${position} at ${input}: ${library} != ${browser}`)
  }
  console.log('2D and WebGL stepped opacity matches the CSS animation oracle')
}
