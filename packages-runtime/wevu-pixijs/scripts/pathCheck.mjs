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

export async function verifyClippedContainers(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const { createTapGesture } = await import('/game.mjs')
    const canvas = document.createElement('canvas')
    const renderer = createRenderer2D(canvas)
    renderer.resize(72, 40, 1.5)

    const background = renderer.stage.rect({ width: 72, height: 40, color: '#246' })
    // 裁剪边界对齐设备像素，避免两种 Canvas 路径入口的边缘采样差异干扰比较。
    const bounds = { x: 2, y: 2, width: 18, height: 14 }
    const view = renderer.stage.group({ x: 32, y: 28, rotation: Math.PI / 2, scaleX: -1, clipRect: bounds })
    const pane = view.group({ x: 4, y: 4, clipRect: { x: 12, width: -8, height: 14 } })
    const tile = pane.rect({ x: -8, y: -4, width: 35, height: 30, color: '#e33' })
    renderer.stage.rect({ x: 62, y: 4, width: 8, height: 8, color: '#fa3' })

    const context = canvas.getContext('2d')
    const oracle = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')
    const readPixels = ctx => ctx.getImageData(0, 0, canvas.width, canvas.height).data
    function matchesDirectDrawing(clipped) {
      oracle.save()
      oracle.clearRect(0, 0, canvas.width, canvas.height)
      oracle.scale(1.5, 1.5)
      oracle.fillStyle = '#246'
      oracle.fillRect(0, 0, 72, 40)
      oracle.save()
      oracle.translate(32, 28)
      oracle.rotate(Math.PI / 2)
      oracle.scale(-1, 1)
      if (clipped) {
        const path = new Path2D()
        path.rect(2, 2, 18, 14)
        oracle.clip(path)
      }
      oracle.translate(4, 4)
      if (clipped) {
        const path = new Path2D()
        path.rect(12, 0, -8, 14)
        oracle.clip(path)
      }
      oracle.fillStyle = '#e33'
      oracle.fillRect(-8, -4, 35, 30)
      oracle.restore()
      oracle.fillStyle = '#fa3'
      oracle.fillRect(62, 4, 8, 8)
      oracle.restore()
      const reference = readPixels(oracle)
      return readPixels(context).every((value, index) => value === reference[index])
    }
    function pick(x, y) {
      const global = pane.toGlobal(x, y)
      return renderer.stage.hitTest(global.x, global.y)
    }

    context.rect(0, 0, 1, 1)
    renderer.render()
    const clipped = matchesDirectDrawing(true)
    const currentPathCleared = !context.isPointInPath(0.5, 0.5) && !context.isPointInPath(30, 24)
    const hit = pick(5, 5) === tile
    const innerMiss = pick(2, 5) === background
    const outerMiss = pick(6, 13.5) === background
    const scopedHit = pane.hitTest(9, 9) === tile
    const scopedOuterMiss = pane.hitTest(10, 17.5) === undefined
    let taps = 0
    const tap = createTapGesture({ pick: pane.hitTest.bind(pane), onTap: () => taps++ })
    tap('start', 10, 17.5, 1)
    tap('end', 10, 17.5, 1)
    tap('start', 9, 9, 1)
    bounds.height = 0
    tap('end', 9, 9, 1)
    const clippedTaps = taps
    renderer.render()
    const empty = pick(5, 5) === background
      && !readPixels(context).some((value, index) => index % 4 === 0 && value === 0xEE)
    view.clipRect = pane.clipRect = undefined
    renderer.render()
    const removed = matchesDirectDrawing(false) && pick(2, 5) === tile
    tap('start', 10, 17.5, 1)
    tap('end', 10, 17.5, 1)
    return { clipped, currentPathCleared, hit, innerMiss, outerMiss, scopedHit, scopedOuterMiss, empty, removed, clippedTaps, taps }
  })
  assert.deepEqual(result, {
    clipped: true,
    currentPathCleared: true,
    hit: true,
    innerMiss: true,
    outerMiss: true,
    scopedHit: true,
    scopedOuterMiss: true,
    empty: true,
    removed: true,
    clippedTaps: 0,
    taps: 1,
  }, 'nested transformed clips match native drawing, exclude offscreen hits, and do not clip siblings')
  console.log('2D container clipping: nested native clips match pixels and hit tests at fractional DPR')
}
