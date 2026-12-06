import assert from 'node:assert/strict'

export async function verifyTextNodes(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const renderer = createRenderer2D(canvas)
    renderer.resize(120, 84, 1.5)
    const context = canvas.getContext('2d')
    context.font = '10px serif'
    context.textAlign = 'left'
    context.textBaseline = 'top'
    context.fillStyle = '#123456'

    const reference = document.createElement('canvas')
    reference.width = canvas.width
    reference.height = canvas.height
    const expected = reference.getContext('2d')
    const parent = renderer.stage.group({ x: 58.25, y: 42.5, rotation: 0.23, scaleX: -1.08, scaleY: 0.93, alpha: 0.65 })
    const label = parent.text('10/12', {
      x: 9.5,
      y: -5.25,
      alpha: 0.8,
      font: 'bold 20px monospace',
      color: '#e89f50',
      align: 'center',
      baseline: 'middle',
      maxWidth: 31,
    })
    function pixels() {
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }
    function checkNative(value, font, width) {
      expected.clearRect(0, 0, reference.width, reference.height)
      expected.save()
      expected.scale(1.5, 1.5)
      expected.translate(58.25, 42.5)
      expected.rotate(0.23)
      expected.scale(-1.08, 0.93)
      expected.translate(9.5, -5.25)
      expected.globalAlpha = 0.65 * 0.8
      expected.font = font
      expected.fillStyle = '#e89f50'
      expected.textAlign = 'center'
      expected.textBaseline = 'middle'
      if (width === undefined) {
        expected.fillText(value, 0, 0)
      }
      else {
        expected.fillText(value, 0, 0, width)
      }
      expected.restore()
      const rgba = expected.getImageData(0, 0, reference.width, reference.height).data
      return rgba.some(value => value > 0) && pixels().every((value, index) => value === rgba[index])
    }

    renderer.render()
    const matched = checkNative('10/12', 'bold 20px monospace', 31)
    label.text = 0
    label.font = '26px serif'
    label.maxWidth = undefined
    renderer.render()
    const changed = checkNative('0', '26px serif')
    parent.removeChild(label)
    renderer.render()
    return { matched, changed, detached: pixels().every(value => value === 0), state: [context.font, context.textAlign, context.textBaseline, context.fillStyle] }
  })
  assert.deepEqual(result, { matched: true, changed: true, detached: true, state: ['10px serif', 'left', 'top', '#123456'] }, 'text inherits mirrored transforms and DPR, updates, and restores Canvas state')
  console.log('Canvas text matches native glyph pixels under parent transforms and fractional DPR')
}
