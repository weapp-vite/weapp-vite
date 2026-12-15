import type { CanvasPath2D, CanvasTarget, ImageScaleMode } from '../canvas'
import type { SpriteFrame2D } from './spriteFrame'
import type { SpriteSlice2D } from './spriteSlice'
import { resizeCanvas } from '../canvas'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'
import { fitsSpriteTrim, isSpriteResolution, spriteFrameAnchor, spriteFrameHeight, spriteFrameWidth } from './spriteFrame'
import { drawSlicedSprite } from './spriteSlice'

export type { CanvasPath2D } from '../canvas'
export type { SpriteAnimation2D, SpriteAnimationFrame2D, SpriteAnimationOptions2D, SpriteAnimationTicker2D } from './spriteAnimation'
export { createSpriteAnimation, sliceSpriteSheet } from './spriteAnimation'
export type { SpriteAtlas2D, SpriteAtlasFrame2D, SpriteAtlasLoaders, SpriteAtlasLoadOptions, SpriteAtlasOptions, SpriteAtlasPack2D } from './spriteAtlas'
export { createSpriteAtlas, loadSpriteAtlas } from './spriteAtlas'
export type { SpriteFrame2D, SpriteFrameTrim2D } from './spriteFrame'
export type { SpriteSlice2D } from './spriteSlice'

const parents = new WeakMap<Transform2D, Container2D | null>()
const children = Symbol('children')
const drawDepth = Symbol('drawDepth')
const sortEnabled = Symbol('sortEnabled')
let orderViews: WeakMap<Container2D, readonly Node2D[]> | undefined
// 坐标变换共用暂存点；继续遍历前，先取出当前变换的两个分量。
const transformPoint: Point2D = { x: 0, y: 0 }

/** 画布或节点局部坐标中的二维点。 */
export interface Point2D {
  x: number
  y: number
}

export type Node2D = Container2D | Path2DNode | Polygon2D | Rect2D | Sprite2D | Text2D

/** 当前二维拾取器能够命中的节点。 */
export type HitTarget2D = Rect2D | Sprite2D

/** 决定是否接受已命中的候选；返回 false 则继续查找下一层。 */
export type HitFilter2D = (node: HitTarget2D) => boolean

export type Transform2DOptions = Partial<Pick<Transform2D, 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'pivotX' | 'pivotY' | 'alpha' | 'blendMode' | 'visible' | 'pickable' | 'zIndex'>>

/** 容器局部坐标中的裁剪矩形，未指定的原点坐标默认为 0。 */
export interface ClipRect2D {
  x?: number
  y?: number
  width: number
  height: number
}

export type Container2DOptions = Transform2DOptions & Partial<Pick<Container2D, 'clipRect' | 'sortableChildren'>>

export type Rect2DOptions = Transform2DOptions & Pick<Rect2D, 'width' | 'height' | 'color' | 'hitArea' | 'cornerRadius'>
export type Sprite2DOptions = Transform2DOptions & Pick<Sprite2D, 'width' | 'height' | 'frame' | 'hitArea' | 'slice'> & Partial<Pick<Sprite2D, 'anchorX' | 'anchorY'>>
export type Text2DOptions = Transform2DOptions & Pick<Text2D, 'font' | 'color' | 'align' | 'baseline' | 'maxWidth' | 'lineHeight'>
export type Path2DNodeOptions = Transform2DOptions & Pick<Path2DNode, 'fill' | 'fillRule' | 'stroke' | 'lineWidth'>

export interface Image2D {
  width: number
  height: number
}

/** 自定义拾取区域，输入为节点局部坐标，不参与绘制。 */
export interface HitArea2D {
  contains: (x: number, y: number) => boolean
}

function getParent(node: Transform2D) {
  const parent = parents.get(node)
  if (parent === undefined) {
    throw new TypeError('Use the original 2D node instead of a reactive proxy')
  }
  return parent
}

function pivotOffset(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0
}

