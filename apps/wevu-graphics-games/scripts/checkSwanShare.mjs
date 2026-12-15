import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { journeys } from './journeys.mjs'

const folder = path.resolve(import.meta.dirname, '../dist/swan/monument')
const origin = 'http://baidu-game.test'
const viewport = { width: 360, height: 720 }
const defaultCard = { title: '平台默认卡片' }
const { play, restart } = journeys.monument
const firstBridge = play.slice(0, -3)
const secondBridge = play.slice(-3)

async function readConfig(name) {
  return JSON.parse(await readFile(path.join(folder, name), 'utf8'))
}

const appid = process.env.WEVU_BAIDU_GAME_APPID
assert.deepEqual(await readConfig('project.swan.json'), {
  ...(appid && { appid }),
  compileType: 'game',
  bundle: { entry: 'game.js' },
})
assert.deepEqual(await readConfig('game.json'), { deviceOrientation: 'portrait' })
assert.ok(!(await readdir(folder)).includes('app.json'), 'Monument does not emit a mini-program app.json')

const browser = await chromium.launch({
  channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL,
  args: ['--enable-unsafe-swiftshader'],
  timeout: 10000,
})
try {
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin && (url.pathname === '/' || url.pathname.startsWith('/without-'))) {
      await route.fulfill({
        body: '<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style><body><script src="/game.js"></script></body>',
        contentType: 'text/html',
      })
    }
    else if (url.origin === origin && url.pathname === '/game.js') {
      await route.fulfill({ path: path.join(folder, 'game.js'), contentType: 'text/javascript' })
    }
    else {
      await route.abort()
    }
  })
  await page.addInitScript(({ viewport, defaultCard }) => {
    const callbacks = Object.fromEntries(['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide', 'ShareAppMessage'].map(event => [event, new Set()]))
    const emit = (event, payload) => callbacks[event].forEach(callback => callback(payload))
    const entry = search => ({ query: Object.fromEntries(new URLSearchParams(search)) })
    let time = 0
    let frameId = 0
    const frames = new Map()
    Date.now = () => time
    Object.defineProperty(window.performance, 'now', { configurable: true, value: () => time })
    window.requestAnimationFrame = (callback) => {
      frames.set(++frameId, callback)
      return frameId
    }
    window.cancelAnimationFrame = id => frames.delete(id)
    function advance(steps, milliseconds) {
      for (let i = 0; i < steps; i++) {
        time += milliseconds
        for (const [id, callback] of [...frames]) {
          if (frames.delete(id)) {
            callback(time)
          }
        }
      }
    }

    let screen
    let webgl
    let menuVisible = false
    const sdk = {
      createCanvas() {
        screen = document.createElement('canvas')
        const getContext = screen.getContext.bind(screen)
        // 保留已绘制的真实 WebGL 帧，供后续自动化调用比较。
        screen.getContext = (kind, options) => {
          if (kind === 'webgl') {
            webgl = getContext(kind, { ...options, preserveDrawingBuffer: true })
            return webgl
          }
          return getContext(kind, options)
        }
        document.body.append(screen)
        return screen
      },
      getSystemInfoSync: () => ({ windowWidth: viewport.width, windowHeight: viewport.height, pixelRatio: 1 }),
      getLaunchOptionsSync: () => entry(location.search),
      showShareMenu(options) {
        if (!options || Object.keys(options).length !== 0) {
          throw new Error('expected swan.showShareMenu({})')
        }
        menuVisible = true
      },
      shareAppMessage() {
        throw new Error('opening the menu must not send a card')
      },
    }
    for (const [event, listeners] of Object.entries(callbacks)) {
      sdk[`on${event}`] = callback => listeners.add(callback)
      sdk[`off${event}`] = callback => listeners.delete(callback)
    }
    const missing = location.pathname.slice('/without-'.length)
    if (missing) {
      delete sdk[missing]
    }
    window.swan = sdk
    window.swanShareCheck = {
      frame() {
        if (!webgl?.getContextAttributes()?.depth) {
          throw new Error('expected Monument to use a WebGL context with a depth buffer')
        }
        advance(1, 0)
        return screen.toDataURL()
      },
      drive(actions) {
        for (const action of actions) {
          if (typeof action === 'number') {
            advance(action, 50)
          }
          else {
            const [clientX, clientY] = action
            const points = [{ identifier: 1, clientX, clientY }]
            emit('TouchStart', { touches: points, changedTouches: points, timestamp: time })
            emit('TouchEnd', { touches: [], changedTouches: points, timestamp: time })
            advance(1, 0)
          }
        }
      },
      hide: () => emit('Hide'),
      show: search => emit('Show', entry(search)),
      readCard: () => menuVisible ? { ...defaultCard, ...callbacks.ShareAppMessage.values().next().value?.() } : undefined,
    }
  }, { viewport, defaultCard })

  const frame = () => page.evaluate(() => window.swanShareCheck.frame())
  const drive = actions => page.evaluate(actions => window.swanShareCheck.drive(actions), actions)
  const readCard = () => page.evaluate(() => window.swanShareCheck.readCard())
  await page.goto(origin)
  assert.deepEqual(await page.evaluate(() => ['wx', 'tt', 'my', 'swan', 'jd', 'xhs'].filter(name => name in window)), ['swan'])
  const initial = await frame()
  const { data, width, height } = PNG.sync.read(Buffer.from(initial.slice('data:image/png;base64,'.length), 'base64'))
  assert.deepEqual({ width, height }, viewport, 'the emitted game draws at the native window size')
  const colors = new Set()
  for (let i = 0; i < data.length && colors.size < 6; i += 4) {
    if (data[i + 3] === 255) {
      colors.add(data.readUInt32BE(i))
    }
  }
  assert.equal(colors.size, 6, 'WebGL draws a scene, not a blank or flat-color canvas')
  const firstCard = await readCard()
  assert.match(firstCard?.title ?? '', /浮阶谜径.*第 1 座桥/u)
  assert.equal(firstCard.query, 'bridge=1')

  await drive(firstBridge)
  const checkpoint = await frame()
  assert.notEqual(checkpoint, initial, 'crossing the first bridge moves the walker')
  const card = await readCard()
  assert.match(card?.title ?? '', /浮阶谜径.*第 2 座桥/u)
  assert.equal(card.query, 'bridge=2', 'the native menu reads live progress')
  await page.evaluate(() => window.swanShareCheck.hide())
  assert.deepEqual(await readCard(), defaultCard, 'while hidden the game does not override the native card')
  await page.evaluate(() => window.swanShareCheck.show(''))
  assert.equal(await frame(), checkpoint, 'ordinary warm entry keeps current progress')
  await drive(secondBridge)
  const winning = await frame()
  assert.notEqual(winning, checkpoint, 'the second bridge can be completed')
  await drive([restart])
  assert.equal(await frame(), initial, 'the sender started at the first bridge')

  await page.evaluate((query) => {
    window.swanShareCheck.hide()
    window.swanShareCheck.show(query)
  }, card.query)
  assert.equal(await frame(), checkpoint, 'opening the card in a warm game restores its bridge')
  await drive(secondBridge.slice(1))
  assert.notEqual(await frame(), winning, 'trying to cross without turning the second bridge does not win')

  await page.goto(`${origin}/?${card.query}`)
  assert.equal(await frame(), checkpoint, 'a fresh game opens the bridge from the exported native card')
  assert.deepEqual(await readCard(), card)
  await drive(secondBridge)
  assert.equal(await frame(), winning, 'the receiver can complete the shared challenge')
  await drive([restart])
  assert.equal(await frame(), checkpoint, 'replay keeps the shared checkpoint')

  for (const capability of ['onShareAppMessage', 'offShareAppMessage', 'showShareMenu']) {
    await page.goto(`${origin}/without-${capability}`)
    assert.equal(await frame(), initial, `the game still runs without swan.${capability}`)
    assert.equal(await readCard(), undefined, `the demo does not open an incomplete native menu without swan.${capability}`)
  }
  assert.deepEqual(errors, [])
  console.log('monument (Chromium swan simulation): WebGL, live menu card, hidden default, warm and cold challenge replay')
}
finally {
  await browser.close()
}
