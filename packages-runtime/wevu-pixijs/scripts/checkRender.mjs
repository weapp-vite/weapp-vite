import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import process from 'node:process'
import { chromium } from 'playwright'
import { verifyDataUrlCapture, verifyOffscreenCapture, verifyWebGLDataUrlCapture } from './canvasCaptureCheck.mjs'
import { verifyContextRecovery } from './contextRecoveryCheck.mjs'
import { verifyBoundedImageCache, verifyDecodedImageBudget, verifyDownloadedArtwork, verifySharedTextRead } from './downloadCheck.mjs'
import { verifyAtlasResolution, verifyBlendModes, verifyGameLayout, verifyLayerOrder, verifyPivot, verifyRoundedRects, verifySlicedSprites } from './layoutCheck.mjs'
import { verifyMeshAlpha, verifySteppedMotion, verifyTransparentSort } from './meshAlphaCheck.mjs'
import { verifyClippedContainers, verifyPathNodes } from './pathCheck.mjs'
import { verifyTextNodes } from './textCheck.mjs'
import { verifyDynamicTexture, verifyLinkedAtlas, verifyMeshTextures, verifyPlane, verifyPlaneAtlas } from './textureCheck.mjs'

const fixtures = new Map([['/', '<main><canvas id="flat"></canvas><canvas id="space"></canvas></main>']])
const dist = new URL('../dist/', import.meta.url)
for (const entry of await readdir(dist)) {
  if (entry.endsWith('.mjs')) {
    fixtures.set(`/${entry}`, await readFile(new URL(entry, dist), 'utf8'))
  }
}