function writeLocalToParent(node: Transform2D, x: number, y: number): void {
  x = (x - pivotOffset(node.pivotX)) * node.scaleX
  y = (y - pivotOffset(node.pivotY)) * node.scaleY
  if (node.rotation !== 0) {
    const cos = Math.cos(node.rotation)
    const sin = Math.sin(node.rotation)
    const rotatedX = cos * x - sin * y
    y = sin * x + cos * y
    x = rotatedX
  }
  transformPoint.x = x + node.x
  transformPoint.y = y + node.y
}

function writeGlobalPoint(node: Transform2D, x: number, y: number, out: Point2D): Point2D {
  for (let current: Transform2D | null = node; current; current = getParent(current)) {
    writeLocalToParent(current, x, y)
    x = transformPoint.x
    y = transformPoint.y
  }
  out.x = x
  out.y = y
  return out
}

function writeParentToLocal(node: Transform2D, x: number, y: number): void {
  const pivotX = pivotOffset(node.pivotX)
  const pivotY = pivotOffset(node.pivotY)
  const dx = x - node.x
  const dy = y - node.y
  const { rotation, scaleX, scaleY } = node
  if (rotation === 0) {
    transformPoint.x = dx / scaleX
    transformPoint.y = dy / scaleY
  }
  else {
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    transformPoint.x = (cos * dx + sin * dy) / scaleX
    transformPoint.y = (cos * dy - sin * dx) / scaleY
  }
  if (pivotX !== 0) {
    transformPoint.x += pivotX
  }
  if (pivotY !== 0) {
    transformPoint.y += pivotY
  }
}

function writeLocalPoint(node: Transform2D, x: number, y: number): boolean {
  const parent = getParent(node)
  if (node.scaleX === 0 || node.scaleY === 0) {
    return false
  }
  if (parent) {
    if (!writeLocalPoint(parent, x, y)) {
      return false
    }
    x = transformPoint.x
    y = transformPoint.y
  }
  writeParentToLocal(node, x, y)
  return true
}

class Transform2D {
  x = 0
  y = 0
  /** 绕节点的变换中心旋转，单位为弧度。 */
  rotation = 0
  scaleX = 1
  scaleY = 1
  /** 映射到 x、y 的局部横坐标；未设置或非有限值视为 0。 */
  declare pivotX?: number | undefined
  /** 映射到 x、y 的局部纵坐标；未设置或非有限值视为 0。 */
  declare pivotY?: number | undefined
  /** 与祖先的不透明度相乘；大于 1 按 1 处理，非正值或 NaN 隐藏该子树。 */
  alpha = 1
  /** 使用宿主 Canvas 混合模式；未设置时继承父容器，不影响拾取。 */
  declare blendMode?: GlobalCompositeOperation | undefined
  visible = true
  /** 为 false 时跳过本节点和子树的拾取，不影响绘制。 */
  declare pickable?: boolean
  declare private [drawDepth]?: number

  constructor() {
    parents.set(this, null)
  }

  /** 同级绘制层级；只在父容器启用排序时生效，默认 0。 */
  get zIndex(): number {
    return this[drawDepth] ?? 0
  }

  set zIndex(value: number) {
    const depth = typeof value === 'number' && !Number.isNaN(value) ? value : 0
    if (depth === this.zIndex) {
      return
    }
    const parent = getParent(this)
    this[drawDepth] = depth
    if (parent) {
      orderViews?.delete(parent)
    }
  }

  /** 将节点局部坐标转为画布逻辑坐标，可复用输出点；不计画布像素比。 */
  toGlobal(x: number, y: number, out: Point2D = { x: 0, y: 0 }): Point2D {
    return writeGlobalPoint(this, x, y, out)
  }

