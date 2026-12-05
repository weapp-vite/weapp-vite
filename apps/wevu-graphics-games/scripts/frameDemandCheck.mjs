import assert from 'node:assert/strict'

export async function assertDormantGame(page, title) {
  const frames = await page.evaluate(() => window.advanceGame(60))
  assert.equal(frames, 0, `${title}: three seconds idle should execute no frame callbacks`)
}

export async function verifyDeferredTorch(page, clip, release, waitForImage) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(await page.evaluate(() => window.advanceGame(1)), 1, 'dungeon: paints its first board while the image is pending')
  const fallback = await page.screenshot({ clip })
  await assertDormantGame(page, 'dungeon with an outstanding image request')
  release()
  await page.waitForFunction(() => window.pendingGameFrames() === 1, undefined, { polling: 20, timeout: 3000 })
  await waitForImage()
  assert.equal(await page.evaluate(() => window.advanceGame(1)), 1, 'dungeon: decoding the image wakes exactly one frame')
  assert.notDeepEqual(await page.screenshot({ clip }), fallback, 'dungeon: that frame paints the decoded image')
  await assertDormantGame(page, 'dungeon with a decoded image')
}
