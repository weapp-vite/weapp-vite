import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices } from 'playwright'

const origin = 'https://wevu-haptics.test'
const modules = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))
const fixture = `<!doctype html><meta charset="utf-8">
<canvas style="width:180px;height:120px;display:block"></canvas>
<button id="feedback">Try feedback</button><button id="stop">Stop game</button>
<script type="module">
  import { startWebGame } from '/pixi/game.mjs';
  let context, startup;
  const stop = startWebGame((_, assets) => {
    context = assets;
    return {
      resize() {}, frame() {}, frameMode: 'on-demand',
      enter() {
        const active = navigator.userActivation.hasBeenActive;
        startup = context.vibrate(document.hidden ? 'long' : 'light').then(accepted => ({ active, accepted }));
      },
    };
  }, { canvas: document.querySelector('canvas') });
  window.before = await startup;
  document.querySelector('#feedback').onclick = async () => {
    window.after = [await context.vibrate(), await context.vibrate('medium'), await context.vibrate('heavy'), await context.vibrate('long')];
  };
  document.querySelector('#stop').onclick = async () => {
    stop();
    window.afterStop = await context.vibrate();
  };
</script>`

const browser = await chromium.launch()
try {
  for (const mode of ['native', 'unavailable', 'hidden']) {
    const context = await browser.newContext(devices['Pixel 7'])
    try {
      const page = await context.newPage()
      page.setDefaultTimeout(5000)
      await page.addInitScript((mode) => {
        const native = Navigator.prototype.vibrate
        window.vibrationCalls = []
        if (mode === 'unavailable') {
          Object.defineProperty(Navigator.prototype, 'vibrate', { value: undefined })
          return
        }
        if (mode === 'hidden') {
          Object.defineProperty(Document.prototype, 'hidden', { get: () => true })
        }
        Navigator.prototype.vibrate = function (duration) {
          // 隐藏启动用会接受振动的 WebView 假实现，确认库根本不提交请求。
          const accepted = mode === 'hidden' || native.call(this, duration)
          window.vibrationCalls.push([duration, accepted])
          return accepted
        }
      }, mode)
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
      await page.waitForFunction(() => window.before !== undefined)
      assert.deepEqual(await page.evaluate(() => window.before), { active: false, accepted: false }, `${mode}: no accepted vibration at startup`)
      await page.getByRole('button', { name: 'Try feedback' }).tap()
      await page.waitForFunction(() => Array.isArray(window.after))
      await page.getByRole('button', { name: 'Stop game' }).tap()
      await page.waitForFunction(() => window.afterStop !== undefined)
      const observed = await page.evaluate(() => ({ after: window.after, afterStop: window.afterStop, calls: window.vibrationCalls }))
      const supported = mode === 'native'
      assert.deepEqual(observed, {
        after: [supported, false, false, supported],
        afterStop: false,
        calls: supported ? [[15, false], [15, true], [400, true]] : [],
      }, mode)
      console.log(`H5 haptics (${mode}): ${JSON.stringify(observed)}`)
    }
    finally {
      await context.close()
    }
  }
}
finally {
  await browser.close()
}