  /** 将画布逻辑坐标转为节点局部坐标；节点或祖先缩放为 0 时返回 undefined，不修改输出点。 */
  toLocal(x: number, y: number, out?: Point2D): Point2D | undefined {
    if (!writeLocalPoint(this, x, y)) {
      return undefined
    }
    const { x: localX, y: localY } = transformPoint
    if (!out) {
      return { x: localX, y: localY }
    }
    out.x = localX
    out.y = localY
    return out
  }
}

/** 按 x、y 交替存放局部顶点；可原地更新，不依赖原生 Path2D，也不拦截拾取。 */
export class Polygon2D extends Transform2D {
  constructor(public points: number[], public color: string) {
    super()
  }
}

export class Rect2D extends Transform2D {
  /** 四角共用的局部半径，最大为较短边的一半。 */
  declare cornerRadius?: number | undefined
  /** 替换默认的矩形拾取范围。 */
  hitArea?: HitArea2D

  constructor(public width: number, public height: number, public color: string) {
    super()
  }
}

export class Sprite2D extends Transform2D {
  frame?: SpriteFrame2D
  /** 用九宫格拉伸边和中心；默认整张缩放。 */
  declare slice?: SpriteSlice2D
  declare private anchorOverrideX?: number | undefined
  declare private anchorOverrideY?: number | undefined
  /** 相对锚点的拾取范围，不受图集裁边或打包旋转影响。 */
  hitArea?: HitArea2D

  constructor(public image: Image2D, public width?: number, public height?: number) {
    super()
  }

  /** 相对显示宽度的原点。赋值覆盖素材锚点，设为 undefined 恢复跟随当前帧。 */
  get anchorX(): number {
    return this.anchorOverrideX ?? spriteFrameAnchor(this.frame)?.x ?? 0
  }

  set anchorX(value: number | undefined) {
    this.anchorOverrideX = value
  }

  /** 相对显示高度的原点。赋值覆盖素材锚点，设为 undefined 恢复跟随当前帧。 */
  get anchorY(): number {
    return this.anchorOverrideY ?? spriteFrameAnchor(this.frame)?.y ?? 0
  }

  set anchorY(value: number | undefined) {
    this.anchorOverrideY = value
  }
}

/** 直接用宿主 Canvas 绘制文字，不占用拾取区域。 */
export class Text2D extends Transform2D {
  /** Canvas font 简写，可使用宿主或应用加载的字体；默认 16px sans-serif。 */
  font?: string
  color?: CanvasRenderingContext2D['fillStyle']
  align?: CanvasTextAlign
  baseline?: CanvasTextBaseline
  /** 交给 Canvas 的单行宽度限制；不会自动换行。 */
  maxWidth?: number
  /** 显式换行的行距，单位为局部逻辑像素；省略时按原生单行绘制。 */
  declare lineHeight?: number

  constructor(public text: string | number) {
    super()
  }
}

/** 可在多个节点间共享原生路径，独立设置各节点的变换和样式；不拦截拾取。 */
export class Path2DNode extends Transform2D {
  fill?: CanvasRenderingContext2D['fillStyle']
  fillRule?: CanvasFillRule
  stroke?: CanvasRenderingContext2D['strokeStyle']
  lineWidth?: number

  constructor(public path: CanvasPath2D) {
    super()
  }
}

function hasSpriteSource(frame: SpriteFrame2D | undefined, width: number, height: number): boolean {
  return width > 0 && height > 0 && (!frame
    || (frame.x >= 0 && frame.y >= 0 && frame.width > 0 && frame.height > 0
      && frame.x + frame.width <= width && frame.y + frame.height <= height
      && (frame.resolution === undefined || isSpriteResolution(frame.resolution))
      && (!frame.trim || fitsSpriteTrim(spriteFrameWidth(frame), spriteFrameHeight(frame), frame.trim))))
}

function spriteWidth({ width, frame }: Sprite2D, sourceWidth: number): number {
  if (width !== undefined || !frame) {
    return width ?? sourceWidth
  }
  const pixels = frame.trim?.originalWidth ?? spriteFrameWidth(frame)
  return frame.resolution === undefined ? pixels : pixels / frame.resolution
}

