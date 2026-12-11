import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const origin = 'https://wevu-wheel.test'
const modules = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))
const fixture = `<!doctype html><meta charset="utf-8">
<style>
  body { margin: 0; min-height: 2000px; }
  canvas { position: fixed; top: 100px; width: 220px; height: 180px; }
  #first { left: 80px; } #second { left: 420px; }
</style>
<button id="stop">Stop first game</button><canvas id="first"></canvas><canvas id="second"></canvas>
<script type="module">
  import { startWebGame } from '/pixi/game.mjs';
  import { createRenderer2D } from '/pixi/2d.mjs';
  const wheels = window.wheels = [];
  const nativeWheels = window.nativeWheels = [];
  const touches = window.touches = [];
  const mouse = window.mouse = [];
  const nativeMoves = window.nativeMoves = [];
  window.addEventListener('pointermove', ({ pointerType, button, movementX, movementY, timeStamp }) => {
    if (pointerType === 'mouse' && button === -1) nativeMoves.push([movementX, movementY, timeStamp]);
  }, { capture: true });
  window.addEventListener('wheel', ({ deltaX, deltaY, deltaZ, deltaMode }) => {
    nativeWheels.push([deltaX, deltaY, deltaZ, deltaMode]);
  }, { passive: true });
  function mount(id) {
    const canvas = document.getElementById(id);
    const renderer = id === 'second' ? createRenderer2D(canvas) : undefined;
    renderer?.stage.rect({ x: 58, y: 66, width: 12, height: 12, color: '#ff0000' });
    return startWebGame((_, { invalidateLayout }) => ({
      frameMode: 'on-demand',
      resize(viewport) {
        if (renderer) {
          window.refreshCanvasLayout = invalidateLayout;
          window.viewport = viewport;
          renderer.resize(viewport.width, viewport.height, viewport.pixelRatio);
        }
      },
      frame() { renderer?.render(); },
      input: id === 'second' ? (kind, x, y) => { touches.push([kind, x, y]); } : undefined,
      mouseInput: {
        move({ x, y, movementX, movementY, timeStamp }) { mouse.push([id, 'move', x, y, movementX, movementY, timeStamp]); },
        down({ x, y, button }) { mouse.push([id, 'down', x, y, button]); },
        up({ x, y, button }) { mouse.push([id, 'up', x, y, button]); },
      },
      wheelInput({ x, y, deltaX, deltaY, deltaZ, deltaMode }) {
        wheels.push([id, x, y, deltaX, deltaY, deltaZ, deltaMode]);
      },
    }), { canvas });
  }
  document.querySelector('#stop').onclick = mount('first');
  mount('second');
  window.addEventListener('resize', () => { window.measuredWidth = innerWidth; });
</script>`

