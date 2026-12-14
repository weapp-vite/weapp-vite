import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { installAudioHarness } from './audioHarness.mjs'

const origin = 'http://wevu-audio.test'
const entry = `${origin}/example/game/`
const moduleDirectory = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))
const sample = path.resolve(import.meta.dirname, '../dist/training/assets/hit.wav')
const xhs = process.argv[2] === '--xhs'
const starter = xhs ? 'startXiaohongshuGame' : 'startWebGame'
const fixture = `<!doctype html><meta charset="utf-8">
<canvas style="width:360px;height:720px;display:block;touch-action:none"></canvas>
<button id="mute">Play muted</button>
<button id="loop">Play loop</button><button id="pending">Stop pending clip</button>
<button id="cancel">Cancel first loop</button><button id="missing">Play missing clip</button>
<button id="clear">Stop sounds</button>
<button id="exit">Stop game</button>
<script type="module">
  import { ${starter} } from '/pixi/game.mjs';
  const failures = window.audioFailures = [];
  const onError = error => failures.push(error.name ?? error.code);
  let playSound, stopSounds, firstLoop;
  const stop = ${starter}((_, assets) => {
    playSound = assets.playSound;
    stopSounds = assets.stopSounds;
    return {
      frameMode: 'on-demand', resize() {}, frame() {},
      input(kind) {
        if (kind === 'end') playSound('assets/hit.wav', { volume: 0.35, onError });
      },
    };
  }, { canvas: document.querySelector('canvas') });
  playSound('assets/hit.wav', { onError });
  document.querySelector('#mute').onclick = () => playSound('assets/hit.wav', { volume: 0, onError });
  document.querySelector('#pending').onclick = () => playSound('assets/pending.wav', { onError })?.();
  document.querySelector('#loop').onclick = () => {
    const handle = playSound('assets/hit.wav', { volume: 0.35, loop: true, onError });
    firstLoop ??= handle;
  };
  document.querySelector('#cancel').onclick = () => { firstLoop?.(); firstLoop?.(); };
  document.querySelector('#missing').onclick = () => playSound('assets/missing.wav', { onError });
  document.querySelector('#clear').onclick = stopSounds;
  document.querySelector('#exit').onclick = () => { stop(); stop(); };
</script>`