function spriteHeight({ height, frame }: Sprite2D, sourceHeight: number): number {
  if (height !== undefined || !frame) {
    return height ?? sourceHeight
  }
  const pixels = frame.trim?.originalHeight ?? spriteFrameHeight(frame)
  return frame.resolution === undefined ? pixels : pixels / frame.resolution
}

function spriteOrigin(anchor: number, size: number): number {
  return anchor === 0 ? 0 : -anchor * size
}

function hasClipBounds(left: number, top: number, right: number, bottom: number): boolean {
  return left !== right && top !== bottom
    && Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(right) && Number.isFinite(bottom)
}

function containsClipPoint(clip: ClipRect2D, x: number, y: number): boolean {
  const { x: left = 0, y: top = 0, width, height } = clip
  const right = left + width
  const bottom = top + height
  return hasClipBounds(left, top, right, bottom)
    && x >= Math.min(left, right) && x < Math.max(left, right)
    && y >= Math.min(top, bottom) && y < Math.max(top, bottom)
}

function rectRadius(value: number | undefined, width: number, height: number): number {
  if (value === undefined || !(value > 0) || !Number.isFinite(value) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return 0
  }
  const shortSide = Math.min(Math.abs(width), Math.abs(height))
  const half = shortSide / 2
  // 取两半中较小的一侧，避免次正规数舍入后半径超过短边的一半。
  return Math.min(value, half, shortSide - half)
}

function containsRectCorners(x: number, y: number, width: number, height: number, radius: number): boolean {
  // 先求到直边的距离，再比较单位圆；避免极大坐标抹掉半径或极小距离下溢。
  const dx = Math.min(x - Math.min(0, width), Math.max(0, width) - x)
  const dy = Math.min(y - Math.min(0, height), Math.max(0, height) - y)
  return dx >= radius || dy >= radius || Math.hypot((radius - dx) / radius, (radius - dy) / radius) <= 1
}

function displayOrder(container: Container2D): readonly Node2D[] {
  const list = container[children]
  if (!container.sortableChildren || list.length < 2) {
    return list
  }
  const views = orderViews ??= new WeakMap()
  const cached = views.get(container)
  if (cached) {
    return cached
  }
  for (let i = 1; i < list.length; i++) {
    if (list[i - 1]!.zIndex > list[i]!.zIndex) {
      // 索引提供明确的同层顺序，不依赖宿主排序稳定性，也不重排挂载顺序。
      const indices = list.map((_, index) => index)
      indices.sort((a, b) => list[a]!.zIndex - list[b]!.zIndex || a - b)
      const sorted = indices.map(index => list[index]!)
      views.set(container, sorted)
      return sorted
    }
  }
  views.set(container, list)
  return list
}

function canPick(node: Transform2D): boolean {
  return node.pickable !== false && node.visible && node.alpha > 0 && node.scaleX !== 0 && node.scaleY !== 0
}

function allowsAncestorHit(parent: Container2D, x: number, y: number): boolean {
  let space = parent
  for (let ancestor: Container2D | null = parent; ancestor; ancestor = getParent(ancestor)) {
    if (!canPick(ancestor)) {
      return false
    }
    const { clipRect } = ancestor
    if (clipRect) {
      // 只换算到实际裁剪的祖先；未设置裁剪时不做坐标变换。
      while (space !== ancestor) {
        writeLocalToParent(space, x, y)
        x = transformPoint.x
        y = transformPoint.y
        space = getParent(space)!
      }
      if (!containsClipPoint(clipRect, x, y)) {
        return false
      }
    }
  }
  return true
}

