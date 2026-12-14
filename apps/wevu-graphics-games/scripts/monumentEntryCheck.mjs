import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { PNG } from 'pngjs'

export function hasRaisedMonumentBeacon(frame, [x, y]) {
  const { data, width } = PNG.sync.read(Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'))
  // 通关时金色终点信标升高；检查原来信标上方的一小块画面。
  for (let row = y - 12; row <= y - 9; row++) {
    for (let column = x - 3; column <= x + 3; column++) {
      const index = (row * width + column) * 4
      if (data[index] >= 130 && data[index] - data[index + 1] >= 12 && data[index + 1] - data[index + 2] >= 28) {
        return true
      }
    }
  }
  return false
}

function isFallWarningColor(data, i) {
  return data[i] > 150 && data[i + 1] < 115 && data[i + 2] < 115 && data[i] - data[i + 1] > 70
}

export function hasMonumentFallWarning(frame, nearPixel) {
  const { data, width, height } = PNG.sync.read(Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'))
  const left = nearPixel ? Math.max(0, Math.floor(nearPixel[0]) - 20) : 0
  const right = nearPixel ? Math.min(width, Math.ceil(nearPixel[0]) + 21) : width
  const top = nearPixel ? Math.max(0, Math.floor(nearPixel[1]) - 25) : 0
  const bottom = nearPixel ? Math.min(height, Math.ceil(nearPixel[1]) + 12) : height
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4
      if (isFallWarningColor(data, i)) {
        return true
      }
    }
  }
  return false
}

export function monumentFallWarningX(frame) {
  const { data, width } = PNG.sync.read(Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'))
  let pixels = 0
  let totalX = 0
  for (let i = 0; i < data.length; i += 4) {
    if (isFallWarningColor(data, i)) {
      pixels++
      totalX += (i / 4) % width
    }
  }
  return pixels ? totalX / pixels : undefined
}

export function monumentProgressPixels(frame) {
  const { data } = PNG.sync.read(Buffer.from(frame.slice('data:image/png;base64,'.length), 'base64'))
  let lit = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 1] >= 225 && data[i + 1] - data[i] >= 28 && data[i + 2] < 130) {
      lit++
    }
  }
  return lit
}

export async function verifyMonumentEntry({ page, play, restart, drive, frame, firstFrame, winningFrame }) {
  const secondBridge = play.slice(-3)
  await page.goto('http://games.test/monument')
  await frame()
  assert.equal((await page.evaluate(() => window.readGameShareCard()))?.query, 'bridge=1', 'monument: native menu initially shares the first bridge')
  await drive([[106, 360], ...play.slice(1, -3)]) // 机关外的触控留白仍可转桥
  const card = await page.evaluate(() => window.readGameShareCard())
  assert.match(card?.title ?? '', /第 2 座桥/u)
  assert.equal(card.query, 'bridge=2', 'monument: the menu card reads live checkpoint state')
  await page.goto(`http://games.test/monument?${card.query}`)
  const checkpoint = await frame()
  assert.notEqual(checkpoint, firstFrame, 'monument: starts with the walker at the second bridge')
  await drive(secondBridge)
  assert.equal(await frame(), winningFrame, 'monument: can finish the second bridge directly')
  await drive([restart])
  assert.equal(await frame(), checkpoint, 'monument: replay keeps the selected checkpoint')

  await drive([secondBridge[0], 4])
  const turnedBridge = await frame()
  assert.notEqual(turnedBridge, checkpoint, 'monument: the player has changed the second bridge')
  for (const query of [{}, { bridge: '2oops' }]) {
    await page.evaluate((query) => {
      window.hideGame()
      window.showGame({ query })
    }, query)
    assert.equal(await frame(), turnedBridge, 'monument: a normal return or malformed entry does not reset progress')
  }
  await drive([secondBridge[1], 4])
  assert.notEqual(await frame(), turnedBridge, 'monument: the player is in the middle of crossing')
  await page.evaluate(() => {
    window.hideGame()
    window.showGame({ query: { bridge: '1' } })
  })
  await drive([16])
  assert.equal(await frame(), firstFrame, 'monument: a new valid entry stops the old crossing and restarts at the first bridge')

  await page.goto(`http://games.test/monument?${card.query}&startup-resume`)
  assert.equal(await frame(), checkpoint, 'monument: parameterless startup resume preserves the cold checkpoint')
  await drive(secondBridge)
  assert.equal(await frame(), winningFrame, 'monument: the preserved checkpoint remains playable')

  await page.goto('http://games.test/monument?bridge=2oops')
  assert.equal(await frame(), firstFrame, 'monument: malformed cold entry loads the ordinary entry point')

  // 窗口和 backing store 同时变化，触点仍是画布逻辑坐标。
  await page.evaluate(() => window.resizeGame(300, 1.5))
  await frame()
  assert.deepEqual(await page.locator('canvas').evaluate(canvas => [canvas.width, canvas.height]), [450, 1080])
  await drive([[116, 360], 4, [171, 344], 16, [188, 348], [205, 295], 16])
  await page.evaluate(() => window.resizeGame(360, 2))
  assert.equal(await frame(), winningFrame, 'monument: can complete both bridges after a window and DPR change')

  const exactHit = await page.evaluate(async () => {
    const { games, createRenderProbe } = await import('/qa.mjs')
    const { game, draw, stop } = createRenderProbe(document.createElement('canvas'), games.monument)
    try {
      // 放大逻辑视口但保持实际画布 360×720，使机关边缘离中心超过 48 逻辑像素。
      game.resize({ width: 5760, height: 11520, pixelRatio: 1 / 16, topInset: 0, bottomInset: 0 })
      draw()
      game.input('start', 2124, 5731, 1)
      game.input('end', 2124, 5731, 1)
      for (let i = 0; i < 4; i++) {
        draw(50)
      }
      game.input('start', 3284, 5450, 1)
      game.input('end', 3284, 5450, 1)
      for (let i = 0; i < 16; i++) {
        draw(50)
      }
      return game.snapshot()
    }
    finally {
      stop()
    }
  })
  assert.deepEqual(exactHit, { phase: 'playing', score: 1 }, 'monument: a mesh hit beyond the center-radius fallback still turns the first bridge')
}