const browser = await chromium.launch({
  channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL,
  args: ['--autoplay-policy=user-gesture-required'],
})
try {
  const page = await browser.newPage({ hasTouch: true })
  page.setDefaultTimeout(5000)
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.addInitScript(() => {
    // 记录本机播放器状态，不代替 play()、解码或系统事件。
    const nativePlay = HTMLMediaElement.prototype.play
    const players = window.audioPlayers = new Map()
    HTMLMediaElement.prototype.play = function () {
      if (!players.has(this)) {
        const receipt = { ended: 0, abortedSource: undefined }
        players.set(this, receipt)
        this.addEventListener('ended', () => {
          receipt.ended++
        })
      }
      const result = nativePlay.call(this)
      const source = this.src
      void result.catch((error) => {
        if (error.name === 'AbortError') {
          players.get(this).abortedSource = source
        }
      })
      // 模拟旧 WebView 的返回契约，播放、解码与错误事件仍由 Chromium 实际执行。
      return window.legacyAudioPlay ? undefined : result
    }
  })
  if (xhs) {
    await page.addInitScript(installAudioHarness)
    await page.addInitScript(() => {
      const listeners = Object.fromEntries(['Start', 'Move', 'End', 'Cancel'].map(phase => [phase, new Set()]))
      const sdk = {
        createCanvas: () => document.querySelector('canvas'),
        getSystemInfoSync: () => ({ windowWidth: 360, windowHeight: 720, pixelRatio: 1 }),
        createInnerAudioContext: () => window.createNativeGameAudio(),
        onShow() {},
        offShow() {},
        onHide() {},
        offHide() {},
      }
      for (const [phase, callbacks] of Object.entries(listeners)) {
        sdk[`onTouch${phase}`] = callback => callbacks.add(callback)
        sdk[`offTouch${phase}`] = callback => callbacks.delete(callback)
      }
      window.xhs = sdk
      for (const [event, phase] of [['pointerdown', 'Start'], ['pointerup', 'End']]) {
        document.addEventListener(event, ({ target, clientX, clientY, pointerId }) => {
          if (target instanceof HTMLCanvasElement) {
            const changedTouches = [{ identifier: pointerId, clientX, clientY }]
            listeners[phase].forEach(listener => listener({ changedTouches, touches: phase === 'Start' ? changedTouches : [] }))
          }
        })
      }
    })
  }
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.href === entry) {
      await route.fulfill({ contentType: 'text/html', body: fixture })
    }
    else if (url.pathname === '/example/game/assets/hit.wav') {
      await route.fulfill({ contentType: 'audio/wav', path: sample })
    }
    else if (/^\/pixi\/[\w-]+\.mjs$/.test(url.pathname)) {
      await route.fulfill({ contentType: 'text/javascript', path: path.join(moduleDirectory, path.basename(url.pathname)) })
    }
    else {
      await route.fulfill({ status: 404 })
    }
  })
  await page.goto(entry)
  await page.waitForFunction(() => window.audioFailures?.length)
  assert.deepEqual(await page.evaluate(() => window.audioFailures), ['NotAllowedError'])
  assert.equal(await page.evaluate(() => [...window.audioPlayers.keys()].every(audio => !audio.hasAttribute('src'))), true)

  const canvas = page.locator('canvas')
  await canvas.tap()
  await page.waitForFunction(() => [...window.audioPlayers.values()].some(receipt => receipt.ended === 1))
  await canvas.tap()
  await page.waitForFunction(() => [...window.audioPlayers.values()].some(receipt => receipt.ended === 2))
  await page.getByRole('button', { name: 'Play muted' }).click()
  await page.waitForFunction(xhs => [...window.audioPlayers.entries()]
    .some(([audio, receipt]) => (xhs ? audio.volume === 0 : audio.muted) && receipt.ended === 3), xhs)

  const loop = page.getByRole('button', { name: 'Play loop' })
  await loop.click()
  await loop.click()
  await page.waitForFunction(url => [...window.audioPlayers.keys()].filter(audio =>
    audio.loop && audio.src === url && audio.volume === 0.35 && !audio.muted && !audio.paused && audio.currentTime > 0).length === 2, `${entry}assets/hit.wav`)
  await page.getByRole('button', { name: 'Cancel first loop' }).click()
  assert.deepEqual(await page.evaluate(() => [...window.audioPlayers.keys()]
    .filter(audio => audio.loop)
    .map(audio => [audio.paused, audio.hasAttribute('src')])), [[true, false], [false, true]])

  await page.getByRole('button', { name: 'Play missing clip' }).click()
  await page.waitForFunction(() => window.audioFailures.length === 2)
  await page.getByRole('button', { name: 'Stop pending clip' }).click()
  await page.waitForFunction(url => [...window.audioPlayers.values()].some(receipt => receipt.abortedSource === url), `${entry}assets/pending.wav`)
  await page.getByRole('button', { name: 'Stop sounds' }).click()
  assert.equal(await page.evaluate(() => [...window.audioPlayers.keys()].every(audio => audio.paused && !audio.hasAttribute('src'))), true)
  await loop.click()
  await page.waitForFunction(() => [...window.audioPlayers.keys()].some(audio => audio.loop && !audio.paused && audio.currentTime > 0))
  let expectedErrors = 2
  if (!xhs) {
    await page.getByRole('button', { name: 'Stop sounds' }).click()
    await page.evaluate(() => {
      window.legacyAudioPlay = true
    })
    await loop.click()
    assert.equal(await page.evaluate(() => window.audioFailures.length), expectedErrors, 'not returning a Promise is not a play failure')
    await page.waitForFunction(() => [...window.audioPlayers.keys()].some(audio => audio.loop && !audio.paused && audio.currentTime > 0))
    await page.getByRole('button', { name: 'Play missing clip' }).click()
    await page.waitForFunction(before => window.audioFailures.length > before, expectedErrors)
    assert.equal(await page.evaluate(() => window.audioFailures.at(-1)), 4, 'legacy playback reports MEDIA_ERR_SRC_NOT_SUPPORTED through the media event')
    expectedErrors++
    await page.getByRole('button', { name: 'Stop sounds' }).click()
    for (const completed of [1, 2]) {
      await canvas.tap()
      await page.waitForFunction(count => [...window.audioPlayers].some(([audio, receipt]) =>
        audio.hasAttribute('src') && receipt.ended === count), completed)
    }
    console.log('H5 legacy play: WAV replay reuses the same player and missing audio still reports a media error')
  }
  await page.getByRole('button', { name: 'Stop game' }).click()
  assert.deepEqual(await page.evaluate(() => ({
    errors: window.audioFailures.length,
    released: [...window.audioPlayers.keys()].every(audio => audio.paused && !audio.hasAttribute('src')),
  })), { errors: expectedErrors, released: true })
  assert.deepEqual(pageErrors, [])
  console.log(`${xhs ? 'Xiaohongshu (Chromium xhs simulation)' : 'H5'} audio: blocked autoplay reported, WAV playback overlapped, stopSounds released the old loops and a new loop played`)
}
finally {
  await browser.close()
}
