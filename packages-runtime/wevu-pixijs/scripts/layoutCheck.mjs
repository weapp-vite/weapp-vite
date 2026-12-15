import assert from 'node:assert/strict'

export async function verifyGameLayout(page) {
  const result = await page.evaluate(async () => {
    const { createTapGesture, getViewportContent, startMiniGame } = await import('/game.mjs')
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    let width = 120
    let resizeWindow
    let press
    let release
    let frame
    const host = {
      getWindowInfo: () => ({
        windowWidth: width,
        windowHeight: 80,
        screenWidth: width,
        screenHeight: 100,
        pixelRatio: 2,
        screenTop: 10,
        safeArea: { top: 14, bottom: 90, left: 18, right: width - 14 },
      }),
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
      const edge = renderer.stage.rect({ width: 3, height: 10, color: '#0ff' })
      const content = { x: 0, y: 0, width: 0, height: 0 }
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
          getViewportContent(viewport, content)
          marker.x = content.x + 4
          marker.y = content.y + 4
          edge.x = content.x + content.width - edge.width
          edge.y = marker.y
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
    const firstEdge = [pixel(105, 17), pixel(110, 17)]
    tap(21.5, 17)
    const firstHit = pixel(23, 17)
    width = 180
    resizeWindow()
    paint()
    const secondSize = [canvas.width, canvas.height]
    const secondOverlay = pixel(26, 20)
    const secondEdge = [pixel(163, 20), pixel(175, 20)]
    tap(23, 20)
    const missed = pixel(32, 20)
    tap(26, 20)
    const secondHit = pixel(32, 20)
    stop()
    return { firstSize, firstColor, firstOverlay, firstHit, firstEdge, secondSize, secondOverlay, secondEdge, missed, secondHit }
  })
  assert.deepEqual(result, {
    firstSize: [240, 160],
    firstColor: [255, 0, 0, 255],
    firstOverlay: [0, 0, 255, 255],
    firstHit: [0, 255, 0, 255],
    firstEdge: [[0, 255, 255, 255], [0, 0, 0, 0]],
    secondSize: [360, 160],
    secondOverlay: [255, 255, 0, 255],
    secondEdge: [[0, 255, 255, 255], [0, 0, 0, 0]],
    missed: [255, 0, 0, 255],
    secondHit: [0, 255, 0, 255],
  }, 'native-shaped touch selects the marker through a visible non-pickable branch or a per-query filter, across scales')
  console.log('Custom game layout: host safe-area sides place real controls, with matching touch coordinates at both scales')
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

export async function verifyPivot(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const { stage, resize, render } = createRenderer2D(canvas)
    resize(100, 60, 1.5)
    const group = stage.group({
      x: 80,
      y: 30,
      pivotX: 10,
      pivotY: 4,
      rotation: Math.PI / 2,
      scaleX: -2,
      clipRect: { x: 14, y: 6, width: 8, height: 5 },
    })
    const shape = group.rect({ x: 15, y: 7, width: 12, height: 8, color: '#f00', pivotX: 4, pivotY: 2 })
    const context = canvas.getContext('2d')
    function sample(target, x, y) {
      const picked = stage.hitTest(x, y) === target
      render()
      return [picked, ...context.getImageData(Math.floor(x * 1.5), Math.floor(y * 1.5), 1, 1).data]
    }
    const visible = sample(shape, 75, 12)
    const outsideClip = sample(shape, 74, 5)
    shape.pivotX = 30
    const moved = sample(shape, 75, 12)

    const image = document.createElement('canvas')
    image.width = 12
    image.height = 8
    const imageContext = image.getContext('2d')
    imageContext.fillStyle = '#00f'
    imageContext.fillRect(0, 0, 12, 8)
    const sprite = stage.sprite(image, { x: 30, y: 40, anchorX: 0.5, pivotX: 2, pivotY: 1, rotation: Math.PI / 2 })
    const anchored = sample(sprite, 29, 33)
    sprite.pivotX = Infinity
    const resetAtOldPosition = sample(sprite, 29, 33)
    const resetAtNewPosition = sample(sprite, 29, 36)
    return { visible, outsideClip, moved, anchored, resetAtOldPosition, resetAtNewPosition }
  })
  assert.deepEqual(result, {
    visible: [true, 255, 0, 0, 255],
    outsideClip: [false, 0, 0, 0, 0],
    moved: [false, 0, 0, 0, 0],
    anchored: [true, 0, 0, 255, 255],
    resetAtOldPosition: [false, 0, 0, 0, 0],
    resetAtNewPosition: [true, 0, 0, 255, 255],
  }, 'pivoted and clipped drawing agrees with logical picking at fractional DPR')
}

