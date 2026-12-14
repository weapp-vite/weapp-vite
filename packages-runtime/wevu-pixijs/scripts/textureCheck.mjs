import assert from 'node:assert/strict'

export async function verifyDynamicTexture(page) {
  const observed = await page.evaluate(async () => {
    const { createScene3D } = await import('/3d.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl')
    const scene = createScene3D(canvas, { contextRecovery: true })
    scene.resize(80, 60, 2)
    const source = new OffscreenCanvas(13, 9)
    const art = createRenderer2D(source)
    const ink = art.stage.rect({ width: 13, height: 9, color: '#f00' })
    art.render()
    const unused = scene.updateTexture(source)
    const first = scene.plane({ position: [-0.7, 0, 0], texture: source })
    const second = scene.plane({ position: [0.7, 0, 0], texture: source, frame: { x: 3, y: 2, width: 7, height: 5 } })
    const points = [scene.project(first.position), scene.project(second.position)]
    const rgba = new Uint8Array(4)
    const capture = () => {
      scene.render()
      return points.map(({ x, y }) => {
        gl.readPixels(Math.floor(x * 2), canvas.height - 1 - Math.floor(y * 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
        return Array.from(rgba)
      })
    }
    const before = capture()
    const handle = gl.getParameter(gl.TEXTURE_BINDING_2D)
    ink.color = '#0f0'
    art.render()
    const stale = capture()
    const refreshed = scene.updateTexture(source)
    const after = capture()
    const sameHandle = gl.isTexture(handle) && gl.getParameter(gl.TEXTURE_BINDING_2D) === handle
    source.width = 14
    let rejectedResize = false
    try {
      scene.updateTexture(source)
    }
    catch (error) {
      rejectedResize = error instanceof RangeError
    }
    const afterRejected = capture()
    source.width = 13

    function contextEvent(name, trigger) {
      return new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error(`Canvas did not emit ${name}`)), 2500)
        canvas.addEventListener(name, () => {
          clearTimeout(deadline)
          resolve()
        }, { once: true })
        trigger()
      })
    }
    const extension = gl.getExtension('WEBGL_lose_context')
    await contextEvent('webglcontextlost', () => extension.loseContext())
    ink.color = '#00f'
    art.render()
    const whileLost = scene.updateTexture(source)
    await contextEvent('webglcontextrestored', () => setTimeout(() => extension.restoreContext(), 0))
    const afterRecovery = capture()
    first.dispose()
    second.dispose()
    const released = scene.updateTexture(source)
    scene.dispose()
    const unrecoverable = createScene3D(canvas)
    unrecoverable.plane({ texture: source })
    const defaultExtension = gl.getExtension('WEBGL_lose_context')
    await contextEvent('webglcontextlost', () => defaultExtension.loseContext())
    const disabledRecoveryUpdates = [unrecoverable.updateTexture(source), unrecoverable.updateTexture(source)]
    unrecoverable.dispose()
    return { unused, before, stale, refreshed, after, sameHandle, rejectedResize, afterRejected, whileLost, afterRecovery, released, disabledRecoveryUpdates }
  })
  const red = [255, 0, 0, 255]
  const green = [0, 255, 0, 255]
  const blue = [0, 0, 255, 255]
  assert.deepEqual(observed, {
    unused: false,
    before: [red, red],
    stale: [red, red],
    refreshed: true,
    after: [green, green],
    sameHandle: true,
    rejectedResize: true,
    afterRejected: [green, green],
    whileLost: false,
    afterRecovery: [blue, blue],
    released: false,
    disabledRecoveryUpdates: [false, false],
  })
  console.log('2D canvas texture: shared 3D pixels refresh with the original handle and recover the latest source')
}