const browser = await chromium.launch({
  channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.route('http://graphics.test/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    const body = fixtures.get(pathname)
    await route.fulfill({
      body,
      status: body === undefined ? 404 : 200,
      contentType: pathname === '/' ? 'text/html' : 'text/javascript',
    })
  })
  await page.goto('http://graphics.test/')
  const result = await page.evaluate(async () => {
    const { Container2D, createRenderer2D, Rect2D, Sprite2D } = await import('/2d.mjs')
    const { createBoxGeometry, createRenderer3D, createScene3D } = await import('/3d.mjs')
    const flat = document.querySelector('#flat')
    const space = document.querySelector('#space')

    const renderer2D = createRenderer2D(flat)
    renderer2D.resize(100, 80, 2)
    const context = flat.getContext('2d')
    const pixel2D = (x, y) => Array.from(context.getImageData(x, y, 1, 1).data)
    const red = new Rect2D(30, 30, '#f00')
    const group = new Container2D()
    group.x = 20
    group.y = 10
    group.rotation = Math.PI / 2
    group.alpha = 0.5
    group.addChild(new Rect2D(8, 8, '#0f0'))
    renderer2D.stage.addChild(red)
    renderer2D.stage.addChild(group)

    const image = document.createElement('canvas')
    image.width = image.height = 0
    const sprite = new Sprite2D(image)
    image.width = image.height = 6
    const source = image.getContext('2d')
    source.fillStyle = '#00f'
    source.fillRect(0, 0, 6, 6)
    sprite.x = 40
    sprite.y = 10
    renderer2D.stage.addChild(sprite)
    renderer2D.render()
    const flatSize = [flat.width, flat.height]
    const redPixel = pixel2D(10, 10)
    const overlapPixel = pixel2D(32, 28)
    const spritePixel = pixel2D(84, 24)
    renderer2D.stage.removeChild(red)
    group.visible = false
    renderer2D.render()
    const clearedPixel = pixel2D(32, 28)
    flat.width = 100
    renderer2D.render()
    const resizedSpritePixel = pixel2D(42, 24)
    renderer2D.stage.addChild(red)
    renderer2D.stage.addChild(group)
    group.visible = true
    renderer2D.render()

    const gl = space.getContext('webgl')
    const oldFramebuffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, oldFramebuffer)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, 0, 0, 0)
    const renderer3D = createRenderer3D(space)
    renderer3D.resize(100, 80)
    const pixel3D = () => {
      const rgba = new Uint8Array(4)
      gl.readPixels(50, 40, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
      return Array.from(rgba)
    }
    const triangle = (z, r, g, b) => new Float32Array([-1, -1, z, r, g, b, 1, -1, z, r, g, b, 0, 1, z, r, g, b])
    const near = renderer3D.createMesh(triangle(1, 1, 0, 0))
    const far = renderer3D.createMesh(triangle(0, 0, 0, 1))
    renderer3D.render([near, far])
    const depthPixel = pixel3D()
    gl.deleteFramebuffer(oldFramebuffer)
    near.dispose()
    renderer3D.render([far])
    const farPixel = pixel3D()
    renderer3D.render([far], { position: [4, 0, 5], target: [4, 0, 0] })
    const cameraPixel = pixel3D()
    const cube = renderer3D.createMesh(createBoxGeometry(2))
    cube.rotation = [0.35, 0.55, 0]
    renderer3D.render([cube])
    const cubePixel = pixel3D()
    const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING)
    const program = gl.getParameter(gl.CURRENT_PROGRAM)
    renderer3D.dispose()
    const resourcesReleased = buffer !== null && program !== null && !gl.isBuffer(buffer) && !gl.isProgram(program)
    let disposedRendererRejected = false
    try {
      renderer3D.render([cube])
    }
    catch {
      disposedRendererRejected = true
    }
    const reopened = createRenderer3D(space)
    reopened.render([])
    let oldMeshRejected = false
    try {
      reopened.render([cube])
    }
    catch {
      oldMeshRejected = true
    }
    reopened.resize(160, 100, 1.5)
    const camera = { position: [1, 2, 5] }
    const nearBox = reopened.createBox({ color: 0x00FF00, position: [1, 0.4, 1], size: [0.8, 1, 0.6], rotation: [0.2, 0.5, 0.6] })
    const farBox = reopened.createBox({ color: 0x0000FF, position: [0.7, -0.08, -0.2], size: [0.9, 1, 0.8] })
    const tie = reopened.createBox({ position: nearBox.position, size: nearBox.scale, rotation: nearBox.rotation })
    const nonBox = reopened.createMesh(createBoxGeometry(2))
    nonBox.position = nearBox.position
    const touch = reopened.project(nearBox.position, camera)
    const atTouch = boxes => reopened.pickBox(touch.x, touch.y, boxes, camera)
    const nearestBox = atTouch([farBox, nearBox]) === nearBox
    const selectedSubset = atTouch([farBox]) === farBox
    const tied = atTouch([tie, nearBox]) === tie
    reopened.render([farBox, nearBox], camera)
    const boxPixel = new Uint8Array(4)
    gl.readPixels(Math.floor(touch.x * 1.5), space.height - 1 - Math.floor(touch.y * 1.5), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, boxPixel)
    nearBox.visible = false
    const hiddenBox = atTouch([nearBox, farBox]) === farBox
    nearBox.visible = true
    nearBox.dispose()
    const staleCandidates = atTouch([nearBox, nonBox, cube]) === undefined
    const border = reopened.pickBox(160, touch.y, [farBox], camera) === undefined
    const centered = reopened.createBox({ size: [2, 2, 2] })
    const expectedContact = [0.32, -0.27, 1]
    const contactScreen = reopened.project(expectedContact)
    const intersection = { point: [0, 0, 0], depth: -1 }
    const matchedContact = reopened.pickBox(contactScreen.x, contactScreen.y, [centered], undefined, intersection)
    const correctFace = matchedContact === centered && Math.abs(intersection.depth - 4) < 1e-6
      && intersection.point.every((value, i) => Math.abs(value - expectedContact[i]) < 1e-6)
    const savedContact = [intersection.depth, ...intersection.point]
    const untouchedMiss = reopened.pickBox(160, contactScreen.y, [centered], undefined, intersection) === undefined
      && reopened.pickBox(1, 1, [centered], undefined, intersection) === undefined
      && [intersection.depth, ...intersection.point].every((value, i) => value === savedContact[i])
    const inside = reopened.pickBox(80, 50, [centered], { position: [0, 0, 0], target: [0, 0, -1] }, intersection)
    const hitFromInside = inside === centered && intersection.depth === 1 && intersection.point[2] === -1
    const acquired = [0, 0, 0]
    const reentrant = {
      depth: -1,
      get point() {
        reopened.pickBox(80, 50, [centered], { position: [5, 0, 0] })
        return acquired
      },
    }
    const independentOfOutputAccessor = reopened.pickBox(80, 50, [centered], undefined, reentrant) === centered
      && reentrant.depth === 4 && acquired[0] === 0 && acquired[1] === 0 && acquired[2] === 1
    centered.dispose()
    const anchors = [{ at: farBox.position }, { at: nearBox.position }]
    const selectAnchor = item => item.at
    const pickingAtTouch = reopened.pickProjected(touch.x, touch.y, anchors, (item) => {
      // 自定义解析可复用同一渲染器做另一组交互查询。
      reopened.pickProjected(80, 50, anchors, selectAnchor, { camera: { position: [-5, 1, 0] } })
      return item.at
    }, { camera, radius: 1 }) === anchors[1]
    reopened.resize(240, 110, 2)
    const movedCamera = { position: [-3, 2, 5] }
    const afterResize = reopened.project(farBox.position, movedCamera)
    const pickingAfterResize = reopened.pickProjected(afterResize.x, afterResize.y, anchors, selectAnchor, { camera: movedCamera, radius: 1 }) === anchors[0]
    const pickAtOffset = radius => reopened.pickProjected(afterResize.x + 12, afterResize.y, anchors, selectAnchor, {
      camera: movedCamera,
      radius: 20,
      radiusOf: target => target === anchors[0] ? radius : 0,
    })
    const perTargetRadius = pickAtOffset(16) === anchors[0] && pickAtOffset(8) === undefined
    const staleProjection = reopened.pickProjected(touch.x, touch.y, [anchors[1]], selectAnchor, { camera: movedCamera, radius: 1 }) === undefined
    reopened.dispose()

    const scene = createScene3D(space, { camera: { position: [1, 2, 5] } })
    scene.resize(160, 100, 2)
    const front = scene.box({ color: 0xFF0000, position: [1, 0.4, 1], size: [0.8, 1, 0.6], rotation: [0.2, 0.5, 0.6] })
    const back = scene.box({ color: 0x0000FF, position: [0.7, -0.08, -0.2], size: [0.9, 1, 0.8] })
    const point = scene.project(front.position)
    const out = [0, 0, 0]
    const onPlane = scene.unprojectToPlane(point.x, point.y, { point: front.position, normal: [0, 1, 0] }, out)
    const matchingPlane = onPlane === out && out.every((component, index) => Math.abs(component - front.position[index]) < 1e-5)
    const savedHit = out.slice()
    scene.resize(160, 100, 1.5)
    const changedDpr = scene.unprojectToPlane(point.x, point.y, { point: front.position, normal: [0, 1, 0] }, out)
    const stablePlane = changedDpr === out && out.every((component, index) => component === savedHit[index])
    scene.resize(160, 100, 2)
    const sceneHit = { point: [0, 0, 0], depth: -1 }
    const storage = sceneHit.point
    const nearest = scene.pick(point.x, point.y, sceneHit) === front
    const backOnScreen = scene.project(sceneHit.point)
    const exactScreenPosition = backOnScreen && Math.hypot(backOnScreen.x - point.x, backOnScreen.y - point.y) < 1e-5
    const contactBeforeResize = [sceneHit.depth, ...sceneHit.point]
    scene.resize(160, 100, 1.5)
    const sameContactAtDifferentDpr = scene.pick(point.x, point.y, sceneHit) === front
      && sceneHit.point === storage && [sceneHit.depth, ...sceneHit.point].every((value, i) => value === contactBeforeResize[i])
    scene.resize(160, 100, 2)
    scene.render()
    const pickedPixel = new Uint8Array(4)
    gl.readPixels(Math.floor(point.x * 2), space.height - 1 - Math.floor(point.y * 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pickedPixel)
    front.visible = false
    const hidden = scene.pick(point.x, point.y) === back
    const outside = scene.pick(2, 2) === undefined
    scene.dispose()
    const disposedScene = scene.pick(point.x, point.y) === undefined

    return {
      flatSize,
      redPixel,
      overlapPixel,
      spritePixel,
      resizedSpritePixel,
      clearedPixel,
      depthPixel,
      farPixel,
      cameraPixel,
      cubePixel,
      resourcesReleased,
      disposedRendererRejected,
      oldMeshRejected,
      picking: { nearest, hidden, outside, disposedScene, pixel: Array.from(pickedPixel) },
      rendererPicking: { nearestBox, selectedSubset, tied, hiddenBox, staleCandidates, border, pixel: [...boxPixel] },
      projectedPicking: { pickingAtTouch, pickingAfterResize, perTargetRadius, staleProjection },
      planeProjection: { matchingPlane, stablePlane },
      boxContact: { correctFace, untouchedMiss, hitFromInside, independentOfOutputAccessor, exactScreenPosition, sameContactAtDifferentDpr },
    }
  })

  assert.deepEqual(result.flatSize, [200, 160], 'DPR backing size')
  assert.deepEqual(result.redPixel, [255, 0, 0, 255], '2D rectangle')
  assert.ok(Math.abs(result.overlapPixel[0] - 127.5) <= 1 && Math.abs(result.overlapPixel[1] - 127.5) <= 1, 'nested rotation and opacity')
  assert.deepEqual(result.spritePixel, [0, 0, 255, 255], '2D image sprite')
  assert.deepEqual(result.resizedSpritePixel, [0, 0, 255, 255], '2D logical coordinates survive a backing-size change')
  assert.equal(result.clearedPixel[3], 0, 'removed/hidden objects do not persist across frames')
  assert.deepEqual(result.depthPixel, [255, 0, 0, 255], 'near mesh occludes far mesh regardless of draw order')
  assert.deepEqual(result.farPixel, [0, 0, 255, 255], 'remaining mesh after disposal')
  assert.deepEqual(result.cameraPixel, [0, 0, 0, 0], 'moving the camera moves the mesh off center')
  assert.equal(result.cubePixel[3], 255, 'rotated 3D box covers the canvas center')
  assert.equal(result.resourcesReleased, true, 'disposal deletes the WebGL buffer and program')
  assert.equal(result.disposedRendererRejected, true, 'disposed renderer refuses another frame')
  assert.equal(result.oldMeshRejected, true, 'reopening the canvas does not reuse meshes from its former renderer')
  assert.deepEqual(result.picking, {
    nearest: true,
    hidden: true,
    outside: true,
    disposedScene: true,
    pixel: [255, 0, 0, 255],
  }, 'logical picking agrees with WebGL depth and transformed box geometry at DPR 2')
  assert.deepEqual(result.rendererPicking, {
    nearestBox: true,
    selectedSubset: true,
    tied: true,
    hiddenBox: true,
    staleCandidates: true,
    border: true,
    pixel: [0, 255, 0, 255],
  }, 'direct picking uses live box candidates and the rendered camera at a fractional device pixel ratio')
  assert.deepEqual(result.projectedPicking, {
    pickingAtTouch: true,
    pickingAfterResize: true,
    perTargetRadius: true,
    staleProjection: true,
  }, 'projected anchors agree with the rendered box at fractional DPR and use current CPU transforms before redraw')
  assert.deepEqual(result.planeProjection, { matchingPlane: true, stablePlane: true }, 'rendered scene unprojects to the same world point after a DPR change')
  assert.deepEqual(result.boxContact, {
    correctFace: true,
    untouchedMiss: true,
    hitFromInside: true,
    independentOfOutputAccessor: true,
    exactScreenPosition: true,
    sameContactAtDifferentDpr: true,
  }, 'reusable box hits contain the surface intersection in world space, independent of DPR')
  await verifyTextNodes(page)
  await verifyPathNodes(page)
  await verifyClippedContainers(page)
  await verifyMeshTextures(page)
  await verifyDynamicTexture(page)
  await verifyPlane(page)
  await verifyPlaneAtlas(page)
  await verifyLinkedAtlas(page)
  await verifyMeshAlpha(page)
  await verifySteppedMotion(page)
  await verifyTransparentSort(page)
  await verifyContextRecovery(page)
  await verifyGameLayout(page)
  await verifyLayerOrder(page)
  await verifyPivot(page)
  await verifyBlendModes(page)
  await verifyRoundedRects(page)
  await verifyAtlasResolution(page)
  await verifySlicedSprites(page)
  await verifyOffscreenCapture(page)
  await verifyDataUrlCapture(page)
  await verifyWebGLDataUrlCapture(page)
  await verifyDownloadedArtwork(page)
  await verifySharedTextRead(page)
  await verifyBoundedImageCache(page)
  await verifyDecodedImageBudget(page)
  const clockRecovery = await page.evaluate(async () => {
    const { startWebGame } = await import('/game.mjs')
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'width:32px;height:24px'
    document.body.append(canvas)
    const context = canvas.getContext('2d')
    const times = [100, 140, NaN, 5000, 5040]
    const deltas = []
    const originalNow = Object.getOwnPropertyDescriptor(performance, 'now')
    Object.defineProperty(performance, 'now', { value: () => times[deltas.length], configurable: true })
    let stop
    try {
      await new Promise((done) => {
        let progress = 0
        stop = startWebGame((_, { invalidate }) => ({
          frameMode: 'on-demand',
          resize() {},
          frame(seconds) {
            deltas.push(seconds)
            progress += seconds
            context.fillStyle = '#00ff00'
            context.fillRect(Math.round(progress * 25), 0, 1, 1)
            if (deltas.length === times.length) {
              done()
            }
            else {
              invalidate()
            }
          },
        }), { canvas })
      })
      return { deltas, pixel: Array.from(context.getImageData(2, 0, 1, 1).data) }
    }
    finally {
      stop?.()
      if (originalNow) {
        Object.defineProperty(performance, 'now', originalNow)
      }
      else {
        Reflect.deleteProperty(performance, 'now')
      }
      canvas.remove()
    }
  })
  assert.deepEqual(clockRecovery, {
    deltas: [0, 0.04, 0, 0, 0.04],
    pixel: [0, 255, 0, 255],
  }, 'Web game redraws through an invalid clock sample without advancing simulation')
  console.log('H5 game clock: drawing resumes after an invalid sample without catch-up or NaN')
  console.log('2D and WebGL pixel checks passed:', result)
}
finally {
  await browser.close()
}
