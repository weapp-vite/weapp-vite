// 显示尺寸为零时保留原偏移，避免正在收起的画布在释放按键时产生非有限坐标。
export function toWebLayoutOffset(offset: number, displaySize: number, layoutSize: number): number {
  return displaySize > 0 ? offset * (layoutSize / displaySize) : offset
}

export type WebCanvasBounds = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>

/** 画布位图只占用 CSS 内容盒；样式宽高是否计入边缘由 box-sizing 决定。 */
export function readWebCanvasBox(style: CSSStyleDeclaration) {
  const left = (Number.parseFloat(style.borderLeftWidth) || 0) + (Number.parseFloat(style.paddingLeft) || 0)
  const top = (Number.parseFloat(style.borderTopWidth) || 0) + (Number.parseFloat(style.paddingTop) || 0)
  const extraWidth = left + (Number.parseFloat(style.borderRightWidth) || 0) + (Number.parseFloat(style.paddingRight) || 0)
  const extraHeight = top + (Number.parseFloat(style.borderBottomWidth) || 0) + (Number.parseFloat(style.paddingBottom) || 0)
  const borderBox = style.boxSizing === 'border-box'
  const width = Number.parseFloat(style.width) - (borderBox ? extraWidth : 0)
  const height = Number.parseFloat(style.height) - (borderBox ? extraHeight : 0)
  return { width, height, left, top, extraWidth, extraHeight }
}

/** 当前显示矩形含 CSS 缩放；按照相同倍率移除边框和内边距。 */
export function webCanvasContentBounds(bounds: WebCanvasBounds, box: ReturnType<typeof readWebCanvasBox> | undefined): WebCanvasBounds {
  if (!box || (box.extraWidth === 0 && box.extraHeight === 0)) {
    return bounds
  }
  const scaleX = bounds.width / (box.width + box.extraWidth)
  const scaleY = bounds.height / (box.height + box.extraHeight)
  const left = bounds.left + box.left * scaleX
  const top = bounds.top + box.top * scaleY
  const width = box.width * scaleX
  const height = box.height * scaleY
  return { left, top, width, height, right: left + width, bottom: top + height }
}

export function containsWebCanvasPoint({ left, top, right, bottom }: WebCanvasBounds, x: number, y: number): boolean {
  return x >= left && y >= top && x < right && y < bottom
}
