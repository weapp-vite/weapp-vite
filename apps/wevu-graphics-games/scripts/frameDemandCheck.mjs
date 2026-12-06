import assert from 'node:assert/strict'

export async function assertDormantGame(page, title) {
  const frames = await page.evaluate(() => window.advanceGame(60))
  assert.equal(frames, 0, `${title}: three seconds idle should execute no frame callbacks`)
}

export async function verifyDeferredTorch(page, clip, waitForFirst, release, waitForTorch) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForFirst()
  assert.equal(await page.evaluate(() => window.advanceGame(1)), 1, 'dungeon: paints its first board while an asset is pending')
  const fallback = await page.screenshot({ clip })
  await assertDormantGame(page, 'dungeon with an outstanding torch asset')
  release()
  await page.waitForFunction(() => window.pendingGameFrames() === 1, undefined, { polling: 20, timeout: 3000 })
  await waitForTorch()
  assert.equal(await page.evaluate(() => window.advanceGame(1)), 1, 'dungeon: completing the atlas wakes exactly one frame')
  assert.notDeepEqual(await page.screenshot({ clip }), fallback, 'dungeon: that frame paints the named sprite')
  await assertDormantGame(page, 'dungeon with a ready torch atlas')
}

export async function verifyTorchFlicker(page, [x, y]) {
  const clip = { x: x - 22, y: y - 22, width: 44, height: 44 }
  await page.mouse.click(x, y)
  await page.evaluate(() => window.advanceGame(1, 0))
  const idleLight = await page.screenshot({ clip })
  await page.evaluate(() => window.advanceGame(2))
  assert.notDeepEqual(await page.screenshot({ clip }), idleLight, 'dungeon: the same tile shows a different atlas frame while moving')
  await page.evaluate(() => window.advanceGame(8))
  assert.deepEqual(await page.screenshot({ clip }), idleLight, 'dungeon: the one-shot flicker returns to its resting light')
  await assertDormantGame(page, 'dungeon after a completed sprite animation')
}

export async function verifyTorchTrim(page) {
  const { differences, sampling } = await page.evaluate(async () => {
    const { createRenderer2D, createSpriteAtlas, sliceSpriteSheet } = await import('/qa.mjs')
    const image = window.gameImage
    const atlas = createSpriteAtlas(image, await fetch('/assets/torch.json').then(response => response.json()))
    const grid = sliceSpriteSheet(image, 4)
    const canvas = new OffscreenCanvas(1, 1)
    const render = createRenderer2D(canvas)
    const context = canvas.getContext('2d')
    const sprite = render.stage.sprite(image)
    function draw(frame) {
      sprite.frame = frame
      render.render()
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const differences = [1, 2].map((ratio) => {
      render.resize(48, 48, ratio)
      sprite.x = ratio === 1 ? 2 : 4.16
      sprite.y = sprite.x
      sprite.width = sprite.height = ratio === 1 ? 32 : 31.68
      return atlas.animation('step').map(({ frame }, index) => {
        const expected = draw(grid[index].frame)
        const actual = draw(frame)
        let maxDelta = 0
        for (let byte = 0; byte < actual.length; byte++) {
          const alphaIndex = byte | 3
          // 分数缩放由宿主采样；按预乘通道比较，避免低透明度 RGB 反预乘放大量化差异。
          const expectedValue = ratio === 1 || byte === alphaIndex ? expected[byte] : Math.round(expected[byte] * expected[alphaIndex] / 255)
          const actualValue = ratio === 1 || byte === alphaIndex ? actual[byte] : Math.round(actual[byte] * actual[alphaIndex] / 255)
          maxDelta = Math.max(maxDelta, Math.abs(actualValue - expectedValue))
        }
        return maxDelta
      })
    })

    const texel = new OffscreenCanvas(3, 3)
    const texelContext = texel.getContext('2d')
    texelContext.fillStyle = '#f00'
    texelContext.fillRect(1, 1, 1, 1)
    render.resize(6, 9)
    sprite.image = texel
    sprite.x = sprite.y = 0
    sprite.width = 6
    sprite.height = 9
    const sampling = [false, true].map((smoothing) => {
      context.imageSmoothingEnabled = smoothing
      const actual = draw({ x: 1, y: 1, width: 1, height: 1, trim: { offsetX: 1, offsetY: 1, originalWidth: 3, originalHeight: 3 } })
      const preserved = context.imageSmoothingEnabled === smoothing
      context.clearRect(0, 0, 6, 9)
      if (smoothing) {
        context.drawImage(texel, 1, 1, 1, 1, 2, 3, 2, 3)
      }
      else {
        context.drawImage(texel, 0, 0, 6, 9)
      }
      const reference = context.getImageData(0, 0, 6, 9).data
      return preserved && actual.every((value, index) => value === reference[index])
    })
    return { differences, sampling }
  })
  assert.deepEqual(differences[0], [0, 0, 0, 0], 'dungeon: every integer-scale pixel matches the original frames')
  assert.ok(differences[1].every(delta => delta <= 1), `dungeon: fractional-scale premultiplied pixels stay within 1 channel level: ${differences[1]}`)
  assert.deepEqual(sampling, [true, true], 'trim preserves caller sampling, matching padded nearest-neighbor or native smoothed cropping')
}