function hitNode(node: Node2D, parentX: number, parentY: number, filter?: HitFilter2D): HitTarget2D | undefined {
  if (!canPick(node) || node instanceof Text2D || node instanceof Path2DNode || node instanceof Polygon2D) {
    return
  }
  writeParentToLocal(node, parentX, parentY)
  const { x, y } = transformPoint

  if (children in node) {
    const { clipRect } = node
    if (clipRect && !containsClipPoint(clipRect, x, y)) {
      return
    }
    const list = displayOrder(node)
    for (let i = list.length - 1; i >= 0; i--) {
      const hit = hitNode(list[i]!, x, y, filter)
      if (hit) {
        return hit
      }
    }
    return undefined
  }
  const sprite = node instanceof Sprite2D
  let sourceWidth = 0
  let sourceHeight = 0
  if (sprite) {
    sourceWidth = sourceImageWidth(node.image)
    sourceHeight = sourceImageHeight(node.image)
    if (!hasSpriteSource(node.frame, sourceWidth, sourceHeight)) {
      return
    }
  }
  const { hitArea } = node
  if (hitArea) {
    if (!hitArea.contains(x, y)) {
      return
    }
  }
  else {
    const width = sprite ? spriteWidth(node, sourceWidth) : node.width
    const height = sprite ? spriteHeight(node, sourceHeight) : node.height
    const left = sprite ? spriteOrigin(node.anchorX, width) : 0
    const top = sprite ? spriteOrigin(node.anchorY, height) : 0
    if (!(x >= left + Math.min(0, width) && y >= top + Math.min(0, height)
      && x < left + Math.max(0, width) && y < top + Math.max(0, height))) {
      return
    }
    const radius = sprite ? 0 : rectRadius(node.cornerRadius, width, height)
    if (radius > 0 && !containsRectCorners(x, y, width, height, radius)) {
      return
    }
  }
  return !filter || filter(node) ? node : undefined
}

export class Container2D extends Transform2D {
  readonly [children]: Node2D[] = []
  /** 约束子树的绘制和拾取；可修改同一对象或赋值 undefined 关闭。 */
  declare clipRect?: ClipRect2D
  declare private [sortEnabled]?: boolean

  /** 显式按 zIndex 排序子节点；关闭时恢复挂载顺序。 */
  get sortableChildren(): boolean {
    return this[sortEnabled] ?? false
  }

  set sortableChildren(enabled: boolean) {
    const sorting = enabled === true
    if (sorting !== this.sortableChildren) {
      getParent(this)
      this[sortEnabled] = sorting
      orderViews?.delete(this)
    }
  }

  /** 创建子容器，内部节点使用容器的局部坐标。 */
  group(options?: Container2DOptions): Container2D {
    return this.append(Object.assign(new Container2D(), options))
  }

  /** 创建矩形并添加到当前容器。 */
  rect({ width, height, color, ...transform }: Rect2DOptions): Rect2D {
    return this.append(Object.assign(new Rect2D(width, height, color), transform))
  }

  /** 创建精灵；默认按未裁边或转正后的尺寸及图集分辨率计算逻辑宽高。 */
  sprite(image: Image2D, options?: Sprite2DOptions): Sprite2D {
    return this.append(Object.assign(new Sprite2D(image), options))
  }

  /** 创建随容器变换的文本；可直接修改返回节点的内容或样式。 */
  text(value: string | number, options?: Text2DOptions): Text2D {
    return this.append(Object.assign(new Text2D(value), options))
  }

  /** 添加实心多边形，保留顶点数组。少于三个点或坐标不成对时不绘制。 */
  polygon(points: number[], { color, ...transform }: Transform2DOptions & Pick<Polygon2D, 'color'>): Polygon2D {
    return this.append(Object.assign(new Polygon2D(points, color), transform))
  }

  /** 添加已有原生 Canvas 路径，保留原对象，不复制路径。 */
  path(path: CanvasPath2D, options: Path2DNodeOptions): Path2DNode {
    const node = Object.assign(new Path2DNode(path), options)
    node.path = path
    return this.append(node)
  }

  private append<T extends Node2D>(node: T): T {
    this.addChild(node)
    return node
  }

