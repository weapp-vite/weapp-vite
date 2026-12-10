import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const host = 'wevu-motion.test'
const modules = path.dirname(fileURLToPath(import.meta.resolve('@wevu/pixijs/game')))

async function probe(page, mode) {
  const protocol = mode === 'insecure' ? 'http' : 'https'
  await page.goto(`${protocol}://${host}/`)
  return page.evaluate(async (mode) => {
    const { startWebGame } = await import('/pixi/game.mjs')
    const owner = document.querySelector('iframe').contentWindow
    const canvas = owner.document.querySelector('canvas')
    const MotionEvent = owner.DeviceMotionEvent
    const samples = []
    const subscriptions = new Set()
    const add = owner.addEventListener
    const remove = owner.removeEventListener
    owner.addEventListener = function (event, listener, options) {
      if (event === 'devicemotion') {
        subscriptions.add(listener)
      }
      return add.call(this, event, listener, options)
    }
    owner.removeEventListener = function (event, listener, options) {
      if (event === 'devicemotion') {
        subscriptions.delete(listener)
      }
      return remove.call(this, event, listener, options)
    }

    let prompts = 0
    if (MotionEvent) {
      Object.defineProperty(MotionEvent, 'requestPermission', {
        configurable: true,
        value() {
          prompts++
          return Promise.resolve('denied')
        },
      })
    }
    if (mode === 'unsupported') {
      Object.defineProperty(owner, 'DeviceMotionEvent', { value: undefined })
    }
    const nextFrame = () => new Promise(resolve => owner.requestAnimationFrame(resolve))
    function motion(target, accelerationIncludingGravity) {
      const event = MotionEvent
        ? new MotionEvent('devicemotion', { accelerationIncludingGravity })
        : Object.assign(new owner.Event('devicemotion'), { accelerationIncludingGravity })
      target.dispatchEvent(event)
    }
    const stop = startWebGame(() => ({
      frameMode: 'on-demand',
      frame() {},
      resize() {},
      ...(mode !== 'opt-out' && { accelerometer: { interval: 'game', onSample: sample => samples.push(sample) } }),
    }), { canvas })
    const listenerCounts = []
    try {
      await nextFrame()
      listenerCounts.push(subscriptions.size)
      motion(window, { x: 99, y: 99, z: 99 })
      motion(owner, { x: null, y: 1, z: 2 })
      motion(owner, { x: 1.25, y: -2.5, z: 0 })

      Object.defineProperty(owner.document, 'hidden', { configurable: true, value: true })
      motion(owner, { x: 44, y: 44, z: 44 })
      delete owner.document.hidden
      owner.dispatchEvent(new owner.PageTransitionEvent('pagehide'))
      await nextFrame()
      listenerCounts.push(subscriptions.size)
      motion(owner, { x: 55, y: 55, z: 55 })

      owner.dispatchEvent(new owner.PageTransitionEvent('pageshow'))
      await nextFrame()
      listenerCounts.push(subscriptions.size)
      motion(owner, { x: -1, y: 0, z: 9.5 })
    }
    finally {
      stop()
    }
    await nextFrame()
    listenerCounts.push(subscriptions.size)
    motion(owner, { x: 66, y: 66, z: 66 })
    return { prompts, samples, listenerCounts, secure: owner.isSecureContext }
  }, mode)
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route(/^https?:\/\/wevu-motion\.test\//, async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: `<iframe title="Game canvas" srcdoc="<canvas style='width:240px;height:120px'></canvas>"></iframe>` })
    }
    else if (/^\/pixi\/[\w-]+\.mjs$/.test(pathname)) {
      await route.fulfill({ contentType: 'text/javascript', path: path.join(modules, path.basename(pathname)) })
    }
    else {
      await route.fulfill({ status: 404 })
    }
  })
  assert.deepEqual(await probe(page, 'enabled'), {
    prompts: 0,
    samples: [{ x: 1.25, y: -2.5, z: 0 }, { x: -1, y: 0, z: 9.5 }],
    listenerCounts: [1, 0, 1, 0],
    secure: true,
  })
  for (const mode of ['insecure', 'unsupported', 'opt-out']) {
    assert.deepEqual(await probe(page, mode), {
      prompts: 0,
      samples: [],
      listenerCounts: [0, 0, 0, 0],
      secure: mode !== 'insecure',
    }, mode)
  }
  console.log('H5 device motion: owner window, raw axes, hidden/resumed/stopped games, secure context and no permission prompts passed')
}
finally {
  await browser.close()
}
