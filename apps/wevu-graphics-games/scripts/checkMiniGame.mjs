import assert from 'node:assert/strict'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { chromium } from 'playwright'
import games from '../games.json' with { type: 'json' }
import { hasDungeonRecord, journeys } from './journeys.mjs'

const platformNames = { wx: 'WeChat', tt: 'Douyin', my: 'Alipay', swan: 'Baidu', jd: 'JD', xhs: 'Xiaohongshu' }
const platform = process.argv[2]
assert.ok(Object.hasOwn(platformNames, platform), `expected one of: ${Object.keys(platformNames).join(', ')}`)
if (platform === 'jd') {
  assert.equal(process.argv.length, 3, 'test:jd only checks dungeon and does not take game IDs')
}
const platformName = platformNames[platform]
const folder = path.resolve(import.meta.dirname, platform === 'wx' ? '../dist/dungeon' : `../dist/${platform}/dungeon`)
const origin = `http://${platformName.toLowerCase()}-game.test`
const files = {
  '/game.js': 'text/javascript',
  ...(platform !== 'xhs' && { '/assets/torch.json': 'application/json' }),
  '/assets/torch.png': 'image/png',
  ...(platform !== 'jd' && platform !== 'xhs' && { '/assets/ember-digits.ttf': 'font/ttf' }),
}
const safeArea = { top: 64, bottom: 700, left: 0, right: 360, width: 360, height: 636 }
const windowInfo = {
  windowWidth: 360,
  windowHeight: 720,
  pixelRatio: 2,
  ...(platform !== 'swan' && { safeArea }),
}
// 百度不提供 safeArea，按游戏默认留白（上 44、下 12）布局；此窗口仍使用 44px 地砖。
const boardOffsetY = platform === 'swan' ? 44 - safeArea.top : 0
const boardPoint = point => boardOffsetY ? [point[0], point[1] + boardOffsetY] : point
const dungeon = journeys.dungeon
const play = boardOffsetY ? dungeon.play.map(boardPoint) : dungeon.play
const restart = boardPoint(dungeon.restart)
const spawn = boardPoint([92, 246])
const probes = {
  wall: boardPoint([48, 202]),
  restart: [60, restart[1]],
  torchBar: boardPoint([35, 164]),
}
const screenshots = process.env.WEVU_GAME_SCREENSHOTS

async function readConfig(name) {
  return JSON.parse(await readFile(path.join(folder, name), 'utf8'))
}

const gameConfig = await readConfig('game.json')
const includedFiles = platform === 'my' ? (await readConfig('mini.project.json')).include : undefined
if (platform === 'wx') {
  const { compileType, projectname } = await readConfig('project.config.json')
  assert.match(compileType, /^(?:minigame|game)$/)
  assert.equal(projectname, games.dungeon)
  assert.equal(gameConfig.deviceOrientation, 'portrait')
}
else if (platform === 'tt') {
  const { appid, ...project } = await readConfig('project.config.json')
  assert.deepEqual(project, { projectname: games.dungeon }, 'expected Douyin project metadata, not WeChat tool settings')
  if (appid !== undefined) {
    assert.ok(typeof appid === 'string' && appid && appid !== 'touristappid', 'expected an explicitly supplied Douyin AppID')
  }
  if (process.env.WEVU_DOUYIN_GAME_APPID) {
    assert.equal(appid, process.env.WEVU_DOUYIN_GAME_APPID)
  }
  assert.equal(gameConfig.deviceOrientation, 'portrait')
}
else if (platform === 'swan') {
  const appid = process.env.WEVU_BAIDU_GAME_APPID
  assert.deepEqual(await readConfig('project.swan.json'), {
    ...(appid && { appid }),
    compileType: 'game',
    bundle: { entry: 'game.js' },
  })
  assert.deepEqual(gameConfig, { deviceOrientation: 'portrait' })
}
else if (platform === 'jd') {
  assert.deepEqual(gameConfig, { deviceOrientation: 'portrait', canvasType: '2d' })
  assert.deepEqual((await readdir(folder)).filter(name => name.endsWith('.json')), ['game.json'])
}
else if (platform === 'xhs') {
  assert.deepEqual(gameConfig, {})
  assert.deepEqual((await readdir(folder)).filter(name => name.endsWith('.json')), ['game.json'])
  assert.deepEqual(await readdir(path.join(folder, 'assets')), ['torch.png'])
}
else {
  assert.equal(gameConfig.screenOrientation, 'portrait')
  assert.ok(!Object.hasOwn(gameConfig, 'deviceOrientation'), 'expected Alipay game settings, not WeChat orientation')
  await assert.rejects(readConfig('project.config.json'), { code: 'ENOENT' })
  assert.deepEqual(includedFiles, ['assets/torch.json'], 'expected the packaged atlas to be readable by Alipay')
}

