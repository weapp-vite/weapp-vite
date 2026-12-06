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