export async function verifyMeshTextures(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer3D } = await import('/3d.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const { startMiniGame } = await import('/game.mjs')
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl')
    const renderer = createRenderer3D(canvas)
    renderer.resize(100, 80)

    const art = document.createElement('canvas')
    art.width = 15
    art.height = 10
    const ink = art.getContext('2d')
    const decode = async () => {
      const image = new Image(0, 0)
      image.src = art.toDataURL()
      await image.decode()
      return image
    }
    ink.fillStyle = '#f00'
    ink.fillRect(0, 0, 15, 5)
    ink.fillStyle = '#00f'
    ink.fillRect(0, 5, 15, 5)
    let controls
    const stop = startMiniGame((_, services) => {
      controls = services
      return { resize() {}, frame() {}, frameMode: 'on-demand' }
    }, {
      canvas,
      host: {
        getWindowInfo: () => ({ windowWidth: 100, windowHeight: 80, pixelRatio: 1 }),
        onShow() {},
        offShow() {},
        onHide() {},
        offHide() {},
      },
      loadImage: decode,
    })
    const pending = controls.loadImage('art/roof.png')
    const sharedArtwork = pending === controls.loadImage('art/roof.png')
    const image = await pending
    stop()
    const flat = document.createElement('canvas')
    const flatRenderer = createRenderer2D(flat)
    flatRenderer.resize(15, 10)
    flatRenderer.stage.sprite(image)
    flatRenderer.render()
    const spritePixel = Array.from(flat.getContext('2d').getImageData(7, 7, 1, 1).data)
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
    const rejectsMissingUVs = rejects(() => renderer.createMesh(triangle, { texture: image }), /require UV coordinates/)
    const rejectsCutoffWithoutUV = rejects(() => renderer.createMesh(triangle, { alphaCutoff: 0.5 }), /requires UV coordinates/)
    const rejectsInvalidCutoff = [-0.1, 1.1, Number.NaN, Infinity].every(alphaCutoff =>
      rejects(() => renderer.createBox({ texture: image, alphaCutoff }), /between 0 and 1/),
    )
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
      roof.texture = new Image(15, 10)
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
    const defaultRenderer = createRenderer3D(canvas)
    const seamUVs = new Float32Array([0.5, 0.48, 0.5, 0.48, 0.5, 0.48])
    const seam = defaultRenderer.createMesh(triangle, { uvs: seamUVs, texture: image })
    defaultRenderer.render([seam])
    const [r, , b] = pixel(50, 40)
    defaultRenderer.dispose()
    return {
      sharedArtwork,
      spritePixel,
      plain,
      crop,
      boxTop,
      boxBottom,
      retained,
      swapped,
      mixedSolid,
      restored,
      rejectsUVLength,
      rejectsMissingUVs,
      rejectsCutoffWithoutUV,
      rejectsInvalidCutoff,
      shared,
      invalidReplacement,
      uploadRejected,
      disposedMeshRejected,
      previousReleased,
      removedReleased,
      disposedReleased,
      defaultFilterMixesColors: r > 0 && b > 0,
      error: gl.getError(),
    }
  })

  assert.deepEqual(result, {
    sharedArtwork: true,
    spritePixel: [0, 0, 255, 255],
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
    rejectsMissingUVs: true,
    rejectsCutoffWithoutUV: true,
    rejectsInvalidCutoff: true,
    shared: true,
    invalidReplacement: true,
    previousReleased: true,
    removedReleased: true,
    disposedReleased: true,
    defaultFilterMixesColors: true,
    error: 0,
  }, 'shared custom game image still renders as a sprite and WebGL texture after stop; GPU cleanup')
  console.log('Custom game image: shared decode renders as a 2D sprite and a WebGL texture after stop')
}

