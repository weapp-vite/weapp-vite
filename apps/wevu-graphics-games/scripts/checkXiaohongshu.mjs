import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import process from 'node:process'
import { chromium } from 'playwright'
import { journeys } from './journeys.mjs'
import { hasRaisedMonumentBeacon } from './monumentEntryCheck.mjs'

const project = new URL('../dist/xhs/monument/', import.meta.url)
assert.deepEqual((await readdir(project)).sort(), ['game.js', 'game.json'])
assert.deepEqual(JSON.parse(await readFile(new URL('game.json', project), 'utf8')), {})
const bundle = await readFile(new URL('game.js', project), 'utf8')
const viewport = { width: 360, height: 720 }
const origin = 'http://xiaohongshu-game.test'
const { play, restart } = journeys.monument
const firstBridge = play.slice(0, -3)
const secondBridge = play.slice(-3)
const defaultCard = { title: '宿主默认卡片' }

const browser = await chromium.launch({
  channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(`${origin}/**`, async (route) => {
    if (new URL(route.request().url()).pathname === '/game.js') {
      await route.fulfill({ body: bundle, contentType: 'text/javascript' })
    }
    else {
      await route.fulfill({ body: '<!doctype html><meta charset="utf-8"><body><script src="/game.js"></script></body>', contentType: 'text/html' })
    }
  })
  await page.addInitScript(({ viewport: { width, height }, defaultCard }) => {
    const listeners = Object.fromEntries(['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide', 'ShareAppMessage'].map(name => [name, new Set()]))
    const menuVisibility = []
    const frames = new Map()
    let time = 0
    let id = 0
    let canvas
    let gl
    Object.defineProperty(window.performance, 'now', { value: () => time })
    window.requestAnimationFrame = (callback) => {
      frames.set(++id, callback)
      return id
    }
    window.cancelAnimationFrame = id => frames.delete(id)
    const sdk = {
      createCanvas() {
        if (canvas) {
          return document.createElement('canvas')
        }
        canvas = document.createElement('canvas')
        const getContext = canvas.getContext.bind(canvas)
        canvas.getContext = (type, options) => (gl = getContext(type, { ...options, preserveDrawingBuffer: true }))
        document.body.append(canvas)
        return canvas
      },
      getSystemInfoSync: () => ({ windowWidth: width, windowHeight: height, pixelRatio: 1 }),
      getEnterOptionsSync: () => ({ path: 'game.js', query: Object.fromEntries(new URLSearchParams(location.search)) }),
      showShareMenu({ shareTypes }) {
        menuVisibility.push(shareTypes)
      },
      shareAppMessage() {
        throw new Error('the game must not send cards without a menu action')
      },
    }
    for (const [name, set] of Object.entries(listeners)) {
      sdk[`on${name}`] = callback => set.add(callback)
      sdk[`off${name}`] = callback => set.delete(callback)
    }
    if (new URLSearchParams(location.search).has('no-share-off')) {
      delete sdk.offShareAppMessage
    }
    window.xhs = sdk
    function advance(count) {
      for (let frame = 0; frame < count; frame++) {
        time += 50
        for (const [id, callback] of [...frames]) {
          if (frames.delete(id)) {
            callback(time)
          }
        }
      }
    }
    window.xhsGameCheck = {
      hide: () => listeners.Hide.forEach(listener => listener()),
      show: entry => listeners.Show.forEach(listener => listener(entry)),
      pending: () => frames.size,
      menuOptions: () => menuVisibility,
      menuCard() {
        if (menuVisibility.includes('normal')) {
          for (const listener of listeners.ShareAppMessage) {
            const card = listener()
            if (Object.keys(card).length) {
              return card
            }
          }
        }
        return defaultCard
      },
      frame() {
        advance(1)
        if (!gl?.getContextAttributes()?.depth) {
          throw new Error('Expected Monument to render to a WebGL canvas with depth')
        }
        return canvas.toDataURL()
      },
      drive(actions) {
        for (const action of actions) {
          if (typeof action === 'number') {
            advance(action)
          }
          else {
            const point = { identifier: 1, clientX: action[0], clientY: action[1] }
            listeners.TouchStart.forEach(listener => listener({ timeStamp: time, touches: [point], changedTouches: [point] }))
            listeners.TouchEnd.forEach(listener => listener({ timeStamp: time, touches: [], changedTouches: [point] }))
          }
        }
      },
    }
  }, { viewport, defaultCard })
  const frame = () => page.evaluate(() => window.xhsGameCheck.frame())
  const drive = actions => page.evaluate(actions => window.xhsGameCheck.drive(actions), actions)
  const readCard = () => page.evaluate(() => window.xhsGameCheck.menuCard())
  await page.goto(origin)
  const initial = await frame()
  assert.deepEqual(await page.evaluate(() => window.xhsGameCheck.menuOptions()), ['normal'], 'the demo enables only the native Xiaohongshu menu')
  const firstCard = await readCard()
  assert.deepEqual(firstCard, { title: '浮阶谜径 · 来试第 1 座桥', query: 'bridge=1' })
  await drive(firstBridge)
  const checkpoint = await frame()
  assert.notEqual(initial, checkpoint, 'crossing the first bridge moves the walker')
  const secondCard = await readCard()
  assert.deepEqual(secondCard, { title: '浮阶谜径 · 来试第 2 座桥', query: 'bridge=2' }, 'the menu encodes current progress')
  await page.goto(`${origin}/?${secondCard.query}`)
  assert.equal(await frame(), checkpoint, 'opening the card in a cold game starts at the linked bridge')
  await page.evaluate(() => window.xhsGameCheck.hide())
  assert.equal(await page.evaluate(() => window.xhsGameCheck.pending()), 0, 'no frame remains queued while hidden')
  assert.deepEqual(await readCard(), defaultCard, 'the game does not override the native card while hidden')
  await drive(secondBridge)
  await page.evaluate(() => window.xhsGameCheck.show({ path: 'game.js', scene: 42 }))
  assert.equal(await frame(), checkpoint, 'hidden input is ignored and ordinary resume preserves the bridge')
  assert.deepEqual(await readCard(), secondCard, 'resume exposes the current challenge again')
  await drive(secondBridge)
  const winning = await frame()
  assert.deepEqual(await page.locator('canvas').evaluate(canvas => ({ width: canvas.width, height: canvas.height })), viewport)
  assert.equal(hasRaisedMonumentBeacon(checkpoint, secondBridge[1]), false)
  assert.ok(hasRaisedMonumentBeacon(winning, secondBridge[1]), 'the WebGL frame contains the raised gold victory beacon')
  await drive([restart])
  assert.equal(await frame(), checkpoint, 'replay keeps the linked checkpoint')
  await page.evaluate((query) => {
    window.xhsGameCheck.hide()
    window.xhsGameCheck.show({ query: Object.fromEntries(new URLSearchParams(query)) })
  }, firstCard.query)
  assert.equal(await frame(), initial, 'opening the first card in a warm game returns to its bridge')
  await page.goto(`${origin}/?no-share-off=1`)
  assert.equal(await frame(), initial)
  assert.deepEqual(await page.evaluate(() => window.xhsGameCheck.menuOptions()), [], 'no share menu override without a matching off method')
  assert.deepEqual(await readCard(), defaultCard)
  assert.deepEqual(errors, [])
  console.log('Monument (Chromium xhs simulation): live native menu cards, cold and warm challenge entries, background pause, WebGL victory and replay passed')
}
finally {
  await browser.close()
}