export async function verifyBlendModes(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const { stage, resize, render } = createRenderer2D(canvas)
    resize(40, 20, 1.5)
    const context = canvas.getContext('2d')
    context.globalCompositeOperation = 'multiply'
    const floor = stage.rect({ width: 40, height: 20, color: '#400000' })
    const light = stage.group({ blendMode: 'lighter' })
    light.group().rect({ width: 10, height: 10, color: '#004000', alpha: 0.5 })
    light.rect({ x: 10, width: 10, height: 10, color: '#000080', blendMode: 'source-over' })
    light.rect({ x: 20, width: 10, height: 10, color: '#004000' })
    stage.rect({ x: 20, width: 10, height: 10, color: '#202020' })
    stage.rect({ x: 30, width: 10, height: 10, color: 'white', blendMode: 'destination-out', pickable: false })
    const pixel = x => [...context.getImageData(Math.floor(x * 1.5), 6, 1, 1).data]
    // 不识别的模式由原生 Canvas 忽略，继续使用父容器的模式。
    light.rect({ y: 10, width: 10, height: 10, color: '#004000', blendMode: 'unrecognized-mode' })
    render()
    const blended = { inherited: pixel(4), overridden: pixel(14), sibling: pixel(24), erased: pixel(34) }
    const inheritedAfterUnknownMode = [...context.getImageData(6, 21, 1, 1).data]
    const erasedGeometry = stage.hitTest(34, 4) === floor
    light.blendMode = undefined
    render()
    return { blended, inheritedAfterUnknownMode, erasedGeometry, reset: pixel(4), restored: context.globalCompositeOperation }
  })
  assert.deepEqual(result, {
    blended: {
      inherited: [64, 32, 0, 255],
      overridden: [0, 0, 128, 255],
      sibling: [32, 32, 32, 255],
      erased: [0, 0, 0, 0],
    },
    inheritedAfterUnknownMode: [64, 64, 0, 255],
    erasedGeometry: true,
    reset: [32, 32, 0, 255],
    restored: 'multiply',
  }, 'Canvas blend scopes inherit, override, reset and restore native state without changing geometric hits')
  console.log('2D blending: additive, source-over and erase match Canvas pixels and restore caller state')
}

export async function verifyRoundedRects(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D } = await import('/2d.mjs')
    const canvas = document.createElement('canvas')
    const { stage, resize, render } = createRenderer2D(canvas)
    resize(48, 36, 1.5)
    const context = canvas.getContext('2d')
    const floor = stage.rect({ width: 48, height: 36, color: '#f00' })
    const group = stage.group({ x: 38, y: 28, rotation: Math.PI / 2, scaleX: -1 })
    const card = group.rect({ width: 16, height: 12, color: '#00f', cornerRadius: 20 })
    const sample = (x, y) => {
      const node = stage.hitTest(x, y)
      const pixel = context.getImageData(Math.floor(x * 1.5), Math.floor(y * 1.5), 1, 1).data
      return [node === card ? 'card' : node === floor ? 'floor' : 'miss', ...pixel]
    }
    // 当前路径以设备坐标保存；在卡片之外埋入路径探针。
    context.rect(65, 44, 3, 3)
    const hadCallerPath = context.isPointInPath(66, 45)
    render()
    const clippedCorner = sample(37, 27)
    const center = sample(32, 20)
    const callerArea = sample(44, 30)
    const pathCleared = !context.isPointInPath(66, 45) && !context.isPointInPath(48, 30)
    card.hitArea = { contains: (x, y) => x >= 0 && y >= 0 && x < 16 && y < 12 }
    const override = sample(37, 27)
    card.hitArea = undefined
    card.cornerRadius = undefined
    render()
    return { clippedCorner, center, hadCallerPath, callerArea, pathCleared, override, restored: sample(37, 27) }
  })
  assert.deepEqual(result, {
    clippedCorner: ['floor', 255, 0, 0, 255],
    center: ['card', 0, 0, 255, 255],
    hadCallerPath: true,
    callerArea: ['floor', 255, 0, 0, 255],
    pathCleared: true,
    override: ['card', 255, 0, 0, 255],
    restored: ['card', 0, 0, 255, 255],
  }, 'rounded corners match Canvas pixels, respect custom hit areas, and clear the current path')
  console.log('2D corner radius: native pixels and picking agree under rotation and reflection')
}

