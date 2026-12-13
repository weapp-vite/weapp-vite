import type { Container2D, Text2D } from '@wevu/pixijs/2d'
import type { ViewportContentRect } from '@wevu/pixijs/game'
import type { CanvasTarget, Viewport } from './types'
import { createRenderer2D, Rect2D } from '@wevu/pixijs/2d'
import { getViewportContent } from '@wevu/pixijs/game'

interface TextStyle {
  color?: string
  size?: number
  align?: 'left' | 'center' | 'right'
  fontFamily?: string
}

const defaultStyle: TextStyle = {}
const titleStyle: TextStyle = { size: 26 }
const subtitleStyle: TextStyle = { size: 13, color: '#b8c8e8' }
const buttonStyle: TextStyle = { size: 15, color: '#10182a', align: 'center' }

/** 共享 2D 画板：图块、叠加层和 HUD 文字按场景顺序绘制。 */
export function createBoard(canvas: CanvasTarget) {
  const render = createRenderer2D(canvas)
  render.stage.sortableChildren = true
  const rectangleLayer = render.stage.group()
  const hud = render.stage.group({ zIndex: 2 })
  const rectangles: Rect2D[] = []
  const labels: Text2D[] = []
  let shapeCount = 0
  let labelCount = 0
  let viewport: Viewport
  const content = { x: 0, y: 0, width: 0, height: 0 }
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
    let label = labels[labelCount]
    if (!label) {
      label = hud.text(value, { baseline: 'middle' })
      labels.push(label)
    }
    label.text = value
    label.x = x
    label.y = y
    label.font = `${style.size ?? 16}px ${style.fontFamily ?? 'sans-serif'}`
    label.color = style.color ?? '#f8fafc'
    label.align = style.align ?? 'left'
    label.visible = true
    labelCount++
  }

  function buttonLabel(label: string, x: number, y: number, width: number, height: number) {
    text(label, x + width / 2, y + height / 2, buttonStyle)
  }

  return {
    resize(next: Viewport) {
      viewport = next
      getViewportContent(next, content)
      render.resize(next.width, next.height, next.pixelRatio)
    },
    get content(): Readonly<ViewportContentRect> {
      return content
    },
    begin(title: string, subtitle: string) {
      shapeCount = 0
      labelCount = 0
      const { width, height } = viewport
      rect(0, 0, width, height, '#10182a')
      if (content.width > 0 && content.height > 0) {
        text(title, content.x + 18, content.y + 16, titleStyle)
        text(subtitle, content.x + 18, content.y + 45, subtitleStyle)
      }
    },
    rect,
    get overlay(): Container2D {
      if (!spriteLayer) {
        spriteLayer = render.stage.group({ zIndex: 1 })
      }
      return spriteLayer
    },
    text,
    buttonLabel,
    button(label: string, x: number, y: number, width: number, height: number, color = '#a9a4ff') {
      rect(x, y, width, height, color)
      buttonLabel(label, x, y, width, height)
    },
    end() {
      for (let i = shapeCount; i < rectangles.length; i++) {
        rectangles[i].visible = false
      }
      for (let i = labelCount; i < labels.length; i++) {
        labels[i].visible = false
      }
      render.render()
    },
  }
}
