import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import process from 'node:process'
import { chromium } from 'playwright'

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
    const { createBoxGeometry, createRenderer3D } = await import('/3d.mjs')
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
    reopened.dispose()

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
  console.log('2D and WebGL pixel checks passed:', result)
}
finally {
  await browser.close()
}
