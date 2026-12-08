import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import games from '../games.json' with { type: 'json' }
import { journeys } from './journeys.mjs'

const folder = path.resolve(import.meta.dirname, '../dist/tt/dungeon')
const origin = 'http://douyin-game.test'
const files = {
  '/game.js': 'text/javascript',
  '/assets/torch.json': 'application/json',
  '/assets/torch.png': 'image/png',
  '/assets/ember-digits.ttf': 'font/ttf',
}
const { play, restart } = journeys.dungeon
const windowInfo = {
  windowWidth: 360,
  windowHeight: 720,
  pixelRatio: 2,
  safeArea: { top: 64, bottom: 700, left: 0, right: 360, width: 360, height: 636 },
}
const spawn = [92, 246]
const screenshots = process.env.WEVU_GAME_SCREENSHOTS

async function readConfig(name) {
  return JSON.parse(await readFile(path.join(folder, name), 'utf8'))
}

const { appid, ...project } = await readConfig('project.config.json')
assert.deepEqual(project, { projectname: games.dungeon }, 'expected Douyin project metadata, not WeChat tool settings')
if (appid !== undefined) {
  assert.ok(typeof appid === 'string' && appid && appid !== 'touristappid', 'expected an explicitly supplied Douyin AppID')
}
if (process.env.WEVU_DOUYIN_GAME_APPID) {
  assert.equal(appid, process.env.WEVU_DOUYIN_GAME_APPID)
}
assert.equal((await readConfig('game.json')).deviceOrientation, 'portrait')

const browser = await chromium.launch({ channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL })
try {
  // Chromium 和宿主逻辑窗口故意不同；游戏应使用 tt 的尺寸和 DPR。
  const page = await browser.newPage({ viewport: { width: 400, height: 760 }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin && url.pathname === '/') {
      await route.fulfill({
        body: '<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style><body></body>',
        contentType: 'text/html',
      })
    }
    else if (url.origin === origin && Object.hasOwn(files, url.pathname)) {
      await route.fulfill({ path: path.join(folder, url.pathname), contentType: files[url.pathname] })
    }
    else {
      await route.abort()
    }
  })
  await page.goto(origin)
  await page.evaluate(async (info) => {
    const fontPath = 'assets/ember-digits.ttf'
    // 抖音 loadFont 同步返回字体名；先由 Chromium 解码真实字体再模拟该 API。
    const font = await new FontFace('Wevu Ember Digits', `url(${fontPath})`).load()
    const callbacks = Object.fromEntries(['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide'].map(event => [event, new Set()]))
    let screen
    let image
    let atlasRead = false
    function emit(event, payload) {
      callbacks[event].forEach(callback => callback(payload))
    }
    window.tt = {
      getSystemInfoSync: () => info,
      createCanvas() {
        if (screen) {
          return new OffscreenCanvas(1, 1)
        }
        screen = document.createElement('canvas')
        screen.style.width = `${info.windowWidth}px`
        screen.style.height = `${info.windowHeight}px`
        document.body.append(screen)
        return screen
      },
      createImage() {
        image = new Image()
        return image
      },
      getFileSystemManager: () => ({
        readFile({ filePath, encoding, success, fail }) {
          if (encoding !== 'utf8' || filePath !== 'assets/torch.json') {
            fail({ errMsg: `Expected a native utf8 atlas read, received ${filePath} (${encoding})` })
            return
          }
          void fetch(filePath).then((response) => {
            if (!response.ok) {
              throw new Error(`Packaged atlas unavailable: ${response.status}`)
            }
            return response.text()
          }).then((data) => {
            atlasRead = true
            success({ data })
          }, error => fail({ errMsg: error.message }))
        },
      }),
      loadFont(filePath) {
        if (filePath === fontPath) {
          document.fonts.add(font)
          return font.family
        }
        return ''
      },
    }
    for (const [event, listeners] of Object.entries(callbacks)) {
      window.tt[`on${event}`] = callback => listeners.add(callback)
      window.tt[`off${event}`] = callback => listeners.delete(callback)
    }
    window.douyinTest = {
      assetsReady: () => atlasRead && image?.complete && image.naturalWidth > 0 && document.fonts.has(font),
      tap([clientX, clientY]) {
        const points = [{ identifier: 1, clientX, clientY }]
        emit('TouchStart', { touches: points, changedTouches: points, timeStamp: performance.now() })
        emit('TouchEnd', { touches: [], changedTouches: points, timeStamp: performance.now() })
      },
      hide: () => emit('Hide'),
      show: () => emit('Show', {}),
    }
  }, windowInfo)
  await page.addScriptTag({ url: `${origin}/game.js` })
  assert.equal(await page.evaluate(() => 'wx' in window), false, 'Douyin must not need a WeChat shim')
  await page.waitForFunction(() => window.douyinTest.assetsReady())

  async function waitForBoard(player, replay) {
    await page.waitForFunction(({ player, restart, replay, windowInfo }) => {
      const canvas = document.querySelector('canvas')
      const { windowWidth, windowHeight, pixelRatio } = windowInfo
      if (canvas?.width !== windowWidth * pixelRatio || canvas.height !== windowHeight * pixelRatio) {
        return false
      }
      const ctx = canvas.getContext('2d')
      const sample = (x, y) => ctx.getImageData(x * pixelRatio, y * pixelRatio, 1, 1).data
      const [wr, wg, wb, wa] = sample(48, 202)
      const [br, bg, bb] = sample(60, restart[1])
      if (wr !== 32 || wg !== 35 || wb !== 48 || wa !== 255 || (br === 129 && bg === 80 && bb === 50) !== replay) {
        return false
      }
      if (replay) {
        // 结算按钮也会在失败时出现；出口处仍有火光才算通关。
        const [r, g, b] = sample(35, 164)
        if (r !== 249 || g !== 167 || b !== 74) {
          return false
        }
      }
      const [x, y] = player
      const { data } = ctx.getImageData((x - 14) * pixelRatio, (y - 14) * pixelRatio, 28 * pixelRatio, 28 * pixelRatio)
      // 亮芯的配色来自打包图集，简版火把不会产生这些像素。
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] >= 248 && data[i + 1] >= 235 && data[i + 2] <= 185 && data[i + 3] === 255) {
          return true
        }
      }
      return false
    }, { player, replay, restart, windowInfo })
  }

  const tap = point => page.evaluate(point => window.douyinTest.tap(point), point)
  const exit = play.at(-1)
  await waitForBoard(spawn, false)
  await tap(play[0])
  await waitForBoard(play[0], false)
  await page.evaluate(async (nextStep) => {
    const host = window.douyinTest
    host.hide()
    host.tap(nextStep)
    host.show()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }, play[1])
  await waitForBoard(play[0], false)

  for (const step of play.slice(1)) {
    await tap(step)
  }
  await waitForBoard(exit, true)
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await page.locator('canvas').screenshot({ path: path.join(screenshots, 'dungeon-tt-chromium.png') })
  }
  await tap(restart)
  await waitForBoard(spawn, false)
  for (const step of play) {
    await tap(step)
  }
  await waitForBoard(exit, true)
  assert.deepEqual(errors, [])
  console.log('dungeon Douyin (Chromium tt simulation): loaded bundled assets, resumed, reached the exit, and won again after replay')
}
finally {
  await browser.close()
}
