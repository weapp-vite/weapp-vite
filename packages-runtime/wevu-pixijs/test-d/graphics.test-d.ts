import type { CanvasTarget, GraphicsSceneAssets, GraphicsTouchBinding, LoadAssetBundle, SceneSize, WeappCanvasNode, WeappCanvasSurface } from '@wevu/pixijs'
import type { CanvasPath2D, ClipRect2D, Container2D, HitArea2D, HitFilter2D, HitTarget2D, Image2D, Node2D, Path2DNode, Point2D, RasterLayer2D, SpriteAnimation2D, SpriteAtlas2D, SpriteAtlasFrame2D, SpriteAtlasPack2D, SpriteFrame2D, SpriteFrameTrim2D, Text2D } from '@wevu/pixijs/2d'
import type { BoxHit3D, Camera3D, CanvasRenderer3D, Mesh3D, PickProjectedOptions, Plane3D, Plane3DOptions, Renderer3D, Scene3D, ScreenPoint3D, WorldPlane3D } from '@wevu/pixijs/3d'
import type { CanvasCaptureTarget, CreateMiniGame, MiniGame, MiniGameAbortController, MiniGameAcceleration, MiniGameAccelerometerHost, MiniGameAssetByteRange, MiniGameAudioInterruptionHost, MiniGameDownloadProgress, MiniGameEntry, MiniGameFileSystemHost, MiniGameGamepads, MiniGameHost, MiniGameImageLoader, MiniGameMouseButtonEvent, MiniGameMouseMoveEvent, MiniGameTouchDetails, MiniGameViewport, MiniGameWheelEvent, OffscreenCanvasOptions, ResolveMiniGameLayout, SwipeDirection, ViewportContentRect } from '@wevu/pixijs/game'
import * as graphicsRoot from '@wevu/pixijs'
import { createRasterLayer2D, createRenderer2D, createSpriteAnimation, createSpriteAtlas, loadSpriteAtlas, Rect2D, sliceSpriteSheet, Sprite2D } from '@wevu/pixijs/2d'
import { createBoxGeometry, createProjection3D, createRenderer3D, createScene3D } from '@wevu/pixijs/3d'
import { animateProgress, captureCanvas, createAnimationSlot, createCubicBezierEasing, createDragGesture, createFixedStep, createFlickGesture, createGameAbortController, createKeyframeTrack, createPinchGesture, createStepsEasing, createSwipeGesture, createTapGesture, createVectorKeyframeTrack, getViewportContent, loopProgress, startAlipayGame, startBaiduGame, startContainerGame, startDouyinGame, startJdGame, startMiniGame, startWebGame, startXiaohongshuGame } from '@wevu/pixijs/game'
import { expectAssignable, expectError, expectType } from 'tsd'

// @ts-expect-error 共享运行器不是公开 API，不能通过类型通配导出。
export type { startHostedGame } from '@wevu/pixijs/game'

const { createGraphicsPage, createWeappOffscreenCanvas, getWeappCanvas, useGraphicsPage } = graphicsRoot

declare const portableGame: CreateMiniGame
declare const portableScreen: CanvasTarget
expectType<() => void>(startAlipayGame(portableGame))
expectType<() => void>(startAlipayGame(portableGame, { canvas: portableScreen }))
expectError(startAlipayGame(portableGame, portableScreen))
expectType<() => void>(startBaiduGame(portableGame))
expectType<() => void>(startBaiduGame(portableGame, { canvas: portableScreen }))
expectError(startBaiduGame(portableGame, portableScreen))
expectType<() => void>(startContainerGame(portableGame, { canvas: portableScreen, maxCachedImages: 2 }))
expectType<() => void>(startContainerGame(portableGame, { imageSources: { 'assets/fleet.png': 'data:image/png;base64,AAAA' } }))
expectError(startContainerGame(portableGame, { imageSources: { 'assets/fleet.png': 42 } }))
expectError(startContainerGame(portableGame, portableScreen))
expectError(graphicsRoot.startContainerGame)
const flick = createFlickGesture({ onFlick: (dx, dy, id) => expectType<number>(dx + dy + id) })
expectAssignable<NonNullable<MiniGame['input']>>(flick)
expectType<void>(flick.reset())
expectError(createFlickGesture({ onFlick() {}, maxDurationMs: '250' }))
expectType<() => void>(startDouyinGame(portableGame))
expectType<() => void>(startDouyinGame(portableGame, { canvas: portableScreen }))
expectType<() => void>(startDouyinGame(portableGame, { maxCachedImages: 16, maxCachedImageBytes: 4 * 1024 ** 2 }))
expectError(startDouyinGame(portableGame, { maxCachedImages: '16' }))
expectError(startDouyinGame(portableGame, portableScreen))
expectType<typeof startDouyinGame>(startJdGame)
expectType<() => void>(startJdGame(portableGame))
expectType<() => void>(startJdGame(portableGame, { canvas: portableScreen }))
expectError(startJdGame(portableGame, portableScreen))
expectError(startJdGame(portableGame, { canvas: '#canvas' }))
expectError(graphicsRoot.startJdGame)
expectType<typeof startDouyinGame>(startXiaohongshuGame)
expectType<() => void>(startXiaohongshuGame(portableGame, { canvas: portableScreen }))
expectError(startXiaohongshuGame(portableGame, portableScreen))
expectError(graphicsRoot.startXiaohongshuGame)

expectAssignable<MiniGameFileSystemHost>({ getFileSystemManager: wx.getFileSystemManager })
declare function legacyTextRead(options: { filePath: string, encoding: 'utf8', success: (result: { data: string | ArrayBuffer }) => void, fail: (error: unknown) => void }): void
expectAssignable<MiniGameFileSystemHost>({ getFileSystemManager: () => ({ readFile: legacyTextRead }) })
expectAssignable<MiniGameFileSystemHost>({
  getFileSystemManager: () => ({
    readFile({ encoding }) {
      expectType<'utf8'>(encoding)
    },
  }),
})
expectAssignable<MiniGameAccelerometerHost>({
  startAccelerometer: wx.startAccelerometer,
  stopAccelerometer: wx.stopAccelerometer,
  onAccelerometerChange: wx.onAccelerometerChange,
  offAccelerometerChange: wx.offAccelerometerChange,
})
expectAssignable<MiniGameAudioInterruptionHost>({
  onAudioInterruptionBegin: wx.onAudioInterruptionBegin,
  offAudioInterruptionBegin: wx.offAudioInterruptionBegin,
  onAudioInterruptionEnd: wx.onAudioInterruptionEnd,
  offAudioInterruptionEnd: wx.offAudioInterruptionEnd,
})
expectError<MiniGame['accelerometer']>({ interval: 20, onSample() {} })

expectAssignable<NonNullable<MiniGame['input']>>(createDragGesture({
  onDrag(dx, dy, pointerId) {
    expectType<number>(dx + dy + pointerId)
  },
  onTap(x, y, pointerId) {
    expectType<number>(x + y + pointerId)
  },
}))
expectError(createDragGesture({ threshold: '8', onDrag() {} }))

