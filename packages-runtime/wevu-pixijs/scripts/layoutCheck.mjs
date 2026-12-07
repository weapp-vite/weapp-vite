import assert from 'node:assert/strict'

export async function verifyGameLayout(page) {
  const result = await page.evaluate(async () => {
    const { createTapGesture, startMiniGame } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    let width = 120
    let resizeWindow
    let press
    let release
    let frame
    const host = {
      getWindowInfo: () => ({ windowWidth: width, windowHeight: 80, pixelRatio: 2, screenTop: 10, safeArea: { top: 14, bottom: 90, left: 18, right: width } }),
      getMenuButtonBoundingClientRect: () => ({ bottom: 22 }),
      onShow() {},
      offShow() {},
      onHide() {},
      offHide() {},
      onWindowResize(callback) {
        resizeWindow = callback
      },
      offWindowResize() {},
      onTouchStart(callback) {
        press = callback
      },
      onTouchEnd(callback) {
        release = callback
      },
      onTouchMove() {},
      onTouchCancel() {},
      offTouchStart() {},
      offTouchEnd() {},
      offTouchMove() {},
      offTouchCancel() {},
    }
    const stop = startMiniGame((screen, { invalidate }) => {
      const renderer = createRenderer2D(screen)
      const marker = renderer.stage.rect({ width: 12, height: 10, color: '#f00' })
      const trim = renderer.stage.group({ pickable: false }).rect({ width: 4, height: 10, color: '#00f' })
      const prompt = renderer.stage.rect({ width: 4, height: 10, color: '#ff0' })
      const isMarker = node => node === marker
      const input = createTapGesture({
        pick: (x, y) => renderer.stage.hitTest(x, y, prompt.visible ? isMarker : undefined),
        onTap(node) {
          if (node === marker) {
            marker.color = '#0f0'
            invalidate()
          }
        },
      })
      return {
        frameMode: 'on-demand',
        frame: renderer.render,
        resize(viewport) {
          renderer.resize(viewport.width, viewport.height, viewport.pixelRatio)
          marker.x = viewport.leftInset + 4
          marker.y = viewport.topInset + 4
          marker.color = '#f00'
          trim.x = prompt.x = marker.x
          trim.y = prompt.y = marker.y
          prompt.visible = width > 150
        },
        input,
      }
    }, {
      canvas,
      host,
      clock: {
        now: () => 0,
        request(callback) {
          frame = callback
          return 1
        },
        cancel() {
          frame = undefined
        },
      },
      layout: (window, menu) => ({
        leftInset: window.safeArea.left,
        topInset: menu.bottom - window.screenTop,
        scale: window.windowWidth < 150 ? 0.5 : 1.5,
      }),
    })
    function paint() {
      const draw = frame
      frame = undefined
      draw?.()
    }
    function tap(x, y) {
      const changedTouches = [{ identifier: 1, clientX: x, clientY: y }]
      press({ changedTouches, touches: changedTouches })
      release({ changedTouches, touches: [] })
      paint()
    }
    const pixel = (x, y) => Array.from(context.getImageData(x * 2, y * 2, 1, 1).data)
    paint()
    const firstSize = [canvas.width, canvas.height]
    const firstColor = pixel(23, 17)
    const firstOverlay = pixel(21.5, 17)
    tap(21.5, 17)
    const firstHit = pixel(23, 17)
    width = 180
    resizeWindow()
    paint()
    const secondSize = [canvas.width, canvas.height]
    const secondOverlay = pixel(26, 20)
    tap(23, 20)
    const missed = pixel(32, 20)
    tap(26, 20)
    const secondHit = pixel(32, 20)
    stop()
    return { firstSize, firstColor, firstOverlay, firstHit, secondSize, secondOverlay, missed, secondHit }
  })
  assert.deepEqual(result, {
    firstSize: [240, 160],
    firstColor: [255, 0, 0, 255],
    firstOverlay: [0, 0, 255, 255],
    firstHit: [0, 255, 0, 255],
    secondSize: [360, 160],
    secondOverlay: [255, 255, 0, 255],
    missed: [255, 0, 0, 255],
    secondHit: [0, 255, 0, 255],
  }, 'native-shaped touch selects the marker through a visible non-pickable branch or a per-query filter, across scales')
  console.log('Custom game layout: visible overlays stay painted while touch reaches the intended control at both scales')
}

export async function verifyLayerOrder(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const renderer = createRenderer2D(canvas)
    renderer.resize(40, 24, 1.5)
    const { stage } = renderer
    const panel = stage.rect({ width: 10, height: 10, color: '#00f', zIndex: 5 })
    const marker = stage.rect({ width: 10, height: 10, color: '#f00' })
    const context = canvas.getContext('2d')
    function sample() {
      const hit = stage.hitTest(3, 3)
      renderer.render()
      return {
        target: hit === panel ? 'panel' : hit === marker ? 'marker' : null,
        pixel: [...context.getImageData(4, 4, 1, 1).data],
      }
    }
    const original = sample()
    stage.sortableChildren = true
    const ordered = sample()
    panel.zIndex = -2
    const demoted = sample()
    panel.zIndex = 5
    stage.sortableChildren = false
    const disabled = sample()
    return { original, ordered, demoted, disabled }
  })
  const marker = { target: 'marker', pixel: [255, 0, 0, 255] }
  assert.deepEqual(result, {
    original: marker,
    ordered: { target: 'panel', pixel: [0, 0, 255, 255] },
    demoted: marker,
    disabled: marker,
  }, 'Canvas paints the same modal or marker that hitTest selects, including before a render after changing layer depth')
  console.log('2D layer order: live zIndex and opting out agree with pixels and hit testing')
}
