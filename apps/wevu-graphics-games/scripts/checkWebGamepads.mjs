import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const origin = 'https://wevu-gamepads.test'
const modules = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))
const canvasPage = '<!doctype html><canvas style="width:240px;height:120px"></canvas>'

async function probe(page, mode) {
  await page.goto(`${origin}/?mode=${mode}`)
  return page.evaluate(async (mode) => {
    const { startWebGame } = await import('/pixi/game.mjs')
    const frame = document.querySelector('iframe').contentWindow
    const owner = frame.document
    const canvas = owner.querySelector('canvas')
    const navigator = frame.navigator
    const nativeRead = navigator.getGamepads
    let nativeDenial
    let reads = 0
    let frames = 0
    let slots = [null, { id: 'Controller', index: 1, connected: true, mapping: '', axes: [-0.55, 0.3], buttons: [{ value: 0.4, pressed: false, touched: true }], timestamp: 27 }]
    if (mode === 'denied') {
      try {
        nativeRead.call(navigator)
      }
      catch (error) {
        nativeDenial = error.name
      }
    }
    Object.defineProperty(window.navigator, 'getGamepads', {
      value() { throw new Error('Read from the wrong document') },
    })
    if (mode === 'absent') {
      Object.defineProperty(navigator, 'getGamepads', { value: undefined })
    }
    else {
      Object.defineProperty(navigator, 'getGamepads', {
        value() {
          if (this !== navigator) {
            throw new Error('getGamepads lost its Navigator receiver')
          }
          reads++
          return mode === 'denied' ? nativeRead.call(this) : slots
        },
      })
    }

    let read
    const nextFrame = () => new Promise(resolve => frame.requestAnimationFrame(resolve))
    const stop = startWebGame((_, assets) => {
      read = assets.getGamepads
      return {
        frameMode: 'on-demand',
        resize() {},
        frame() { frames++ },
      }
    }, { canvas })
    await nextFrame()
    await nextFrame()
    const readsOnStart = reads
    const framesBeforeRead = frames
    const first = read()
    const identity = first === slots
    slots = [null, null]
    const disconnected = read()
    await nextFrame()
    await nextFrame()
    const framesAfterRead = frames
    const readsBeforeHidden = reads
    // 只模拟宿主尚未派发 visibilitychange 的窗口；访问权限由真实浏览器响应头决定。
    Object.defineProperty(owner, 'hidden', { configurable: true, value: true })
    const hidden = read()
    delete owner.hidden
    stop()
    return { first, identity, disconnected, nativeDenial, readsOnStart, framesBeforeRead, framesAfterRead, readsBeforeHidden, hidden, stopped: read(), reads }
  }, mode)
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/') {
      const source = url.searchParams.get('mode') === 'denied' ? '/blocked' : '/canvas'
      await route.fulfill({ contentType: 'text/html', body: `<iframe title="Game canvas" src="${source}"></iframe>` })
    }
    else if (url.pathname === '/canvas' || url.pathname === '/blocked') {
      const headers = url.pathname === '/blocked' ? { 'Permissions-Policy': 'gamepad=()' } : undefined
      await route.fulfill({ contentType: 'text/html', body: canvasPage, headers })
    }
    else if (/^\/pixi\/[\w-]+\.mjs$/.test(url.pathname)) {
      await route.fulfill({ contentType: 'text/javascript', path: path.join(modules, path.basename(url.pathname)) })
    }
    else {
      await route.fulfill({ status: 404 })
    }
  })
  const enabled = await probe(page, 'enabled')
  assert.equal(enabled.readsOnStart, 0)
  assert.equal(enabled.identity, true, 'forward the gamepad slots without rebuilding or compacting them')
  assert.deepEqual(enabled.first, [null, {
    id: 'Controller',
    index: 1,
    connected: true,
    mapping: '',
    axes: [-0.55, 0.3],
    buttons: [{ value: 0.4, pressed: false, touched: true }],
    timestamp: 27,
  }])
  assert.deepEqual(enabled.disconnected, [null, null])
  assert.deepEqual(enabled.hidden, [])
  assert.deepEqual(enabled.stopped, [])
  assert.equal(enabled.reads, 2)
  assert.equal(enabled.readsBeforeHidden, enabled.reads)
  assert.ok(enabled.framesBeforeRead > 0, 'the mounted game rendered before we checked for extra frames')
  assert.equal(enabled.framesAfterRead, enabled.framesBeforeRead)

  const denied = await probe(page, 'denied')
  assert.equal(denied.nativeDenial, 'SecurityError', 'Chromium must enforce the response policy')
  assert.deepEqual(denied.first, [])
  assert.deepEqual(denied.disconnected, [])
  assert.equal(denied.reads, 1, 'do not throw and catch the same native permission error every frame')
  const absent = await probe(page, 'absent')
  assert.deepEqual(absent.first, [])
  console.log('H5 gamepads: owner window, raw slots, on-demand polling, hidden/stopped games and native permission denial passed')
}
finally {
  await browser.close()
}