export async function verifyPlane(page) {
  const result = await page.evaluate(async () => {
    const { createScene3D } = await import('/3d.mjs')
    const canvas = document.createElement('canvas')
    const scene = createScene3D(canvas, { scaleMode: 'nearest' })
    scene.resize(80, 80, 1)
    const gl = canvas.getContext('webgl')
    const back = scene.box({ color: 0x0000FF, size: [8, 8, 0.1], position: [0, 0, -1] })
    const at = [0.6, 0, 1]
    const poster = scene.plane({ width: 2, height: 1, position: at, alphaCutoff: 0.5 })
    at[0] = -5
    const rgba = new Uint8Array(4)
    function pixel(point) {
      const { x, y } = scene.project(point)
      gl.readPixels(Math.floor(x), canvas.height - 1 - Math.floor(y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      return [...rgba]
    }
    const upper = [1.45, 0.25, 1]
    const lower = [1.45, -0.25, 1]
    const beside = [1.75, 0.25, 1]
    const above = [1.45, 0.75, 1]
    scene.render()
    const plain = [pixel(upper), pixel(beside), pixel(above)]
    const image = document.createElement('canvas')
    image.width = image.height = 4
    const paint = image.getContext('2d')
    paint.fillStyle = '#f00'
    paint.fillRect(0, 0, 4, 2)
    paint.fillStyle = '#00ff0040'
    paint.fillRect(0, 2, 4, 2)
    scene.plane({ position: [-1.2, 0, 1], texture: image, alphaCutoff: 0.5 })
    poster.texture = image
    scene.render()
    const textured = [pixel(upper), pixel(lower)]
    const { x, y } = scene.project(upper)
    const pickedBehind = scene.pick(x, y) === back
    const newImage = document.createElement('canvas')
    newImage.width = 8
    newImage.height = 1
    const nextPaint = newImage.getContext('2d')
    nextPaint.fillStyle = '#0f0'
    nextPaint.fillRect(0, 0, 8, 1)
    poster.texture = newImage
    scene.render()
    const replaced = [pixel(upper), pixel(beside), pixel(above)]
    poster.dispose()
    scene.render()
    const removed = [pixel(upper), pixel([-1.2, 0.25, 1])]
    const rejected = [0, -1, Number.NaN, Infinity, Number.MAX_VALUE].every(value =>
      ['width', 'height'].every((axis) => {
        try {
          scene.plane({ [axis]: value }).dispose()
          return false
        }
        catch (error) {
          return error instanceof RangeError
        }
      }),
    )
    scene.dispose()
    return { plain, textured, replaced, removed, pickedBehind, rejected, error: gl.getError() }
  })
  const blue = [0, 0, 255, 255]
  assert.deepEqual(result, {
    plain: [[255, 255, 255, 255], blue, blue],
    textured: [[255, 0, 0, 255], blue],
    replaced: [[0, 255, 0, 255], blue, blue],
    removed: [blue, [255, 0, 0, 255]],
    pickedBehind: true,
    rejected: true,
    error: 0,
  }, 'plane dimensions, texture origin, cutout depth, disposal and picking')
  console.log('3D plane: native pixels preserve dimensions, orientation and cutout after swapping artwork')
}

export async function verifyPlaneAtlas(page) {
  const result = await page.evaluate(async () => {
    const { createSpriteAnimation, createSpriteAtlas } = await import('/2d.mjs')
    const { createScene3D } = await import('/3d.mjs')
    const { startMiniGame } = await import('/game.mjs')
    const atlasCanvas = document.createElement('canvas')
    atlasCanvas.width = 12
    atlasCanvas.height = 8
    const paint = atlasCanvas.getContext('2d')
    paint.fillStyle = '#0f0'
    paint.fillRect(0, 0, 12, 8)
    paint.fillStyle = '#00f'
    paint.fillRect(4, 1, 2, 6)
    paint.fillStyle = '#f00'
    paint.fillRect(6, 1, 2, 6)
    const image = new Image()
    image.src = atlasCanvas.toDataURL()
    await image.decode()
    image.width = image.height = 2
    const atlas = createSpriteAtlas(image, {
      frames: {
        green: { frame: { x: 0, y: 0, w: 4, h: 8 }, duration: 100 },
        badge: {
          frame: { x: 4, y: 1, w: 6, h: 4 },
          rotated: true,
          trimmed: true,
          spriteSourceSize: { x: 2, y: 1, w: 6, h: 4 },
          sourceSize: { w: 12, h: 8 },
          duration: 150,
        },
      },
      animations: { blink: ['green', 'badge'] },
      meta: { scale: '2' },
    })
    const canvas = document.createElement('canvas')
    const scene = createScene3D(canvas)
    scene.resize(120, 120)
    const gl = canvas.getContext('webgl')
    const frame = atlas.frame('badge')
    const poster = scene.plane({ width: 3, height: 2, texture: atlas.image, frame })
    const rgba = new Uint8Array(4)
    function pixel(point) {
      const { x, y } = scene.project(point)
      gl.readPixels(Math.floor(x), canvas.height - 1 - Math.floor(y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      return [...rgba]
    }
    function sample() {
      scene.render()
      return [pixel([-0.96, 0.64, 0]), pixel([-0.6, -0.12, 0]), pixel([-1.28, 0.64, 0]), pixel([0.8, 0.64, 0])]
    }
    function rejects(action, message) {
      try {
        action()
        return false
      }
      catch (error) {
        return message.test(error.message)
      }
    }
    const before = sample()
    const wrongTexture = document.createElement('canvas')
    wrongTexture.width = wrongTexture.height = 2
    const rejectedReplacement = rejects(() => {
      poster.texture = wrongTexture
    }, /same source dimensions/)
    const rejectedMissing = rejects(() => scene.plane({ frame }), /requires a decoded texture/)
    const rejectedOutside = rejects(() => scene.plane({ texture: image, frame: { ...frame, x: 11 } }), /inside its texture/)
    const rejectedTrim = rejects(() => scene.plane({
      texture: image,
      frame: { ...frame, trim: { ...frame.trim, offsetY: 7 } },
    }), /inside the original frame/)
    const after = sample()
    paint.fillStyle = '#ff0'
    paint.fillRect(6, 1, 2, 6)
    poster.texture = atlasCanvas
    const sameLayout = sample()
    poster.setFrame({ x: 0, y: 0, width: 4, height: 8 })
    const nextFrame = sample()
    const rejectedFrame = rejects(() => poster.setFrame({ ...frame, x: 11 }), /inside its texture/)
    const afterRejectedFrame = sample()
    poster.setFrame(frame)
    const originalFrame = sample()
    poster.setFrame()
    scene.render()
    const fullTexture = [pixel([-1.28, 0.64, 0]), pixel([0.8, 0.64, 0])]
    poster.texture = undefined
    const rejectedWithoutImage = rejects(() => poster.setFrame(frame), /requires a decoded texture/)
    poster.texture = atlasCanvas
    poster.setFrame(frame)
    const reattachedAtlas = sample()
    const secondPage = document.createElement('canvas')
    secondPage.width = 3
    secondPage.height = 2
    const otherPaint = secondPage.getContext('2d')
    otherPaint.fillStyle = '#0ff'
    otherPaint.fillRect(0, 0, 3, 2)
    const frames = [
      ...atlas.animation('blink'),
      { image: secondPage, frame: { x: 1, y: 0, width: 2, height: 2 } },
      { image: secondPage, frame: { x: 2, y: 0, width: 2, height: 2 } },
      {},
    ]
    const events = []
    const clip = createSpriteAnimation(poster, frames, {
      fps: 4,
      loop: false,
      onFrameChange: index => events.push(index),
      onComplete: () => events.push('done'),
    })
    clip.play()
    clip.update(0.075)
    const heldFrame = sample()
    clip.seek(2)
    const nextPage = sample()
    clip.seek(0)
    clip.update(0.075)
    const failedSeek = rejects(() => clip.seek(3), /inside its texture/)
    const afterFailedSeek = sample()
    clip.update(0.025)
    const advancedFrame = sample()
    clip.seek(4)
    clip.update(0.25)
    scene.render()
    const completeFrame = [pixel([-1.28, 0.64, 0]), pixel([0.8, 0.64, 0])]
    const restoredImage = poster.texture === atlasCanvas
    let now = 0
    let scheduled
    let hide
    let show
    let rendered
    let animatedPlane
    const stopGame = startMiniGame((_, ticker) => {
      animatedPlane = createSpriteAnimation(poster, atlas.animation('blink'), { ticker, loop: false })
      animatedPlane.play()
      return {
        frameMode: 'on-demand',
        resize: ({ width, height, pixelRatio }) => scene.resize(width, height, pixelRatio),
        frame() {
          rendered = sample()
        },
      }
    }, {
      canvas,
      minContentHeight: 0,
      maxFrameDelta: Infinity,
      host: {
        getWindowInfo: () => ({ windowWidth: 120, windowHeight: 120, pixelRatio: 1 }),
        onHide(callback) { hide = callback },
        offHide() {},
        onShow(callback) { show = callback },
        offShow() {},
      },
      clock: {
        now: () => now,
        request(callback) {
          scheduled = callback
          return 1
        },
        cancel() {
          scheduled = undefined
        },
      },
    })
    function tick(time) {
      now = time
      const callback = scheduled
      scheduled = undefined
      callback()
      return rendered
    }
    const automatic = { first: tick(0), held: tick(75) }
    hide()
    automatic.dormantWhileHidden = scheduled === undefined
    show()
    automatic.resumed = tick(2000)
    automatic.advanced = tick(2025)
    automatic.finished = tick(2175)
    automatic.dormantAfterCompletion = scheduled === undefined
    animatedPlane.animationSpeed = -2
    animatedPlane.play()
    const firstReverse = tick(3000)
    const reverse = { first: firstReverse, held: tick(3050) }
    animatedPlane.animationSpeed = 0
    // 按需绘制时，最后一个时钟订阅撤销会立即清掉仅由它排队的帧。
    reverse.frozen = rendered
    reverse.dormantWhileFrozen = scheduled === undefined
    animatedPlane.animationSpeed = -2
    reverse.resumed = tick(9000)
    reverse.advanced = tick(9025)
    reverse.finished = tick(9075)
    reverse.dormantAfterCompletion = scheduled === undefined
    stopGame()
    poster.setFrame(undefined, null)
    scene.render()
    const solidPixel = pixel([0, 0, 0])
    poster.dispose()
    const rejectedDisposed = rejects(() => poster.setFrame(frame), /disposed/)
    scene.dispose()
    return {
      before,
      after,
      sameLayout,
      nextFrame,
      rejectedFrame,
      afterRejectedFrame,
      originalFrame,
      fullTexture,
      reattachedAtlas,
      rejectedWithoutImage,
      rejectedDisposed,
      rejectedReplacement,
      rejectedMissing,
      rejectedOutside,
      rejectedTrim,
      heldFrame,
      nextPage,
      failedSeek,
      afterFailedSeek,
      advancedFrame,
      completeFrame,
      restoredImage,
      automatic,
      reverse,
      solidPixel,
      playing: clip.playing,
      events,
      error: gl.getError(),
    }
  })
  // 源图的绿邻帧不应渗入；裁边丢弃的区域仍露出后方。
  const expected = [[255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0], [0, 0, 0, 0]]
  const updated = [[255, 255, 0, 255], ...expected.slice(1)]
  const green = [0, 255, 0, 255]
  const cyan = [0, 255, 255, 255]
  assert.deepEqual(result, {
    before: expected,
    after: expected,
    sameLayout: updated,
    nextFrame: [green, green, green, green],
    rejectedFrame: true,
    afterRejectedFrame: [green, green, green, green],
    originalFrame: updated,
    fullTexture: [green, green],
    reattachedAtlas: updated,
    rejectedWithoutImage: true,
    rejectedDisposed: true,
    rejectedReplacement: true,
    rejectedMissing: true,
    rejectedOutside: true,
    rejectedTrim: true,
    heldFrame: [green, green, green, green],
    nextPage: [cyan, cyan, cyan, cyan],
    failedSeek: true,
    afterFailedSeek: [green, green, green, green],
    advancedFrame: expected,
    completeFrame: [green, green],
    restoredImage: true,
    automatic: {
      first: [green, green, green, green],
      held: [green, green, green, green],
      dormantWhileHidden: true,
      resumed: [green, green, green, green],
      advanced: expected,
      finished: expected,
      dormantAfterCompletion: true,
    },
    reverse: {
      first: expected,
      held: expected,
      frozen: expected,
      dormantWhileFrozen: true,
      resumed: expected,
      advanced: [green, green, green, green],
      finished: [green, green, green, green],
      dormantAfterCompletion: true,
    },
    solidPixel: [255, 255, 255, 255],
    playing: false,
    events: [2, 0, 1, 4, 'done'],
    error: 0,
  }, 'plane uses a rotated, trimmed atlas frame without sampling neighboring art')
  console.log('3D atlas plane: trimmed and rotated pixels, speed, reverse, freeze, page switches and rejected frames agree')
}

export async function verifyLinkedAtlas(page) {
  const pixels = await page.evaluate(async () => {
    const { createRenderer2D, createSpriteAnimation, loadSpriteAtlas } = await import('/2d.mjs')
    const { createScene3D } = await import('/3d.mjs')
    const { startMiniGame } = await import('/game.mjs')
    function texture(color, width) {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = 4
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = color
      ctx.fillRect(width - 4, 0, 4, 4)
      return canvas
    }
    const red = texture('#f00', 4)
    const blue = texture('#00f', 8)
    const flat = document.createElement('canvas')
    const host = {
      getWindowInfo: () => ({ windowWidth: 64, windowHeight: 64, pixelRatio: 1 }),
      onShow() {},
      offShow() {},
      onHide() {},
      offHide() {},
    }
    let loading
    const stop = startMiniGame((_, assets) => {
      loading = loadSpriteAtlas('assets/root.json', assets)
      return { frameMode: 'on-demand', resize() {}, frame() {} }
    }, {
      canvas: flat,
      host,
      readAssetText(path) {
        if (path === 'assets/root.json') {
          return '{"frames":{"idle":{"frame":{"x":0,"y":0,"w":4,"h":4}}},"meta":{"image":"red.png","related_multi_packs":["parts/second.json"]},"animations":{"move":["idle","walk","idle"],"rest":["walk"]}}'
        }
        if (path === 'assets/parts/second.json') {
          return '{"frames":{"walk":{"frame":{"x":4,"y":0,"w":4,"h":4},"duration":250}},"meta":{"image":"../blue.png","related_multi_packs":["../root.json"]}}'
        }
        throw new Error(`Unexpected atlas path: ${path}`)
      },
      loadImage(path) {
        if (path === 'assets/red.png') {
          return red
        }
        if (path === 'assets/blue.png') {
          return blue
        }
        throw new Error(`Unexpected atlas artwork: ${path}`)
      },
    })
    try {
      const atlas = await loading
      const renderer2D = createRenderer2D(flat)
      renderer2D.resize(64, 64)
      const sprite = renderer2D.stage.sprite(atlas.image, { width: 32, height: 32 })
      const canvas3D = document.createElement('canvas')
      const scene = createScene3D(canvas3D)
      scene.resize(64, 64)
      const plane = scene.plane({ texture: atlas.image, width: 2, height: 2 })
      const move = atlas.animation('move')
      const rest = atlas.animation('rest')
      const clip2D = createSpriteAnimation(sprite, move, { fps: 10, loop: false })
      const clip3D = createSpriteAnimation(plane, move, { fps: 10, loop: false })
      clip2D.play()
      clip3D.play()
      const gl = canvas3D.getContext('webgl')
      const channel = new Uint8Array(4)
      const samples = []
      function readFlat() {
        renderer2D.render()
        return [...flat.getContext('2d').getImageData(12, 12, 1, 1).data]
      }
      function readSpace() {
        scene.render()
        gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, channel)
        return [...channel]
      }
      function sample() {
        samples.push([readFlat(), readSpace()])
      }
      for (const delta of [0, 0.1, 0.24, 0.02]) {
        clip2D.update(delta)
        clip3D.update(delta)
        sample()
      }
      clip3D.play(0)
      let preservedOnRejection = false
      try {
        clip3D.playFrames([move[0], { frame: { x: 12, y: 0, width: 4, height: 4 } }], 1)
      }
      catch (error) {
        preservedOnRejection = /inside its texture/.test(error.message) && clip3D.playing && clip3D.currentFrame === 0
      }
      for (const clip of [clip2D, clip3D]) {
        clip.play()
        clip.setFrames(rest)
      }
      const stopped = !clip2D.playing && !clip3D.playing
      sample()
      clip2D.setFrames(move)
      clip3D.setFrames(move)
      sample()
      const loopPixels = { flat: [], space: [] }
      const loop2D = createSpriteAnimation(sprite, move, {
        fps: 10,
        onLoop: () => loopPixels.flat.push(readFlat()),
      })
      const loop3D = createSpriteAnimation(plane, move, {
        fps: 10,
        animationSpeed: -1,
        onLoop: () => loopPixels.space.push(readSpace()),
      })
      loop2D.play()
      loop3D.play()
      for (const delta of [0.45, 0.55, 0.8]) {
        loop2D.update(delta)
        loop3D.update(delta)
      }
      const replacementPixels = { flat: [], space: [] }
      const lead = move.slice(0, 1)
      const replacement2D = createSpriteAnimation(sprite, lead, {
        onFrameChange: () => replacementPixels.flat.push(readFlat()),
      })
      const replacement3D = createSpriteAnimation(plane, lead, {
        animationSpeed: -1,
        onFrameChange: () => replacementPixels.space.push(readSpace()),
      })
      replacement2D.playFrames(move, 1)
      replacement3D.playFrames(move, 1)
      replacement2D.update(0.25)
      replacement3D.update(0.25)
      const scrub2D = createSpriteAnimation(sprite, move, { fps: 10 })
      const scrub3D = createSpriteAnimation(plane, move, { fps: 20 })
      const scrubPixels = [0, 0.18, 0.5, 0.83, 1, 0].map((progress) => {
        scrub2D.seekProgress(progress)
        scrub3D.seekProgress(progress)
        return [readFlat(), readSpace()]
      })
      scene.dispose()
      return { samples, stopped, preservedOnRejection, loopPixels, replacementPixels, scrubPixels }
    }
    finally {
      stop()
    }
  })
  const red = [255, 0, 0, 255]
  const blue = [0, 0, 255, 255]
  assert.deepEqual(pixels, {
    samples: [[red, red], [blue, blue], [blue, blue], [red, red], [blue, blue], [red, red]],
    stopped: true,
    preservedOnRejection: true,
    loopPixels: { flat: [red, blue, red], space: [red, blue, red] },
    replacementPixels: { flat: [blue, red], space: [blue, red] },
    scrubPixels: [[red, red], [red, blue], [blue, blue], [red, blue], [red, red], [red, red]],
  })
  console.log('Multi-page atlas: 2D and WebGL switch directly to the selected frame and follow their own frame durations on the same progress')
}