  /** 将节点移至末尾；形成循环时抛出错误，原有父子关系保持不变。 */
  addChild(node: Node2D): void {
    getParent(this)
    const previous = getParent(node)
    if (node instanceof Container2D && this.isWithin(node)) {
      throw new Error('Cannot add a container to itself or one of its descendants')
    }
    previous?.detachChild(node)
    this[children].push(node)
    orderViews?.delete(this)
    parents.set(node, this)
  }

  removeChild(node: Node2D): void {
    getParent(this)
    if (getParent(node) === this) {
      this.detachChild(node)
    }
  }

  /** 在父级坐标中拾取最上层的可见目标并遵守祖先裁剪；对 stage 传入画布逻辑坐标。 */
  hitTest(x: number, y: number, filter: HitFilter2D | undefined): HitTarget2D | undefined
  hitTest(x: number, y: number): HitTarget2D | undefined
  hitTest(x: number, y: number, filter: HitFilter2D | undefined = undefined): HitTarget2D | undefined {
    const parent = getParent(this)
    if (parent && !allowsAncestorHit(parent, x, y)) {
      return undefined
    }
    // 直接接给小游戏拾取回调时，第三个参数可能是触点编号。
    return hitNode(this, x, y, typeof filter === 'function' ? filter : undefined)
  }

  private detachChild(node: Node2D): void {
    const siblings = this[children]
    siblings.splice(siblings.indexOf(node), 1)
    orderViews?.delete(this)
    parents.set(node, null)
  }

  private isWithin(container: Container2D): boolean {
    if (this === container) {
      return true
    }
    for (let ancestor = parents.get(this); ancestor; ancestor = parents.get(ancestor)) {
      if (ancestor === container) {
        return true
      }
    }
    return false
  }
}

export interface Renderer2D {
  readonly stage: Container2D
  resize: (width: number, height: number, pixelRatio?: number) => void
  render: () => void
}

function fillRectNode(context: CanvasRenderingContext2D, { width, height, color, cornerRadius }: Rect2D): void {
  context.fillStyle = color
  const radius = rectRadius(cornerRadius, width, height)
  if (radius === 0) {
    context.fillRect(0, 0, width, height)
    return
  }

  const left = Math.min(0, width)
  const right = Math.max(0, width)
  const top = Math.min(0, height)
  const bottom = Math.max(0, height)
  const halfPi = Math.PI / 2
  context.beginPath()
  try {
    if (right - left === radius * 2 && bottom - top === radius * 2) {
      context.arc(left + radius, top + radius, radius, 0, 2 * Math.PI)
    }
    else {
      context.arc(right - radius, top + radius, radius, -halfPi, 0)
      context.arc(right - radius, bottom - radius, radius, 0, halfPi)
      context.arc(left + radius, bottom - radius, radius, halfPi, Math.PI)
      context.arc(left + radius, top + radius, radius, Math.PI, 3 * halfPi)
    }
    context.closePath()
    context.fill()
  }
  finally {
    // Canvas 保存状态不包含当前路径。
    context.beginPath()
  }
}

function fillTextLine(context: CanvasRenderingContext2D, value: string, y: number, maxWidth: number | undefined): void {
  if (maxWidth === undefined) {
    context.fillText(value, 0, y)
  }
  else {
    context.fillText(value, 0, y, maxWidth)
  }
}

