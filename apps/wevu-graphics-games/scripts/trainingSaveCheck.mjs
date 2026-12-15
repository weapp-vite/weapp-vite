import assert from 'node:assert/strict'

export async function readTrainingRecord(page, key) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), key)
}

export async function verifyUnavailableTrainingSave({ page, key, play, drive, restart, render }) {
  const surface = page.viewportSize()
  const scoreRow = { x: surface.width / 2, y: 64, width: surface.width / 2, height: 32 }
  const playArea = { x: 0, y: 128, width: surface.width, height: surface.height - 128 }
  const savedCaption = await page.screenshot({ clip: scoreRow })
  const winningBoard = await page.screenshot({ clip: playArea })
  await page.evaluate(key => localStorage.removeItem(key), key)
  await page.goto('http://games.test/training?storage-write-blocked')
  await render()
  await drive(play)
  await render()
  assert.deepEqual(await page.screenshot({ clip: playArea }), winningBoard, 'training: storage quota failure does not change the victory')
  assert.notDeepEqual(await page.screenshot({ clip: scoreRow }), savedCaption, 'training: failed save is labelled as a session-only record')
  assert.equal(await readTrainingRecord(page, key), null, 'training: failed write does not claim durable storage')
  await drive([restart])
  assert.notDeepEqual(await page.screenshot({ clip: playArea }), winningBoard, 'training: can restart after a storage write failure')

  const unreadRecord = 1500
  await page.evaluate(({ key, unreadRecord }) => localStorage.setItem(key, JSON.stringify(unreadRecord)), { key, unreadRecord })
  await page.goto('http://games.test/training?storage-read-blocked')
  await render()
  await drive(play)
  await render()
  assert.deepEqual(await page.screenshot({ clip: playArea }), winningBoard, 'training: an unreadable record does not change the victory')
  assert.equal(await readTrainingRecord(page, key), unreadRecord, 'training: an unreadable record is not overwritten by a new result')
}
