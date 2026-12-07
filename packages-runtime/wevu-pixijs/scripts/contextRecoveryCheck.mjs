import assert from 'node:assert/strict'

export async function verifyContextRecovery(page) {
  const observed = await page.evaluate(async () => {
    const { createRenderer3D } = await import('/3d.mjs')
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl', { depth: true, preserveDrawingBuffer: true })
    let restored = 0
    const renderer = createRenderer3D(canvas, {
      contextRecovery: { onRestored() { restored++ } },
    })
    renderer.resize(80, 48, 2)

    function contextEvent(name, trigger) {
      return new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error(`Canvas did not emit ${name}`)), 2500)
        canvas.addEventListener(name, (event) => {
          clearTimeout(deadline)
          resolve(event)
        }, { once: true })
        trigger()
      })
    }
    const lose = extension => contextEvent('webglcontextlost', () => extension.loseContext())
    const restore = extension => contextEvent('webglcontextrestored', () => setTimeout(() => extension.restoreContext(), 0))
    function pixels() {
      const output = new Uint8Array(canvas.width * canvas.height * 4)
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, output)
      return output
    }
    const image = document.createElement('canvas')
    const ink = image.getContext('2d')
    image.width = 8
    image.height = 8
    ink.fillStyle = '#f00'
    ink.fillRect(0, 0, 8, 4)
    ink.fillStyle = '#00f'
    ink.fillRect(0, 4, 8, 4)
    const vertices = new Float32Array([-1, -1, 1, 1, 1, 1, 1, -1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1])
    const uvs = new Float32Array([0.5, 0.1, 0.5, 0.1, 0.5, 0.1])
    const mesh = renderer.createMesh(vertices, { uvs, texture: image, alpha: 0.5 })
    const box = renderer.createBox({ position: [1.5, 0, 0], color: 0xFFEDC0 })
    const point = renderer.project(box.position)
    renderer.render([mesh, box])
    const before = pixels()
    const textureLimit = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    const extension = gl.getExtension('WEBGL_lose_context')
    const lostEvent = await lose(extension)
    renderer.render([mesh, box])
    const pickDuringLoss = renderer.pickBox(point.x, point.y, [box]) === box
    renderer.resize(80, 48, 1.5)
    const restoredBackingSize = [canvas.width, canvas.height]
    renderer.resize(80, 48, 2)
    vertices.fill(0)
    uvs.fill(0.9)
    const discard = renderer.createBox()
    discard.dispose()
    const green = document.createElement('canvas')
    green.width = green.height = 16
    const greenInk = green.getContext('2d')
    greenInk.fillStyle = '#0f0'
    greenInk.fillRect(0, 0, 16, 16)
    const addedWhileLost = renderer.createBox({ color: 0xFFFFFF })
    addedWhileLost.texture = green
    const empty = document.createElement('canvas')
    empty.width = 0
    function rejectsEmpty(action) {
      try {
        action()
        return false
      }
      catch (error) {
        return /decoded/.test(error.message)
      }
    }
    const rejectedTexture = rejectsEmpty(() => {
      addedWhileLost.texture = empty
    })
    const rejectedMesh = rejectsEmpty(() => renderer.createBox({ texture: empty }))
    const oversized = document.createElement('canvas')
    oversized.width = textureLimit + 1
    oversized.height = 1
    renderer.createBox({ texture: oversized })
    await restore(extension)
    const duringRebuild = gl.getExtension('WEBGL_lose_context')
    let lostDeletes = 0
    const deleteBuffer = gl.deleteBuffer.bind(gl)
    gl.deleteBuffer = (buffer) => {
      if (gl.isContextLost()) {
        lostDeletes++
      }
      deleteBuffer(buffer)
    }
    const bufferData = gl.bufferData.bind(gl)
    await contextEvent('webglcontextlost', () => {
      gl.bufferData = (...args) => {
        gl.bufferData = bufferData
        bufferData(...args)
        duringRebuild.loseContext()
      }
      renderer.render([mesh, box])
    })
    await restore(duringRebuild)
    renderer.render([mesh, box])
    const after = pixels()
    const identical = after.every((value, i) => before[i] === value)
    renderer.render([addedWhileLost])
    const center = (canvas.height / 2 * canvas.width + canvas.width / 2) * 4
    const greenPixel = [...pixels().subarray(center, center + 4)]
    const again = gl.getExtension('WEBGL_lose_context')
    await lose(again)
    renderer.dispose()
    await restore(again)
    const fresh = createRenderer3D(canvas)
    const freshMesh = fresh.createBox({ color: 0xFF0000 })
    fresh.render([freshMesh])
    const freshPixel = [...pixels().subarray(center, center + 4)]
    fresh.dispose()
    return { identical, pickDuringLoss, restoredBackingSize, greenPixel, freshPixel, restored, prevented: lostEvent.defaultPrevented, beforeCenter: [...before.subarray(center, center + 4)], rejectedTexture, rejectedMesh, lostDeletes }
  })
  assert.deepEqual(observed, {
    identical: true,
    pickDuringLoss: true,
    restoredBackingSize: [120, 72],
    greenPixel: [0, 255, 0, 255],
    freshPixel: [255, 0, 0, 255],
    restored: 2,
    prevented: true,
    beforeCenter: [128, 0, 0, 128],
    rejectedTexture: true,
    rejectedMesh: true,
    lostDeletes: 0,
  }, 'restores retained GPU state and staged meshes, but not a renderer disposed during loss')
  console.log('WebGL recovery: real context loss restored original geometry, UVs and pixels; CPU picking and disposal preserved')
}