const browser = await chromium.launch({ channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL })
try {
  // Chromium 和宿主逻辑窗口故意不同；游戏应使用宿主的尺寸和 DPR。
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
  if (platform === 'tt') {
    await page.addInitScript(() => {
      // Chromium 的 Canvas 2D 比抖音小游戏多出 clip()，不能让模拟器掩盖依赖。
      Object.defineProperty(CanvasRenderingContext2D.prototype, 'clip', { value: undefined })
      Object.defineProperty(OffscreenCanvasRenderingContext2D.prototype, 'clip', { value: undefined })
    })
  }
  await page.goto(origin)
  await page.evaluate(async ({ info, platform, includedFiles }) => {
    const isJd = platform === 'jd'
    const isXhs = platform === 'xhs'
    const scoped = platform === 'swan' || isJd || isXhs
    const fontPath = 'assets/ember-digits.ttf'
    // 原生 loadFont 同步返回字体名，先由 Chromium 解码真实字体。
    const font = isJd || isXhs ? undefined : await new FontFace('Wevu Ember Digits', `url(${fontPath})`).load()
    const screenTop = platform === 'my' ? 30 : 0
    const touchTimeKey = platform === 'swan' ? 'timestamp' : 'timeStamp'
    const callbacks = Object.fromEntries(['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Show', 'Hide'].map(event => [event, new Set()]))
    let screen
    let image
    let atlasRead = false
    // 京东预置一个低于通关得分的旧纪录，同时验证启动读取和通关覆盖写入。
    const records = new Map(isJd ? [['dungeon:best-score', '1']] : [])
    const storage = platform === 'my'
      ? {
          getStorageSync: ({ key }) => ({ data: records.get(key) }),
          setStorageSync({ key, data }) {
            records.set(key, data)
            return { success: true }
          },
          removeStorageSync: ({ key }) => { records.delete(key) },
        }
      : {
          getStorageSync: key => platform === 'swan' || isXhs ? { data: records.get(key) } : records.get(key),
          ...(scoped && {
            getStorageInfoSync() {
              const info = { keys: [...records.keys()] }
              return isXhs ? { data: info } : info
            },
          }),
          setStorageSync: (key, value) => { records.set(key, value) },
          ...(!isXhs && { removeStorageSync(key) { records.delete(key) } }),
        }
    function emit(event, payload) {
      callbacks[event].forEach(callback => callback(payload))
    }
    const sdk = {
      ...storage,
      ...(!isJd && {
        getSystemInfoSync: () => platform === 'my'
          ? { windowWidth: info.windowWidth, windowHeight: info.windowHeight, pixelRatio: info.pixelRatio }
          : info,
      }),
      ...(platform === 'my' && {
        getWindowInfo: () => ({
          ...info,
          screenTop,
          safeArea: { ...info.safeArea, top: info.safeArea.top + screenTop, bottom: info.safeArea.bottom + screenTop },
        }),
      }),
      ...(platform === 'wx' && { getWindowInfo: () => info }),
      ...(isJd && { getWindowInfo: () => ({ ...info, screenTop }) }),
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
      ...(!isXhs && {
        getFileSystemManager: () => ({
          readFile(options) {
            const { filePath, encoding, success, fail } = options
            const reject = errorMessage => fail(platform === 'my'
              ? { error: 1, errorMessage }
              : { errMsg: errorMessage })
            if (filePath !== 'assets/torch.json' || (isJd ? Object.hasOwn(options, 'encoding') : encoding !== 'utf8')) {
              reject(`Expected a native ${isJd ? 'binary' : 'utf8'} atlas read, received ${filePath} (${encoding})`)
              return
            }
            if (platform === 'my' && !includedFiles.includes(filePath)) {
              reject(`Alipay build does not include ${filePath} in mini.project.json`)
              return
            }
            void fetch(filePath).then((response) => {
              if (!response.ok) {
                throw new Error(`Packaged atlas unavailable: ${response.status}`)
              }
              return isJd ? response.arrayBuffer() : response.text()
            }).then((data) => {
              atlasRead = true
              success({ data })
            }, error => reject(error.message))
          },
        }),
      }),
      ...(font && {
        loadFont(filePath) {
          if (filePath === fontPath) {
            document.fonts.add(font)
            return font.family
          }
          if (platform === 'swan') {
            return undefined
          }
          return platform === 'my' ? null : ''
        },
      }),
    }
    for (const [event, listeners] of Object.entries(callbacks)) {
      sdk[`on${event}`] = callback => listeners.add(callback)
      sdk[`off${event}`] = callback => listeners.delete(callback)
    }
    window[platform] = sdk
    window.miniGameTest = {
      assetsReady: () => (isXhs || atlasRead) && image?.complete && image.naturalWidth > 0 && (!font || document.fonts.has(font)),
      recordedScore(key) {
        const value = records.get(scoped ? `wevu:save:v1:${key}` : key)
        return scoped && value !== undefined ? JSON.parse(value)[2] : value
      },
      tap([clientX, clientY]) {
        const points = [{ identifier: 1, clientX, clientY: clientY + screenTop }]
        if (platform === 'my') {
          emit('TouchStart', { touches: points })
          emit('TouchEnd', { touches: [] })
          return
        }
        emit('TouchStart', { touches: points, changedTouches: points, [touchTimeKey]: performance.now() })
        emit('TouchEnd', { touches: [], changedTouches: points, [touchTimeKey]: performance.now() })
      },
      hide: () => emit('Hide'),
      show: () => emit('Show', {}),
    }
  }, { info: windowInfo, platform, includedFiles })
  await page.addScriptTag({ url: `${origin}/game.js` })
  const globals = await page.evaluate(names => names.filter(name => name in window), Object.keys(platformNames))
  assert.deepEqual(globals, [platform], 'expected only the target mini-game SDK global')
  await page.waitForFunction(() => window.miniGameTest.assetsReady())

  async function waitForBoard(player, replay) {
    await page.waitForFunction(({ player, probes, replay, windowInfo }) => {
      const canvas = document.querySelector('canvas')
      const { windowWidth, windowHeight, pixelRatio } = windowInfo
      if (canvas?.width !== windowWidth * pixelRatio || canvas.height !== windowHeight * pixelRatio) {
        return false
      }
      const ctx = canvas.getContext('2d')
      const sample = ([x, y]) => ctx.getImageData(x * pixelRatio, y * pixelRatio, 1, 1).data
      const [wr, wg, wb, wa] = sample(probes.wall)
      const [br, bg, bb] = sample(probes.restart)
      if (wr !== 32 || wg !== 35 || wb !== 48 || wa !== 255 || (br === 129 && bg === 80 && bb === 50) !== replay) {
        return false
      }
      if (replay) {
        // 结算按钮也会在失败时出现；出口处仍有火光才算通关。
        const [r, g, b] = sample(probes.torchBar)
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
    }, { player, probes, replay, windowInfo })
  }

  const tap = point => page.evaluate(point => window.miniGameTest.tap(point), point)
  const exit = play.at(-1)
  const record = { pixelRatio: windowInfo.pixelRatio, topInset: safeArea.top + boardOffsetY }
  await waitForBoard(spawn, false)
  if (platform === 'jd') {
    await page.waitForFunction(hasDungeonRecord, record)
  }
  else {
    assert.equal(await page.evaluate(() => window.miniGameTest.recordedScore('dungeon:best-score')), undefined)
  }
  await tap(play[0])
  await waitForBoard(play[0], false)
  await page.evaluate(async (nextStep) => {
    const host = window.miniGameTest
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
  await page.waitForFunction(hasDungeonRecord, record)
  assert.equal(await page.evaluate(() => window.miniGameTest.recordedScore('dungeon:best-score')), dungeon.expected.score)
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await page.locator('canvas').screenshot({ path: path.join(screenshots, `dungeon-${platform}-chromium.png`) })
  }
  await tap(restart)
  await waitForBoard(spawn, false)
  await page.waitForFunction(hasDungeonRecord, record)
  for (const step of play) {
    await tap(step)
  }
  await waitForBoard(exit, true)
  assert.deepEqual(errors, [])
  console.log(`dungeon ${platformName} (Chromium ${platform} simulation): loaded bundled assets, resumed, reached the exit, and won again after replay`)
}
finally {
  await browser.close()
}