export async function verifyAtlasResolution(page) {
  const result = await page.evaluate(async () => {
    const { createRenderer2D, loadSpriteAtlas, sliceSpriteSheet } = await import('/2d.mjs')
    const source = document.createElement('canvas')
    source.width = 16
    source.height = 10
    const ink = source.getContext('2d')
    ink.fillStyle = '#00f'
    ink.fillRect(0, 0, 16, 10)
    ink.fillStyle = '#f00'
    ink.fillRect(4, 2, 8, 6)
    const image = new Image(2, 1)
    image.src = source.toDataURL()
    await image.decode()
    let finishImage
    const decoding = new Promise((resolve) => {
      finishImage = resolve
    })
    let startedImage
    const started = new Promise((resolve) => {
      startedImage = resolve
    })
    const reads = []
    const loaders = {
      loadJson(path) {
        reads.push(path)
        return {
          meta: { scale: '2', image: 'atlas.png' },
          frames: {
            tile: { frame: { x: 4, y: 2, w: 8, h: 6 } },
            foot: { frame: { x: 4, y: 2, w: 8, h: 6 }, anchor: { x: 0.5, y: 1 } },
          },
        }
      },
      loadImage(_path, options) {
        if (options?.signal) {
          startedImage()
        }
        return decoding
      },
    }
    const controller = new AbortController()
    const abandoned = loadSpriteAtlas(['atlas.json', 'backup.json'], loaders, { signal: controller.signal })
      .then(() => 'unexpected success', reason => reason)
    const live = loadSpriteAtlas('atlas.json', loaders)
    await started
    controller.abort('left scene')
    const canceled = await abandoned
    finishImage(image)
    const atlas = await live
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    const renderer = createRenderer2D(canvas)
    const sprite = renderer.stage.sprite(atlas.image, { x: 2, y: 1, frame: atlas.frame('tile') })
    const defaultGeometry = [1, 2].map((ratio) => {
      renderer.resize(24, 16, ratio)
      renderer.render()
      const pixel = (x, y) => [...context.getImageData(x * ratio, y * ratio, 1, 1).data]
      return { inside: pixel(4, 2), outside: pixel(7, 3), pickedOutside: renderer.stage.hitTest(7, 3) === sprite }
    })
    sprite.width = 8
    renderer.render()
    const geometry = {
      defaultGeometry,
      sheetFrame: sliceSpriteSheet(image, 2, 2)[3].frame,
      explicitWidth: [...context.getImageData(14, 6, 1, 1).data],
      explicitHeightNotApplied: [...context.getImageData(14, 8, 1, 1).data],
      pickedWithExplicitWidth: renderer.stage.hitTest(7, 3) === sprite,
    }
    sprite.width = undefined
    sprite.x = 10
    sprite.y = 8
    sprite.frame = atlas.frame('foot')
    renderer.render()
    const sample = (x, y) => ({
      color: [...context.getImageData(x * 2, y * 2, 1, 1).data],
      picked: renderer.stage.hitTest(x, y) === sprite,
    })
    const anchored = { above: sample(9, 7), below: sample(10, 8) }
    sprite.anchorX = 0
    renderer.render()
    const overridden = { left: sample(9, 7), right: sample(11, 7), below: sample(10, 8) }
    renderer.stage.removeChild(sprite)
    renderer.stage.sprite(image, { width: 20, height: 12, slice: { left: 2, right: 2, top: 1, bottom: 1 } })
    renderer.render()
    const slicedImage = { center: sample(10, 6).color, corner: sample(0, 0).color }
    // 放大元素后，源图外的裁剪框仍不能命中。
    image.width = 64
    image.height = 32
    renderer.stage.sprite(image, { x: 22, frame: { x: 16, y: 0, width: 2, height: 2 } })
    renderer.render()
    const outsideSource = sample(22, 0).color
    const pickedOutsideSource = renderer.stage.hitTest(22, 0) !== undefined
    return { ...geometry, anchored, overridden, slicedImage, outsideSource, pickedOutsideSource, canceled, reads }
  })
  const logicalTile = { inside: [255, 0, 0, 255], outside: [0, 0, 0, 0], pickedOutside: false }
  const hit = { color: [255, 0, 0, 255], picked: true }
  const miss = { color: [0, 0, 0, 0], picked: false }
  assert.deepEqual(result, {
    canceled: 'left scene',
    reads: ['atlas.json', 'atlas.json'],
    defaultGeometry: [logicalTile, logicalTile],
    sheetFrame: { x: 8, y: 5, width: 8, height: 5 },
    explicitWidth: [255, 0, 0, 255],
    explicitHeightNotApplied: [0, 0, 0, 0],
    pickedWithExplicitWidth: true,
    anchored: { above: hit, below: miss },
    overridden: { left: miss, right: hit, below: miss },
    slicedImage: { center: [255, 0, 0, 255], corner: [0, 0, 255, 255] },
    outsideSource: [0, 0, 0, 0],
    pickedOutsideSource: false,
  }, 'canceling one atlas leaves the other able to draw and pick the shared decoded image')
  console.log('2D atlas: cropped PNG keeps decoded dimensions, logical sizing, and picking after HTML resizing')
}