const browser = await chromium.launch({ channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL })
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 540 }, deviceScaleFactor: 2, hasTouch: true })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(5000)
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: fixture })
    }
    else if (/^\/pixi\/[\w-]+\.mjs$/.test(url.pathname)) {
      await route.fulfill({ contentType: 'text/javascript', path: path.join(modules, path.basename(url.pathname)) })
    }
    else {
      await route.fulfill({ status: 404 })
    }
  })
  await page.goto(origin)
  await page.waitForFunction(() => Array.isArray(window.wheels))
  await page.mouse.move(456, 123)
  await page.mouse.wheel(0, 80)
  await page.waitForFunction(() => window.nativeWheels.length === 1 && scrollY > 0)
  // Chromium 的自动化注入量不一定等于 DOM 实际收到的像素量。
  const nativeDeltas = await page.evaluate(() => window.nativeWheels[0])
  assert.ok(nativeDeltas[1] > 0)
  assert.equal(nativeDeltas[3], 0)
  const initial = ['second', 36, 23, ...nativeDeltas]
  assert.deepEqual(await page.evaluate(() => window.wheels), [initial], 'canvas-relative wheel coordinates must not use DPR or prevent page scroll')

  await page.mouse.move(748, 210)
  await page.mouse.wheel(0, 70)
  await page.waitForFunction(() => window.nativeWheels.length === 2)
  assert.deepEqual(await page.evaluate(() => window.wheels), [initial], 'wheel outside the canvas must not reach either game')

  async function dispatch(id, variants) {
    await page.locator(`#${id}`).evaluate((canvas, variants) => {
      const { left, top, width } = canvas.getBoundingClientRect()
      for (const { outside = false, ...options } of variants) {
        canvas.dispatchEvent(new WheelEvent('wheel', {
          clientX: left + (outside ? width + 1 : 15),
          clientY: top + 21,
          bubbles: true,
          deltaX: 3,
          deltaY: -4,
          deltaZ: 5,
          ...options,
        }))
      }
    }, variants)
  }
  await dispatch('first', [{ deltaMode: 1 }, { deltaMode: 2 }, { outside: true }, { ctrlKey: true }, { metaKey: true }])
  await page.getByRole('button', { name: 'Stop first game' }).click()
  await dispatch('first', [{}])
  await dispatch('second', [{ deltaMode: 0 }])
  assert.deepEqual(await page.evaluate(() => ({ wheels: window.wheels, touches: window.touches.length })), {
    wheels: [initial, ['first', 15, 21, 3, -4, 5, 1], ['first', 15, 21, 3, -4, 5, 2], ['second', 15, 21, 3, -4, 5, 0]],
    touches: 0,
  })
  console.log('H5 wheel: real scroll, canvas-relative coordinates, raw delta modes, reserved zoom modifiers and independent teardown passed')

  await page.reload()
  await page.waitForFunction(() => Array.isArray(window.mouse))
  await page.mouse.move(748, 210)
  await page.mouse.move(116, 123)
  const readMouse = () => page.evaluate(() => window.mouse)
  const nativeMove = await page.evaluate(() => window.nativeMoves.at(-1))
  assert.notEqual(nativeMove[0], 0, 'test must measure an actual host movement delta')
  assert.deepEqual(await readMouse(), [['first', 'move', 36, 23, ...nativeMove]])

  await page.mouse.down({ button: 'left' })
  await page.mouse.down({ button: 'right' })
  await page.mouse.down({ button: 'middle' })
  await page.mouse.up({ button: 'left' })
  await page.mouse.up({ button: 'right' })
  await page.mouse.move(444, 123)
  await page.mouse.up({ button: 'middle' })
  const chord = await readMouse()
  assert.deepEqual(chord.map(event => event.slice(0, event[1] === 'move' ? 4 : 5)), [
    ['first', 'move', 36, 23],
    ['first', 'down', 36, 23, 0],
    ['first', 'down', 36, 23, 2],
    ['first', 'down', 36, 23, 1],
    ['first', 'up', 36, 23, 0],
    ['first', 'up', 36, 23, 2],
    ['first', 'move', 364, 23],
    ['first', 'up', 364, 23, 1],
  ], 'a chord and its final release outside must stay with the initiating game')

  await page.touchscreen.tap(458, 146)
  assert.deepEqual(await readMouse(), chord, 'touch compatibility events must not duplicate mouse actions')
  assert.equal(await page.evaluate(() => window.touches.length), 2, 'the existing touch route must still deliver start and end')

  await page.mouse.move(116, 123)
  await page.mouse.down({ button: 'middle' })
  const held = await readMouse()
  assert.deepEqual(held.at(-1), ['first', 'down', 36, 23, 1])
  await page.getByRole('button', { name: 'Stop first game' }).focus()
  await page.keyboard.press('Enter')
  await page.mouse.up({ button: 'middle' })
  await page.mouse.move(449, 132)
  const remaining = await readMouse()
  assert.deepEqual(remaining.slice(0, -1), held)
  assert.deepEqual(remaining.at(-1).slice(0, 4), ['second', 'move', 29, 32])

  const second = page.locator('#second')
  await second.evaluate((canvas) => {
    canvas.style.transformOrigin = '0 0'
    canvas.style.transform = 'translate(12px, 6px) scale(0.5, 1.5)'
  })
  const bounds = await second.boundingBox()
  assert.deepEqual(bounds, { x: 432, y: 106, width: 110, height: 270 })
  await page.mouse.move(bounds.x + 32, bounds.y + 108)
  const scaledMove = (await readMouse()).at(-1)
  assert.deepEqual(scaledMove.slice(0, 4), ['second', 'move', 64, 72])
  assert.deepEqual(scaledMove.slice(4), await page.evaluate(() => window.nativeMoves.at(-1)), 'visual scaling must not alter raw movement')
  await page.mouse.down()
  await page.mouse.up()
  assert.deepEqual((await readMouse()).slice(-2), [['second', 'down', 64, 72, 0], ['second', 'up', 64, 72, 0]])
  await page.touchscreen.tap(bounds.x + 32, bounds.y + 108)
  assert.deepEqual(await page.evaluate(() => window.touches.slice(-2)), [['start', 64, 72], ['end', 64, 72]])
  await page.mouse.wheel(0, 35)
  await page.waitForFunction(() => window.wheels.length > 0)
  assert.deepEqual(await page.evaluate(() => window.wheels.at(-1)), await page.evaluate(() => ['second', 64, 72, ...window.nativeWheels.at(-1)]))

  await page.setViewportSize({ width: 820, height: 550 })
  await page.waitForFunction(() => window.measuredWidth === 820)
  assert.deepEqual(await second.evaluate(canvas => [window.viewport.width, window.viewport.height, canvas.width, canvas.height]), [220, 180, 440, 360])
  assert.deepEqual(await second.evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(128, 144, 1, 1).data)), [255, 0, 0, 255])

  await second.evaluate((canvas) => {
    canvas.style.boxSizing = 'border-box'
    canvas.style.padding = '12px 18px 8px 10px'
    canvas.style.border = 'solid transparent'
    canvas.style.borderWidth = '4px 6px 2px 8px'
  })
  await page.waitForFunction(() => window.viewport.width === 178 && window.viewport.height === 154)
  assert.deepEqual(await second.evaluate(canvas => [canvas.width, canvas.height]), [356, 308])
  const decorated = await second.boundingBox()
  const marker = { x: decorated.x + 41, y: decorated.y + 132 }
  await page.mouse.move(marker.x, marker.y)
  assert.deepEqual((await readMouse()).at(-1).slice(0, 4), ['second', 'move', 64, 72])
  await page.touchscreen.tap(marker.x, marker.y)
  assert.deepEqual(await page.evaluate(() => window.touches.slice(-2)), [['start', 64, 72], ['end', 64, 72]])
  assert.deepEqual(await second.evaluate(canvas => [...canvas.getContext('2d').getImageData(128, 144, 1, 1).data]), [255, 0, 0, 255])
  const beforeDecoratedWheel = await page.evaluate(() => window.wheels.length)
  await page.mouse.wheel(0, 30)
  await page.waitForFunction(before => window.wheels.length === before + 1, beforeDecoratedWheel)
  assert.deepEqual(await page.evaluate(() => window.wheels.at(-1).slice(0, 3)), ['second', 64, 72])

  const beforePadding = await page.evaluate(() => ({ wheel: window.wheels.length, native: window.nativeWheels.length, touch: window.touches.length }))
  const beforePaddingButtons = (await readMouse()).filter(event => event[1] !== 'move')
  await page.mouse.move(decorated.x + 6, marker.y)
  await page.mouse.down()
  await page.mouse.up()
  await page.mouse.wheel(0, 30)
  await page.waitForFunction(before => window.nativeWheels.length > before, beforePadding.native)
  assert.deepEqual((await readMouse()).filter(event => event[1] !== 'move'), beforePaddingButtons, 'CSS padding must not start a game click')
  assert.deepEqual(await page.evaluate(() => ({ wheel: window.wheels.length, touch: window.touches.length })), { wheel: beforePadding.wheel, touch: beforePadding.touch })

  await page.mouse.move(marker.x, marker.y)
  await page.mouse.down()
  await page.mouse.move(decorated.x + 6, marker.y)
  await page.mouse.up()
  assert.deepEqual((await readMouse()).at(-1), ['second', 'up', -6, 72, 0], 'a drag can still release over padding')
  assert.deepEqual(await page.evaluate(() => window.touches.at(-1)), ['end', -6, 72])

  await second.evaluate(canvas => canvas.style.boxSizing = 'content-box')
  await page.waitForFunction(() => window.viewport.width === 220 && window.viewport.height === 180)
  const contentBox = await second.boundingBox()
  await page.touchscreen.tap(contentBox.x + 41, contentBox.y + 132)
  assert.deepEqual(await page.evaluate(() => window.touches.slice(-2)), [['start', 64, 72], ['end', 64, 72]])

  await second.evaluate((canvas) => {
    canvas.style.paddingLeft = '18px'
    canvas.style.paddingRight = '10px'
    window.refreshCanvasLayout()
  })
  // 内容尺寸和外框都不变；下一宿主帧处理显式布局请求。
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const beforePaddingSwap = await page.evaluate(() => window.touches.length)
  await page.touchscreen.tap(contentBox.x + 45, contentBox.y + 132)
  assert.deepEqual(await page.evaluate(before => window.touches.slice(before), beforePaddingSwap), [['start', 64, 72], ['end', 64, 72]])

  const beforeDpr = await page.evaluate(() => window.touches.length)
  await page.mouse.move(contentBox.x + 45, contentBox.y + 132)
  await page.mouse.down()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 820, height: 550, deviceScaleFactor: 1, mobile: false })
  // Chromium 的 CDP 覆盖改变 DPR，但不发原生 media-query change。
  await page.evaluate(() => window.refreshCanvasLayout())
  await page.waitForFunction(() => window.viewport.pixelRatio === 1)
  assert.deepEqual(await second.evaluate(canvas => [canvas.width, canvas.height]), [220, 180])
  await page.mouse.up()
  assert.deepEqual(await page.evaluate(before => window.touches.slice(before), beforeDpr), [['start', 64, 72], ['end', 64, 72]], 'a DPR change redraws the canvas without canceling the held contact')
  await cdp.detach()
  console.log('H5 inputs and backing pixels share the content box under both CSS box-sizing modes')
  assert.deepEqual(errors, [])
  console.log('H5 input: CSS-scaled pointer and wheel positions match layout coordinates; raw deltas and backing size stay unchanged')
}
finally {
  await browser.close()
}