const physics = createFixedStep(seconds => expectType<number>(seconds), { step: 1 / 30, maxSteps: 4 })
expectType<number>(physics.advance(0.08))
expectType<void>(physics.reset())
expectError(physics.advance('16ms'))
expectError(createFixedStep(() => {}, { step: '16ms' }))

expectAssignable<NonNullable<MiniGame['input']>>(createTapGesture({
  pick: x => x < 100 ? 'confirm' as const : undefined,
  onPressChange(target, pressed, pointerId) {
    expectType<'confirm'>(target)
    expectType<boolean>(pressed)
    expectType<number>(pointerId)
  },
  onTap(target, x, y, pointerId) {
    expectType<'confirm'>(target)
    expectType<number>(x + y + pointerId)
  },
}))
expectError(createTapGesture({ threshold: '8', pick: () => 'confirm', onTap() {} }))

expectAssignable<NonNullable<MiniGame['touchInput']>>(createPinchGesture({
  singleInput: createDragGesture({ onDrag() {} }),
  onPinch(scale, centerX, centerY) {
    expectType<number>(scale + centerX + centerY)
  },
}))
expectAssignable<NonNullable<MiniGame['touchInput']>>(createPinchGesture({
  onTransform(scale, centerX, centerY, rotationDelta) {
    expectType<number>(scale + centerX + centerY + rotationDelta)
  },
}))
const sharedPinchOptions = { onPinch(_scale: number) {}, onTransform() {} }
expectAssignable<NonNullable<MiniGame['touchInput']>>(createPinchGesture(sharedPinchOptions))

declare const canvas: WechatMiniprogram.Canvas
declare const component: WechatMiniprogram.Component.TrivialInstance

expectType<Promise<WeappCanvasSurface>>(getWeappCanvas(wx.createSelectorQuery(), '#scene'))
expectType<Promise<WeappCanvasSurface>>(getWeappCanvas(wx.createSelectorQuery().in(component), '#scene'))
expectAssignable<CanvasTarget>(canvas)
const weappOffscreen = createWeappOffscreenCanvas({ type: '2d', width: 160, height: 100, compInst: component })
expectType<WeappCanvasNode | undefined>(weappOffscreen)
expectError(createWeappOffscreenCanvas({ type: 'webgl2' }))
if (weappOffscreen) {
  expectType<RasterLayer2D>(createRasterLayer2D(weappOffscreen))
  expectType<string>(weappOffscreen.createImage().src)
}
const raster = createRasterLayer2D(canvas)
expectType<RasterLayer2D>(createRasterLayer2D(canvas, { scaleMode: 'nearest' }))
expectType<RasterLayer2D>(raster)
expectType<Sprite2D>(raster.sprite)
expectType<Container2D>(raster.stage)
expectAssignable<CanvasCaptureTarget>(canvas)
expectType<Promise<string>>(captureCanvas(canvas, {
  viewport: { width: 360, height: 720 },
  frame: { x: 20, y: 30, width: 280, height: 200 },
  output: { width: 500, height: 400 },
}))
declare const douyinCanvas: {
  width: number
  height: number
  toTempFilePath: (options?: {
    fileType?: string
    success?: (result: { errMsg: string }) => void
    fail?: (error: { errMsg: string }) => void
  }) => void
}
expectType<Promise<string>>(captureCanvas(douyinCanvas))
declare const customNativeCapture: CanvasCaptureTarget
customNativeCapture.toTempFilePath?.({
  x: 0,
  y: 0,
  width: 20,
  height: 20,
  destWidth: 20,
  destHeight: 20,
  success: result => expectType<string>(result.tempFilePath),
  fail() {},
})
expectError(captureCanvas(canvas, { format: 'webp' }))
expectAssignable<CanvasTarget>(document.createElement('canvas'))
expectType<Promise<Blob>>(captureCanvas(document.createElement('canvas'), { as: 'blob' }))
expectType<Promise<Blob>>(captureCanvas(new OffscreenCanvas(64, 32), { as: 'blob' }))
expectType<Promise<string>>(captureCanvas(canvas, { as: 'data-url' }))
expectType<Promise<string>>(captureCanvas(document.createElement('canvas'), { as: 'data-url' }))
expectType<Promise<string>>(captureCanvas(canvas, { as: 'data-url', output: { width: 16, height: 8 } }))
declare const captureContext: Parameters<CreateMiniGame>[1]
expectType<Promise<string>>(captureCanvas(canvas, {
  as: 'data-url',
  frame: { x: 0, y: 0, width: 32, height: 32 },
  output: { width: 16, height: 16 },
  createOffscreenCanvas: captureContext.createOffscreenCanvas,
}))
expectError(captureCanvas(canvas, { as: 'data-url', output: { width: '16px', height: 8 } }))
expectError(captureCanvas(canvas, { as: 'data-url', format: 'jpg' }))
declare const createGame: CreateMiniGame
expectType<() => void>(startWebGame(createGame, { canvas: document.createElement('canvas'), maxCachedImages: 16 }))
expectError(startWebGame(createGame, { canvas: document.createElement('canvas'), maxCachedImageBytes: '8MB' }))
expectError(startWebGame(createGame, document.createElement('canvas')))
expectError(startWebGame(createGame, { canvas }))
expectError(startWebGame(createGame))

