import assert from 'node:assert/strict'
import path from 'node:path'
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
  const wheels = window.wheels = [];
  const nativeWheels = window.nativeWheels = [];
  window.touchCount = 0;
  window.addEventListener('wheel', ({ deltaX, deltaY, deltaZ, deltaMode }) => {
    nativeWheels.push([deltaX, deltaY, deltaZ, deltaMode]);
  }, { passive: true });
  function mount(id) {
    return startWebGame(() => ({
      frameMode: 'on-demand', resize() {}, frame() {},
      input() { window.touchCount++; },
      wheelInput({ x, y, deltaX, deltaY, deltaZ, deltaMode }) {
        wheels.push([id, x, y, deltaX, deltaY, deltaZ, deltaMode]);
      },
    }), document.getElementById(id));
  }
  document.querySelector('#stop').onclick = mount('first');
  mount('second');
</script>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 540 }, deviceScaleFactor: 2 })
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
  await page.mouse.move(116, 123)
  await page.mouse.wheel(0, 80)
  await page.waitForFunction(() => window.nativeWheels.length === 1 && scrollY > 0)
  // Chromium 的自动化注入量不一定等于 DOM 实际收到的像素量。
  const nativeDeltas = await page.evaluate(() => window.nativeWheels[0])
  assert.ok(nativeDeltas[1] > 0)
  assert.equal(nativeDeltas[3], 0)
  const initial = ['first', 36, 23, ...nativeDeltas]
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
  assert.deepEqual(await page.evaluate(() => ({ wheels: window.wheels, touches: window.touchCount })), {
    wheels: [initial, ['first', 15, 21, 3, -4, 5, 1], ['first', 15, 21, 3, -4, 5, 2], ['second', 15, 21, 3, -4, 5, 0]],
    touches: 0,
  })
  console.log('H5 wheel: real scroll, canvas-relative coordinates, raw delta modes, reserved zoom modifiers and independent teardown passed')
}
finally {
  await browser.close()
}
