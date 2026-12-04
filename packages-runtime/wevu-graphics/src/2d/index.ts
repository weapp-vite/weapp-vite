import type { CanvasTarget } from '../canvas'
import { resizeCanvas } from '../canvas'

const parents = new WeakMap<Transform2D, Container2D | null>()
const children = Symbol('children')

class Transform2D {
  x = 0
  y = 0
  /** 绕节点局部原点旋转，单位为弧度。 */
  rotation = 0
  scaleX = 1
  scaleY = 1
  /** 与祖先的不透明度相乘；大于 1 按 1 处理，非正值或 NaN 隐藏该子树。 */
  alpha = 1
  visible = true

  constructor() {
    parents.set(this, null)
  }
}

export type Node2D = Container2D | Rect2D | Sprite2D

export interface Image2D {
  width: number
  height: number
}

function getParent(node: Transform2D) {
  const parent = parents.get(node)
  if (parent === undefined) {
    throw new TypeError('Use the original 2D node instead of a reactive proxy')
  }
  return parent
}

export class Container2D extends Transform2D {
  readonly [children]: Node2D[] = []

  /** 将节点移至末尾；形成循环时抛出错误，原有父子关系保持不变。 */
  addChild(node: Node2D): void {
    getParent(this)
    const previous = getParent(node)
    if (node instanceof Container2D && this.isWithin(node)) {
      throw new Error('Cannot add a container to itself or one of its descendants')
    }
    previous?.detachChild(node)
    this[children].push(node)
    parents.set(node, this)
  }

  removeChild(node: Node2D): void {
    getParent(this)
    if (getParent(node) === this) {
      this.detachChild(node)
    }
  }

  private detachChild(node: Node2D): void {
    const siblings = this[children]
    siblings.splice(siblings.indexOf(node), 1)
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

export class Rect2D extends Transform2D {
  constructor(public width: number, public height: number, public color: string) {
    super()
  }
}

export class Sprite2D extends Transform2D {
  constructor(public image: Image2D, public width?: number, public height?: number) {
    super()
  }
}

export interface Renderer2D {
  readonly stage: Container2D
  resize: (width: number, height: number, pixelRatio?: number) => void
  render: () => void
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
    if (alpha !== parentAlpha) {
      context.globalAlpha = alpha
    }

    if (node instanceof Container2D) {
      for (const child of node[children]) {
        renderNode(context, child, alpha)
      }
    }
    else if (node instanceof Rect2D) {
      context.fillStyle = node.color
      context.fillRect(0, 0, node.width, node.height)
    }
    else {
      const { width: sourceWidth, height: sourceHeight } = node.image
      const width = node.width ?? sourceWidth
      const height = node.height ?? sourceHeight
      if (sourceWidth > 0 && sourceHeight > 0 && width > 0 && height > 0) {
        context.drawImage(node.image as CanvasImageSource, 0, 0, width, height)
      }
    }
  }
  finally {
    context.restore()
  }
}

export function createRenderer2D(canvas: CanvasTarget): Renderer2D {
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
        context.globalCompositeOperation = 'source-over'
        renderNode(context, stage, 1)
      }
      finally {
        context.restore()
      }
    },
  }
}
