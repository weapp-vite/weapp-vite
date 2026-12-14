import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { journeys } from './journeys.mjs'
import { hasMonumentFallWarning, hasRaisedMonumentBeacon, monumentFallWarningX, monumentProgressPixels } from './monumentEntryCheck.mjs'

const viewport = { width: 360, height: 720 }
const { play, restart } = journeys.monument
const firstBridge = play.slice(0, -3)
const secondBridge = play.slice(-3)
const base = '/games/monument/'
const server = await preview({
  configFile: false,
  root: path.resolve(import.meta.dirname, '..'),
  base,
  build: { outDir: 'dist/web/monument' },
  preview: { host: '127.0.0.1', port: 0 },
})
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}index.html`

try {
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
    await page.addInitScript(() => {
      let hidden = window.name === 'initially-hidden'
      let time = 0
      let requests = 0
      let gl
      const frames = new Map()
      Object.defineProperties(document, {
        hidden: { get: () => hidden },
        visibilityState: { get: () => hidden ? 'hidden' : 'visible' },
      })
      Object.defineProperty(window.performance, 'now', { value: () => time })
      window.requestAnimationFrame = (callback) => {
        frames.set(++requests, callback)
        return requests
      }
      window.cancelAnimationFrame = id => frames.delete(id)
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, options) {
        if (kind === 'webgl') {
          // 保留实际 WebGL 帧，允许跨可见性事件精确比较画面。
          gl = getContext.call(this, kind, { ...options, preserveDrawingBuffer: true })
          return gl
        }
        return getContext.call(this, kind, options)
      }
      function advance(count, milliseconds) {
        for (let i = 0; i < count; i++) {
          time += milliseconds
          for (const [id, callback] of [...frames]) {
            if (frames.delete(id)) {
              callback(time)
            }
          }
        }
      }
      window.webEntryCheck = {
        advance,
        requests: () => requests,
        setHidden(value) {
          hidden = value
          document.dispatchEvent(new Event('visibilitychange'))
        },
        frame() {
          advance(1, 0)
          if (!gl?.getContextAttributes()?.depth) {
            throw new Error('Expected Monument to render to a WebGL canvas with depth')
          }
          return gl.canvas.toDataURL()
        },
      }
    })

    async function open(suffix) {
      const response = await page.goto(`${url}${suffix}`)
      assert.ok(response?.ok(), `Could not load built Monument: ${response?.status()}`)
    }
    const frame = () => page.evaluate(() => window.webEntryCheck.frame())
    const advance = count => page.evaluate(count => window.webEntryCheck.advance(count, 50), count)
    const setHidden = hidden => page.evaluate(hidden => window.webEntryCheck.setHidden(hidden), hidden)
    const push = search => page.evaluate(search => history.pushState(null, '', search), search)
    async function setCanvasVisible(visible, collapseWidth = false) {
      await page.evaluate(({ visible, collapseWidth }) => new Promise((resolve) => {
        const canvas = document.querySelector('canvas')
        const observer = new ResizeObserver(([{ contentRect }]) => {
          if ((contentRect.width > 0 && contentRect.height > 0) === visible) {
            observer.disconnect()
            resolve()
          }
        })
        observer.observe(canvas)
        if (collapseWidth) {
          canvas.style.width = visible ? '' : '0px'
        }
        else {
          canvas.style.display = visible ? '' : 'none'
        }
      }), { visible, collapseWidth })
    }
    async function drive(actions) {
      for (const action of actions) {
        if (typeof action === 'number') {
          await advance(action)
        }
        else {
          await page.mouse.click(...action)
        }
      }
    }

    await open('?press-test=1')
    const beforePress = await frame()
    const [dialX, dialY] = play[0]
    await drive([[dialX - 60, dialY], 4])
    assert.equal(await frame(), beforePress, 'a click outside both control radii is ignored')
    await page.mouse.move(dialX, dialY)
    await page.mouse.down()
    const held = await frame()
    assert.notEqual(held, beforePress, 'pressing the dial displays feedback')
    await advance(4)
    assert.equal(await frame(), held, 'a held dial has not yet rotated the bridge')
    await page.mouse.move(dialX + 20, dialY)
    await page.mouse.move(dialX, dialY)
    await page.mouse.up()
    assert.equal(await frame(), beforePress, 'a drag back onto the dial clears feedback without turning it')
    await page.mouse.down()
    await setHidden(true)
    await setHidden(false)
    await page.mouse.up()
    assert.equal(await frame(), beforePress, 'hiding the game cancels the press and ignores its late release')
    await drive([play[0], 4])
    assert.notEqual(await frame(), beforePress, 'a fresh release on the dial still rotates the bridge')

    await open('?fall-test=1')
    await frame()
    await page.mouse.move(...journeys.monument.alternate.play[0])
    await page.mouse.down()
    const pressedBeacon = await frame()
    await advance(20)
    assert.equal(await frame(), pressedBeacon, 'holding the beacon does not start the walk')
    await page.mouse.up()
    await frame()
    await advance(2)
    assert.equal(hasMonumentFallWarning(await frame()), false, 'walking has not reached the fall cue')
    await setHidden(true)
    await advance(20)
    await setHidden(false)
    assert.equal(hasMonumentFallWarning(await frame()), false, 'time in the background does not trigger the warning')
    await advance(1)
    assert.ok(hasMonumentFallWarning(await frame(), journeys.monument.alternate.play[0]), 'the first resumed 50ms step displays the warning near the picked beacon')

    async function warningAt(x, releaseX = x) {
      await open(`?warning-contact=${x}`)
      await frame()
      await page.mouse.move(x, 341)
      await page.mouse.down()
      await page.mouse.move(releaseX, 341)
      await page.mouse.up()
      await frame()
      await advance(3)
      return monumentFallWarningX(await frame())
    }
    const leftWarning = await warningAt(201)
    const rightWarning = await warningAt(210)
    const fallbackWarning = await warningAt(226)
    assert.ok(rightWarning - leftWarning > 4, 'two off-center physical hits place the warning at different points')
    assert.ok(fallbackWarning > leftWarning && fallbackWarning < rightWarning, 'a fuzzy hit outside the box anchors the warning to the beacon center')
    assert.equal(await warningAt(210, 217), fallbackWarning, 'an exact press followed by a fuzzy release uses the release hit')

    await open('#?bridge=2')
    const first = await frame()
    const [[firstDialX, firstDialY], ...firstCrossing] = firstBridge
    // 点击机关左侧的空白：不经过盒体，也能在自己的逻辑半径内接通桥。
    await drive([[firstDialX - 28, firstDialY], ...firstCrossing])
    const checkpoint = await frame()
    const firstBridgePixels = monumentProgressPixels(checkpoint)
    assert.ok(firstBridgePixels > 0, 'the WebView-compatible Canvas texture shows the first bridge as complete')
    assert.notEqual(checkpoint, first, 'the first bridge can be crossed and hash text does not set the entry')
    await open('?bridge=2')
    assert.equal(await frame(), checkpoint, 'the first frame of a cold link is already on bridge 2')
    assert.equal(hasRaisedMonumentBeacon(checkpoint, secondBridge[1]), false)
    await drive(secondBridge)
    const victory = await frame()
    assert.ok(monumentProgressPixels(victory) > firstBridgePixels * 1.5, 'the same signboard updates after the second bridge')
    assert.ok(hasRaisedMonumentBeacon(victory, secondBridge[1]), 'the bridge 2 link can be played through to the raised victory beacon')
    await drive([restart])
    assert.equal(await frame(), checkpoint, 'replay returns to the linked bridge')

    const [turn, cross, crossingFrames] = secondBridge
    await drive([turn, cross, 4])
    assert.notEqual(await frame(), checkpoint, 'the walker starts before switching checkpoints')
    await setHidden(true)
    await push('?bridge=1')
    await setHidden(false)
    assert.equal(await frame(), first, 'a new checkpoint stops and resets the crossing')
    await advance(crossingFrames)
    assert.equal(await frame(), first, 'a retired walk cannot move the new checkpoint or complete it')
    await setHidden(true)
    await push('?bridge=2')
    await setHidden(false)
    assert.equal(await frame(), checkpoint, 'bridge 2 can be selected and played again after canceling a walk')

    await drive([turn, 4])
    assert.notEqual(await frame(), checkpoint, 'the player has rotated bridge 2')
    await setHidden(true)
    await push('?bridge=2&note=%E6%A1%A5+%E6%A2%81&blank=')
    await setHidden(false)
    assert.equal(await frame(), checkpoint, 'a changed decoded query is applied at foreground even on the same bridge')
    await drive([turn, cross, 4])
    const crossing = await frame()
    assert.notEqual(crossing, checkpoint, 'the walker has begun crossing')
    const transition = type => page.evaluate(type => window.dispatchEvent(new PageTransitionEvent(type, { persisted: true })), type)
    await transition('pagehide')
    const historyRequests = await page.evaluate(() => window.webEntryCheck.requests())
    await advance(20)
    assert.equal(await page.evaluate(() => window.webEntryCheck.requests()), historyRequests, 'pagehide pauses frame scheduling even before document visibility changes')
    await setHidden(true)
    await transition('pageshow')
    assert.equal(await page.evaluate(() => window.webEntryCheck.requests()), historyRequests, 'pageshow does not wake the crossing while the document is still hidden')
    await setHidden(false)
    assert.equal(await frame(), crossing, 'a history restore preserves the in-flight crossing')

    await setCanvasVisible(false)
    await push('?bridge=1')
    const collapsedRequests = await page.evaluate(() => window.webEntryCheck.requests())
    await advance(20)
    assert.equal(await page.evaluate(() => window.webEntryCheck.requests()), collapsedRequests, 'a collapsed canvas must not keep scheduling animation frames')
    await setCanvasVisible(true)
    assert.equal(await frame(), crossing, 'revealing the canvas resumes play without consuming a URL change')

    const equivalent = '?blank=&note=%E6%A1%A5%20%E6%A2%81&bridge=%32'
    await setHidden(true)
    await push(equivalent)
    await setHidden(false)
    assert.equal(await frame(), crossing, 'reordering and encoding the same decoded query does not restart the crossing')
    await drive([crossingFrames - 4])
    assert.equal(await frame(), victory, 'the resumed crossing still finishes in victory')

    await push('?bridge=1')
    assert.equal(await frame(), victory, 'visible pushState does not restart the game')
    await page.evaluate(() => history.back())
    await page.waitForURL(new URL(equivalent, url).href)
    assert.equal(await frame(), victory, 'visible history traversal does not restart the game')
    await push('?bridge=1')
    await setCanvasVisible(false, true)
    const pendingRequests = await page.evaluate(() => window.webEntryCheck.requests())
    await setHidden(true)
    await setHidden(false)
    assert.equal(await page.evaluate(() => window.webEntryCheck.requests()), pendingRequests, 'document resume does not wake a still-collapsed canvas')
    await setCanvasVisible(true, true)
    assert.equal(await frame(), first, 'the document entry is applied when the canvas can draw again')

    await page.evaluate(() => {
      window.name = 'initially-hidden'
    })
    await open('?bridge=1&bridge=2')
    assert.equal(await page.evaluate(() => window.webEntryCheck.requests()), 0, 'an initially hidden document must not request a frame')
    await setHidden(false)
    assert.equal(await frame(), checkpoint, 'the last duplicate bridge value wins on cold entry')
    assert.deepEqual(await page.evaluate(() => ['wx', 'tt', 'my', 'swan', 'jd', 'xhs'].filter(name => name in window)), [])
    assert.deepEqual(errors, [])
    console.log('Monument H5: cold challenge, victory, visibility and history resume passed')
  }
  finally {
    await browser.close()
  }
}
finally {
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()))
}
