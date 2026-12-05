import type { Container2D, Sprite2D } from '@wevu/pixijs/2d'
import type { CanvasTarget, Viewport } from './types'
import { createRenderer2D, Rect2D } from '@wevu/pixijs/2d'

interface TextStyle {
  color?: string
  size?: number
  align?: 'left' | 'center' | 'right'
}

interface Label {
  value: string
  x: number
  y: number
  style: TextStyle
}

const defaultStyle: TextStyle = {}
const titleStyle: TextStyle = { size: 26 }
const subtitleStyle: TextStyle = { size: 13, color: '#b8c8e8' }
const buttonStyle: TextStyle = { size: 15, color: '#10182a', align: 'center' }

/** 共享 2D 画板：图形交给场景树，文字作为独立 HUD 绘制。 */
export function createBoard(canvas: CanvasTarget) {
  const render = createRenderer2D(canvas)
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  const rectangles: Rect2D[] = []
  const labels: Label[] = []
  let shapeCount = 0
  let labelCount = 0
  let viewport: Viewport
  let rectangleLayer = render.stage
  let spriteLayer: Container2D | undefined

  function rect(x: number, y: number, width: number, height: number, color: string) {
    let shape = rectangles[shapeCount]
    if (!shape) {
      shape = new Rect2D(width, height, color)
      rectangles.push(shape)
      rectangleLayer.addChild(shape)
    }
    shapeCount++
    shape.visible = width > 0 && height > 0
    shape.x = x
    shape.y = y
    shape.width = width
    shape.height = height
    shape.color = color
  }

  function text(value: string, x: number, y: number, style = defaultStyle) {
    const label = labels[labelCount]
    if (label) {
      label.value = value
      label.x = x
      label.y = y
      label.style = style
    }
    else {
      labels.push({ value, x, y, style })
    }
    labelCount++
  }

  return {
    resize(next: Viewport) {
      viewport = next
      render.resize(next.width, next.height, next.pixelRatio)
    },
    begin(title: string, subtitle: string) {
      shapeCount = 0
      labelCount = 0
      const { width, height, topInset } = viewport
      rect(0, 0, width, height, '#10182a')
      text(title, 18, topInset + 16, titleStyle)
      text(subtitle, 18, topInset + 45, subtitleStyle)
    },
    rect,
    addSprite(sprite: Sprite2D) {
      if (!spriteLayer) {
        // 首次用到精灵时才分层，保证图块位于精灵后方。
        rectangleLayer = render.stage.group()
        for (const shape of rectangles) {
          rectangleLayer.addChild(shape)
        }
        spriteLayer = render.stage.group()
      }
      spriteLayer.addChild(sprite)
    },
    removeSprite(sprite: Sprite2D) {
      spriteLayer?.removeChild(sprite)
    },
    text,
    button(label: string, x: number, y: number, width: number, height: number, color = '#a9a4ff') {
      rect(x, y, width, height, color)
      text(label, x + width / 2, y + height / 2, buttonStyle)
    },
    end() {
      for (let i = shapeCount; i < rectangles.length; i++) {
        rectangles[i].visible = false
      }
      render.render()
      context.save()
      try {
        context.setTransform(canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0)
        context.textBaseline = 'middle'
        for (let i = 0; i < labelCount; i++) {
          const { value, x, y, style } = labels[i]
          context.fillStyle = style.color ?? '#f8fafc'
          context.font = `${style.size ?? 16}px sans-serif`
          context.textAlign = style.align ?? 'left'
          context.fillText(value, x, y)
        }
      }
      finally {
        context.restore()
      }
    },
  }
}
