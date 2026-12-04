import type { CanvasTarget, WeappCanvasSurface } from '@wevu/graphics'
import type { Container2D } from '@wevu/graphics/2d'
import type { Camera3D, Mesh3D } from '@wevu/graphics/3d'
import { getWeappCanvas } from '@wevu/graphics'
import { createRenderer2D, Rect2D, Sprite2D } from '@wevu/graphics/2d'
import { createBoxGeometry, createRenderer3D } from '@wevu/graphics/3d'
import { expectAssignable, expectError, expectType } from 'tsd'

declare const canvas: WechatMiniprogram.Canvas
declare const component: WechatMiniprogram.Component.TrivialInstance

expectType<Promise<WeappCanvasSurface>>(getWeappCanvas(wx.createSelectorQuery(), '#scene'))
expectType<Promise<WeappCanvasSurface>>(getWeappCanvas(wx.createSelectorQuery().in(component), '#scene'))
expectAssignable<CanvasTarget>(canvas)
expectAssignable<CanvasTarget>(document.createElement('canvas'))

const flat = createRenderer2D(canvas)
expectType<Container2D>(flat.stage)
flat.stage.addChild(new Rect2D(20, 10, '#eee'))
flat.stage.addChild(new Sprite2D(canvas.createImage()))
expectError(flat.stage.addChild({ x: 1, y: 2 }))

getWeappCanvas(wx.createSelectorQuery(), '#scene').then(({ node }) => {
  const image = node.createImage()
  image.onload = () => flat.stage.addChild(new Sprite2D(image))
  image.src = '/assets/icon.png'
})

const space = createRenderer3D(canvas)
const mesh = space.createMesh(createBoxGeometry())
expectType<Mesh3D>(mesh)
expectAssignable<Camera3D>({ position: [0, 0, 5], target: [0, 0, 0] })
space.render([mesh], { position: [0, 3, 5] })
expectError(space.createMesh([0, 0, 0]))
expectError(space.render([flat.stage]))