const flat = createRenderer2D(canvas)
expectType<Container2D>(createRenderer2D(canvas, { scaleMode: 'linear' }).stage)
expectError(createRenderer2D(canvas, { scaleMode: 'cubic' }))
expectType<Container2D>(flat.stage)
const polygon = flat.stage.polygon([0, 0, 10, 0, 10, 10], { color: '#fea' })
expectAssignable<Node2D>(polygon)
expectType<number[]>(polygon.points)
expectError(flat.stage.polygon([0, 1, 2, 3], {}))
const projection = createProjection3D(240, 160, { position: [1, 2, 5] })
expectType<number | undefined>(projection.project([0, 0, 0])?.scale)
expectType<[number, number, number] | null>(projection.unprojectToPlane(20, 30, { point: [0, 0, 0], normal: [0, 1, 0] }))
projection.projectBox({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, (index, a) => {
  expectType<number>(index)
  expectType<number>(a.x)
})
const pointOut: Point2D = { x: 0, y: 0 }
expectType<Point2D | undefined>(flat.stage.toLocal(5, 10, pointOut))
expectType<Point2D>(flat.stage.toGlobal(5, 10))
expectError(flat.stage.toLocal(5, 10, { x: 0 }))
flat.stage.addChild(new Rect2D(20, 10, '#eee'))
flat.stage.addChild(new Sprite2D(canvas.createImage()))
expectError(flat.stage.addChild({ x: 1, y: 2 }))
declare const nativePath: WechatMiniprogram.Path2D
expectAssignable<CanvasPath2D>(nativePath)
expectType<Path2DNode>(flat.stage.path(nativePath, { fill: '#fea', fillRule: 'evenodd', lineWidth: 2 }))
expectType<Path2DNode>(flat.stage.path(new Path2D(), { stroke: '#fff' }))
expectError(flat.stage.path(nativePath, { fillRule: 'odd' }))
declare const miniGamePath: WechatMinigame.Path2D
expectType<Path2DNode>(flat.stage.path(miniGamePath, { stroke: '#fff' }))
expectError(flat.stage.path({}, { fill: '#fea' }))

getWeappCanvas(wx.createSelectorQuery(), '#scene').then(({ node }) => {
  const image = node.createImage()
  image.onload = () => flat.stage.addChild(new Sprite2D(image))
  image.src = '/assets/icon.png'
})

const space = createRenderer3D(canvas)
const mesh = space.createMesh(createBoxGeometry())
expectType<Mesh3D>(mesh)
expectType<number | undefined>(mesh.alpha)
mesh.alpha = 0.45
mesh.alpha = undefined
expectType<Mesh3D>(space.createMesh(createBoxGeometry(), { alpha: 0.5 }))
expectError(space.createMesh(createBoxGeometry(), { alpha: '50%' }))
expectType<Mesh3D>(space.createBox({ alpha: 0.35 }))
expectError(space.createBox({ alpha: '35%' }))
expectAssignable<Camera3D>({ position: [0, 0, 5], target: [0, 0, 0] })
space.render([mesh], { position: [0, 3, 5] })
const labeledBox = Object.assign(space.createBox(), { action: 'rotate' as const })
expectType<typeof labeledBox | undefined>(space.pickBox(20, 30, [labeledBox] as const))
const boxHit: BoxHit3D = { point: [0, 0, 0], depth: 0 }
expectType<typeof labeledBox | undefined>(space.pickBox(20, 30, [labeledBox] as const, undefined, boxHit))
expectError(space.pickBox(20, 30, [labeledBox], undefined, { point: [0, 0], depth: 0 }))
expectError(space.pickBox(20, 30, [flat.stage]))
const actionPoint = { action: 'interact', anchor: [0, 1, 0] } as const
expectType<typeof actionPoint | undefined>(space.pickProjected(20, 30, [actionPoint], target => target.anchor, { radius: 28 }))
expectType<typeof actionPoint | undefined>(space.pickProjected(20, 30, [actionPoint], target => target.anchor, {
  radiusOf: target => target.action === 'interact' ? 28 : undefined,
}))
declare function legacyPickProjected<T>(x: number, y: number, candidates: readonly T[], pointOf: (candidate: T) => readonly [number, number, number] | undefined, options?: PickProjectedOptions): T | undefined
const legacyProjectedPicker: CanvasRenderer3D['pickProjected'] = legacyPickProjected
expectType<typeof actionPoint | undefined>(legacyProjectedPicker(20, 30, [actionPoint], target => target.anchor, { radius: 28 }))
expectError(space.pickProjected(20, 30, [actionPoint], target => target.anchor, { radiusOf: () => '28' }))
expectType<typeof actionPoint | undefined>(space.pickProjected(20, 30, [actionPoint], () => undefined))
expectError(space.pickProjected(20, 30, [actionPoint], () => [0, 1]))
expectError(space.pickProjected(20, 30, [actionPoint], target => target.anchor, { radius: '28' }))
const ground: WorldPlane3D = { point: [0, 0, 0], normal: [0, 1, 0] }
const groundHit: [number, number, number] = [0, 0, 0]
expectType<[number, number, number] | null>(space.unprojectToPlane(20, 30, ground, undefined, groundHit))
expectError(space.unprojectToPlane(20, 30, { point: [0, 0, 0], normal: [0, 1] }))
expectError(space.createMesh([0, 0, 0]))
expectError(space.render([flat.stage]))
const nativeTexture = canvas.createImage()
const textured = space.createMesh(createBoxGeometry(), { uvs: new Float32Array(72), texture: nativeTexture, alpha: 0.5 })
textured.texture = undefined
textured.texture = nativeTexture
expectError(space.createMesh(createBoxGeometry(), { texture: nativeTexture }))
expectError(space.createBox({ texture: 'assets/roof.png' }))
expectType<Mesh3D>(space.createMesh(createBoxGeometry(), { uvs: new Float32Array(72), texture: nativeTexture, alphaCutoff: 0.5 }))
expectType<Mesh3D>(createScene3D(canvas).box({ texture: nativeTexture, alphaCutoff: 0.5 }))
expectError(space.createMesh(createBoxGeometry(), { alphaCutoff: 0.5 }))
expectError(space.createBox({ alphaCutoff: '50%' }))
const sign = { width: 2, height: 1, texture: nativeTexture, alphaCutoff: 0.5 } satisfies Plane3DOptions
expectType<Plane3D>(space.createPlane(sign))
expectType<Plane3D>(createScene3D(canvas).plane(sign))
expectType<Plane3D>(createScene3D(canvas).plane())
expectError(space.createPlane({ width: '2' }))
expectError(createScene3D(canvas).plane({ texture: 'assets/roof.png' }))
expectAssignable<Renderer3D>(createRenderer3D(canvas, { contextRecovery: true }))
expectType<Scene3D>(createScene3D(canvas, { transparentSort: 'back-to-front' }))
expectAssignable<Renderer3D>(createRenderer3D(canvas, { transparentSort: 'input' }))
expectError(createRenderer3D(canvas, { transparentSort: 'distance' }))
expectType<Scene3D>(createScene3D(canvas, { scaleMode: 'nearest' }))
expectError(createRenderer3D(canvas, { scaleMode: 'cubic' }))
const { pickProjected: _pickProjected, ...rendererWithoutProjectedPicking } = space
expectAssignable<Renderer3D>(rendererWithoutProjectedPicking)
expectType<Scene3D>(createScene3D(canvas, {
  contextRecovery: {
    subscribe(lost, restored) {
      expectType<() => void>(lost)
      expectType<() => void>(restored)
      return () => {}
    },
    onRestored() {},
  },
}))
expectError(createRenderer3D(canvas, { contextRecovery: { subscribe() {} } }))

expectType<Rect2D>(flat.stage.group({ x: 50 }).rect({ width: 20, height: 10, color: '#fff' }))
expectType<Sprite2D>(flat.stage.sprite(canvas.createImage(), { alpha: 0.5 }))
const area: HitArea2D = { contains: (x, y) => x * x + y * y < 100 }
expectType<Rect2D>(flat.stage.rect({ width: 20, height: 10, color: '#fff', hitArea: area }))
expectType<Sprite2D>(flat.stage.sprite(canvas.createImage(), { hitArea: area }))
expectType<Rect2D | Sprite2D | undefined>(flat.stage.hitTest(3, 9))
const visibleEffects = flat.stage.group({ pickable: false })
expectType<boolean | undefined>(visibleEffects.pickable)
visibleEffects.pickable = true
expectType<Sprite2D>(flat.stage.sprite(canvas.createImage(), { pickable: false }))
const sortedPanels = flat.stage.group({ sortableChildren: true, zIndex: 2 })
expectType<boolean>(sortedPanels.sortableChildren)
expectType<number>(sortedPanels.zIndex)
sortedPanels.zIndex = -0.5
expectError(flat.stage.group({ sortableChildren: 'always' }))
expectError(flat.stage.sprite(canvas.createImage(), { zIndex: 'front' }))
const hinge = flat.stage.group({ x: 40, pivotX: 12, pivotY: 8 })
expectType<number | undefined>(hinge.pivotX)
hinge.pivotY = undefined
expectError(flat.stage.sprite(canvas.createImage(), { pivotX: '50%' }))
const lights = flat.stage.group({ blendMode: 'lighter' })
expectType<GlobalCompositeOperation | undefined>(lights.blendMode)
lights.blendMode = undefined
expectType<Sprite2D>(flat.stage.sprite(canvas.createImage(), { blendMode: 'destination-out' }))
expectError(flat.stage.group({ blendMode: 'add' }))
const rounded = flat.stage.rect({ width: 40, height: 24, color: '#628', cornerRadius: 8 })
expectType<number | undefined>(rounded.cornerRadius)
rounded.cornerRadius = undefined
expectError(flat.stage.rect({ width: 40, height: 24, color: '#628', cornerRadius: '8px' }))
const acceptsSprite: HitFilter2D = node => node instanceof Sprite2D
expectType<HitTarget2D | undefined>(flat.stage.hitTest(3, 9, acceptsSprite))
const pick2D = flat.stage.hitTest.bind(flat.stage)
expectAssignable<NonNullable<MiniGame['input']>>(createTapGesture({
  pick: pick2D,
  onTap: target => expectType<HitTarget2D>(target),
}))
expectError(flat.stage.group({ pickable: 'none' }))
const mapBounds: ClipRect2D = { width: 320, height: 180 }
const clippedMap = flat.stage.group({ x: 16, clipRect: mapBounds })
expectType<ClipRect2D | undefined>(clippedMap.clipRect)
clippedMap.clipRect = undefined
expectError(flat.stage.group({ clipRect: { width: 100 } }))
expectError(flat.stage.rect({ width: 8, height: 8, color: '#000', clipRect: mapBounds }))
expectError(flat.stage.hitTest(3, 9, () => 'yes'))
const counter = flat.stage.text(0, { font: '20px sans-serif', align: 'right', baseline: 'middle', maxWidth: 100 })
expectType<Text2D>(counter)
expectAssignable<Node2D>(counter)
counter.text = '10'
flat.stage.removeChild(counter)
expectError(flat.stage.text('status', { align: 'middle' }))
expectType<Text2D>(flat.stage.text('关卡\n就绪', { lineHeight: 24 }))
expectError(flat.stage.text('关卡\n就绪', { lineHeight: '24px' }))
expectError(flat.stage.sprite(canvas.createImage(), { hitArea: { contains: () => 'yes' } }))
const centeredSprite = flat.stage.sprite(canvas.createImage(), { anchorX: 0.5, anchorY: 1 })
expectType<number>(centeredSprite.anchorX)
centeredSprite.anchorY = 1.25
centeredSprite.anchorY = undefined
expectType<number>(centeredSprite.anchorY)
expectError(flat.stage.sprite(canvas.createImage(), { anchorX: 'center' }))
const atlas = canvas.createImage()
const atlasSprite = flat.stage.sprite(atlas, { frame: { x: 32, y: 0, width: 32, height: 32 } })
expectType<Sprite2D>(flat.stage.sprite(atlas, { width: 100, height: 40, slice: { left: 8, right: 8 } }))
expectError(flat.stage.sprite(atlas, { slice: { bottom: '8px' } }))
const flipbook = createSpriteAnimation(atlasSprite, sliceSpriteSheet(atlas, 4), { fps: 16, loop: false, invalidate() {} })
expectType<SpriteAnimation2D>(flipbook)
expectType<number>(flipbook.animationSpeed)
flipbook.animationSpeed = -0.5
expectError(flipbook.animationSpeed = 'reverse')
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, sliceSpriteSheet(atlas, 4), { animationSpeed: 0 }))
expectType<void>(flipbook.setFrames(sliceSpriteSheet(atlas, 2)))
expectError(flipbook.setFrames([{ duration: '60ms' }]))
expectType<void>(flipbook.playFrames(sliceSpriteSheet(atlas, 2), 1))
expectError(flipbook.playFrames(sliceSpriteSheet(atlas, 2), '1'))
expectType<void>(flipbook.seekProgress(0.35))
expectError(flipbook.seekProgress('35%'))
createSpriteAnimation(atlasSprite, sliceSpriteSheet(atlas, 2), { onLoop() {} })
expectError(createSpriteAnimation(atlasSprite, sliceSpriteSheet(atlas, 2), { onLoop: 'loop' }))
const namedAtlas = createSpriteAtlas(atlas, { frames: { idle: { frame: { x: 1, y: 2, w: 3, h: 4 } } } }, { resolution: 2 })
expectType<SpriteAtlasPack2D>(namedAtlas)
expectAssignable<SpriteAtlas2D>({ image: atlas, frame: namedAtlas.frame, animation: namedAtlas.animation })
expectType<SpriteFrame2D>(namedAtlas.frame('idle'))
expectType<readonly SpriteAtlasPack2D[]>(namedAtlas.linkedSheets)
expectType<SpriteAtlasFrame2D>(namedAtlas.frameSource('idle'))
expectType<Image2D>(namedAtlas.frameSource('idle').image)
expectType<SpriteFrame2D>(namedAtlas.frameSource('idle').frame)
const framedPlane = space.createPlane({ texture: namedAtlas.image, frame: namedAtlas.frame('idle') })
expectType<Plane3D>(framedPlane)
expectType<Plane3D>(createScene3D(canvas).plane({ texture: namedAtlas.image, frame: namedAtlas.frame('idle') }))
expectType<void>(framedPlane.setFrame(namedAtlas.frame('idle')))
expectType<void>(framedPlane.setFrame())
expectType<void>(framedPlane.setFrame(namedAtlas.frame('idle'), namedAtlas.image))
expectType<void>(framedPlane.setFrame(undefined, null))
expectError(framedPlane.setFrame('idle'))
expectError(space.createPlane({ texture: atlas, frame: 'idle' }))
expectError(space.createPlane({ frame: namedAtlas.frame('idle') }))
expectType<SpriteFrameTrim2D | undefined>(namedAtlas.frame('idle').trim)
expectType<number | undefined>(namedAtlas.frame('idle').resolution)
expectType<Readonly<Point2D> | undefined>(namedAtlas.frame('idle').anchor)
expectType<Sprite2D>(flat.stage.sprite(atlas, {
  frame: { x: 0, y: 0, width: 8, height: 6, rotated: true, trim: { offsetX: 3, offsetY: 2, originalWidth: 16, originalHeight: 16 } },
}))
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step')))
expectType<SpriteAnimation2D>(createSpriteAnimation(framedPlane, namedAtlas.animation('step')))
expectType<void>(createSpriteAnimation(framedPlane, namedAtlas.animation('step')).playFrames(namedAtlas.animation('step')))
expectType<void>(createSpriteAnimation(framedPlane, namedAtlas.animation('step')).seekProgress(0.5))
declare const animationContext: Parameters<CreateMiniGame>[1]
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), { ticker: animationContext }))
expectType<SpriteAnimation2D>(createSpriteAnimation(framedPlane, namedAtlas.animation('step'), { ticker: animationContext }))
expectError(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), { ticker: { invalidate() {} } }))
expectError(createSpriteAnimation(space.createBox(), namedAtlas.animation('step')))
expectType<number | undefined>(namedAtlas.animation('step')[0]?.duration)
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), { fps: 24, useFrameDurations: false }))
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), {
  onFrameChange(index) { expectType<number>(index) },
}))
expectError(namedAtlas.frame = () => ({ x: 0, y: 0, width: 1, height: 1 }))
expectError(namedAtlas.animation = () => [])
expectType<boolean>(flipbook.update(0.06))
expectType<void>(flipbook.play(1))
expectError(flipbook.seek('last'))
expectError(createSpriteAnimation(atlasSprite, [{ duration: 'fast' }]))
expectError(createSpriteAnimation(atlasSprite, [{ duration: 0.1 }], { invalidate: true }))
expectError(createSpriteAnimation(atlasSprite, [{ duration: 0.1 }], { onFrameChange: true }))
expectType<Rect2D | Sprite2D | undefined>(flat.stage.hitTest(10, 10))
const scene = createScene3D(canvas)
expectType<boolean>(scene.updateTexture(canvas))
expectType<boolean>(space.updateTexture(nativeTexture))
expectError(scene.updateTexture('texture.png'))
expectType<Mesh3D>(scene.box({ color: 0x123456, size: [1, 2, 3] }))
expectType<Mesh3D>(scene.box({ color: 0xFFFFFF, texture: nativeTexture }))
expectError(scene.box({ size: [1, 2] }))
expectType<ScreenPoint3D | null>(scene.project([1, 2, 3]))
expectType<[number, number, number] | null>(scene.unprojectToPlane(20, 30, ground, groundHit))
expectError(scene.unprojectToPlane(20, 30, ground, { x: 0, y: 0 }))
expectType<Mesh3D | undefined>(scene.pick(10, 10))
expectType<Mesh3D | undefined>(scene.pick(10, 10, boxHit))

