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

export async function verifyTorchFlicker(page, { play, restart, drive, spawnClip }) {
  const [x, y] = play[0]
  const spawnLight = await page.screenshot({ clip: spawnClip })
  const clip = { x: x - 22, y: y - 22, width: 44, height: 44 }
  await page.mouse.click(x, y)
  await page.evaluate(() => window.advanceGame(1, 0))
  const idleLight = await page.screenshot({ clip })
  assert.equal(await page.evaluate(() => window.advanceGame(2, 0, 60_000)), 2, 'dungeon: both requested frames run during the wall-clock jumps')
  assert.deepEqual(await page.screenshot({ clip }), idleLight, 'dungeon: wall-clock jumps do not advance the torch without elapsed frame time')
  await page.evaluate(() => window.advanceGame(2, 31))
  assert.deepEqual(await page.screenshot({ clip }), idleLight, 'dungeon: the authored 62.5 ms frame is still visible at 62 ms')
  await page.evaluate(() => window.advanceGame(1, 0.5))
  const flickering = await page.screenshot({ clip })
  assert.notDeepEqual(flickering, idleLight, 'dungeon: the next atlas frame becomes visible at 62.5 ms')
  const previousFrame = await page.evaluateHandle(() => window.dequeueGameFrame())
  try {
    await page.evaluate(() => window.hideGame())
    await assertDormantGame(page, 'dungeon while its sprite animation is hidden')
    await previousFrame.evaluate((frame) => {
      window.showGame()
      frame()
    })
  }
  finally {
    await previousFrame.dispose()
  }
  assert.equal(await page.evaluate(() => window.advanceGame(1)), 1, 'dungeon: resuming requests one foreground frame')
  assert.deepEqual(await page.screenshot({ clip }), flickering, 'dungeon: the zero-delta resume frame preserves the clip position')
  await page.evaluate(() => window.advanceGame(8))
  assert.deepEqual(await page.screenshot({ clip }), idleLight, 'dungeon: the one-shot flicker returns to its resting light')
  await assertDormantGame(page, 'dungeon after a completed sprite animation')

  await drive(play.slice(1))
  await page.evaluate(() => window.advanceGame(2, 31.25))
  await drive([restart])
  assert.deepEqual(await page.screenshot({ clip: spawnClip }), spawnLight, 'dungeon: replay resets an in-progress flicker')
  await page.evaluate(() => window.advanceGame(2, 31))
  assert.deepEqual(await page.screenshot({ clip: spawnClip }), spawnLight, 'dungeon: replay must not advance the new animation twice')
  await page.evaluate(() => window.advanceGame(1, 0.5))
  assert.notDeepEqual(await page.screenshot({ clip: spawnClip }), spawnLight, 'dungeon: replay advances at the authored 62.5 ms boundary')
  await page.evaluate(() => window.advanceGame(8))
  await assertDormantGame(page, 'dungeon after the replay flicker')
}

