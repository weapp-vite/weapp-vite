import assert from 'node:assert/strict'

export function installCanvasCaptureHarness() {
  window.attachGameCanvasCapture = (canvas) => {
    canvas.toTempFilePath = ({ x, y, width, height, destWidth, destHeight, fileType, quality, success, fail }) => {
      if (window.rejectGameCanvasCapture) {
        fail({ errMsg: 'native image capture failed' })
        return
      }
      const output = document.createElement('canvas')
      output.width = destWidth
      output.height = destHeight
      output.getContext('2d').drawImage(canvas, x, y, width, height, 0, 0, destWidth, destHeight)
      success({ tempFilePath: output.toDataURL(fileType === 'jpg' ? 'image/jpeg' : 'image/png', quality) })
    }
  }
}

export async function verifyDungeonCapture(page) {
  const exported = await page.evaluate(async () => {
    const card = window.readGameShareCard()
    const result = await card.promise
    const source = document.querySelector('canvas')
    const expected = document.createElement('canvas')
    expected.width = 500
    expected.height = 400
    // 固定测试视口：360×720，2 倍像素，棋盘从 (26, 180) 起、边长 308。
    expected.getContext('2d').drawImage(source, 52, 421, 616, 494, 0, 0, 500, 400)
    const image = new Image()
    image.src = result.imageUrl
    await image.decode()
    window.rejectGameCanvasCapture = true
    const fallback = await window.readGameShareCard().promise
    window.rejectGameCanvasCapture = false
    window.resizeGame(352)
    const beforeRedraw = window.readGameShareCard()
    window.advanceGame(1)
    const afterRedraw = await window.readGameShareCard().promise
    return {
      matchesBoard: result.imageUrl === expected.toDataURL(),
      size: [image.naturalWidth, image.naturalHeight],
      fallback,
      beforeRedraw,
      resumedCapture: Boolean(afterRedraw.imageUrl),
      originalTitle: card.title,
    }
  })
  assert.deepEqual(exported.size, [500, 400], 'dungeon: the actual card image has the requested dimensions')
  assert.ok(exported.matchesBoard, 'dungeon: actual exported pixels show the center-cropped board, not the whole screen')
  assert.deepEqual(exported.fallback, { title: exported.originalTitle }, 'dungeon: a failed export preserves the regular card')
  assert.deepEqual(exported.beforeRedraw, { title: exported.originalTitle }, 'dungeon: resize does not share a cleared canvas before drawing')
  assert.equal(exported.resumedCapture, true, 'dungeon: the next rendered frame can be shared')
}