export async function verifySlicedSprites(page) {
  const result = await page.evaluate(async () => {
    const { createRasterLayer2D, createRenderer2D } = await import('/2d.mjs')
    const source = document.createElement('canvas')
    source.width = 8
    source.height = 6
    const ink = source.getContext('2d')
    const colors = ['#f00', '#0f0', '#00f', '#ff0', '#fff', '#0ff', '#f0f', '#000', '#888']
    let i = 0
    for (const [y, h] of [[0, 1], [1, 4], [5, 1]]) {
      for (const [x, w] of [[0, 2], [2, 4], [6, 2]]) {
        ink.fillStyle = colors[i++]
        ink.fillRect(x, y, w, h)
      }
    }
    const atlas = document.createElement('canvas')
    atlas.width = 10
    atlas.height = 12
    const packed = atlas.getContext('2d')
    packed.translate(7, 2)
    packed.rotate(Math.PI / 2)
    packed.drawImage(source, 0, 0)

    const canvas = document.createElement('canvas')
    const renderer = createRenderer2D(canvas, { scaleMode: 'nearest' })
    renderer.resize(38, 22, 2)
    const context = canvas.getContext('2d')
    const panel = renderer.stage.sprite(atlas, {
      x: 18,
      y: 10,
      width: 26,
      height: 14,
      anchorX: 0.5,
      anchorY: 0.5,
      frame: {
        x: 1,
        y: 2,
        width: 6,
        height: 8,
        rotated: true,
        resolution: 2,
        trim: { offsetX: 2, offsetY: 2, originalWidth: 12, originalHeight: 10 },
      },
      slice: { left: 4, right: 4, top: 3, bottom: 3 },
    })
    renderer.render()
    const pixel = (x, y) => [...context.getImageData(x * 2, y * 2, 1, 1).data]
    const patches = [4, 10, 15.5].flatMap(y => [6.5, 18, 29.5].map(x => pixel(x, y)))

    const surface = document.createElement('canvas')
    const layer = createRasterLayer2D(surface, { scaleMode: 'linear' })
    layer.resize(20, 2)
    const surfaceContext = surface.getContext('2d')
    surfaceContext.imageSmoothingEnabled = false
    layer.stage.sprite(source, { frame: { x: 1, y: 0, width: 2, height: 1 }, width: 20, height: 2 })
    layer.render()
    const [r, g] = surfaceContext.getImageData(9, 0, 1, 1).data
    return {
      patches,
      leftMargin: pixel(5.5, 10),
      topMargin: pixel(18, 3.5),
      hitMargin: renderer.stage.hitTest(5.5, 10) === panel,
      hitBeyond: renderer.stage.hitTest(31, 10) !== undefined,
      restoredNearest: context.imageSmoothingEnabled,
      restoredLinear: surfaceContext.imageSmoothingEnabled,
      linearMixedColors: r > 0 && g > 0,
    }
  })
  assert.deepEqual(result, {
    patches: [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [255, 255, 255, 255],
      [0, 255, 255, 255],
      [255, 0, 255, 255],
      [0, 0, 0, 255],
      [136, 136, 136, 255],
    ],
    leftMargin: [0, 0, 0, 0],
    topMargin: [0, 0, 0, 0],
    hitMargin: true,
    hitBeyond: false,
    restoredNearest: true,
    restoredLinear: false,
    linearMixedColors: true,
  }, 'nine-slice preserves the orientation, margins, and logical border widths of a trimmed, rotated @2x frame')
  console.log('2D nine-slice: nine real pixel regions from a rotated, trimmed @2x atlas preserve the original margins and hits')
}
