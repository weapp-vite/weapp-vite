/** 画布逻辑尺寸和可选的四边留白；不读取物理像素比。 */
export interface ViewportContentSource {
  readonly width: number
  readonly height: number
  readonly leftInset?: number
  readonly rightInset?: number
  readonly topInset?: number
  readonly bottomInset?: number
}

/** 相对于原画布左上角的可用矩形，单位为逻辑像素。 */
export interface ViewportContentRect {
  x: number
  y: number
  width: number
  height: number
}

function nonNegative(value: number, field: keyof ViewportContentSource): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`Viewport ${field} must be finite and non-negative`)
  }
  return value
}

/** 扣除安全区留白，不移动画布或触点原点。复用的矩形须与输入分开。 */
export function getViewportContent(viewport: ViewportContentSource, out?: ViewportContentRect): ViewportContentRect {
  if (viewport === out) {
    throw new TypeError('Viewport and output rectangle must be different objects')
  }
  const { leftInset = 0, rightInset = 0, topInset = 0, bottomInset = 0 } = viewport
  const width = nonNegative(viewport.width, 'width')
  const height = nonNegative(viewport.height, 'height')
  const x = Math.min(width, nonNegative(leftInset, 'leftInset'))
  const y = Math.min(height, nonNegative(topInset, 'topInset'))
  const contentWidth = Math.max(0, width - x - nonNegative(rightInset, 'rightInset'))
  const contentHeight = Math.max(0, height - y - nonNegative(bottomInset, 'bottomInset'))
  if (!out) {
    return { x, y, width: contentWidth, height: contentHeight }
  }
  out.x = x
  out.y = y
  out.width = contentWidth
  out.height = contentHeight
  return out
}
