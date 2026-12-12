import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const origin = 'http://wevu-keys.test'
const moduleDirectory = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))
const fixture = `<!doctype html><meta charset="utf-8">
<style>canvas { display: block; width: 240px; height: 120px; touch-action: none; }</style>
<canvas id="first" tabindex="0" aria-label="First game"></canvas>
<label>Player name <input id="name"></label>
<canvas id="second" tabindex="0" aria-label="Second game"></canvas>
<button id="stop">Stop first game</button>
<button id="transfer">Transfer focus on next A</button>
<script type="module">
  import { startWebGame } from '/pixi/game.mjs';
  const events = window.gameKeys = [];
  function mount(id) {
    return startWebGame(() => ({
      frameMode: 'on-demand', resize() {}, frame() {},
      keyInput(kind, event) {
        if (event.code === 'KeyA') {
          events.push([id, kind, event.key, event.repeat, event.shiftKey, event.timeStamp !== undefined]);
        }
      },
    }), { canvas: document.getElementById(id) });
  }
  document.querySelector('#stop').onclick = mount('first');
  mount('second');
  function transfer(event) {
    if (event.code === 'KeyA') {
      document.removeEventListener('keydown', transfer, true);
      document.querySelector('#name').focus();
    }
  }
  document.querySelector('#transfer').onclick = () => document.addEventListener('keydown', transfer, true);
</script>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: fixture })
    }
    else if (/^\/pixi\/[\w-]+\.mjs$/.test(url.pathname)) {
      await route.fulfill({ contentType: 'text/javascript', path: path.join(moduleDirectory, path.basename(url.pathname)) })
    }
    else {
      await route.fulfill({ status: 404 })
    }
  })
  await page.goto(origin)
  await page.waitForFunction(() => Array.isArray(window.gameKeys))
  const { keyboard } = page
  const first = page.locator('#first')
  const second = page.locator('#second')
  await first.click()
  await keyboard.down('KeyA')
  await keyboard.down('KeyA')
  await keyboard.press('Tab')
  await keyboard.up('KeyA')
  await keyboard.press('KeyA')
  assert.equal(await page.getByRole('textbox', { name: 'Player name' }).inputValue(), 'a')
  const firstEvents = [
    ['first', 'down', 'a', false, false, true],
    ['first', 'down', 'a', true, false, true],
    ['first', 'cancel', 'a', false, false, false],
  ]
  assert.deepEqual(await page.evaluate(() => window.gameKeys), firstEvents, 'only the focused canvas receives keys, and Tab cancels the held key')

  await keyboard.press('Tab')
  assert.equal(await second.evaluate(canvas => canvas.matches(':focus')), true)
  await keyboard.press('Shift+KeyA')
  await keyboard.down('KeyA')
  await first.click()
  await keyboard.down('KeyA')
  await keyboard.up('KeyA')
  await keyboard.press('KeyA')
  const beforeTransfer = await page.evaluate(() => window.gameKeys.length)
  await page.getByRole('button', { name: 'Transfer focus on next A' }).click()
  await first.click()
  await keyboard.press('KeyA')
  assert.equal(await page.getByRole('textbox', { name: 'Player name' }).evaluate(input => input.matches(':focus')), true)
  assert.equal(await page.evaluate(() => window.gameKeys.length), beforeTransfer, 'ignore a key whose original target lost focus during dispatch')
  await first.click()
  await keyboard.press('KeyA')
  await page.getByRole('button', { name: 'Stop first game' }).click()
  await first.click()
  await keyboard.press('KeyA')
  await second.click()
  await keyboard.press('KeyA')
  assert.deepEqual(await page.evaluate(() => window.gameKeys), [
    ...firstEvents,
    ['second', 'down', 'A', false, true, true],
    ['second', 'up', 'A', false, true, true],
    ['second', 'down', 'a', false, false, true],
    ['second', 'cancel', 'a', false, false, false],
    ['first', 'down', 'a', false, false, true],
    ['first', 'up', 'a', false, false, true],
    ['first', 'down', 'a', false, false, true],
    ['first', 'up', 'a', false, false, true],
    ['second', 'down', 'a', false, false, true],
    ['second', 'up', 'a', false, false, true],
  ])
  assert.deepEqual(pageErrors, [])
  console.log('H5 keyboard: native keys, repeat and modifiers, focus loss, text editing, and independent game teardown passed')
}
finally {
  await browser.close()
}
