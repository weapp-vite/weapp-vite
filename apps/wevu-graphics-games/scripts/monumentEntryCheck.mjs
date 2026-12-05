import assert from 'node:assert/strict'

export async function verifyMonumentEntry({ page, play, restart, drive, frame, firstFrame, winningFrame }) {
  const secondBridge = play.slice(-3)
  await page.goto('http://games.test/monument')
  await frame()
  assert.equal((await page.evaluate(() => window.readGameShareCard()))?.query, 'bridge=1', 'monument: native menu initially shares the first bridge')
  await drive(play.slice(0, -3))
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

  await page.goto('http://games.test/monument?bridge=2oops')
  assert.equal(await frame(), firstFrame, 'monument: malformed cold entry loads the ordinary entry point')
}