declare const register: (callback: () => void) => void
declare const touch: WechatMiniprogram.TouchEvent
const page = createGraphicsPage({ onReady: register, onShow: register, onHide: register, onUnload: register }, {
  query: () => wx.createSelectorQuery().in(component),
})
const surface = page.mount('#space', createScene3D, (scene, assets) => {
  expectType<GraphicsSceneAssets>(assets)
  expectType<() => void>(graphicsRoot.animateProgress(assets, 0.4, progress => expectType<number>(progress), { startAt: 0.25 }))
  expectError(graphicsRoot.animateProgress(assets, '400ms', () => {}))
  expectType<boolean>(assets.active)
  expectType<Promise<Readonly<Image2D>>>(assets.loadImage(['roof.webp', 'roof.png']))
  expectType<Promise<unknown>>(assets.loadJson('level.json'))
  expectType<Promise<boolean>>(assets.loadJson('level.json', async value => value === true))
  expectType<LoadAssetBundle>(assets.loadBundle)
  expectType<Promise<{ texture: Readonly<Image2D>, level: boolean }>>(assets.loadBundle({
    texture: () => assets.loadImage('roof.png'),
    level: () => assets.loadJson('level.json', value => value === true),
  }, { onProgress: progress => expectType<number>(progress.loaded) }))
  expectError(assets.loadBundle([() => 'texture']))
  expectError(assets.loadBundle({ texture: () => 'texture' }, { subpackage: 'roof' }))
  expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/scene/atlas.json', assets))
  expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas(['assets/low/atlas.json', 'assets/atlas.json'], assets))
  expectError(assets.loadJson({ url: 'https://example.com/level.json' }))
  expectError(loadSpriteAtlas({ url: 'https://example.com/level.json' }, assets))
  expectType<number>(assets.clearImageCache('roof.png'))
  expectType<void>(assets.invalidate())
  expectType<() => void>(assets.onFrame((seconds) => {
    expectType<number>(seconds)
    return false
  }))
  expectError(assets.onFrame(() => true))
  expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), { ticker: assets }))
  expectType<SpriteAnimation2D>(createSpriteAnimation(framedPlane, namedAtlas.animation('step'), { ticker: assets }))
  expectError(assets.active = false)
  expectError(assets.loadImage({ url: 'https://example.com/roof.png' }))
  scene.box()
  return size => expectType<SceneSize>(size)
})
expectType<{ x: number, y: number } | undefined>(surface.point(touch))
expectType<void>(surface.remount())
const surfaceTouch = surface.bindTouch({ multiTouch: true, touchInput: createPinchGesture({ onPinch() {} }) })
expectType<GraphicsTouchBinding>(surfaceTouch)
expectType<void>(surfaceTouch.start(touch))
expectType<void>(surfaceTouch.end(new TouchEvent('touchend')))
expectType<void>(surfaceTouch.reset())
expectType<void>(surfaceTouch.dispose())
expectError(surfaceTouch.start({ changedTouches: [{ identifier: 'touch', x: 1, y: 2 }] }))
const swipe = createSwipeGesture({
  threshold: 36,
  onSwipe(direction, id) {
    expectType<SwipeDirection>(direction)
    expectType<number>(id)
  },
})
expectType<typeof createSwipeGesture>(graphicsRoot.createSwipeGesture)
expectType<void>(swipe.reset())
expectAssignable<NonNullable<MiniGame['input']>>(swipe)
expectType<GraphicsTouchBinding>(surface.bindTouch({ input: swipe }))
expectError(createSwipeGesture({ threshold: '24px', onSwipe() {} }))
page.mount('#replacement', createScene3D, () => ({
  layout: size => expectType<SceneSize>(size),
  dispose: page.loop(500, () => {}),
}))
expectType<() => void>(page.animate(250, progress => expectType<number>(progress)))
expectType<typeof animateProgress>(graphicsRoot.animateProgress)
expectType<() => void>(loopProgress(page, 1, progress => expectType<number>(progress), { startAt: 0.5, maxStep: 0.05 }))
expectType<typeof loopProgress>(graphicsRoot.loopProgress)
expectError(loopProgress(page, 1, () => {}, { startAt: '50%' }))
expectType<typeof createAnimationSlot>(graphicsRoot.createAnimationSlot)
const playback = createAnimationSlot()
expectType<boolean>(playback.playing)
playback.play(finish => animateProgress(page, 1, () => {}, { onComplete: finish }))
expectError(playback.play(() => Promise.resolve(() => {})))
const ease = createCubicBezierEasing(0.22, 0.75, 0.3, 1)
expectType<(progress: number) => number>(ease)
expectType<typeof createCubicBezierEasing>(graphicsRoot.createCubicBezierEasing)
expectError(createCubicBezierEasing(0.22, 0.75, '0.3', 1))
expectType<(progress: number) => number>(createStepsEasing(5, 'jump-both'))
expectType<typeof createStepsEasing>(graphicsRoot.createStepsEasing)
expectError(createStepsEasing(5, 'round'))
const track = createKeyframeTrack([{ at: 0, value: 2, ease }, { at: 1, value: 6 }])
expectType<number>(track(0.4))
expectType<typeof createKeyframeTrack>(graphicsRoot.createKeyframeTrack)
expectError(track('0.4'))
expectError(createKeyframeTrack([{ at: 0.5, value: '6' }]))
expectError(createKeyframeTrack([{ at: 0.5, value: 6, ease: () => 'linear' }]))
const vectorTrack = createVectorKeyframeTrack([{ at: 0, value: [0, 12] }, { at: 1, value: [40, 24] }])
const vectorOut: [number, number] = [0, 0]
expectType<typeof vectorOut>(vectorTrack(0.4, vectorOut))
expectType<typeof createVectorKeyframeTrack>(graphicsRoot.createVectorKeyframeTrack)
expectError(vectorTrack(0.4))
const readonlyVector: readonly [number, number] = [0, 0]
expectError(vectorTrack(0.4, readonlyVector))
expectError(createVectorKeyframeTrack([{ at: 0, value: 42 }]))
expectError(animateProgress(page, 1, () => {}, { maxStep: '50ms' }))
expectType<() => void>(animateProgress(page, 1, () => {}, { startAt: 0.25 }))
expectError(animateProgress(page, 1, () => {}, { startAt: '25%' }))
expectType<() => void>(animateProgress(page, 1, () => {}, { ease: createStepsEasing(4) }))
expectError(animateProgress(page, 1, () => {}, { ease: () => 'fast' }))
expectType<() => void>(animateProgress(page, 1, () => {}, { cues: [{ at: 0.5, run() {} }] }))
expectError(animateProgress(page, 1, () => {}, { cues: [{ at: '50%', run() {} }] }))
expectType<typeof getViewportContent>(graphicsRoot.getViewportContent)
declare const measuredViewport: MiniGameViewport
declare const measuredScene: SceneSize
const contentBounds = getViewportContent(measuredViewport)
expectType<ViewportContentRect>(contentBounds)
expectType<ViewportContentRect>(graphicsRoot.getViewportContent(measuredScene, contentBounds))
expectError(getViewportContent({ width: 320, height: 180, topInset: '20px' }))
const wevuPage = useGraphicsPage({ maxPixelRatio: 1, maxCachedImages: 16, maxCachedImageBytes: 8 * 1024 ** 2 })
expectType<typeof page>(wevuPage)
expectAssignable<typeof wevuPage>({
  mount: page.mount,
  update: page.update,
  onFrame: page.onFrame,
  invalidate: page.invalidate,
  animate: page.animate,
  loop: page.loop,
  refresh: page.refresh,
})
expectType<typeof page>(useGraphicsPage())
expectType<() => void>(wevuPage.loop(500, progress => expectType<number>(progress)))
expectType<SpriteAnimation2D>(createSpriteAnimation(atlasSprite, namedAtlas.animation('step'), { ticker: wevuPage }))
expectType<SpriteAnimation2D>(createSpriteAnimation(framedPlane, namedAtlas.animation('step'), { ticker: wevuPage }))
expectType<() => void>(wevuPage.onFrame((seconds) => {
  expectType<number>(seconds)
  return false
}))
expectType<void>(wevuPage.invalidate())
expectError(wevuPage.onFrame(() => true))
expectError(useGraphicsPage({ maxPixelRatio: 'high' }))
expectError(useGraphicsPage({ maxCachedImageBytes: '8MB' }))
expectType<typeof page>(useGraphicsPage({
  resolveCanvas: async (selector) => {
    expectType<string>(selector)
    return { node: canvas, width: 120, height: 80, pixelRatio: 1.5, left: 12, top: 20 }
  },
  loadImage: (node, source) => {
    expectType<CanvasTarget>(node)
    expectType<string>(source)
    return { width: 4, height: 8 }
  },
  readAssetText: async (source) => {
    expectType<string>(source)
    return '{"level":1}'
  },
}))
expectError(useGraphicsPage({ resolveCanvas: () => ({ node: canvas, width: 120, height: 80 }) }))
expectError(startMiniGame(() => ({ resize() {}, frame() {}, maxPixelRatio: 'high' })))
expectType<() => void>(startMiniGame((canvas, assets) => ({
  multiTouch: true,
  frameMode: 'on-demand',
  resize: viewport => expectType<MiniGameViewport>(viewport),
  frame: seconds => expectType<number>(seconds),
  maxFrameRate: 30,
  maxPixelRatio: 1.5,
  keepScreenOn: true,
  enter: (entry, reason) => {
    expectType<MiniGameEntry | undefined>(entry)
    expectType<'start' | 'resume'>(reason)
    expectType<string | undefined>(entry?.query?.bridge)
    expectType<unknown>(entry?.referrerInfo?.extraData)
  },
  suspend() {
    assets.invalidate()
    expectType<() => void>(assets.onFrame((seconds) => {
      expectType<number>(seconds)
      return false
    }))
    expectError(assets.onFrame(() => true))
  },
  share: () => ({
    title: '挑战下一座桥',
    query: { bridge: 2, hard: false },
    promise: Promise.resolve({ query: 'bridge=2', imageUrl: 'assets/challenge.png' }),
  }),
  networkChange: online => expectType<boolean>(online),
  memoryWarning: ({ level }) => {
    expectType<number | undefined>(level)
    expectType<number>(assets.clearImageCache())
    expectType<number>(assets.clearImageCache('assets/optional.png'))
    expectType<number>(assets.clearImageCache({ url: 'https://assets.example/torch.png' }))
    expectType<number>(assets.clearImageCache(['assets/torch.webp', { url: 'https://assets.example/torch.png' }] as const))
    expectError(assets.clearImageCache(123))
    expectError(assets.clearImageCache(['assets/torch.webp', 123]))
  },
  keyInput: (kind, event) => {
    expectType<'down' | 'up' | 'cancel'>(kind)
    expectType<string>(event.code)
    expectType<string>(event.key)
    expectType<boolean>(event.repeat)
    expectType<number | undefined>(event.timeStamp)
    expectType<boolean | string | undefined>(event.shiftKey)
  },
  mouseInput: {
    move(event) {
      expectType<MiniGameMouseMoveEvent>(event)
      expectType<number>(event.movementX)
      expectError(event.button)
    },
    up(event) {
      expectType<MiniGameMouseButtonEvent>(event)
      expectType<number>(event.button)
      expectError(event.movementX)
    },
  },
  wheelInput: (event) => {
    expectType<MiniGameWheelEvent>(event)
    expectType<number>(event.x)
    expectType<number>(event.deltaY)
    expectType<number | undefined>(event.deltaMode)
    expectType<number>(event.timeStamp)
  },
  accelerometer: {
    interval: 'game',
    onSample(sample) {
      expectType<MiniGameAcceleration>(sample)
      expectType<number>(sample.x + sample.y + sample.z)
    },
  },
  input: (kind, x, y, pointerId, touch) => {
    expectType<'start' | 'move' | 'end' | 'cancel'>(kind)
    expectType<number>(x)
    expectType<number>(y)
    expectType<number>(pointerId)
    expectType<MiniGameTouchDetails | undefined>(touch)
    expectType<number | undefined>(touch?.deltaX)
    expectType<number | undefined>(touch?.timeStamp)
    expectType<number | undefined>(touch?.force)
    expectType<Promise<{ readonly width: number, readonly height: number }>>(assets.loadImage('assets/torch.png'))
    expectType<Promise<{ readonly width: number, readonly height: number }>>(assets.loadImage(['assets/torch.webp', 'assets/torch.png'] as const))
    expectType<Promise<{ readonly width: number, readonly height: number }>>(assets.loadImage({ url: 'https://assets.example/torch.png' }))
    expectType<Promise<{ readonly width: number, readonly height: number }>>(assets.loadImage([{ url: 'https://assets.example/torch.webp' }, 'assets/torch.png']))
    expectType<Promise<{ readonly width: number, readonly height: number }>>(assets.loadImage('assets/torch.png', { signal: createGameAbortController().signal }))
    expectError(assets.loadImage('assets/torch.png', { signal: {} }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', assets))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas({ url: 'https://assets.example/torch.json' }, assets))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas([{ url: 'https://assets.example/torch.json' }, 'assets/torch.json'] as const, assets))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas(['assets/torch.json'], assets, { signal: createGameAbortController().signal }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', assets, { ignoreMultiPack: true }))
    expectError(loadSpriteAtlas('assets/torch.json', assets, { signal: { aborted: false } }))
    expectError(loadSpriteAtlas(['assets/torch.json'], assets, { image: atlas }))
    expectError(loadSpriteAtlas(['assets/torch.json', { url: 'https://assets.example/torch.json' }], {
      loadJson: (_path: string) => ({}),
      loadImage: (_path: string) => atlas,
    }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas({ url: 'https://assets.example/torch.json' }, { loadJson: assets.loadJson }, { image: atlas }))
    expectError(loadSpriteAtlas({ url: 'https://assets.example/torch.json' }, {
      loadJson: (_path: string) => ({}),
      loadImage: (_path: string) => atlas,
    }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', assets, { image: atlas }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', { loadJson: assets.loadJson }, { image: atlas, resolution: 1 }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', { loadJson: assets.loadJson }, { image: atlas, signal: new AbortController().signal }))
    expectType<Promise<SpriteAtlasPack2D>>(loadSpriteAtlas('assets/torch.json', { loadJson: assets.loadJson }, {
      image: assets.loadImage(['assets/torch.webp', 'assets/torch.png']),
    }))
    expectError(loadSpriteAtlas('assets/torch.json', { loadJson: assets.loadJson }))
    expectError(loadSpriteAtlas('assets/torch.json', assets, { image: 2 }))
    expectError(loadSpriteAtlas('assets/torch.json', assets, { resolution: '2' }))
    expectError(assets.loadImage(1))
    expectError(assets.loadImage(['assets/torch.png', 1]))
    expectError(assets.loadImage({ url: 1 }))
    expectError(loadSpriteAtlas('assets/torch.json', assets, { image: Promise.resolve('assets/torch.png') }))
    expectType<Promise<string>>(assets.downloadAsset('https://assets.example/torch.png', {
      filePath: 'wxfile://usr/torch.png',
      header: { 'X-Asset-Version': '2' },
      signal: new AbortController().signal,
      onProgress(progress) {
        expectType<MiniGameDownloadProgress>(progress)
      },
    }))
    expectError(assets.downloadAsset('https://assets.example/torch.png', { signal: { aborted: false } }))
    expectType<Promise<string | null>>(assets.loadFont('assets/ember-digits.ttf'))
    expectType<Promise<string | null>>(assets.loadFont({ url: 'https://assets.example/ember-digits.ttf' }))
    expectType<Promise<string | null>>(assets.loadFont([{ url: 'https://assets.example/title.woff2' }, 'assets/title.ttf'] as const))
    expectError(assets.loadFont(['assets/title.ttf', { url: 1 }]))
    expectError(assets.loadFont({ url: 1 }))
    expectError(assets.loadFont(1))
    expectType<Promise<string>>(assets.loadText('assets/dialogue.txt'))
    expectType<Promise<string>>(assets.loadText({ url: 'https://assets.example/dialogue.txt' }))
    expectType<Promise<string>>(assets.loadText('assets/dialogue.txt', { signal: new AbortController().signal }))
    expectError(assets.loadText('assets/dialogue.txt', 'latin1'))
    expectType<Promise<unknown>>(assets.loadJson('assets/market.json'))
    expectType<Promise<unknown>>(assets.loadJson({ url: 'https://assets.example/level.json' }))
    expectType<Promise<boolean>>(assets.loadJson({ url: 'https://assets.example/switch.json' }, value => value === true))
    expectType<Promise<unknown>>(assets.loadJson('assets/market.json', { signal: new AbortController().signal }))
    expectType<Promise<boolean>>(assets.loadJson('assets/market.json', async value => value === true, { signal: new AbortController().signal }))
    expectError(assets.loadJson('assets/market.json', { signal: { aborted: false } }))
    expectError(assets.loadJson({ url: 42 }))
    expectType<Promise<number>>(assets.loadJson('assets/market.json', async (value) => {
      expectType<unknown>(value)
      return Array.isArray(value) ? value.length : 0
    }))
    expectError(assets.loadJson<string>('assets/market.json'))
    expectType<Promise<ArrayBuffer>>(assets.loadBytes('assets/mesh.bin'))
    expectType<Promise<ArrayBuffer>>(assets.loadBytes('wxfile://tmp/mesh.bin', { position: 8, length: 16 }))
    expectType<Promise<ArrayBuffer>>(assets.loadBytes({ url: 'https://assets.example/mesh.bin' }, { position: 8, length: 16 }))
    expectType<Promise<ArrayBuffer>>(assets.loadBytes('assets/mesh.bin', { position: 8, length: 16, signal: new AbortController().signal }))
    expectError(assets.loadBytes({ url: 123 }))
    expectError(assets.loadBytes('assets/mesh.bin', { encoding: 'utf8' }))
    expectError(assets.loadBytes('assets/mesh.bin', { length: '16' }))
    const cancelLoad = createGameAbortController()
    expectType<MiniGameAbortController>(cancelLoad)
    expectType<void>(cancelLoad.abort('leave level'))
    expectType<Promise<{ map: string, palette: ArrayBuffer }>>(assets.loadBundle({
      map: () => 'map',
      palette: () => assets.loadBytes('roof/palette.bin'),
    }, {
      subpackage: 'roof',
      signal: cancelLoad.signal,
      onPackageProgress: event => expectType<number>(event.progress),
      onProgress: ({ loaded, total }) => {
        expectType<number>(loaded)
        expectType<number>(total)
      },
    }))
    expectError(assets.loadBundle({ map: 'map.png' }))
    expectError(assets.loadBundle([() => 'map']))
    expectError(assets.loadBundle({ map: () => 'map' }, { subpackage: true }))
    expectError(assets.loadBundle({ map: () => 'map' }, { signal: {} }))
    expectType<Promise<void>>(assets.loadSubpackage('roof', {
      signal: cancelLoad.signal,
      onProgress: (event) => {
        expectType<number>(event.progress)
        expectType<number>(event.totalBytesWritten)
        expectType<number>(event.totalBytesExpectedToWrite)
      },
    }))
    expectError(assets.loadSubpackage(1))
    expectError(assets.loadSubpackage('roof', { onProgress: 'loading' }))
    expectError(assets.loadSubpackage('roof', { signal: {} }))
    expectType<(() => void) | undefined>(assets.playSound('assets/hit.wav', {
      volume: 0.35,
      loop: false,
      onError: error => expectType<unknown>(error),
    }))
    expectError(assets.playSound('assets/hit.wav', { volume: 'quiet' }))
    expectType<() => void>(assets.stopSounds)
    expectType<Promise<boolean>>(assets.vibrate())
    expectType<Promise<boolean>>(assets.vibrate('heavy'))
    expectType<Promise<boolean>>(assets.vibrate('long'))
    expectError(assets.vibrate(400))
    expectType<Promise<boolean>>(assets.copyText('关卡挑战'))
    expectError(assets.copyText(42))
    expectType<Promise<boolean | undefined>>(assets.getNetworkStatus())
    const score = assets.createSave('best-score', {
      decode: value => typeof value === 'number' ? value : undefined,
    })
    expectType<number | undefined>(score.read())
    expectType<boolean>(score.write(0))
    expectType<boolean>(score.remove())
    expectError(score.write('1200'))
    expectType<void>(assets.invalidate())
    expectType<void>(assets.invalidateLayout())
    expectType<CanvasTarget | undefined>(assets.createOffscreenCanvas())
    expectType<CanvasTarget | undefined>(assets.createOffscreenCanvas({ type: 'webgl', width: 320, height: 180 }))
    expectError(assets.createOffscreenCanvas({ width: '320' }))
    expectType<CanvasPath2D | undefined>(assets.createPath2D())
    expectAssignable<CanvasTarget>(canvas)
  },
})))

declare const screenCanvas: CanvasTarget
expectType<() => void>(startMiniGame(() => ({
  resize: () => {},
  frame: () => {},
}), { canvas: screenCanvas, createOffscreenCanvas: (width = 1, height = 1) => new OffscreenCanvas(width, height), readAssetText: async path => JSON.stringify(path), manageAudioInterruption: false }))
expectType<() => void>(startMiniGame(() => ({ resize() {}, frame() {} }), {
  canvas: screenCanvas,
  preferredFrameRate: 15,
  maxFrameDelta: 0.1,
  offscreenCanvasFactory(options) {
    expectType<OffscreenCanvasOptions | undefined>(options)
    return new OffscreenCanvas(options?.width ?? 1, options?.height ?? 1)
  },
}))
expectType<() => void>(startMiniGame(() => ({ resize() {}, frame() {} }), {
  readAssetBytes(path, range) {
    expectType<string>(path)
    expectType<MiniGameAssetByteRange | undefined>(range)
    return Promise.resolve(new ArrayBuffer(range?.length ?? 1))
  },
}))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { readAssetBytes: () => 'not bytes' }))
expectType<() => void>(startMiniGame((_, { getGamepads }) => ({
  resize() {},
  frame() {
    const pads = getGamepads()
    expectType<MiniGameGamepads>(pads)
    expectType<number | string | undefined>(pads[0]?.index)
    expectType<number | undefined>(pads[0]?.axes[0])
    expectType<boolean | undefined>(pads[0]?.buttons[0]?.pressed)
  },
}), { readGamepads: () => navigator.getGamepads() }))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { readGamepads: async () => [] }))
declare const officialGamepadHost: Omit<MiniGameHost, 'getGamepads'>
declare function getOfficialGamepads(): Array<{ id: string, index: string, connected: boolean, axes: Record<string, unknown>[], buttons: Record<string, unknown>[] }>
expectType<() => void>(startMiniGame(() => ({ resize() {}, frame() {} }), {
  host: { ...officialGamepadHost, getGamepads: getOfficialGamepads },
}))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { readGamepads: getOfficialGamepads }))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { preferredFrameRate: '15' }))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { maxFrameDelta: '0.1' }))
const decodedImageLoader: MiniGameImageLoader = async path => createImageBitmap(await (await fetch(path)).blob())
expectType<() => void>(startMiniGame(() => ({ resize() {}, frame() {} }), { loadImage: decodedImageLoader }))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { loadImage: () => 'assets/texture.png' }))
declare const layoutHost: MiniGameHost
const nativeWindow = layoutHost.getWindowInfo()
nativeWindow.windowWidth = 800
if (nativeWindow.safeArea) {
  nativeWindow.safeArea.top = 12
}
const adjustLayout: ResolveMiniGameLayout = (window, capsule) => {
  expectType<string | undefined>(window.foldState)
  expectType<number | undefined>(window.safeArea?.left)
  expectType<number | undefined>(capsule?.right)
  expectError(window.windowWidth = 800)
  if (window.safeArea) {
    expectError(window.safeArea.top = 12)
  }
  return { scale: 0.75, leftInset: window.safeArea?.left }
}
expectType<() => void>(startMiniGame(() => ({
  resize(viewport) {
    expectType<number | undefined>(viewport.leftInset)
  },
  frame() {},
}), { layout: adjustLayout }))
expectError(startMiniGame(() => ({ resize() {}, frame() {} }), { layout: () => ({ scale: 'fit' }) }))

expectError(startMiniGame(() => ({
  frameMode: 'sporadic',
  resize: () => {},
  frame: () => {},
})))
