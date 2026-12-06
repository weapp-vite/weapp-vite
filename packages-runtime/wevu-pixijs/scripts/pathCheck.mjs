import assert from 'node:assert/strict'

export async function verifyPathNodes(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const renderer = createRenderer2D(canvas)
    renderer.resize(104, 60, 1.5)
    const expected = new OffscreenCanvas(canvas.width, canvas.height)
    const context = canvas.getContext('2d')
    const oracle = expected.getContext('2d')
    const pixels = ctx => ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const matches = () => {
      const reference = pixels(oracle)
      return pixels(context).every((value, i) => value === reference[i])
    }

    const geometry = new Path2D('M0 0h24v22h-24z M6 5h12v12h-12z')
    const background = renderer.stage.rect({ width: 104, height: 60, color: '#68a' })
    const group = renderer.stage.group({ x: 43, y: 9, scaleX: -1, rotation: 0.35, alpha: 0.75 })
    function gradientFor(ctx) {
      const paint = ctx.createLinearGradient(2, 0, 20, 0)
      paint.addColorStop(0, '#ffe069')
      paint.addColorStop(1, '#f23a56')
      return paint
    }
    const first = group.path(geometry, { fill: gradientFor(context), fillRule: 'evenodd', stroke: '#fff', lineWidth: 2, alpha: 0.6 })
    const second = renderer.stage.path(geometry, { x: 60, y: 20, stroke: '#0f0' })
    const alternate = new Path2D('M0 0l12 0l-6 12z')
    const third = renderer.stage.path(alternate, second)
    third.x = 89
    function drawReference(useStroke) {
      oracle.save()
      oracle.clearRect(0, 0, canvas.width, canvas.height)
      oracle.scale(1.5, 1.5)
      oracle.fillStyle = '#68a'
      oracle.fillRect(0, 0, 104, 60)
      oracle.save()
      oracle.translate(43, 9)
      oracle.rotate(0.35)
      oracle.scale(-1, 1)
      oracle.globalAlpha = 0.75 * 0.6
      oracle.fillStyle = gradientFor(oracle)
      oracle.fill(geometry, 'evenodd')
      if (useStroke) {
        oracle.strokeStyle = '#fff'
        oracle.lineWidth = 2
        oracle.stroke(geometry)
      }
      oracle.restore()
      if (useStroke) {
        oracle.translate(60, 20)
        oracle.strokeStyle = '#0f0'
        oracle.lineWidth = 1
        oracle.stroke(geometry)
        oracle.translate(29, 0)
        oracle.stroke(alternate)
      }
      oracle.restore()
    }

    context.strokeStyle = '#f0f'
    context.lineWidth = 8
    context.rect(0, 0, 2, 2)
    renderer.render()
    drawReference(true)
    const sharedStyles = matches()
    const hit = first.toGlobal(2, 2)
    const picksThrough = renderer.stage.hitTest(hit.x, hit.y) === background
    first.stroke = undefined
    second.visible = false
    third.visible = false
    geometry.rect(0, 25, 12, 6)
    renderer.render()
    drawReference(false)
    const editedGeometry = matches()
    const callerState = context.lineWidth === 8 && context.strokeStyle === '#ff00ff' && context.isPointInPath(1, 1)
    return { sharedStyles, picksThrough, editedGeometry, callerState }
  })
  assert.deepEqual(result, { sharedStyles: true, picksThrough: true, editedGeometry: true, callerState: true }, 'retained paths match direct native Canvas drawing without mutating caller state or intercepting input')
  console.log('2D paths: native pixel parity with shared geometry, gradients, fill holes, mirrored transforms and stroke-only nodes')
}
