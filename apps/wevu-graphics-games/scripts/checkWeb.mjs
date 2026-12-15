import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { hasDungeonRecord, journeys } from './journeys.mjs'

const root = path.resolve(import.meta.dirname, '..')
const assets = ['torch.png', 'ember-digits.ttf']
const base = '/games/dungeon/'
const server = await preview({
  configFile: false,
  root,
  base,
  build: { outDir: 'dist/web/dungeon' },
  preview: { host: '127.0.0.1', port: 0 },
})
const url = `http://127.0.0.1:${server.httpServer.address().port}${base}`
const screenshots = process.env.WEVU_GAME_SCREENSHOTS
try {
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
  }
  const browser = await chromium.launch({ channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL })
  try {
    for (const hasTouch of [false, true]) {
      const context = await browser.newContext({ hasTouch, viewport: { width: hasTouch ? 360 : 800, height: 720 }, deviceScaleFactor: hasTouch ? 3 : 2 })
      try {
        const page = await context.newPage()
        await page.addInitScript((legacy) => {
          if (legacy) {
            // 模拟有 FontFace 但还没有此 AbortSignal 方法的 App WebView。
            Reflect.deleteProperty(AbortSignal.prototype, 'throwIfAborted')
          }
          const fontsUsed = new Set()
          window.dungeonFontsUsed = fontsUsed
          const fillText = CanvasRenderingContext2D.prototype.fillText
          CanvasRenderingContext2D.prototype.fillText = function (...args) {
            fontsUsed.add(this.font)
            return fillText.apply(this, args)
          }
        }, hasTouch)
        const errors = []
        const loaded = new Set()
        page.on('pageerror', error => errors.push(error.message))
        page.on('response', (response) => {
          if (response.ok()) {
            loaded.add(new URL(response.url()).pathname)
          }
        })
        await page.goto(url)
        const canvas = page.locator('canvas')
        await page.waitForFunction(() => {
          const canvas = document.querySelector('canvas')
          return canvas.width === 720 && canvas.height === 1440 && canvas.getContext('2d').getImageData(8, 8, 1, 1).data[3] === 255
        })
        await page.waitForFunction(() => [...document.fonts].some(face =>
          face.status === 'loaded' && [...window.dungeonFontsUsed].some(font => font.includes(face.family)),
        ), undefined, { timeout: 5000 })
        if (hasTouch) {
          console.log('dungeon H5: real font registered and drawn without AbortSignal.throwIfAborted')
        }
        assert.equal(await page.evaluate(() => 'wx' in window), false, 'H5 must not need a WeChat shim')
        const tap = async ([x, y], target = page) => {
          const box = await target.locator('canvas').boundingBox()
          assert.ok(box)
          const start = box.x + x
          const top = box.y + y - 64 // 微信用例留了胶囊安全区；H5 棋盘不留这 64 像素。
          if (hasTouch) {
            await target.touchscreen.tap(start, top)
          }
          else {
            await target.mouse.click(start, top)
          }
        }
        async function waitForReplayButton(visible, target = page) {
          await target.waitForFunction((visible) => {
            const ctx = document.querySelector('canvas').getContext('2d')
            const [r, g, b] = ctx.getImageData(120, 1000, 1, 1).data
            return (r === 129 && g === 80 && b === 50) === visible
          }, visible, { timeout: 5000 })
        }
        const { play, restart, expected } = journeys.dungeon
        const key = 'wevu:save:dungeon:best-score'
        const stale = hasTouch ? undefined : await context.newPage()
        if (stale) {
          await stale.goto(url)
          await stale.waitForFunction(() => document.querySelector('canvas')?.width === 720)
          await page.bringToFront()
        }
        if (hasTouch) {
          const box = await canvas.boundingBox()
          assert.ok(box)
          const devtools = await context.newCDPSession(page)
          const point = (x, y) => ({ x: box.x + x, y: box.y + y - 64 })
          try {
            await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(92, 246)] })
            await devtools.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(...play[0])] })
            await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          }
          finally {
            await devtools.detach()
          }
        }
        for (const step of hasTouch ? play.slice(1) : play) {
          await tap(step)
        }
        await waitForReplayButton(true)
        const record = { pixelRatio: 2, topInset: 0 }
        await page.waitForFunction(hasDungeonRecord, record)
        if (stale) {
          await stale.bringToFront()
          // 领到火盆补给后往返一步，消耗两点火光，仍能到达出口。
          const lowerScore = [...play.slice(0, 6), play[4], play[5], ...play.slice(6)]
          for (const step of lowerScore) {
            await tap(step, stale)
          }
          await waitForReplayButton(true, stale)
          // 游戏失败也有重开键，确认火把实际位于出口格。
          await stale.waitForFunction(([x, y]) => {
            const context = document.querySelector('canvas').getContext('2d')
            const { data } = context.getImageData((x - 12) * 2, (y - 76) * 2, 48, 48)
            for (let i = 0; i < data.length; i += 4) {
              if (data[i] >= 248 && data[i + 1] >= 235 && data[i + 2] <= 185) {
                return true
              }
            }
            return false
          }, play.at(-1))
          assert.equal(await stale.evaluate(key => Number(localStorage.getItem(key)), key), expected.score)
          await stale.close()
          await page.bringToFront()
        }
        assert.ok(assets.every(file => loaded.has(`${base}assets/${file}`)), 'sprite and font must load under the deployed subpath')
        await page.waitForFunction(([x, y]) => {
          const ctx = document.querySelector('canvas').getContext('2d')
          const { data } = ctx.getImageData(2 * x - 12, 2 * (y - 64) - 12, 24, 24)
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] > 205 && data[i] - data[i + 2] > 70) {
              return true
            }
          }
          return false
        }, play.at(-1))
        if (screenshots) {
          await canvas.screenshot({ path: path.join(screenshots, `dungeon-h5-${hasTouch ? 'touch' : 'mouse'}.png`) })
        }
        if (hasTouch) {
          const devtools = await page.context().newCDPSession(page)
          await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 20, y: 100 }] })
          // DPR 3→4，但内部像素倍率都限制在 2；画布 CSS 尺寸也保持不变。
          await devtools.send('Emulation.setDeviceMetricsOverride', { width: 380, height: 720, deviceScaleFactor: 4, mobile: false })
          await page.waitForFunction(() => window.innerWidth === 380 && window.devicePixelRatio === 4)
          assert.deepEqual(await canvas.evaluate(node => [node.width, node.height]), [720, 1440])
          await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await waitForReplayButton(true)
        }
        await tap(restart)
        await waitForReplayButton(false)
        await page.setViewportSize({ width: 320, height: 680 })
        await page.waitForFunction(() => document.querySelector('canvas').width === 640 && document.querySelector('canvas').height === 1360)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
        await page.reload()
        await waitForReplayButton(false)
        await page.waitForFunction(hasDungeonRecord, record)
        if (!hasTouch) {
          await page.setViewportSize({ width: 800, height: 720 })
          const invalid = '{'
          await page.evaluate(({ key, invalid }) => localStorage.setItem(key, invalid), { key, invalid })
          await page.reload()
          await waitForReplayButton(false)
          await page.waitForFunction(() => document.querySelector('canvas')?.width === 720)
          assert.equal(await page.evaluate(hasDungeonRecord, record), false)
          for (const step of play) {
            await tap(step)
          }
          await waitForReplayButton(true)
          await page.waitForFunction(hasDungeonRecord, record)
          assert.equal(await page.evaluate(key => localStorage.getItem(key), key), invalid)
        }
        if (hasTouch) {
          const devtools = await context.newCDPSession(page)
          await devtools.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 720, deviceScaleFactor: 3, mobile: true })
          await devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 24, bottom: 12 } })
          await page.reload()
          const waitForBoardInset = top => page.waitForFunction((top) => {
            const canvas = document.querySelector('canvas')
            if (canvas.width !== 720 || canvas.height !== 1440) {
              return false
            }
            const ctx = canvas.getContext('2d')
            const isWall = (y) => {
              const [r, g, b] = ctx.getImageData(96, y * 2, 1, 1).data
              return r === 32 && g === 35 && b === 48
            }
            return isWall(116 + top + 1) && !isWall(116 + top - 1)
          }, top, { timeout: 5000 })
          await waitForBoardInset(24)
          await tap([play[0][0], play[0][1] + 24])
          await devtools.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 44, bottom: 16 } })
          await waitForBoardInset(44)
          for (const [x, y] of play.slice(1)) {
            await tap([x, y + 44])
          }
          await page.waitForFunction(() => {
            const ctx = document.querySelector('canvas').getContext('2d')
            const [r, g, b] = ctx.getImageData(120, 1000 + 44 * 2, 1, 1).data
            return r === 129 && g === 80 && b === 50
          })
          await page.waitForFunction(hasDungeonRecord, { pixelRatio: 2, topInset: 44 })
          console.log('dungeon H5: the live CSS cutout moves the board without losing progress or offsetting touch')
        }
        assert.deepEqual(errors, [])
        console.log(`dungeon H5: ${hasTouch ? 'touch' : 'offset mouse'} reached the exit, restarted, resized, and restored the record after reloading`)
      }
      finally {
        await context.close()
      }
    }
  }
  finally {
    await browser.close()
  }
}
finally {
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()))
}
