import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import games from '../games.json' with { type: 'json' }
import { installAudioHarness, waitForHitAudio } from './audioHarness.mjs'
import { installCanvasCaptureHarness, verifyDungeonCapture } from './dungeonCaptureCheck.mjs'
import { assertDormantGame, verifyDeferredTorch, verifyTorchFlicker, verifyTorchTrim } from './frameDemandCheck.mjs'
import { journeys } from './journeys.mjs'
import { hasMonumentFallWarning, hasRaisedMonumentBeacon, monumentProgressPixels, verifyMonumentEntry } from './monumentEntryCheck.mjs'
import { selectGames } from './selectGames.mjs'
import { installSubpackageHarness, verifyDeferredRoof } from './subpackageCheck.mjs'
import { readTrainingRecord, verifyUnavailableTrainingSave } from './trainingSaveCheck.mjs'

const gameImages = { dungeon: ['/assets/torch.png'], architecture: ['/roof/roof-tiles.png'], fleet: ['/assets/ports.png', '/assets/fleet.png'] }
const roofEntry = '/roof/game.js'
const dungeonFontPath = 'assets/ember-digits.ttf'
const dungeonBoardClip = { x: 0, y: 166, width: 360, height: 530 }
const torchNumberClip = { x: 64, y: 134, width: 58, height: 24 }
const torchClip = { x: 70, y: 224, width: 44, height: 44 }
const architecturePulses = ['light', 'light', 'medium']
const root = fileURLToPath(new URL('../', import.meta.url))
const args = process.argv.slice(2)
const flag = args[0] ?? ''
const roofPlatform = /^--(tt|my|jd|xhs)-roof$/.exec(flag)?.[1]
const nativeJourney = /^--(wx|tt|my|swan|jd|xhs)-(monument|kart)$/.exec(flag)
const monumentPlatform = nativeJourney?.[2] === 'monument' ? nativeJourney[1] : undefined
const kartPlatform = nativeJourney?.[2] === 'kart' ? nativeJourney[1] : undefined
const nativePlatform = roofPlatform ?? (nativeJourney?.[1] === 'wx' ? undefined : nativeJourney?.[1])
assert.ok(!(roofPlatform || nativeJourney) || args.length === 1, `${args[0]} does not take game IDs`)
const entries = selectGames(roofPlatform ? ['architecture'] : nativeJourney ? [nativeJourney[2]] : args)
const dist = path.join(root, 'dist', nativePlatform ?? '')
const viewport = { width: 360, height: 720, pixelRatio: monumentPlatform ? 1 : 2, topInset: 64, bottomInset: 20 }
const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{margin:0;background:#10182a}canvas{display:block;touch-action:none}</style><body></body></html>'

const qaEntry = 'virtual:wevu-game-qa'
const built = !roofPlatform && !monumentPlatform && await (await import('vite')).build({
  root,
  configFile: false,
  logLevel: 'warn',
  plugins: [{
    name: 'wevu-gameplay-check',
    resolveId: id => id === qaEntry ? `\0${qaEntry}` : undefined,
    load: id => id === `\0${qaEntry}`
      ? `${entries.map(([key]) => `import {createGame as ${key}} from '/src/games/${key}.ts'`).join('\n')}
export { createRasterLayer2D, createRenderer2D, createSpriteAnimation, createSpriteAtlas, loadSpriteAtlas, sliceSpriteSheet } from '@wevu/pixijs/2d';
export { startMiniGame } from '@wevu/pixijs/game';
export { trainingBestScoreKey } from '/src/games/training.ts';
export { createRenderProbe } from '/scripts/renderProbe.mjs';
${entries.some(([key]) => key === 'tanks') ? `export { createWebGame as createWebTanks } from '/src/games/tanks.ts';` : ''}
export const games = { ${entries.map(([key]) => key).join(', ')} };`
      : undefined,
  }],
  build: {
    write: false,
    minify: false,
    rolldownOptions: {
      input: qaEntry,
      preserveEntrySignatures: 'strict',
      output: { format: 'es', codeSplitting: false },
    },
  },
})
const qa = built ? built.output[0].code : undefined
const captures = process.env.WEVU_GAME_SCREENSHOTS
if (captures) {
  await mkdir(captures, { recursive: true })
}

const browser = await chromium.launch({
  channel: process.env.WEVU_GRAPHICS_BROWSER_CHANNEL,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport })
  const failures = []
  page.on('pageerror', error => failures.push(error.message))
  await page.addInitScript(installAudioHarness)
  await page.addInitScript(installCanvasCaptureHarness)
  await page.addInitScript(installSubpackageHarness)
  await page.addInitScript(({ viewport, nativePlatform }) => {
    window.gameFilesRead = new Set()
    const settledImages = new WeakSet()
    window.imagesByPath = new Map()
    window.hasGameImageSettled = () => settledImages.has(window.gameImage)
    let time = 0
    let wallOffset = 0
    Date.now = () => time + wallOffset
    Object.defineProperty(window.performance, 'now', { configurable: true, value: () => time })
    let nextId = 0
    const frames = new Map()
    const start = new Set()
    const move = new Set()
    const end = new Set()
    const cancel = new Set()
    const keyDown = new Set()
    const keyUp = new Set()
    const mouseMove = new Set()
    const wheel = new Set()
    const acceleration = new Set()
    let accelerationStarts = 0
    let accelerationStops = 0
    window.readAcceleration = () => ({ starts: accelerationStarts, stops: accelerationStops, listeners: acceleration.size })
    window.tiltGame = (x, scale = 1) => acceleration.forEach(callback => callback({ x: x * scale, y: 0, z: scale }))
    let wheelEvents = 0
    window.readWheelEvents = () => wheelEvents
    window.readMouseMoveListeners = () => mouseMove.size
    const audioBegin = new Set()
    const audioEnd = new Set()
    window.beginGameAudioInterruption = () => audioBegin.forEach(callback => callback())
    window.endGameAudioInterruption = () => audioEnd.forEach(callback => callback())
    const show = new Set()
    const hide = new Set()
    const layout = new Set()
    const memory = new Set()
    const shareCards = new Set()
    const offscreenMode = new URLSearchParams(location.search).get('offscreen')
    let screen
    let offscreenPaints = 0
    let rejectOffscreenResize = offscreenMode === 'no-backing'
    window.rejectOffscreenResize = () => {
      rejectOffscreenResize = true
    }
    window.readOffscreenPaints = () => offscreenPaints
    const hapticsMode = new URLSearchParams(location.search).get('haptics')
    const pulses = []
    window.readHapticRequests = () => pulses
    let shareMenuVisible = false
    window.readGameShareCard = () => shareMenuVisible ? [...shareCards][0]?.() : undefined
    window.requestAnimationFrame = (callback) => {
      const id = ++nextId
      frames.set(id, callback)
      return id
    }
    window.cancelAnimationFrame = id => frames.delete(id)
    window.pendingGameFrames = () => frames.size
    window.dequeueGameFrame = () => {
      const [id, callback] = frames.entries().next().value
      frames.delete(id)
      return () => callback(time)
    }
    window.advanceGame = (steps, milliseconds = 50, wallLeap = 0) => {
      let executed = 0
      for (let i = 0; i < steps; i++) {
        time += milliseconds
        wallOffset += wallLeap
        for (const [id, callback] of [...frames]) {
          if (frames.delete(id)) {
            callback(time)
            executed++
          }
        }
      }
      return executed
    }
    window.hideGame = () => hide.forEach(callback => callback())
    window.warnGameMemory = level => memory.forEach(callback => callback({ level }))
    window.showGame = entry => show.forEach(callback => callback(entry))
    window.resizeGame = (width, pixelRatio = viewport.pixelRatio) => {
      viewport.width = width
      viewport.pixelRatio = pixelRatio
      layout.forEach(callback => callback())
    }
    const native = {
      createCanvas() {
        const canvas = document.createElement('canvas')
        if (screen) {
          if (offscreenMode === 'unavailable') {
            throw new Error('Canvas allocation unavailable')
          }
          if (offscreenMode === 'no-context') {
            canvas.getContext = () => null
            return canvas
          }
          const width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width')
          Object.defineProperty(canvas, 'width', {
            configurable: width.configurable,
            enumerable: width.enumerable,
            get: width.get,
            set(value) {
              if (rejectOffscreenResize) {
                throw new Error('Offscreen backing store unavailable')
              }
              width.set.call(this, value)
            },
          })
          const context = canvas.getContext('2d')
          const clear = context.clearRect.bind(context)
          context.clearRect = (...args) => {
            offscreenPaints++
            clear(...args)
          }
          return canvas
        }
        screen = canvas
        const getContext = canvas.getContext.bind(canvas)
        // 保留浏览器 WebGL 缓冲，允许在下一次自动化调用中对比已绘制的帧。
        canvas.getContext = (kind, options) => getContext(kind, kind === 'webgl' ? { ...options, preserveDrawingBuffer: true } : options)
        if (offscreenMode === 'refresh-rejected') {
          const gl = canvas.getContext('webgl')
          const upload = gl.texImage2D.bind(gl)
          const uploaded = new WeakSet()
          window.canvasTextureUploads = 0
          window.rejectedTextureRefreshes = 0
          gl.texImage2D = (...args) => {
            const source = args.at(-1)
            if (source instanceof HTMLCanvasElement) {
              window.canvasTextureUploads++
            }
            if (source && typeof source === 'object') {
              if (uploaded.has(source)) {
                window.rejectedTextureRefreshes++
                throw new Error('Host rejected a second upload of the same Canvas')
              }
              uploaded.add(source)
            }
            upload(...args)
          }
        }
        if (new URLSearchParams(location.search).get('webgl-events') === 'none') {
          // 宿主安排恢复，游戏只得到一个没有 DOM 事件接口的画布。
          canvas.addEventListener('webglcontextlost', event => event.preventDefault())
          Object.defineProperties(canvas, {
            addEventListener: { value: undefined },
            removeEventListener: { value: undefined },
          })
        }
        window.attachGameCanvasCapture(canvas)
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`
        document.body.append(canvas)
        return canvas
      },
      createImage() {
        const image = new Image()
        const settle = () => {
          settledImages.add(image)
          window.imagesByPath.set(new URL(image.src).pathname, image)
        }
        image.addEventListener('load', settle, { once: true })
        image.addEventListener('error', settle, { once: true })
        window.gameImage = image
        return image
      },
      getDeviceInfo() {
        return { platform: new URLSearchParams(location.search).has('simulator-path') ? 'devtools' : 'ios' }
      },
      createPath2D() {
        if (new URLSearchParams(location.search).has('simulator-path')) {
          // 模拟 SDK 在业务 try/catch 之外报告的异常。
          queueMicrotask(() => {
            throw new TypeError('SDK Path2D is not a constructor')
          })
          return
        }
        if (new URLSearchParams(location.search).has('broken-path')) {
          throw new TypeError('Path2D is not a constructor')
        }
        return new Path2D()
      },
      loadFont(filePath) {
        if (!new URLSearchParams(location.search).has('font')) {
          return null
        }
        const font = new FontFace('Wevu Ember Digits', `url(/${filePath})`)
        return font.load().then((face) => {
          document.fonts.add(face)
          return face.family
        }, () => null).finally(() => window.gameFilesRead.add(filePath))
      },
      getFileSystemManager: () => ({
        readFile({ filePath, encoding, success, fail }) {
          if (encoding !== 'utf8') {
            throw new Error('Expected native UTF-8 file read')
          }
          void fetch(`/${filePath}`).then((response) => {
            if (!response.ok) {
              throw new Error(`Asset unavailable: ${filePath}`)
            }
            return response.text()
          }).then(data => success({ data }), fail).then(() => {
            window.gameFilesRead.add(filePath)
          })
        },
      }),
      loadSubpackage: options => window.loadGameSubpackage(options),
      createInnerAudioContext: () => window.createNativeGameAudio(),
      onAudioInterruptionBegin: listener => audioBegin.add(listener),
      offAudioInterruptionBegin: listener => audioBegin.delete(listener),
      onAudioInterruptionEnd: listener => audioEnd.add(listener),
      offAudioInterruptionEnd: listener => audioEnd.delete(listener),
      getStorageSync(key) {
        if (new URLSearchParams(location.search).has('storage-read-blocked')) {
          throw new DOMException('Storage is not readable', 'SecurityError')
        }
        return JSON.parse(localStorage.getItem(key) ?? '""')
      },
      setStorageSync(key, value) {
        if (new URLSearchParams(location.search).has('storage-write-blocked')) {
          throw new DOMException('Storage is full', 'QuotaExceededError')
        }
        localStorage.setItem(key, JSON.stringify(value))
      },
      removeStorageSync: key => localStorage.removeItem(key),
      getEnterOptionsSync: () => ({ query: Object.fromEntries(new URL(location.href).searchParams) }),
      getWindowInfo: () => ({
        windowWidth: viewport.width,
        windowHeight: viewport.height,
        screenWidth: viewport.width,
        screenHeight: viewport.height,
        pixelRatio: viewport.pixelRatio,
        safeArea: { top: viewport.topInset, bottom: viewport.height - viewport.bottomInset },
      }),
      onTouchStart: callback => start.add(callback),
      offTouchStart: callback => start.delete(callback),
      onTouchMove: callback => move.add(callback),
      offTouchMove: callback => move.delete(callback),
      onTouchEnd: callback => end.add(callback),
      offTouchEnd: callback => end.delete(callback),
      onTouchCancel: callback => cancel.add(callback),
      offTouchCancel: callback => cancel.delete(callback),
      onKeyDown: callback => keyDown.add(callback),
      offKeyDown: callback => keyDown.delete(callback),
      onKeyUp: callback => keyUp.add(callback),
      offKeyUp: callback => keyUp.delete(callback),
      onMouseMove: callback => mouseMove.add(callback),
      offMouseMove: callback => mouseMove.delete(callback),
      onWheel: callback => wheel.add(callback),
      offWheel: callback => wheel.delete(callback),
      startAccelerometer({ success }) {
        accelerationStarts++
        success()
      },
      stopAccelerometer({ success }) {
        accelerationStops++
        success()
      },
      onAccelerometerChange: callback => acceleration.add(callback),
      offAccelerometerChange: callback => acceleration.delete(callback),
      onShow: callback => show.add(callback),
      offShow: callback => show.delete(callback),
      onHide(callback) {
        hide.add(callback)
        if (new URLSearchParams(location.search).has('startup-resume')) {
          callback()
          show.forEach(listener => listener())
        }
      },
      offHide: callback => hide.delete(callback),
      onWindowResize: callback => layout.add(callback),
      offWindowResize: callback => layout.delete(callback),
      onMemoryWarning(callback) {
        memory.add(callback)
        if (new URLSearchParams(location.search).has('startup-memory-warning')) {
          callback({ level: 15 })
        }
      },
      offMemoryWarning: callback => memory.delete(callback),
      onShareAppMessage: callback => shareCards.add(callback),
      offShareAppMessage: callback => shareCards.delete(callback),
      showShareMenu() {
        shareMenuVisible = true
      },
      shareAppMessage() {
        throw new Error('the game must not initiate sending a challenge')
      },
      showModal: ({ content }) => { throw new Error(content) },
    }
    if (new URLSearchParams(location.search).has('no-path')) {
      delete native.createPath2D
    }
    if (new URLSearchParams(location.search).has('no-accelerometer')) {
      delete native.offAccelerometerChange
    }
    if (new URLSearchParams(location.search).has('no-mouse')) {
      delete native.offMouseMove
    }
    if (new URLSearchParams(location.search).has('gamepad')) {
      let devices = []
      let polls = 0
      window.setGamepad = (axis, pressed, connected) => {
        devices = [null, {
          id: 'Fixture gamepad',
          index: '1',
          connected,
          axes: [axis, 0],
          buttons: Array.from({ length: 16 }, (_, button) => ({ pressed: pressed.includes(button), value: Number(pressed.includes(button)) })),
        }]
      }
      window.readGamepadPolls = () => polls
      native.getGamepads = () => {
        polls++
        return devices
      }
    }
    if (hapticsMode !== 'unavailable') {
      native.vibrateShort = ({ type, success, fail }) => {
        pulses.push(type)
        if (hapticsMode === 'failure') {
          fail({ errMsg: 'style is not support' })
        }
        else {
          success()
        }
      }
    }
    if (nativePlatform) {
      const sdk = {
        createCanvas: native.createCanvas,
        createImage: native.createImage,
        onShow: native.onShow,
        offShow: native.offShow,
        onHide: native.onHide,
        offHide: native.offHide,
      }
      if (nativePlatform === 'jd') {
        sdk.getWindowInfo = native.getWindowInfo
        sdk.loadSubpackage = ({ name, success, fail, complete }) => {
          function finish(callback, errMsg) {
            const result = { errMsg }
            callback?.(result)
            complete?.(result)
          }
          native.loadSubpackage({
            name,
            success: () => finish(success, 'loadSubpackage:ok'),
            fail: error => finish(fail, `loadSubpackage:fail ${error.message}`),
          })
        }
      }
      else {
        sdk.getSystemInfoSync = native.getWindowInfo
        if (nativePlatform !== 'tt' || !new URLSearchParams(location.search).has('whole-package')) {
          sdk.loadSubpackage = native.loadSubpackage
        }
      }
      if (nativePlatform === 'tt' || nativePlatform === 'swan') {
        sdk.getLaunchOptionsSync = native.getEnterOptionsSync
      }
      else {
        sdk.getEnterOptionsSync = native.getEnterOptionsSync
      }
      if (nativePlatform === 'my') {
        sdk.onMemoryWarning = native.onMemoryWarning
        sdk.offMemoryWarning = native.offMemoryWarning
      }
      if (nativePlatform === 'xhs' && native.vibrateShort) {
        sdk.vibrateShort = native.vibrateShort
      }
      for (const phase of ['Start', 'Move', 'End', 'Cancel']) {
        sdk[`onTouch${phase}`] = native[`onTouch${phase}`]
        sdk[`offTouch${phase}`] = native[`offTouch${phase}`]
      }
      window[nativePlatform] = sdk
    }
    else {
      window.wx = native
    }
    // 用抖音真实 API 的 screen 字段跑同一份 3D 玩法，不借用宿主未承诺的字段。
    function nativeTouch(identifier, clientX, clientY, force) {
      return nativePlatform === 'tt'
        ? { identifier, screenX: clientX, screenY: clientY, force }
        : { identifier, clientX, clientY, force }
    }
    function forward(event, callbacks) {
      if (event.pointerType === 'touch') {
        return
      }
      const changedTouches = [nativeTouch(event.pointerId, event.clientX, event.clientY)]
      for (const callback of callbacks) {
        callback({ touches: event.buttons ? changedTouches : [], changedTouches })
      }
    }
    window.addEventListener('pointerdown', event => forward(event, start))
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') {
        const { clientX: x, clientY: y, movementX, movementY, timeStamp } = event
        mouseMove.forEach(callback => callback({ x, y, movementX, movementY, timeStamp }))
      }
      if (event.buttons) {
        forward(event, move)
      }
    })
    window.addEventListener('pointerup', event => forward(event, end))
    window.addEventListener('pointercancel', event => forward(event, cancel))
    const asTouch = ({ identifier, clientX, clientY, force }) => nativeTouch(identifier, clientX, clientY, force)
    for (const [eventName, callbacks] of [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', cancel]]) {
      window.addEventListener(eventName, (event) => {
        const data = {
          touches: Array.from(event.touches, asTouch),
          changedTouches: Array.from(event.changedTouches, asTouch),
          timeStamp: event.timeStamp,
        }
        callbacks.forEach(callback => callback(data))
        if (eventName === 'touchmove') {
          window.lastTouchMove = Array.from(event.touches, ({ clientX, clientY, identifier }) => [clientX, clientY, identifier]).sort(([a], [b]) => a - b)
        }
      })
    }
    window.addEventListener('keydown', event => keyDown.forEach(callback => callback(event)))
    window.addEventListener('keyup', event => keyUp.forEach(callback => callback(event)))
    window.addEventListener('wheel', (event) => {
      const { clientX: x, clientY: y, deltaX, deltaY, deltaZ, timeStamp } = event
      wheel.forEach(callback => callback({ x, y, deltaX, deltaY, deltaZ, timeStamp }))
      wheelEvents++
    })
  }, { viewport, nativePlatform })

  let source = ''
  let failImage = false
  let imageGate
  let failSubpackage = false
  let subpackageGate
  let marketGate
  let marketResponse
  let fontGate
  let failFont = false
  await page.route('http://games.test/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === `/${dungeonFontPath}`) {
      await fontGate
      await route.fulfill(failFont ? { status: 404 } : { path: path.join(root, 'dist', 'dungeon', pathname), contentType: 'font/ttf' })
      return
    }
    if (pathname === roofEntry) {
      await subpackageGate
      await route.fulfill(failSubpackage
        ? { status: 503 }
        : { path: path.join(dist, 'architecture', roofEntry), contentType: 'text/javascript' })
      return
    }
    if (pathname === '/assets/market.json') {
      await marketGate
      await route.fulfill(marketResponse ?? { path: path.join(root, 'dist', 'anime', pathname) })
      return
    }
    if (pathname === '/assets/torch.json') {
      // 单独验证公开的文件图集加载器；实际游戏不再运行时读取该 JSON。
      await route.fulfill({ path: path.join(root, 'src/games/torch.json'), contentType: 'application/json' })
      return
    }
    if (pathname === '/qa/torch-upright.png') {
      await route.fulfill({ path: path.join(root, 'scripts/fixtures/torch-upright.png') })
      return
    }
    const imageGame = Object.keys(gameImages).find(id => gameImages[id].includes(pathname))
    if (imageGame) {
      await imageGate
      if (failImage) {
        await route.fulfill({ status: 404 })
      }
      else {
        await route.fulfill({ path: path.join(dist, imageGame, pathname) })
      }
      return
    }
    if (pathname === '/assets/hit.wav') {
      await route.fulfill({ path: path.join(root, 'dist', 'training', 'assets', 'hit.wav'), contentType: 'audio/wav' })
      return
    }
    if (pathname === '/qa.mjs' || pathname === '/game.js') {
      const body = pathname === '/qa.mjs' ? qa : source
      await route.fulfill({ body, status: body === undefined ? 404 : 200, contentType: 'text/javascript' })
    }
    else {
      await route.fulfill({ body: `${html}<script src="/game.js"></script>`, contentType: 'text/html' })
    }
  })

  async function drive(actions) {
    for (const action of actions) {
      if (typeof action === 'number') {
        await page.evaluate(steps => window.advanceGame(steps), action)
      }
      else {
        await page.mouse.click(...action)
        await page.evaluate(() => window.advanceGame(1, 0))
      }
    }
  }

  function captureFrame() {
    return page.evaluate(() => {
      window.advanceGame(1, 0)
      return document.querySelector('canvas').toDataURL()
    })
  }

  async function checkKartInterpolation(start) {
    await drive([start, 2])
    const [first, middle, next] = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      const first = canvas.toDataURL()
      // 已走过 100ms，即六次模拟步。接下来两帧都不足一次模拟步。
      window.advanceGame(1, 4)
      const middle = canvas.toDataURL()
      window.advanceGame(1, 4)
      return [first, middle, canvas.toDataURL()]
    })
    assert.notEqual(middle, first, 'kart: a short host frame interpolates between fixed simulation states')
    assert.notEqual(next, middle, 'kart: the following short host frame continues the visual motion')
    await page.evaluate(() => {
      window.hideGame()
      window.advanceGame(12, 50)
      window.showGame()
    })
    assert.equal(await captureFrame(), next, 'kart: background time does not advance an interpolated pose')
  }

  function cycleWebGLContext(elapsed) {
    return page.evaluate(async (elapsed) => {
      const canvas = document.querySelector('canvas')
      const extension = canvas.getContext('webgl').getExtension('WEBGL_lose_context')
      const waitFor = (name, trigger) => new Promise((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error(`Canvas did not emit ${name}`)), 2500)
        EventTarget.prototype.addEventListener.call(canvas, name, (event) => {
          clearTimeout(deadline)
          resolve(event)
        }, { once: true })
        trigger()
      })
      const event = await waitFor('webglcontextlost', () => extension.loseContext())
      if (elapsed !== null) {
        window.advanceGame(1, elapsed)
      }
      await waitFor('webglcontextrestored', () => setTimeout(() => extension.restoreContext(), 0))
      return event.defaultPrevented
    }, elapsed)
  }

  assert.deepEqual(Object.keys(journeys).sort(), Object.keys(games).sort(), 'all games have a gameplay journey')
  function waitForGameFile(filePath) {
    return page.waitForFunction(path => window.gameFilesRead.has(path), filePath, { polling: 20, timeout: 5000 })
  }

  function waitForNativeImage() {
    return page.waitForFunction(() => window.hasGameImageSettled(), undefined, { polling: 20, timeout: 5000 })
  }

  async function waitForGameImage(id) {
    if (id === 'fleet') {
      await page.waitForFunction((paths) => {
        window.advanceGame(1)
        return paths.every(path => window.imagesByPath.get(path)?.naturalWidth) && !window.pendingGameFrames()
      }, gameImages[id], { polling: 20, timeout: 5000 })
    }
    else if (id in gameImages) {
      await waitForNativeImage()
    }
  }

  function waitForMarket() {
    return waitForGameFile('assets/market.json')
  }

  async function checkRoofDelivery(play, winningFrame) {
    let releaseSubpackage
    subpackageGate = new Promise((resolve) => {
      releaseSubpackage = resolve
    })
    try {
      await verifyDeferredRoof({
        page,
        release: releaseSubpackage,
        waitForImage: waitForNativeImage,
        drive,
        play,
        frame: captureFrame,
        winningFrame,
        screenshot: captures && path.join(captures, `${roofPlatform ? `${roofPlatform}-` : ''}architecture-textured.png`),
      })
    }
    finally {
      releaseSubpackage()
      subpackageGate = undefined
    }
  }

  async function checkArchitectureHaptics(play, winningFrame) {
    for (const hapticsMode of ['failure', 'unavailable']) {
      await page.goto(`http://games.test/architecture?haptics=${hapticsMode}`)
      await waitForGameImage('architecture')
      await captureFrame()
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, `${hapticsMode}: assembly victory is independent of the vibration driver`)
      const requested = await page.evaluate(() => window.readHapticRequests())
      assert.deepEqual(requested, hapticsMode === 'unavailable' ? [] : architecturePulses)
      assert.deepEqual(failures, [], `${hapticsMode}: no unhandled haptic error`)
    }
    console.log('architecture: two light requests then a medium; failed or unavailable haptics do not change victory')
  }

  for (const [id, title] of entries) {
    const folder = path.join(dist, id)
    source = await readFile(path.join(folder, 'game.js'), 'utf8')
    assert.ok(Buffer.byteLength(source) < 128 * 1024, `${id}: bundle exceeds 128 KB`)
    const gameConfig = JSON.parse(await readFile(path.join(folder, 'game.json'), 'utf8'))
    if (nativePlatform === 'my') {
      await assert.rejects(readFile(path.join(folder, 'project.config.json'), 'utf8'), { code: 'ENOENT' })
      assert.equal(gameConfig.screenOrientation, 'portrait')
      assert.equal(gameConfig.deviceOrientation, undefined)
    }
    else if (nativePlatform === 'jd' || nativePlatform === 'xhs') {
      assert.deepEqual((await readdir(folder)).filter(name => name.endsWith('.json')), ['game.json'])
      assert.equal(gameConfig.deviceOrientation, nativePlatform === 'jd' ? 'portrait' : undefined)
      assert.equal(gameConfig.screenOrientation, undefined)
      assert.equal(gameConfig.canvasType, undefined, `${id} selects WebGL at runtime`)
    }
    else if (nativePlatform === 'swan') {
      const config = JSON.parse(await readFile(path.join(folder, 'project.swan.json'), 'utf8'))
      assert.equal(config.compileType, 'game', `${id}: expected a Baidu mini-game project`)
      assert.equal(config.bundle?.entry, 'game.js')
      assert.equal(gameConfig.deviceOrientation, 'portrait')
      assert.ok(!(await readdir(folder)).includes('app.json'), `${id}: Baidu mini-games do not use app.json`)
    }
    else {
      const config = JSON.parse(await readFile(path.join(folder, 'project.config.json'), 'utf8'))
      if (nativePlatform === 'tt') {
        assert.equal(config.compileType, undefined, 'the Douyin project must not inherit WeChat tool settings')
      }
      else {
        assert.equal(config.compileType, 'minigame', `${id}: expected a WeChat game project, not a mini-program page`)
      }
      assert.equal(config.projectname, title)
      assert.equal(gameConfig.deviceOrientation, 'portrait')
    }
    const roof = id === 'architecture' ? [{ name: 'roof', root: 'roof/' }] : undefined
    assert.deepEqual(gameConfig.subpackages, nativePlatform === 'tt' ? undefined : roof)
    assert.deepEqual(gameConfig.subPackages, nativePlatform === 'tt' ? roof : undefined)
    failures.length = 0
    await page.goto(`http://games.test/${id}`)
    if (id === 'fleet') {
      failImage = true
      try {
        const intro = await captureFrame()
        assert.equal(await page.evaluate(() => window.gameImage), undefined, 'fleet: paint before synchronous image decoding')
        await page.evaluate(() => window.advanceGame(1))
        await waitForNativeImage()
        const error = await captureFrame()
        assert.notEqual(error, intro, 'fleet: failed artwork offers recovery')
        await assertDormantGame(page, 'fleet after image failure')
      }
      finally {
        failImage = false
      }
      await drive([[180, 605]])
    }
    await waitForGameImage(id)
    if (monumentPlatform) {
      const { play, restart, alternate } = journeys.monument
      const secondBridge = play.slice(-3)
      const firstFrame = await captureFrame()
      assert.equal(monumentProgressPixels(firstFrame), 0, 'no completed bridges are shown at the initial spawn')
      await drive([alternate.play[0], 2])
      assert.equal(hasMonumentFallWarning(await captureFrame()), false, 'the warning must not appear before the walker begins to fall')
      await drive([1])
      assert.ok(hasMonumentFallWarning(await captureFrame(), alternate.play[0]), 'the fall warning appears near the picked beacon before the fall completes')
      await drive([alternate.play[1] - 3])
      await drive([restart])
      assert.equal(await captureFrame(), firstFrame, 'replay restores the first bridge after a fall')
      await page.goto('http://games.test/monument?bridge=2&webgl-events=none')
      const checkpoint = await captureFrame()
      const checkpointProgress = monumentProgressPixels(checkpoint)
      assert.ok(checkpointProgress > 0, 'one completed bridge is painted onto the 3D signboard')
      assert.notEqual(checkpoint, firstFrame, `${monumentPlatform}: cold entry selects the second bridge`)
      assert.deepEqual(await page.locator('canvas').evaluate(canvas => ({
        width: canvas.width,
        height: canvas.height,
        depth: canvas.getContext('webgl')?.getContextAttributes()?.depth,
        eventAPI: [typeof canvas.addEventListener, typeof canvas.removeEventListener],
      })), { width: viewport.width, height: viewport.height, depth: true, eventAPI: ['undefined', 'undefined'] })
      const idleDraws = await page.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl')
        const clear = gl.clear
        let draws = 0
        gl.clear = function (mask) {
          draws++
          return clear.call(this, mask)
        }
        try {
          window.advanceGame(1)
          return draws
        }
        finally {
          gl.clear = clear
        }
      })
      assert.equal(idleDraws, 0, 'an ordinary idle frame does not redraw while the context is healthy')
      assert.ok(await cycleWebGLContext(null), 'the browser is allowed to restore the eventless canvas')
      const restored = await page.evaluate(() => {
        window.advanceGame(1)
        return document.querySelector('canvas').toDataURL()
      })
      assert.equal(restored, checkpoint, 'the first ordinary frame restores the existing bridge without input')
      assert.equal(hasRaisedMonumentBeacon(checkpoint, secondBridge[1]), false)
      await drive(secondBridge)
      const victory = await captureFrame()
      assert.ok(hasRaisedMonumentBeacon(victory, secondBridge[1]), 'the gold victory beacon rises after the second bridge')
      assert.ok(monumentProgressPixels(victory) > checkpointProgress * 1.5, 'the existing signboard updates to two completed bridges')
      await drive([restart])
      assert.equal(await captureFrame(), checkpoint, 'replay keeps the chosen bridge')
      if (monumentPlatform === 'wx') {
        let fallbackInitial
        for (const mode of ['unavailable', 'refresh-rejected', 'frame-rejected']) {
          await page.goto(`http://games.test/monument?offscreen=${mode}`)
          const initial = await captureFrame()
          if (mode === 'unavailable') {
            fallbackInitial = initial
          }
          else {
            assert.notEqual(initial, fallbackInitial, 'the loaded atlas is visible before a platform failure')
          }
          if (mode === 'frame-rejected') {
            await page.evaluate(() => {
              const gl = document.querySelector('canvas').getContext('webgl')
              const upload = gl.bufferSubData.bind(gl)
              window.rejectedAtlasFrames = 0
              gl.bufferSubData = (...args) => {
                if (window.rejectedAtlasFrames++ === 0) {
                  throw new Error('Host rejected the plaque frame geometry')
                }
                upload(...args)
              }
            })
          }
          await drive(play)
          const victory = await captureFrame()
          assert.ok(hasRaisedMonumentBeacon(victory, secondBridge[1]), `${mode}: the host can still complete the game`)
          const progress = monumentProgressPixels(victory)
          if (mode === 'refresh-rejected') {
            assert.ok(progress > checkpointProgress * 1.5, 'both progress lights work without refreshing their texture')
            assert.deepEqual(await page.evaluate(() => [window.canvasTextureUploads, window.rejectedTextureRefreshes]), [1, 0], 'the initial atlas is the only Canvas upload through victory')
          }
          else {
            assert.equal(progress, 0, `${mode}: the optional signboard never shows stale bridge progress`)
          }
          await drive([restart, ...play])
          assert.equal(await captureFrame(), victory, `${mode}: replay preserves the same available signboard behavior`)
          if (mode === 'refresh-rejected') {
            assert.equal(await page.evaluate(() => window.canvasTextureUploads), 1, 'replay reuses the uploaded atlas')
          }
          if (mode === 'frame-rejected') {
            assert.equal(await page.evaluate(() => window.rejectedAtlasFrames), 1, 'the retired plaque never uploads another frame')
          }
        }
      }
      assert.deepEqual(failures, [])
      console.log(`monument (Chromium ${monumentPlatform} simulation): fall, linked checkpoint, WebGL recovery, victory and replay passed`)
      continue
    }
    if (roofPlatform) {
      assert.equal(await page.evaluate(() => window.gameSubpackageReady), 'roof')
      assert.ok(await page.evaluate(() => window.gameImage.naturalWidth > 0), 'the real roof image was decoded')
      const initial = await captureFrame()
      if (roofPlatform === 'jd' || roofPlatform === 'xhs') {
        const canvas = await page.evaluate(() => {
          const screen = document.querySelector('canvas')
          return {
            width: screen.width,
            height: screen.height,
            depth: screen.getContext('webgl')?.getContextAttributes().depth,
          }
        })
        assert.deepEqual(canvas, {
          width: viewport.width * viewport.pixelRatio,
          height: viewport.height * viewport.pixelRatio,
          depth: true,
        }, `${roofPlatform} Architecture renders WebGL with depth at the SDK viewport size and pixel ratio`)
      }
      const { play, restart } = journeys.architecture
      if (roofPlatform === 'xhs') {
        assert.deepEqual(await page.evaluate(() => window.readHapticRequests()), [], 'Xiaohongshu does not vibrate before the player acts')
      }
      await drive(play)
      const won = await captureFrame()
      assert.notEqual(won, initial, 'gameplay changes the delivered architecture scene')
      if (roofPlatform === 'xhs') {
        assert.deepEqual(await page.evaluate(() => window.readHapticRequests()), architecturePulses, 'Xiaohongshu requests one vibration per successful part')
      }
      await checkRoofDelivery(play, won)
      let afterMemoryWarning
      if (roofPlatform === 'my') {
        const released = await page.evaluate(() => {
          const gl = document.querySelector('canvas').getContext('webgl')
          const texture = gl.getParameter(gl.TEXTURE_BINDING_2D)
          window.hideGame()
          window.warnGameMemory(15)
          return texture !== null && !gl.isTexture(texture)
        })
        assert.equal(released, true, 'Alipay memory warning releases the roof texture while hidden')
        await assertDormantGame(page, 'Alipay architecture after background memory warning')
        await page.evaluate(() => window.showGame())
        afterMemoryWarning = await captureFrame()
        assert.notEqual(afterMemoryWarning, won, 'Alipay resumes without the roof texture')
      }
      failSubpackage = true
      await page.reload()
      await page.waitForFunction(() => window.gameSubpackageFailed === 'roof')
      assert.equal(await page.evaluate(() => window.gameImage), undefined, 'a failed package never requests its image')
      const fallback = await captureFrame()
      await drive(play)
      const untextured = await captureFrame()
      assert.notEqual(untextured, fallback, 'the game completes without the package')
      assert.notEqual(untextured, won, 'a completed untextured building differs from the textured one')
      if (roofPlatform === 'my') {
        assert.equal(afterMemoryWarning, untextured, 'Alipay keeps the completed building after releasing its roof texture')
        console.log('architecture (Chromium my simulation): background memory warning released the roof texture and preserved the completed building')
      }
      await drive([restart])
      assert.equal(await captureFrame(), fallback, 'the untextured game still restarts')
      await drive(play)
      assert.equal(await captureFrame(), untextured, 'the untextured game can be completed again after restarting')
      assert.deepEqual(failures, [])
      failSubpackage = false
      if (roofPlatform === 'tt') {
        const packageRequests = []
        function trackPackage(request) {
          if (new URL(request.url()).pathname === roofEntry) {
            packageRequests.push(request.url())
          }
        }
        page.on('request', trackPackage)
        try {
          await page.goto('http://games.test/architecture?whole-package')
          await waitForGameImage(id)
          assert.equal(await captureFrame(), initial, 'old Douyin client draws the bundled roof directly')
          await drive(play)
          assert.equal(await captureFrame(), won, 'old Douyin client completes the game with the same textured roof')
          assert.deepEqual(packageRequests, [], 'old Douyin client never executes a subpackage entry')
          assert.deepEqual(failures, [])
        }
        finally {
          page.off('request', trackPackage)
        }
        console.log('architecture (Chromium legacy tt simulation): bundled texture renders and the game completes without a subpackage request')
      }
      if (roofPlatform === 'xhs') {
        await checkArchitectureHaptics(play, won)
      }
      console.log(`architecture (Chromium ${roofPlatform} simulation): construction starts before roof download, finishes with the texture, and still works when the package fails`)
      continue
    }
    if (id === 'anime') {
      await waitForMarket()
    }
    await page.evaluate(() => window.advanceGame(1))
    if (!kartPlatform) {
      assert.deepEqual(await page.evaluate(() => window.readAcceleration()), { starts: id === 'kart' ? 1 : 0, stops: 0, listeners: id === 'kart' ? 1 : 0 }, `${id}: only games that opt in enable acceleration`)
    }
    assert.deepEqual(await page.evaluate(() => window.readHapticRequests()), [], `${id}: no automatic haptics on startup`)
    assert.equal(await page.evaluate(() => window.readMouseMoveListeners()), id === 'architecture' ? 1 : 0, `${id}: only mouse consumers register native movement`)
    if (id === 'tanks') {
      await assertDormantGame(page, 'tanks: the ready screen stays painted without a frame loop')
      const visibility = await page.evaluate(async () => {
        const { createWebTanks } = await import('/qa.mjs')
        const screen = document.createElement('canvas')
        const surface = document.createElement('canvas')
        const game = createWebTanks(screen, { createOffscreenCanvas: () => surface, invalidate() {} })
        const gl = surface.getContext('webgl')
        const extension = gl.getExtension('WEBGL_lose_context')
        const event = name => new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error(`Canvas did not emit ${name}`)), 2500)
          surface.addEventListener(name, () => {
            clearTimeout(deadline)
            resolve()
          }, { once: true })
        })
        function playerVisible() {
          const { data } = screen.getContext('2d').getImageData(150, 370, 60, 55)
          let pixels = 0
          for (let i = 0; i < data.length; i += 4) {
            if (data[i] < 65 && data[i + 1] > 150 && data[i + 2] > 135) {
              pixels++
            }
          }
          return pixels > 200
        }
        try {
          game.resize({ width: 360, height: 640, pixelRatio: 1, topInset: 0, bottomInset: 0 })
          game.input('start', 288, 565, 1)
          game.frame(0)
          const before = playerVisible()
          const lost = event('webglcontextlost')
          extension.loseContext()
          await lost
          game.frame(0.05)
          const during = playerVisible()
          const restored = event('webglcontextrestored')
          setTimeout(() => extension.restoreContext(), 0)
          await restored
          game.frame(0.05)
          return { before, during, after: playerVisible() }
        }
        finally {
          game.dispose()
        }
      })
      assert.deepEqual(visibility, { before: true, during: true, after: true }, 'tanks: the player remains visible across WebGL context loss')
    }
    const initialMonument = id === 'monument' ? await captureFrame() : undefined
    const recordKey = id === 'training' ? await page.evaluate(async () => (await import('/qa.mjs')).trainingBestScoreKey) : undefined
    const readyTorch = id === 'dungeon' ? await page.screenshot({ clip: torchClip }) : undefined
    const screen = page.locator('canvas')
    assert.equal(await screen.count(), 1, `${id}: exactly one native screen canvas`)
    const { play, expected, firstActionCount = 1, restart, restartPhase = 'playing', alternate } = journeys[id]
    if (id === 'architecture') {
      const unmarked = await captureFrame()
      const [x, y] = play[0]
      await page.mouse.move(x, y)
      assert.notEqual(await captureFrame(), unmarked, 'architecture: PC mouse hover highlights the first part without a click')
      await page.mouse.move(x + 1, y)
      await assertDormantGame(page, 'architecture: moving within the highlighted part')
      await page.mouse.move(5, 5)
      assert.equal(await captureFrame(), unmarked, 'architecture: moving away clears the hover without installing anything')
    }
    const before = await page.screenshot()
    await drive(play.slice(0, firstActionCount))
    const after = await page.screenshot(captures ? { path: path.join(captures, `${id}.png`) } : undefined)
    assert.notDeepEqual(after, before, `${id}: gameplay input or time changes the emitted screen`)
    if (id === 'tavern') {
      await assertDormantGame(page, title)
      console.log('tavern: action changed the screen with zero additional idle frame callbacks')
    }
    if (id === 'training') {
      const recharge = play.findIndex(action => typeof action === 'number')
      await drive(play.slice(firstActionCount, recharge))
      const observed = await page.evaluate(() => {
        const context = document.querySelector('canvas').getContext('2d')
        const fillText = context.fillText
        const lines = new Set()
        const percentage = () => [...lines].findLast(text => text.startsWith('充能中… '))
        context.fillText = function (text, ...args) {
          lines.add(text)
          fillText.call(this, text, ...args)
        }
        try {
          window.advanceGame(5)
          const early = lines.has('能量核心已启动')
          const earlyLabel = percentage()
          lines.clear()
          window.hideGame()
          window.advanceGame(20)
          window.showGame()
          window.advanceGame(1, 0)
          const onReturn = lines.has('能量核心已启动')
          const onReturnLabel = percentage()
          lines.clear()
          window.advanceGame(2)
          return { early, earlyLabel, onReturn, onReturnLabel, halfway: lines.has('能量核心已启动'), halfwayLabel: percentage() }
        }
        finally {
          context.fillText = fillText
        }
      })
      assert.deepEqual([observed.early, observed.onReturn, observed.halfway], [false, false, true], 'training: the halfway cue waits for active frames and is painted before recharging finishes')
      assert.equal(observed.earlyLabel, '充能中… 41%', 'training: five active 50 ms frames paint 41%')
      assert.equal(observed.onReturnLabel, observed.earlyLabel, 'training: no elapsed charging steps are added in the background')
      assert.equal(observed.halfwayLabel, '充能中… 58%', 'training: two further active frames paint 58%')
      console.log('training: the Canvas 2D halfway cue is painted after foreground frames resume')
      await drive([play[recharge] - 7, ...play.slice(recharge + 1)])
    }
    else {
      await drive(play.slice(firstActionCount))
    }
    const winningFrame = await captureFrame()
    if (id === 'architecture') {
      // 第二指在组装时不会接管；先按下的手指离开后，可用新触点正常放置零件。
      const handoff = await page.evaluate(async ({ viewport, point }) => {
        const { games } = await import('/qa.mjs')
        const game = games.architecture(document.createElement('canvas'), {
          loadBundle: () => Promise.reject(new Error('Offline test')),
          invalidate() {},
          vibrate: async () => false,
        })
        try {
          game.resize(viewport)
          const a = { pointerId: 1, x: 15, y: 30 }
          const b = { pointerId: 2, x: 25, y: 30 }
          const c = { pointerId: 3, x: point[0], y: point[1] }
          game.touchInput({ kind: 'start', touches: [a], changedTouches: [a] })
          game.touchInput({ kind: 'start', touches: [a, b], changedTouches: [b] })
          game.touchInput({ kind: 'end', touches: [b], changedTouches: [a] })
          game.touchInput({ kind: 'start', touches: [b, c], changedTouches: [c] })
          return game.snapshot()
        }
        finally {
          game.dispose()
        }
      }, { viewport, point: play[0] })
      assert.deepEqual(handoff, { phase: 'playing', score: 1 }, 'architecture: a previously ignored finger does not block a fresh assembly tap')
      assert.deepEqual(await page.evaluate(() => window.readHapticRequests()), architecturePulses, 'architecture: exactly one haptic per successful part')
      async function scroll(deltaX, deltaY) {
        const before = await page.evaluate(() => window.readWheelEvents())
        await page.mouse.wheel(deltaX, deltaY)
        await page.waitForFunction(previous => window.readWheelEvents() > previous, before, { polling: 20, timeout: 3000 })
        return captureFrame()
      }
      assert.equal(await scroll(120, 0), winningFrame, 'architecture: horizontal scroll leaves the view alone')
      const closer = await scroll(0, -120)
      assert.notEqual(closer, winningFrame, 'architecture: a PC wheel gesture zooms in on the finished pavilion')
      await page.evaluate(() => window.hideGame())
      assert.equal(await scroll(0, 120), closer, 'architecture: background wheel input cannot change the camera')
      await page.evaluate(() => window.showGame())
      assert.equal(await captureFrame(), closer, 'architecture: returning does not replay background wheel input')
      const farther = await scroll(0, 800)
      assert.notEqual(farther, closer, 'architecture: foreground wheel can zoom back out')
      assert.notEqual(farther, winningFrame, 'architecture: the view is still zoomed before restarting')
      assert.equal(await scroll(0, 800), farther, 'architecture: repeated input stops at the zoom limit')
      console.log('architecture: PC wheel inspects the completed pavilion; background wheel does not change the camera')
      await page.mouse.move(100, 520)
      await page.mouse.down()
      await page.mouse.move(104, 521)
      assert.equal(await captureFrame(), farther, 'architecture: pressing or small movement does not restart or orbit')
      await page.mouse.move(176, 521)
      const orbited = await captureFrame()
      assert.notEqual(orbited, farther, 'architecture: dragging turns the completed model')
      await page.mouse.up()
      assert.equal(await captureFrame(), orbited, 'architecture: ending a drag does not restart the round')

      await page.mouse.down()
      await page.evaluate(() => window.hideGame())
      await page.evaluate(() => window.showGame())
      await page.mouse.up()
      assert.equal(await captureFrame(), orbited, 'architecture: a tap cancelled on hide cannot restart after resume')

      const touch = await page.context().newCDPSession(page)
      try {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 176, y: 521 }] })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 232, y: 521 }] })
        const touchOrbit = await captureFrame()
        assert.notEqual(touchOrbit, orbited, 'architecture: touchscreen input also turns the model')
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        assert.equal(await captureFrame(), touchOrbit, 'architecture: touchscreen release leaves the completed model visible')

        const fingers = (left, right, top = 525, bottom = 525) => [{ x: left, y: top, id: 1 }, { x: right, y: bottom, id: 2 }]
        async function moveFingers(left, right, top, bottom) {
          const touchPoints = fingers(left, right, top, bottom)
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints })
          await page.waitForFunction(expected => window.lastTouchMove?.length === expected.length
            && expected.every(({ x, y }, i) => window.lastTouchMove[i][0] === x && window.lastTouchMove[i][1] === y), touchPoints, { polling: 20, timeout: 3000 })
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(105, 205) })
        await moveFingers(130, 230)
        assert.equal(await captureFrame(), touchOrbit, 'architecture: translating both fingers does not turn or zoom')
        await moveFingers(80, 280)
        const pinched = await captureFrame()
        assert.notEqual(pinched, touchOrbit, 'architecture: spreading two fingers zooms the completed model')

        // 等长、等中心的斜向扭转；即使只看横向距离，缩放仍在上限。
        await moveFingers(100, 260, 465, 585)
        const twisted = await captureFrame()
        assert.notEqual(twisted, pinched, 'architecture: a constant-span twist rotates the completed model')
        await moveFingers(80, 280)
        assert.equal(await captureFrame(), pinched, 'architecture: reversing the twist restores the previous camera view')

        // 用标准触摸事件模拟仅在抬手时才提供最后一组坐标的宿主。
        await page.evaluate((points) => {
          const target = document.querySelector('canvas')
          const changedTouches = points.map(({ x, y }, i) => new Touch({
            target,
            identifier: window.lastTouchMove[i][2],
            clientX: x,
            clientY: y,
          }))
          target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches }))
        }, fingers(100, 260, 465, 585))
        assert.equal(await captureFrame(), twisted, 'architecture: a twist delivered only on release produces the same view as a move')
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        assert.equal(await captureFrame(), twisted, 'architecture: releasing both fingers does not replay')
      }
      finally {
        await touch.detach()
      }
      console.log('architecture: mouse and touchscreen drag, pinch zoom, two-finger twist, and tap-to-restart remain distinct')
    }
    await drive([restart])
    const restartFrame = await captureFrame()
    await drive(play)
    const winReplayFrame = await captureFrame()

    await page.reload()
    await waitForGameImage(id)
    if (id === 'anime') {
      await waitForMarket()
    }
    await page.evaluate(() => window.advanceGame(1))
    if (recordKey) {
      assert.equal(await captureFrame(), restartFrame, 'training: a fresh launch renders the saved record before playing')
    }
    await drive(alternate.play)
    const losingFrame = await captureFrame()
    if (recordKey) {
      await drive([15])
      assert.equal(await captureFrame(), losingFrame, 'training: timed-out recharge cannot refill energy or overwrite the loss prompt')
      assert.equal(await readTrainingRecord(page, recordKey), expected.score, 'training: a lower score does not overwrite the stored record')
    }
    await drive([restart])
    const lossRestartFrame = await captureFrame()
    await drive(play)
    const lossReplayFrame = await captureFrame()
    assert.deepEqual(failures, [], `${id}: runtime errors`)

    const result = await page.evaluate(async ({ id, hasImage, viewport, play, restart, alternate, expected, checkWideKart, isolatedHost }) => {
      const { games, createRenderProbe } = await import('/qa.mjs')
      // 参考场景独立使用测试宿主，不给非微信产物添加 wx 全局变量。
      let referenceHost
      if (isolatedHost) {
        referenceHost = {
          getWindowInfo: () => ({ windowWidth: viewport.width, windowHeight: viewport.height, pixelRatio: viewport.pixelRatio }),
          onShow() {},
          offShow() {},
          onHide() {},
          offHide() {},
        }
      }
      async function exercise(actions, restartAt, size = viewport, savedRecord) {
        const canvas = document.createElement('canvas')
        // 离屏参考画布不继承页面的 lang；屏幕与参考应使用同一套文字字形。
        canvas.lang = document.documentElement.lang
        let value = savedRecord
        let imageReady
        let jsonRead
        const ready = hasImage && id !== 'fleet'
          ? new Promise((resolve) => {
              imageReady = resolve
            })
          : undefined
        const { game, draw, stop } = createRenderProbe(canvas, (canvas, context) => games[id](canvas, {
          ...(id === 'dungeon' && { createOffscreenCanvas: () => undefined }),
          ...(id === 'monument' && {
            createOffscreenCanvas: ({ width, height }) => new OffscreenCanvas(width, height),
          }),
          createPath2D: () => undefined,
          loadFont: path => Promise.resolve(window.wx.loadFont(path)),
          loadJson(filePath, decode) {
            jsonRead = fetch(`/${filePath}`).then(response => response.json()).then(decode)
            return jsonRead
          },
          loadBundle: context.loadBundle,
          loadImage: path => Promise.resolve(id === 'fleet' ? window.imagesByPath.get(`/${path}`) : window.gameImage),
          clearImageCache: () => 0,
          playSound: () => undefined,
          stopSounds: () => {},
          vibrate: async () => false,
          getGamepads: () => [],
          onFrame: context.onFrame,
          invalidate: () => imageReady?.(),
          createSave: (_key, { decode }) => ({
            read: () => decode(value),
            write: (next) => {
              value = next
              return true
            },
          }),
        }), referenceHost)
        function tap([x, y]) {
          if (game.touchInput) {
            const changedTouches = [{ pointerId: 1, x, y }]
            game.touchInput({ kind: 'start', touches: changedTouches, changedTouches })
            game.touchInput({ kind: 'end', touches: [], changedTouches })
          }
          else {
            game.input('start', x, y, 1)
            game.input('end', x, y, 1)
          }
        }
        try {
          if (id === 'fleet') {
            game.resize(size)
            // 参考画布也要经历首帧、两张图集的解码回调和启航动画。
            for (let i = 0; i < 24; i++) {
              draw(50)
              await Promise.resolve()
            }
          }
          await ready
          if (jsonRead) {
            await jsonRead.catch(() => {})
          }
          if (actions === play) {
            if (id === 'dungeon') {
              game.resize(size)
              draw()
              const initialFrame = canvas.toDataURL()
              game.input('start', 92, 246, 1)
              // 46px 内容区扣掉左右 32px 留白后，仅能给七列各分到 2px。
              game.resize({ ...size, leftInset: 157, rightInset: 157 })
              game.input('end', 136, 246, 1)
              tap([178, 183])
              draw()
              game.resize(size)
              draw()
              if (canvas.toDataURL() !== initialFrame) {
                throw new Error('Dungeon moved while its safe area could not fit visible tiles')
              }
            }
            else if (id === 'kart') {
              game.resize({ ...size, leftInset: 90, rightInset: 90, bottomInset: 100 })
              for (const point of [play[0], [305, 595], [180, 620]]) {
                tap(point)
                if (game.snapshot().phase !== 'ready') {
                  throw new Error(`Kart started from a touch under the screen cutout at ${point}`)
                }
              }
            }
          }
          game.resize(size)
          const initial = game.snapshot()
          draw()
          for (const action of actions) {
            if (typeof action === 'number') {
              for (let i = 0; i < action; i++) {
                draw(50)
              }
            }
            else {
              if (id === 'dungeon' && action === play[0]) {
                game.input('start', 92, 246, 2)
              }
              tap(action)
              draw()
              if (id === 'dungeon' && action === play[0]) {
                const firstStep = canvas.toDataURL()
                game.input('end', action[0], action[1], 2)
                draw()
                if (canvas.toDataURL() !== firstStep) {
                  throw new Error('A held swipe moved the torch twice after a different finger tapped')
                }
              }
            }
          }
          const outcome = game.snapshot()
          draw()
          const outcomeFrame = canvas.toDataURL()
          if (restartAt) {
            tap(restartAt)
            draw()
          }
          return { initial, outcome, outcomeFrame, restarted: game.snapshot(), restartedFrame: canvas.toDataURL() }
        }
        finally {
          stop()
        }
      }
      const wideKart = checkWideKart
        ? (await exercise([[260, 850], 32], undefined, { ...viewport, width: 768, height: 1024 })).outcome
        : null
      return {
        main: await exercise(play, restart),
        alternate: await exercise(alternate.play, restart, viewport, id === 'training' || id === 'dungeon' ? expected.score : alternate.savedRecord),
        wideKart,
      }
    }, { id, hasImage: id in gameImages, viewport, play, restart, alternate, expected, checkWideKart: id === 'kart' && !kartPlatform, isolatedHost: !!nativePlatform })
    assert.notDeepEqual(result.main.outcome, result.main.initial, `${id}: winning journey makes progress`)
    assert.deepEqual(result.main.outcome, expected, `${id}: gameplay outcome`)
    assert.deepEqual(result.alternate.outcome, alternate.expected, `${id}: alternate gameplay path`)
    assert.equal(result.main.restarted.score, result.main.initial.score, `${id}: restart restores the initial score after a win`)
    assert.equal(result.alternate.restarted.score, result.main.initial.score, `${id}: restart restores the initial score after a loss`)
    assert.equal(result.main.restarted.phase, restartPhase, `${id}: expected restart phase after a win`)
    assert.equal(result.alternate.restarted.phase, restartPhase, `${id}: expected restart phase after a loss`)
    assert.ok(winningFrame === result.main.outcomeFrame, `${id}: emitted game displays its winning state`)
    assert.ok(restartFrame === result.main.restartedFrame, `${id}: emitted game restarts after a win`)
    assert.ok(losingFrame === result.alternate.outcomeFrame, `${id}: emitted game displays its losing state`)
    assert.ok(lossRestartFrame === result.alternate.restartedFrame, `${id}: emitted game restarts after a loss`)
    assert.ok(winReplayFrame === winningFrame, `${id}: replay after a win reaches the same winning state`)
    assert.ok(lossReplayFrame === winningFrame, `${id}: replay after a loss reaches the same winning state`)
    if (id === 'anime') {
      async function startBeforeMarket(actions) {
        let releaseMarket
        marketGate = new Promise((resolve) => {
          releaseMarket = resolve
        })
        try {
          await page.reload()
          await drive(actions)
          const initial = await captureFrame()
          await assertDormantGame(page, title)
          releaseMarket()
          await waitForMarket()
          return initial
        }
        finally {
          releaseMarket()
          marketGate = undefined
        }
      }
      const firstTrade = await startBeforeMarket(play.slice(0, 1))
      assert.equal(await captureFrame(), firstTrade, 'anime: a late catalog does not change the active round')
      await drive(play.slice(1))
      const fallbackVictory = await captureFrame()
      assert.notEqual(fallbackVictory, winningFrame, 'anime: the active round settles at the original rates')
      await drive([restart])
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, 'anime: the next round settles at the loaded rates')

      await startBeforeMarket([journeys.anime.emptyBasket])
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, 'anime: a rejected sale does not lock the initial catalog')
      try {
        for (const response of [{ status: 404 }, { json: [6, 9, 4, 8, 5, '12'] }]) {
          marketResponse = response
          await page.reload()
          await waitForMarket()
          await drive(play)
          assert.equal(await captureFrame(), fallbackVictory, 'anime: a missing or invalid catalog still lets players finish')
        }
      }
      finally {
        marketResponse = undefined
      }
      assert.deepEqual(failures, [], 'anime: late or invalid prices do not escape the game')
      console.log('anime: packaged market prices affect settlement; late prices wait for the next round')
    }
    if (id === 'monument') {
      await verifyMonumentEntry({ page, play, restart, drive, frame: captureFrame, firstFrame: initialMonument, winningFrame })
      assert.deepEqual(failures, [], 'monument: native-style entries do not throw')
      console.log('monument: native menu produces the current bridge challenge; receiver can play it')
    }
    if (id === 'dungeon') {
      const winningBoard = await page.screenshot({ clip: dungeonBoardClip })
      assert.equal(await page.evaluate(() => window.readOffscreenPaints()), 1, 'dungeon: the wall layer is painted once across play and restart')
      await page.evaluate(() => window.resizeGame(300))
      const resized = await captureFrame()
      assert.equal(await page.evaluate(() => window.readOffscreenPaints()), 2, 'dungeon: tile size changes repaint the layer')
      await page.evaluate(() => window.resizeGame(301, 1.5))
      const fractional = await captureFrame()
      assert.equal(await page.evaluate(() => window.readOffscreenPaints()), 2, 'dungeon: fractional backing resolution uses direct drawing')
      await page.evaluate(() => {
        window.rejectOffscreenResize()
        window.resizeGame(360, 2)
      })
      assert.equal(await captureFrame(), winningFrame, 'dungeon: backing failure after successful caching keeps victory pixels')
      await page.evaluate(() => window.resizeGame(300))
      assert.equal(await captureFrame(), resized, 'dungeon: subsequent frames use direct drawing after backing failure')
      assert.equal(await page.evaluate(() => window.readOffscreenPaints()), 2, 'dungeon: no repaint after the cache is discarded')
      for (const mode of ['unavailable', 'no-context', 'no-backing']) {
        await page.goto(`http://games.test/?offscreen=${mode}`)
        await waitForGameImage(id)
        // 重载会读取本轮已保存的最高分；和带同一纪录的重开帧比较。
        assert.equal(await captureFrame(), restartFrame, `dungeon: ${mode} preserves the starting frame with the saved record`)
        await drive(play)
        assert.equal(await captureFrame(), winningFrame, `dungeon: ${mode} preserves winning pixels`)
        await page.evaluate(() => window.resizeGame(300))
        assert.equal(await captureFrame(), resized, `dungeon: ${mode} matches resized pixels`)
        await page.evaluate(() => window.resizeGame(301, 1.5))
        assert.equal(await captureFrame(), fractional, `dungeon: ${mode} matches fractional pixels`)
        assert.equal(await page.evaluate(() => window.readOffscreenPaints()), 0, `dungeon: ${mode} uses direct drawing`)
      }
      await page.goto('http://games.test/')
      await waitForGameImage(id)
      assert.deepEqual(failures, [], 'dungeon: offscreen failures do not escape gameplay')
      console.log('dungeon: cached and direct rendering match at start, victory, and resized viewports')
      await page.evaluate(() => window.resizeGame(301, 1.5))
      const resizedStart = await captureFrame()
      await drive([[55, 237]])
      assert.equal(await captureFrame(), resizedStart, 'dungeon: tapping a neighboring wall after resize does not move the player')
      await drive(journeys.dungeon.resizedPlay)
      await page.evaluate(() => window.resizeGame(360, 2))
      assert.equal(await captureFrame(), winningFrame, 'dungeon: touches at the resized tile centers reach the same victory')
      console.log('dungeon: resized touch coordinates reject a wall and complete the full route')
      await page.evaluate(() => window.resizeGame(32))
      await drive([[16, 257]])
      await page.evaluate(() => window.resizeGame(360))
      assert.equal(await captureFrame(), winningFrame, 'dungeon: a collapsed replay control cannot restart the game')
      const replayPixels = await page.evaluate(() => {
        const context = document.querySelector('canvas').getContext('2d')
        return [535, 545].map(y => [...context.getImageData(360, y * 2, 1, 1).data])
      })
      assert.deepEqual(replayPixels, [[16, 24, 42, 255], [129, 80, 50, 255]], 'dungeon: the touch-only margin stays unpainted')
      await drive([[180, 531]])
      assert.equal(await captureFrame(), winningFrame, 'dungeon: touches outside the replay padding leave the victory screen intact')
      await page.mouse.move(180, 535)
      await page.mouse.down()
      await page.mouse.move(180, 531)
      await page.mouse.up()
      assert.equal(await captureFrame(), winningFrame, 'dungeon: releasing outside the padding does not confirm even below the drag threshold')
      await page.mouse.move(180, 550)
      await page.mouse.down()
      await captureFrame()
      const pressedPixel = await page.evaluate(() => [...document.querySelector('canvas').getContext('2d').getImageData(360, 545 * 2, 1, 1).data])
      assert.deepEqual(pressedPixel, [162, 103, 70, 255], 'dungeon: press feedback is painted without restarting')
      await page.mouse.move(205, 550)
      assert.equal(await captureFrame(), winningFrame, 'dungeon: moving past the drag threshold clears feedback before release')
      await page.mouse.move(180, 550)
      await page.mouse.up()
      assert.equal(await captureFrame(), winningFrame, 'dungeon: dragging beyond the threshold and back does not restart')
      await page.mouse.down()
      await page.evaluate(() => {
        window.hideGame()
        window.showGame()
      })
      await page.mouse.up()
      assert.equal(await captureFrame(), winningFrame, 'dungeon: a press canceled by the host cannot restart after resuming')
      await drive([[180, 535]])
      assert.equal(await captureFrame(), restartFrame, 'dungeon: touching just above the painted button restarts the game')
      console.log('dungeon: replay confirms on release; dragging, background cancellation and touches outside padding do not restart')
      await drive(journeys.dungeon.lowTorchPlay)
      await page.evaluate(() => window.resizeGame(200))
      // 下一帧前，旧火把的局部坐标恰好落在缩小后的重开按钮内。
      await drive([[126, 422]])
      await page.evaluate(() => window.resizeGame(360))
      assert.equal(await captureFrame(), restartFrame, 'dungeon: stale artwork cannot intercept replay between resize and draw')
      await page.goto('http://games.test/')
      await waitForGameImage(id)
      const rasterPixels = await page.evaluate(async () => {
        const { createRasterLayer2D, createRenderer2D, startMiniGame } = await import('/qa.mjs')
        const display = document.createElement('canvas')
        const renderer = createRenderer2D(display)
        renderer.resize(24, 12, 2)
        let allocate
        const stop = startMiniGame((_, assets) => {
          allocate = assets.createOffscreenCanvas
          return { resize() {}, frame() {} }
        }, {
          canvas: display,
          offscreenCanvasFactory: options => options?.type === '2d' ? new OffscreenCanvas(1, 1) : undefined,
        })
        let surface
        try {
          surface = allocate({ type: '2d', width: 20, height: 16 })
        }
        finally {
          stop()
        }
        const backingSize = [surface.width, surface.height]
        const layer = createRasterLayer2D(surface)
        layer.resize(10, 8, 2)
        const block = layer.stage.rect({ width: 10, height: 8, color: '#ff0000' })
        layer.sprite.x = 4
        renderer.stage.addChild(layer.sprite)
        const context = display.getContext('2d')
        const sample = (x, y) => [...context.getImageData(x * 2, y * 2, 1, 1).data]
        layer.render()
        renderer.render()
        const first = [sample(13, 7), sample(14, 7)]
        block.color = '#0000ff'
        renderer.render()
        const beforeRefresh = sample(13, 7)
        layer.render()
        renderer.render()
        return [backingSize, first, beforeRefresh, sample(13, 7)]
      })
      assert.deepEqual(rasterPixels, [[20, 16], [[255, 0, 0, 255], [0, 0, 0, 0]], [255, 0, 0, 255], [0, 0, 255, 255]], 'offscreen requests from a supplied screen set backing size and refresh only when rendered')
      assert.equal(await page.evaluate(() => window.gameImage.naturalWidth), 128, 'bundled four-frame torch sheet decoded')
      let fallbackWithoutImage
      try {
        failImage = true
        await page.reload()
        await waitForGameImage(id)
        assert.equal(await page.evaluate(() => window.gameImage.naturalWidth), 0, 'dungeon: the packaged PNG is unavailable')
        fallbackWithoutImage = await captureFrame()
        assert.notDeepEqual(await page.screenshot({ clip: torchClip }), readyTorch, 'dungeon: a missing image uses a distinct vector torch')
        await drive(play)
        const fallbackVictory = await captureFrame()
        await drive([restart])
        assert.notEqual(await captureFrame(), fallbackVictory, 'dungeon: missing PNG still allows victory and restart')
        assert.deepEqual(failures, [], 'asset failure is handled by the emitted game')
      }
      finally {
        failImage = false
      }
      try {
        failImage = true
        await page.goto('http://games.test/?simulator-path')
        await waitForGameImage(id)
        assert.equal(await captureFrame(), fallbackWithoutImage, 'WeChat simulator draws the curve with its own Path2D constructor')
        assert.deepEqual(failures, [], 'simulator never calls the broken SDK bridge')
        for (const mode of ['no-path', 'broken-path']) {
          await page.goto(`http://games.test/?${mode}`)
          await waitForGameImage(id)
          assert.notEqual(await captureFrame(), fallbackWithoutImage, `${mode}: the fallback torch uses rectangles`)
          await drive(play)
          const legacyVictory = await captureFrame()
          await drive([restart])
          assert.notEqual(await captureFrame(), legacyVictory, `${mode}: Dungeon still wins and restarts`)
          assert.deepEqual(failures, [], `${mode}: no unhandled startup error`)
        }
      }
      finally {
        failImage = false
        await page.goto('http://games.test/')
      }
      console.log('dungeon: native path and legacy rectangle both allow victory and restart before the atlas is available')
      let releaseImage
      imageGate = new Promise((resolve) => {
        releaseImage = resolve
      })
      try {
        await verifyDeferredTorch(page, torchClip, () => page.waitForFunction(() => window.gameImage instanceof Image), releaseImage, () => waitForGameImage(id))
        console.log('dungeon: late PNG wakes exactly one frame with the named sprite')
      }
      finally {
        releaseImage()
        imageGate = undefined
      }
      await verifyTorchFlicker(page, { play, restart, drive, spawnClip: torchClip })
      const namedPixels = await page.evaluate(async () => {
        const { createRenderer2D, createSpriteAnimation, createSpriteAtlas } = await import('/qa.mjs')
        const image = new OffscreenCanvas(10, 6)
        const source = image.getContext('2d')
        source.fillStyle = '#f00'
        source.fillRect(0, 0, 2, 3)
        source.fillStyle = '#00f'
        source.fillRect(5, 1, 4, 4)
        const atlas = createSpriteAtlas(image, {
          frames: [
            { filename: 'tiny', frame: { x: 0, y: 0, w: 2, h: 3 }, duration: 40 },
            { filename: 'large', frame: { x: 5, y: 1, w: 4, h: 4 }, duration: 150 },
          ],
          meta: { frameTags: [{ name: 'play', from: 0, to: 1, direction: 'reverse' }] },
        })
        const canvas = new OffscreenCanvas(8, 8)
        const render = createRenderer2D(canvas)
        const sprite = render.stage.sprite(atlas.image, { frame: atlas.frame('tiny'), x: 1, y: 1 })
        const ctx = canvas.getContext('2d')
        const pixel = x => [...ctx.getImageData(x, 1, 1, 1).data]
        const changes = []
        const animate = createSpriteAnimation(sprite, atlas.animation('play'), {
          loop: false,
          onFrameChange(index) {
            render.render()
            changes.push({ index, head: pixel(1), outside: pixel(3) })
          },
        })
        render.render()
        const large = pixel(4)
        animate.play()
        animate.update(0.149)
        render.render()
        const beforeBoundary = pixel(4)
        animate.update(0.001)
        return { large, beforeBoundary, changes }
      })
      assert.deepEqual(namedPixels, {
        large: [0, 0, 255, 255],
        beforeBoundary: [0, 0, 255, 255],
        changes: [{ index: 1, head: [255, 0, 0, 255], outside: [0, 0, 0, 0] }],
      }, 'the reversed array tag holds for 150 ms, then the visible frame is ready inside onFrameChange')
      await verifyTorchTrim(page)
      console.log('dungeon: rotated and trimmed frames match the upright reference at native and stretched sizes')
      console.log('dungeon: its sprite animation wakes frames, pauses in the background and fully idles after completion')
      await verifyDungeonCapture(page)
      console.log('dungeon: share preview exported real 500 × 400 board pixels; failed capture keeps the title card')

      let releaseFont
      fontGate = new Promise((resolve) => {
        releaseFont = resolve
      })
      try {
        await page.goto('http://games.test/dungeon?font=local', { waitUntil: 'domcontentloaded' })
        await waitForGameImage(id)
        await captureFrame()
        await assertDormantGame(page, title)
        const systemDigits = await page.screenshot({ clip: torchNumberClip })
        releaseFont()
        await waitForGameFile(dungeonFontPath)
        assert.equal(await page.evaluate(() => window.advanceGame(1, 0)), 1, 'dungeon: a late font requests one frame')
        assert.notDeepEqual(await page.screenshot({ clip: torchNumberClip }), systemDigits, 'dungeon: the bundled font changes digit pixels')
        await assertDormantGame(page, title)
        await drive(play)
        assert.deepEqual(await page.screenshot({ clip: dungeonBoardClip }), winningBoard, 'dungeon: the new font does not change the winning board')

        failFont = true
        await page.reload()
        await waitForGameImage(id)
        await waitForGameFile(dungeonFontPath)
        await captureFrame()
        assert.deepEqual(await page.screenshot({ clip: torchNumberClip }), systemDigits, 'dungeon: a missing font keeps the system digits')
        assert.deepEqual(failures, [], 'dungeon: a missing font does not escape the game')
      }
      finally {
        releaseFont()
        fontGate = undefined
        failFont = false
      }
      console.log('dungeon: packaged font changes the meter on one frame; missing font still shows system digits')
    }
    if (id === 'architecture') {
      await checkRoofDelivery(play, winningFrame)
      await drive([restart, play[0]])
      const textured = await captureFrame()
      const released = await page.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl')
        const texture = gl.getParameter(gl.TEXTURE_BINDING_2D)
        window.warnGameMemory(15)
        return texture !== null && !gl.isTexture(texture)
      })
      assert.equal(released, true, 'architecture: memory warning releases the shared roof GPU texture')
      assert.notEqual(await captureFrame(), textured, 'architecture: solid roof is drawn after the warning')
      await assertDormantGame(page, title)
      await page.evaluate(() => window.warnGameMemory(15))
      await assertDormantGame(page, title)
      await drive(play.slice(1))
      const lowMemoryVictory = await captureFrame()
      let releaseImage
      imageGate = new Promise((resolve) => {
        releaseImage = resolve
      })
      try {
        await page.reload({ waitUntil: 'domcontentloaded' })
        const pendingRoof = await captureFrame()
        await page.waitForFunction(() => window.gameImage?.getAttribute('src'), undefined, { polling: 20 })
        await page.evaluate(() => window.warnGameMemory(15))
        await assertDormantGame(page, title)
        releaseImage()
        await waitForGameImage(id)
        await page.waitForFunction(() => window.gameImage.onload === null, undefined, { polling: 20 })
        assert.equal(await captureFrame(), pendingRoof, 'architecture: a late image does not restore the dropped texture')
        await assertDormantGame(page, title)
        await drive(play)
        assert.equal(await captureFrame(), lowMemoryVictory, 'architecture: a warning during image loading still allows completion')
      }
      finally {
        releaseImage()
        imageGate = undefined
      }
      await page.goto('http://games.test/architecture?startup-memory-warning', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => window.gameSubpackageReady === 'roof', undefined, { polling: 20 })
      assert.equal(await page.evaluate(() => window.gameImage), undefined, 'architecture: an initial warning prevents the roof image from loading')
      await drive(play)
      assert.equal(await captureFrame(), lowMemoryVictory, 'architecture: an initial warning still allows completion')
      for (const missing of ['package', 'image']) {
        failSubpackage = missing === 'package'
        failImage = missing === 'image'
        try {
          await page.goto('http://games.test/architecture')
          if (failSubpackage) {
            await page.waitForFunction(() => window.gameSubpackageFailed === 'roof', undefined, { polling: 20 })
            assert.equal(await page.evaluate(() => window.gameImage), undefined, 'failed package never requests its image')
          }
          else {
            await waitForGameImage(id)
            assert.equal(await page.evaluate(() => window.gameImage.naturalWidth), 0, 'missing roof image fails to decode')
          }
          const fallbackStart = await captureFrame()
          await drive(play)
          const fallbackVictory = await captureFrame()
          assert.equal(lowMemoryVictory, fallbackVictory, 'memory warning preserves the same completed building as a pure-color run')
          assert.notEqual(fallbackVictory, fallbackStart, `${missing} failure: building still completes`)
          await drive([restart])
          assert.equal(await captureFrame(), fallbackStart, `${missing} failure: the untextured game still restarts`)
          assert.deepEqual(failures, [], 'roof failures never stall or crash the emitted game')
        }
        finally {
          failSubpackage = failImage = false
        }
      }
      console.log('architecture: memory warning releases the roof texture; warnings before and during decode preserve victory')
      console.log('architecture: built the first part before the subpackage arrived; package and image failures still allow completion')
      await checkArchitectureHaptics(play, winningFrame)
      await page.goto('http://games.test/architecture?no-mouse')
      await waitForGameImage(id)
      const noMouseStart = await captureFrame()
      await page.mouse.move(...play[0])
      assert.equal(await page.evaluate(() => window.readMouseMoveListeners()), 0, 'architecture: an incomplete native mouse pair is not registered')
      assert.equal(await captureFrame(), noMouseStart, 'architecture: no mouse API leaves the original unmarked view')
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, 'architecture: assembly works without native mouse input')
      assert.deepEqual(failures, [], 'architecture: an incomplete mouse API does not break touch')
      console.log('architecture: native-shaped mouse hover changes the part highlight, and touch still wins without a mouse API')
    }
    if (id === 'training') {
      const [first, second, ...remaining] = play
      await page.reload()
      await page.evaluate(() => window.advanceGame(1))
      const cdp = await page.context().newCDPSession(page)
      try {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
        const touchPoints = [first, second].map(([x, y], id) => ({ x, y, id }))
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
      }
      finally {
        await cdp.detach()
      }
      await waitForHitAudio(page, 2)
      await drive(remaining.slice(0, 1))
      await waitForHitAudio(page, 3)
      await drive(remaining.slice(1))
      assert.equal(await captureFrame(), winningFrame, 'training: two simultaneous touches clear both targets and reach the same victory')
      assert.deepEqual(failures, [], 'training: multi-touch does not throw')
      await page.reload()
      await drive(play.slice(0, -1))
      const nextAudio = await page.evaluate(({ lastHit, restart }) => {
        let pointerId = 0
        function tap([clientX, clientY]) {
          pointerId++
          window.dispatchEvent(new PointerEvent('pointerdown', { clientX, clientY, pointerId, buttons: 1 }))
          window.dispatchEvent(new PointerEvent('pointerup', { clientX, clientY, pointerId }))
        }
        // 同一任务内命中并重开，避免音效先自然结束。
        tap(lastHit)
        const active = window.gameAudioHistory.filter(clip => !clip.destroyed)
        tap(restart)
        return active.length > 0 && active.every(clip => clip.destroyed) ? window.gameAudioHistory.length : -1
      }, { lastHit: play.at(-1), restart })
      assert.ok(nextAudio > 0, 'training: immediate restart releases the previous round’s playing audio')
      assert.equal(await captureFrame(), restartFrame, 'training: stopping sounds does not change the restarted board')
      await drive([first])
      await page.waitForFunction(index => window.gameAudioHistory[index]?.ends === 1, nextAudio, { polling: 25, timeout: 3000 })
      console.log('training: immediate restart releases old audio; the next hit plays to completion')
      await page.reload()
      await page.evaluate(() => {
        window.onGameAudioPlaying = () => {
          window.onGameAudioPlaying = undefined
          window.beginGameAudioInterruption()
        }
      })
      await drive([first])
      await page.waitForFunction(() => window.gameAudioHistory[0]?.destroyed, undefined, { polling: 25, timeout: 3000 })
      assert.deepEqual(await page.evaluate(() => window.gameAudioHistory.map(({ plays, ends }) => [plays, ends])), [[1, 0]], 'training: system audio interruption cuts a playing clip short')
      await drive([second])
      await page.evaluate(() => window.endGameAudioInterruption())
      assert.equal(await page.evaluate(() => window.gameAudioHistory.length), 1, 'training: interrupt-time hits are not queued or replayed')
      await drive(remaining.slice(0, 1))
      await page.waitForFunction(() => window.gameAudioHistory[1]?.ends === 1, undefined, { polling: 25, timeout: 3000 })
      await drive(remaining.slice(1))
      assert.equal(await captureFrame(), winningFrame, 'training: audio interruption does not stop hit scoring, round progression, or victory')
      assert.deepEqual(failures, [], 'training: interruption and resumption do not throw during a game')
      console.log('training: interruption cuts a playing clip, suppresses the next hit sound and resumes only on a new hit')
      await verifyUnavailableTrainingSave({ page, key: recordKey, play, drive, restart, render: captureFrame })
      assert.deepEqual(failures, [], 'training: unavailable storage does not throw out of gameplay')
      console.log('training: record restored after reload; write failure keeps gameplay intact; read failure preserves an unread record')
      console.log('training: simultaneous hits played, the third reused a decoded sound, and full replay passed')
    }
    if (id === 'kart') {
      await page.reload()
      await captureFrame()
      await checkKartInterpolation(play[0])
      if (kartPlatform) {
        console.log(`kart (Chromium ${kartPlatform} simulation): interpolated display, background pause, collision, victory and replay passed`)
        continue
      }
      assert.deepEqual(result.wideKart, { phase: 'playing', score: 20 }, 'wide layout: tapping the rendered left arrow avoids the center barrier')
      await page.reload()
      await captureFrame()
      await page.mouse.click(...restart)
      await page.evaluate(() => {
        for (let i = 0; i < 20; i++) {
          for (const elapsed of [25, 20, 35]) {
            window.advanceGame(1, elapsed)
          }
        }
      })
      assert.equal(await captureFrame(), losingFrame, 'kart: uneven frame intervals leave the kart at the same first collision')
      console.log('kart: fixed simulation hits the same barrier at the same position under even and uneven frame cadences')
      await page.reload()
      await page.evaluate(() => window.advanceGame(1, 0))
      const [x, y] = play.find(Array.isArray)
      await page.mouse.move(x, y)
      await page.mouse.down()
      const held = await captureFrame()
      await page.mouse.up()
      const released = await captureFrame()
      assert.notEqual(held, released, 'kart: releasing a live steering touch clears its pressed feedback')
      await page.mouse.move(x + 80, y)
      assert.equal(await captureFrame(), released, 'kart: movement after release does not steer')
      await page.reload()
      const cdp = await page.context().newCDPSession(page)
      async function dragTouch(fromX, fromY, toX, toY) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fromX, y: fromY, id: 1 }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: toX, y: toY, id: 1 }] })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      try {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
        const ready = await captureFrame()
        await dragTouch(x, 80, x, y)
        await page.evaluate(() => window.advanceGame(32))
        assert.equal(await captureFrame(), ready, 'kart: a drag starting above the pad cannot start the race')
        await dragTouch(restart[0], y, x, 80)
      }
      finally {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
        await cdp.detach()
      }
      await page.evaluate(() => window.advanceGame(1, 0))
      await drive(play.slice(1))
      assert.equal(await captureFrame(), winningFrame, 'kart: dragging from the center pad outside the control row steers into the left lane and wins')
      await page.reload()
      await page.mouse.click(x, 80)
      await page.keyboard.down('a')
      const heldKey = await captureFrame()
      await page.evaluate(() => window.hideGame())
      await page.keyboard.press('ArrowRight')
      await page.evaluate(() => window.showGame())
      const resumed = await captureFrame()
      assert.notEqual(resumed, heldKey, 'kart: hiding clears pressed key feedback without changing the selected lane')
      await page.keyboard.up('a')
      assert.equal(await captureFrame(), resumed, 'kart: late key-up after resume does not change the race')
      const keyboardRoute = [play[1], 'ArrowRight', play[3], 'w', play[5], 'd', play[7]]
      for (const action of keyboardRoute) {
        if (typeof action === 'number') {
          await page.evaluate(steps => window.advanceGame(steps), action)
        }
        else {
          await page.keyboard.press(action)
          await page.evaluate(() => window.advanceGame(1, 0))
        }
      }
      assert.equal(await captureFrame(), winningFrame, 'kart: keyboard controls complete the entire race after pause')
      await page.keyboard.press('Enter')
      assert.equal(await captureFrame(), restartFrame, 'kart: keyboard can restart a completed game')
      await page.mouse.move(restart[0], y)
      await page.mouse.down()
      await page.evaluate(() => window.advanceGame(32))
      assert.equal(await captureFrame(), losingFrame, 'kart: holding center without steering reaches the known crash')
      await page.keyboard.press('Enter')
      await page.evaluate(() => window.advanceGame(1, 0))
      await page.mouse.move(x, 80)
      await page.mouse.up()
      await page.evaluate(() => window.advanceGame(1, 0))
      await drive(play.slice(1))
      assert.equal(await captureFrame(), winningFrame, 'kart: Enter restart preserves an active pointer drag')
      console.log('kart: physical keyboard route wins, backgrounds safely, and restarts')
      await page.reload()
      const tiltReady = await captureFrame()
      await page.evaluate(() => {
        window.tiltGame(-0.5)
        window.advanceGame(8)
      })
      assert.equal(await captureFrame(), tiltReady, 'kart: a tilted phone does not start the race by itself')
      await page.mouse.move(restart[0], y)
      await page.mouse.down()
      const manualCenter = await captureFrame()
      await page.evaluate(() => window.tiltGame(0.5))
      assert.equal(await captureFrame(), manualCenter, 'kart: a held touch takes precedence over a tilt sample')
      await page.mouse.up()
      const manualReleased = await captureFrame()
      await page.evaluate(() => window.tiltGame(0.5))
      assert.equal(await captureFrame(), manualReleased, 'kart: a tilt already sampled during manual steering does not take over on release')
      await page.evaluate(() => window.tiltGame(-0.05, 9.81))
      assert.equal(await captureFrame(), manualReleased, 'kart: a near-neutral m/s² sample must not change lanes')
      await page.evaluate(() => window.tiltGame(-0.5))
      const tiltLeft = await captureFrame()
      await page.evaluate(() => {
        window.tiltGame(-0.2, 9.81)
        window.hideGame()
        window.tiltGame(0.5)
      })
      assert.deepEqual(await page.evaluate(() => window.readAcceleration()), { starts: 1, stops: 1, listeners: 0 }, 'kart: hiding releases the listener and stops the sensor')
      await page.evaluate(() => window.showGame())
      assert.equal(await captureFrame(), tiltLeft, 'kart: hysteresis and a hidden tilt preserve the selected lane')
      assert.deepEqual(await page.evaluate(() => window.readAcceleration()), { starts: 2, stops: 1, listeners: 1 }, 'kart: resume opens one new subscription')
      const tiltRoute = [play[1], 0.5, play[3], 0, play[5], 0.5, play[7]]
      for (const [index, action] of tiltRoute.entries()) {
        await page.evaluate(({ advance, value }) => {
          if (advance) {
            window.advanceGame(value)
          }
          else {
            window.tiltGame(value, 9.81)
            window.advanceGame(1, 0)
          }
        }, { advance: index % 2 === 0, value: action })
      }
      assert.equal(await captureFrame(), winningFrame, 'kart: scaled raw sensor axes still steer left, right, neutral and right')
      await drive([restart])
      assert.equal(await captureFrame(), restartFrame, 'kart: touch can restart a tilt-driven race')
      await page.keyboard.down('a')
      await page.keyboard.down('d')
      const overlappingKeys = await captureFrame()
      await page.keyboard.up('d')
      await page.evaluate(() => window.tiltGame(-0.5))
      assert.equal(await captureFrame(), overlappingKeys, 'kart: releasing the second key does not give tilt control while the first is still held')
      await page.keyboard.up('a')
      await page.goto('http://games.test/?no-accelerometer')
      await captureFrame()
      assert.deepEqual(await page.evaluate(() => window.readAcceleration()), { starts: 0, stops: 0, listeners: 0 }, 'kart: incomplete sensor API is not started')
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, 'kart: a host without the full sensor API still wins by touch')
      console.log('kart: native-shaped tilt avoids barriers, respects manual steering and pauses without affecting the touch fallback')
      await page.reload()
      await drive(play.slice(0, 2))
      const beforeContextLoss = await captureFrame()
      const prevented = await cycleWebGLContext(0)
      assert.equal(prevented, true, 'kart: recovery permits the host to restore its WebGL context')
      assert.equal(await captureFrame(), beforeContextLoss, 'kart: restoration preserves the running race and exact pixels')
      await drive(play.slice(2))
      assert.equal(await captureFrame(), winningFrame, 'kart: the issued game remains winnable after actual WebGL context loss')
      assert.deepEqual(failures, [], 'kart: no errors when context is lost and restored in play')
      console.log('kart: recovered its active race in Chrome after a real WebGL context loss')
      await page.goto('http://games.test/kart?webgl-events=none')
      const readyBeforeLoss = await captureFrame()
      await page.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl')
        const clear = gl.clear.bind(gl)
        let draws = 0
        gl.clear = (mask) => {
          draws++
          clear(mask)
        }
        window.readKartClears = () => draws
        window.advanceGame(2, 50)
      })
      assert.equal(await page.evaluate(() => window.readKartClears()), 0, 'kart: healthy idle frame does not draw')
      let expectedDraws = 0
      for (const lostTick of [50, null]) {
        await cycleWebGLContext(lostTick)
        const resumedWithoutEvents = await page.evaluate(() => {
          window.advanceGame(1, 50)
          return { draws: window.readKartClears(), frame: document.querySelector('canvas').toDataURL() }
        })
        const duringLoss = lostTick === null ? 'no tick during loss' : 'tick during loss'
        assert.equal(resumedWithoutEvents.draws, ++expectedDraws, `kart: exactly one redraw after recovery (${duringLoss})`)
        assert.equal(resumedWithoutEvents.frame, readyBeforeLoss, `kart: the idle tick restores pixels without events (${duringLoss})`)
      }
      console.log('kart: eventless host restores the idle race even when the frame loop misses the whole context loss')
      await page.goto('http://games.test/kart?gamepad')
      const padReady = await captureFrame()
      function setGamepad(axis, pressed = [], connected = true) {
        return page.evaluate(({ axis, pressed, connected }) => {
          window.setGamepad(axis, pressed, connected)
          window.advanceGame(1, 0)
        }, { axis, pressed, connected })
      }
      for (const transition of ['hotplug', 'resume']) {
        if (transition === 'resume') {
          await setGamepad(0)
        }
        await page.keyboard.press('w')
        const centerLane = await captureFrame()
        if (transition === 'resume') {
          await page.evaluate(() => window.hideGame())
        }
        await setGamepad(0.8)
        if (transition === 'resume') {
          await page.evaluate(() => window.showGame())
        }
        assert.equal(await captureFrame(), centerLane, `kart: a held stick on ${transition} does not take over the center lane`)
        await page.evaluate(() => window.tiltGame(-0.5))
        assert.notEqual(await captureFrame(), centerLane, `kart: a pad baseline on ${transition} does not prevent tilt input`)
        await page.reload()
        assert.equal(await captureFrame(), padReady, 'kart: testing controller arbitration does not change the ready scene')
      }
      await setGamepad(-0.8)
      assert.equal(await captureFrame(), padReady, 'kart: connecting with the stick held does not start the race')
      await setGamepad(-0.1)
      assert.equal(await captureFrame(), padReady, 'kart: analog stick noise stays inside the dead zone')
      await setGamepad(-0.8)
      const padLeft = await captureFrame()
      assert.notEqual(padLeft, padReady, 'kart: a new stick movement starts and turns the car')
      await page.keyboard.down('a')
      const manualLeft = await captureFrame()
      await setGamepad(0.8)
      assert.equal(await captureFrame(), manualLeft, 'kart: stick changes do not override a held steering key')
      await page.evaluate(() => window.setGamepad(0, [12], true))
      await page.keyboard.up('a')
      assert.equal(await captureFrame(), padLeft, 'kart: a held stick cannot take over when the key is released')
      await page.evaluate(() => window.hideGame())
      const hiddenPolls = await page.evaluate(() => window.readGamepadPolls())
      await setGamepad(0, [15])
      assert.equal(await page.evaluate(() => window.readGamepadPolls()), hiddenPolls, 'kart: no gamepad polling in the background')
      await page.evaluate(() => window.showGame())
      assert.equal(await captureFrame(), padLeft, 'kart: a direction pressed in the background does not steer on resume')
      await setGamepad(0)
      await page.evaluate(steps => window.advanceGame(steps), play[1])
      await setGamepad(0, [15])
      await page.evaluate(steps => window.advanceGame(steps), play[3])
      await setGamepad(0.8, [12])
      await page.evaluate(steps => window.advanceGame(steps), play[5])
      await setGamepad(0.8)
      await page.evaluate(steps => window.advanceGame(steps), play[7])
      assert.equal(await captureFrame(), winningFrame, 'kart: controller stick and D-pad finish the full race')
      await setGamepad(0, [0])
      assert.equal(await captureFrame(), restartFrame, 'kart: controller confirmation can restart a completed race')
      await page.evaluate(() => window.advanceGame(8))
      assert.equal(await captureFrame(), restartFrame, 'kart: holding confirmation cannot restart and immediately start a new race')
      await setGamepad(0)
      await setGamepad(0, [0])
      await page.evaluate(() => window.advanceGame(1))
      assert.notEqual(await captureFrame(), restartFrame, 'kart: a fresh confirmation starts the next race')
      await setGamepad(0, [], false)
      await drive(play)
      assert.equal(await captureFrame(), winningFrame, 'kart: touch can finish the run after controller disconnects')
      await setGamepad(0)
      await page.mouse.move(...restart)
      await page.mouse.down()
      assert.equal(await captureFrame(), restartFrame, 'kart: touch restarts the race without advancing it')
      await setGamepad(0, [0])
      await page.evaluate(() => window.advanceGame(8))
      assert.equal(await captureFrame(), restartFrame, 'kart: a held restart touch keeps the next race paused')
      await page.mouse.up()
      await page.evaluate(() => window.advanceGame(8))
      assert.equal(await captureFrame(), restartFrame, 'kart: controller confirmation held at release does not take over')
      await setGamepad(0)
      await drive(alternate.play)
      assert.equal(await captureFrame(), losingFrame, 'kart: controller idle leaves the normal loss route intact')
      await page.keyboard.down('Enter')
      assert.equal(await captureFrame(), restartFrame, 'kart: keyboard restarts from a loss with a connected controller')
      await setGamepad(0, [0])
      await page.evaluate(() => window.advanceGame(8))
      assert.equal(await captureFrame(), restartFrame, 'kart: held Enter keeps controller confirmation from starting the next race')
      await page.keyboard.up('Enter')
      await page.evaluate(() => window.advanceGame(8))
      assert.equal(await captureFrame(), restartFrame, 'kart: controller confirmation held at key release does not take over')
      assert.deepEqual(failures, [], 'kart: no unhandled controller errors')
      console.log('kart: native-shaped gamepad wins, respects foreground and keyboard, and falls back on disconnect')
    }
    console.log(`${id} · ${title}: ${expected.phase} / ${expected.score}`)
  }
}
finally {
  await browser.close()
}
