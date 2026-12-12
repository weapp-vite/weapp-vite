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
    function checkNative(lines, font, width) {
      // 校验公开输出与逐行调用原生 Canvas 的像素完全一致。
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
      for (const [value, y] of lines) {
        if (width === undefined) {
          expected.fillText(value, 0, y)
        }
        else {
          expected.fillText(value, 0, y, width)
        }
      }
      expected.restore()
      const rgba = expected.getImageData(0, 0, reference.width, reference.height).data
      return rgba.some(value => value > 0) && pixels().every((value, index) => value === rgba[index])
    }

    renderer.render()
    const matched = checkNative([['10/12', 0]], 'bold 20px monospace', 31)
    label.text = 0
    label.font = '26px serif'
    label.maxWidth = undefined
    renderer.render()
    const changed = checkNative([['0', 0]], '26px serif')
    label.text = '\r任务\r\n桥 2\n\nOK ✓\n'
    label.font = '16px sans-serif'
    label.lineHeight = 9.5
    label.maxWidth = 50
    renderer.render()
    const multiline = checkNative([['任务', 9.5], ['桥 2', 19], ['OK ✓', 38]], label.font, label.maxWidth)
    parent.removeChild(label)
    renderer.render()
    return { matched, changed, multiline, detached: pixels().every(value => value === 0), state: [context.font, context.textAlign, context.textBaseline, context.fillStyle] }
  })
  assert.deepEqual(result, { matched: true, changed: true, multiline: true, detached: true, state: ['10px serif', 'left', 'top', '#123456'] }, 'single and multiline text matches Canvas and restores host state')
  console.log('Canvas text: single and multiline glyph pixels match under parent transforms and fractional DPR')
}