function fillTextNode(context: CanvasRenderingContext2D, node: Text2D): void {
  if (node.text === '') {
    return
  }
  const { lineHeight, maxWidth } = node
  if (lineHeight !== undefined && (!Number.isFinite(lineHeight) || lineHeight <= 0)) {
    throw new RangeError('Text lineHeight must be positive and finite')
  }
  context.fillStyle = node.color ?? '#000'
  context.font = node.font ?? '16px sans-serif'
  context.textAlign = node.align ?? 'left'
  context.textBaseline = node.baseline ?? 'alphabetic'
  const value = String(node.text)
  if (lineHeight === undefined) {
    fillTextLine(context, value, 0, maxWidth)
    return
  }
  let line = 0
  let start = 0
  for (let end = 0; end < value.length; end++) {
    const code = value.charCodeAt(end)
    if (code !== 10 && code !== 13) {
      continue
    }
    if (end > start) {
      fillTextLine(context, value.slice(start, end), line * lineHeight, maxWidth)
    }
    // CRLF 只换一行；独立 CR、LF 和空白行都各占一行。
    if (code === 13 && value.charCodeAt(end + 1) === 10) {
      end++
    }
    start = end + 1
    line++
  }
  if (start < value.length) {
    fillTextLine(context, start === 0 ? value : value.slice(start), line * lineHeight, maxWidth)
  }
}

function applyBlendMode(context: CanvasRenderingContext2D, mode: GlobalCompositeOperation): void {
  const active = context.globalCompositeOperation
  if (typeof active === 'string' && active !== mode) {
    context.globalCompositeOperation = mode
  }
}

function renderNode(context: CanvasRenderingContext2D, node: Node2D, parentAlpha: number): void {
  if (!node.visible) {
    return
  }
  const alpha = parentAlpha * Math.min(1, node.alpha)
  if (!(alpha > 0)) {
    return
  }

  context.save()
  try {
    if (node.x !== 0 || node.y !== 0) {
      context.translate(node.x, node.y)
    }
    if (node.rotation !== 0) {
      context.rotate(node.rotation)
    }
    if (node.scaleX !== 1 || node.scaleY !== 1) {
      context.scale(node.scaleX, node.scaleY)
    }
    const pivotX = pivotOffset(node.pivotX)
    const pivotY = pivotOffset(node.pivotY)
    if (pivotX !== 0 || pivotY !== 0) {
      context.translate(-pivotX, -pivotY)
    }
    if (alpha !== parentAlpha) {
      context.globalAlpha = alpha
    }
    const { blendMode } = node
    if (blendMode !== undefined) {
      applyBlendMode(context, blendMode)
    }

    if (node instanceof Container2D) {
      const { clipRect } = node
      if (clipRect) {
        const { x = 0, y = 0, width, height } = clipRect
        if (!hasClipBounds(x, y, x + width, y + height)) {
          return
        }
        context.beginPath()
        try {
          context.rect(x, y, width, height)
          context.clip()
        }
        finally {
          // Canvas 的 save/restore 不管理当前路径，避免把裁剪矩形留给后续绘制。
          context.beginPath()
        }
      }
      for (const child of displayOrder(node)) {
        renderNode(context, child, alpha)
      }
    }
    else if (node instanceof Rect2D) {
      fillRectNode(context, node)
    }
    else if (node instanceof Text2D) {
      fillTextNode(context, node)
    }
    else if (node instanceof Polygon2D) {
      const { points, color } = node
      if (points.length < 6 || points.length % 2 !== 0) {
        return
      }
      context.beginPath()
      try {
        context.fillStyle = color
        context.moveTo(points[0], points[1])
        for (let i = 2; i < points.length; i += 2) {
          context.lineTo(points[i], points[i + 1])
        }
        context.fill()
      }
      finally {
        context.beginPath()
      }
    }
    else if (node instanceof Path2DNode) {
      const { fill, fillRule, stroke, lineWidth } = node
      // 微信的原生路径缺少部分 DOM 类型成员，但可直接传给宿主的 Canvas 2D。
      const path = node.path as Path2D
      if (fill !== undefined) {
        context.fillStyle = fill
        if (fillRule === undefined) {
          context.fill(path)
        }
        else {
          context.fill(path, fillRule)
        }
      }
      if (stroke !== undefined) {
        context.strokeStyle = stroke
        context.lineWidth = lineWidth ?? 1
        context.stroke(path)
      }
    }
    else {
      const { image, frame, slice } = node
      const sourceWidth = sourceImageWidth(image)
      const sourceHeight = sourceImageHeight(image)
      if (!hasSpriteSource(frame, sourceWidth, sourceHeight)) {
        return
      }
      const width = spriteWidth(node, sourceWidth)
      const height = spriteHeight(node, sourceHeight)
      if (width > 0 && height > 0) {
        const left = spriteOrigin(node.anchorX, width)
        const top = spriteOrigin(node.anchorY, height)
        if (slice) {
          drawSlicedSprite(context, image, frame, slice, left, top, width, height, sourceWidth, sourceHeight)
        }
        else if (frame) {
          const { trim } = frame
          let dx = left
          let dy = top
          let dw = width
          let dh = height
          if (trim) {
            const scaleX = width / trim.originalWidth
            const scaleY = height / trim.originalHeight
            dx += trim.offsetX * scaleX
            dy += trim.offsetY * scaleY
            dw = spriteFrameWidth(frame) * scaleX
            dh = spriteFrameHeight(frame) * scaleY
          }
          if (frame.rotated === true) {
            // 在当前节点的 save/restore 范围内反转图集的存放方向。
            context.transform(0, -1, 1, 0, dx, dy + dh)
            context.drawImage(image as CanvasImageSource, frame.x, frame.y, frame.width, frame.height, 0, 0, dh, dw)
          }
          else {
            context.drawImage(image as CanvasImageSource, frame.x, frame.y, frame.width, frame.height, dx, dy, dw, dh)
          }
        }
        else {
          context.drawImage(image as CanvasImageSource, left, top, width, height)
        }
      }
    }
  }
  finally {
    context.restore()
  }
}

