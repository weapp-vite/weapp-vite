import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'
import games from '../games.json' with { type: 'json' }
import { journeys } from './journeys.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const entries = Object.entries(games)
const viewport = { width: 360, height: 720, pixelRatio: 2, topInset: 64, bottomInset: 20 }
const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{margin:0;background:#10182a}canvas{display:block;touch-action:none}</style><body></body></html>'

const qaEntry = 'virtual:wevu-game-qa'
const built = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  plugins: [{
    name: 'wevu-gameplay-check',
    resolveId: id => id === qaEntry ? `\0${qaEntry}` : undefined,
    load: id => id === `\0${qaEntry}`
      ? `${entries.map(([key]) => `import {createGame as ${key}} from '/src/games/${key}.ts'`).join('\n')}
export const games = { ${entries.map(([key]) => key).join(', ')} };`
      : undefined,
  }],
  build: {
    write: false,
    minify: false,
    rolldownOptions: { input: qaEntry, preserveEntrySignatures: 'strict', output: { format: 'es', codeSplitting: false } },
  },
})
const qa = built.output[0].code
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
  await page.addInitScript((viewport) => {
    let time = 0
    Date.now = () => time
    let nextId = 0
    const frames = new Map()
    const start = new Set()
    const move = new Set()
    const show = new Set()
    const hide = new Set()
    const layout = new Set()
    window.requestAnimationFrame = (callback) => {
      const id = ++nextId
      frames.set(id, callback)
      return id
    }
    window.cancelAnimationFrame = id => frames.delete(id)
    window.advanceGame = (steps, milliseconds = 50) => {
      for (let i = 0; i < steps; i++) {
        time += milliseconds
        for (const [id, callback] of [...frames]) {
          if (frames.delete(id)) {
            callback(time)
          }
        }
      }
    }
    window.wx = {
      createCanvas() {
        const canvas = document.createElement('canvas')
        canvas.style.width = `${viewport.width}px`
        canvas.style.height = `${viewport.height}px`
        document.body.append(canvas)
        return canvas
      },
      getWindowInfo: () => ({
        windowWidth: viewport.width,
        windowHeight: viewport.height,
        pixelRatio: viewport.pixelRatio,
        safeArea: { top: viewport.topInset, bottom: viewport.height - viewport.bottomInset },
      }),
      onTouchStart: callback => start.add(callback),
      offTouchStart: callback => start.delete(callback),
      onTouchMove: callback => move.add(callback),
      offTouchMove: callback => move.delete(callback),
      onShow: callback => show.add(callback),
      offShow: callback => show.delete(callback),
      onHide: callback => hide.add(callback),
      offHide: callback => hide.delete(callback),
      onWindowResize: callback => layout.add(callback),
      offWindowResize: callback => layout.delete(callback),
      showModal: ({ content }) => { throw new Error(content) },
    }
    function forward(event, callbacks) {
      for (const callback of callbacks) {
        const touches = [{ clientX: event.clientX, clientY: event.clientY }]
        callback({ touches, changedTouches: touches })
      }
    }
    window.addEventListener('pointerdown', event => forward(event, start))
    window.addEventListener('pointermove', event => event.buttons && forward(event, move))
  }, viewport)

  let source = ''
  await page.route('http://games.test/**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/qa.mjs' || pathname === '/game.js') {
      await route.fulfill({ body: pathname === '/qa.mjs' ? qa : source, contentType: 'text/javascript' })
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

  assert.deepEqual(Object.keys(journeys).sort(), Object.keys(games).sort(), 'all games have a gameplay journey')
  for (const [id, title] of entries) {
    const folder = path.join(root, 'dist', id)
    source = await readFile(path.join(folder, 'game.js'), 'utf8')
    assert.ok(Buffer.byteLength(source) < 128 * 1024, `${id}: bundle exceeds 128 KB`)
    const config = JSON.parse(await readFile(path.join(folder, 'project.config.json'), 'utf8'))
    assert.equal(config.compileType, 'game')
    assert.equal(config.projectname, title)
    assert.equal(JSON.parse(await readFile(path.join(folder, 'game.json'), 'utf8')).deviceOrientation, 'portrait')
    failures.length = 0
    await page.goto(`http://games.test/${id}`)
    await page.evaluate(() => window.advanceGame(1))
    const screen = page.locator('canvas')
    assert.equal(await screen.count(), 1, `${id}: exactly one native screen canvas`)
    const before = await page.screenshot()
    const { play, expected, firstActionCount = 1, restart, restartPhase = 'playing', alternate } = journeys[id]
    await drive(play.slice(0, firstActionCount))
    const after = await page.screenshot(captures ? { path: path.join(captures, `${id}.png`) } : undefined)
    assert.notDeepEqual(after, before, `${id}: gameplay input or time changes the emitted screen`)
    await drive(play.slice(firstActionCount))
    const winningFrame = await captureFrame()
    await drive([restart])
    const restartFrame = await captureFrame()
    await drive(play)
    const winReplayFrame = await captureFrame()

    await page.reload()
    await page.evaluate(() => window.advanceGame(1))
    await drive(alternate.play)
    const losingFrame = await captureFrame()
    await drive([restart])
    const lossRestartFrame = await captureFrame()
    await drive(play)
    const lossReplayFrame = await captureFrame()
    assert.deepEqual(failures, [], `${id}: runtime errors`)

    const result = await page.evaluate(async ({ id, viewport, play, restart, alternate }) => {
      const { games } = await import('/qa.mjs')
      function exercise(actions, restartAt, size = viewport) {
        const canvas = document.createElement('canvas')
        const game = games[id](canvas)
        try {
          game.resize(size)
          const initial = game.snapshot()
          game.frame(0)
          for (const action of actions) {
            if (typeof action === 'number') {
              for (let i = 0; i < action; i++) {
                game.frame(0.05)
              }
            }
            else {
              game.input('start', ...action)
              game.frame(0)
            }
          }
          const outcome = game.snapshot()
          game.frame(0)
          const outcomeFrame = canvas.toDataURL()
          if (restartAt) {
            game.input('start', ...restartAt)
            game.frame(0)
          }
          return { initial, outcome, outcomeFrame, restarted: game.snapshot(), restartedFrame: canvas.toDataURL() }
        }
        finally {
          game.dispose?.()
        }
      }
      const wideKart = id === 'kart'
        ? exercise([[260, 850], 32], undefined, { ...viewport, width: 768, height: 1024 }).outcome
        : null
      return { main: exercise(play, restart), alternate: exercise(alternate.play, restart), wideKart }
    }, { id, viewport, play, restart, alternate })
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
    if (id === 'kart') {
      assert.deepEqual(result.wideKart, { phase: 'playing', score: 20 }, 'wide layout: tapping the rendered left arrow avoids the center barrier')
    }
    console.log(`${id} · ${title}: ${expected.phase} / ${expected.score}`)
  }
}
finally {
  await browser.close()
}