export async function verifyTorchTrim(page) {
  const { differences, sampling } = await page.evaluate(async () => {
    const { createRenderer2D, loadSpriteAtlas, sliceSpriteSheet } = await import('/qa.mjs')
    const atlas = await loadSpriteAtlas('/assets/torch.json', {
      loadJson: path => fetch(path).then(response => response.json()),
      async loadImage(path) {
        const image = new Image()
        image.src = path
        await image.decode()
        return image
      },
    })
    const { image } = atlas
    const upright = new Image()
    upright.src = '/qa/torch-upright.png'
    await upright.decode()
    const grid = sliceSpriteSheet(upright, 4)
    const canvas = new OffscreenCanvas(1, 1)
    const render = createRenderer2D(canvas)
    const context = canvas.getContext('2d')
    const sprite = render.stage.sprite(image)
    function draw(frame) {
      sprite.frame = frame
      render.render()
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const packedReference = new OffscreenCanvas(31, 21)
    const packedContext = packedReference.getContext('2d')
    const scaledReference = new OffscreenCanvas(1, 1)
    const scaledContext = scaledReference.getContext('2d')
    function drawRotatedReference(index, position, width, height) {
      // 从独立的直立素材裁出 21×31 区域，重新打包为顺时针旋转的 31×21 图块。
      packedContext.resetTransform()
      packedContext.clearRect(0, 0, 31, 21)
      packedContext.translate(31, 0)
      packedContext.rotate(Math.PI / 2)
      packedContext.drawImage(upright, 32 * index + 7, 1, 21, 31, 0, 0, 21, 31)

      // 分数缩放时对比同方向的原生采样，不假定宿主的插值在转轴后逐像素相同。
      scaledReference.width = canvas.width
      scaledReference.height = canvas.height
      scaledContext.scale(canvas.width / (width + 8), canvas.height / (height + 8))
      scaledContext.translate(position + width * 7 / 32, position + height)
      scaledContext.rotate(-Math.PI / 2)
      scaledContext.drawImage(packedReference, 0, 0, height * 31 / 32, width * 21 / 32)
      return scaledContext.getImageData(0, 0, canvas.width, canvas.height).data
    }

    const layouts = [
      { ratio: 1, position: 2, width: 32, height: 32, smoothing: true },
      { ratio: 2, position: 4.16, width: 31.68, height: 31.68, smoothing: true },
      { ratio: 1, position: 2, width: 64, height: 96, smoothing: false },
      { ratio: 3, position: 2, width: 28, height: 42, smoothing: false },
    ]
    const differences = layouts.map(({ ratio, position, width, height, smoothing }) => {
      render.resize(width + 8, height + 8, ratio)
      sprite.x = sprite.y = position
      sprite.width = width
      sprite.height = height
      context.imageSmoothingEnabled = smoothing
      return atlas.animation('step').map(({ frame }, index) => {
        sprite.image = upright
        sprite.anchorX = sprite.anchorY = 0
        sprite.x = sprite.y = position
        const expected = ratio === 2 && frame.rotated ? drawRotatedReference(index, position, width, height) : draw(grid[index].frame)
        sprite.image = image
        sprite.anchorX = sprite.anchorY = undefined
        sprite.x = position + width / 2
        sprite.y = position + height / 2
        const actual = draw(frame)
        let maxDelta = 0
        for (let byte = 0; byte < actual.length; byte++) {
          if (actual[byte] === expected[byte]) {
            continue
          }
          // 小数最近邻落在两个 texel 的边界时，反向采样可选择另一侧。
          if (!smoothing && ratio === 3) {
            const pixel = byte >> 2
            const x = (((pixel % canvas.width + 0.5) / ratio - position) * 32) / width
            const y = (((Math.floor(pixel / canvas.width) + 0.5) / ratio - position) * 32) / height
            if (Math.abs(x - Math.round(x)) < 1e-8 || Math.abs(y - Math.round(y)) < 1e-8) {
              continue
            }
          }
          const alphaIndex = byte | 3
          // 分数缩放由宿主采样；按预乘通道比较，避免低透明度 RGB 反预乘放大量化差异。
          const expectedValue = ratio !== 2 || byte === alphaIndex ? expected[byte] : Math.round(expected[byte] * expected[alphaIndex] / 255)
          const actualValue = ratio !== 2 || byte === alphaIndex ? actual[byte] : Math.round(actual[byte] * actual[alphaIndex] / 255)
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
    sprite.anchorX = sprite.anchorY = 0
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
  assert.ok(differences[1].every(delta => delta <= 1), `dungeon: fractional scaling matches the reference’s native sampling within 1 premultiplied channel level: ${differences[1]}`)
  assert.deepEqual(differences[2], [0, 0, 0, 0], 'dungeon: non-uniform nearest-neighbor resize keeps every recovered frame upright')
  assert.deepEqual(differences[3], [0, 0, 0, 0], 'dungeon: fractional nearest-neighbor matches outside exact texel ties')
  assert.deepEqual(sampling, [true, true], 'trim preserves caller sampling, matching padded nearest-neighbor or native smoothed cropping')
}
