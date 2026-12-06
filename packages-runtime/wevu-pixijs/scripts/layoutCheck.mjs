import assert from 'node:assert/strict'

export async function verifyGameLayout(page) {
  const result = await page.evaluate(async () => {
    const { startMiniGame } = await import('/game.mjs')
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
      return {
        frameMode: 'on-demand',
        frame: renderer.render,
        resize(viewport) {
          renderer.resize(viewport.width, viewport.height, viewport.pixelRatio)
          marker.x = viewport.leftInset + 4
          marker.y = viewport.topInset + 4
          marker.color = '#f00'
        },
        input(kind, x, y) {
          if (kind === 'start' && renderer.stage.hitTest(x, y) === marker) {
            marker.color = '#0f0'
            invalidate()
          }
        },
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
    tap(23, 17)
    const firstHit = pixel(23, 17)
    width = 180
    resizeWindow()
    paint()
    const secondSize = [canvas.width, canvas.height]
    tap(23, 20)
    const missed = pixel(26, 20)
    tap(26, 20)
    const secondHit = pixel(26, 20)
    stop()
    return { firstSize, firstColor, firstHit, secondSize, missed, secondHit }
  })
  assert.deepEqual(result, {
    firstSize: [240, 160],
    firstColor: [255, 0, 0, 255],
    firstHit: [0, 255, 0, 255],
    secondSize: [360, 160],
    missed: [255, 0, 0, 255],
    secondHit: [0, 255, 0, 255],
  }, 'custom viewport paints the exact touch target at both scales and keeps the backing density')
  console.log('Custom game layout: rendered pixels and touch picking agree before and after a host resize')
}