export interface Renderer2DOptions {
  /** 图像缩放采样；省略或宿主没有平滑开关时，保留 Canvas 的设置。 */
  scaleMode?: ImageScaleMode
}

export function createRenderer2D(canvas: CanvasTarget, { scaleMode }: Renderer2DOptions = {}): Renderer2D {
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | null | undefined
  if (!context) {
    throw new Error('Canvas 2D context is unavailable')
  }

  const stage = new Container2D()
  let logicalWidth: number | undefined
  let logicalHeight: number | undefined
  return {
    stage,
    resize(width, height, pixelRatio) {
      resizeCanvas(canvas, width, height, pixelRatio)
      logicalWidth = width
      logicalHeight = height
    },
    render() {
      const { width, height } = canvas
      context.save()
      try {
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, width, height)
        const scaleX = logicalWidth === undefined ? 1 : width / logicalWidth
        const scaleY = logicalHeight === undefined ? 1 : height / logicalHeight
        if (scaleX !== 1 || scaleY !== 1) {
          context.scale(scaleX, scaleY)
        }
        context.globalAlpha = 1
        applyBlendMode(context, 'source-over')
        if (scaleMode !== undefined && typeof context.imageSmoothingEnabled === 'boolean') {
          context.imageSmoothingEnabled = scaleMode === 'linear'
        }
        renderNode(context, stage, 1)
      }
      finally {
        context.restore()
      }
    },
  }
}

/** 独立的 2D 场景；渲染结果可作为普通精灵加入另一个场景。 */
export interface RasterLayer2D extends Renderer2D {
  readonly sprite: Sprite2D
}

/** 使用调用者提供的离屏画布。尺寸按逻辑像素指定；调用 render 后才会更新精灵的内容。 */
export function createRasterLayer2D(canvas: CanvasTarget, options?: Renderer2DOptions): RasterLayer2D {
  const renderer = createRenderer2D(canvas, options)
  const sprite = new Sprite2D(canvas)
  return {
    stage: renderer.stage,
    sprite,
    resize(width, height, pixelRatio) {
      renderer.resize(width, height, pixelRatio)
      sprite.width = width
      sprite.height = height
    },
    render: renderer.render,
  }
}
