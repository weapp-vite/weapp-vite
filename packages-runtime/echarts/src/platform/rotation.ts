/** 画布旋转以宿主中心为原点。宽高始终使用同一坐标单位（逻辑或物理像素）。 */
export function createRotation(degrees: number) {
  if (!Number.isFinite(degrees)) {
    throw new RangeError('Canvas rotation must be finite.')
  }
  const angle = (degrees % 360 + 360) % 360
  const quarter = angle / 90
  const radians = angle * Math.PI / 180
  const cos = Number.isInteger(quarter) ? [1, 0, -1, 0][quarter]! : Math.cos(radians)
  const sin = Number.isInteger(quarter) ? [0, 1, 0, -1][quarter]! : Math.sin(radians)
  const swap = Math.abs(sin) > Math.abs(cos)

  function matrix(width: number, height: number) {
    const w = swap ? height : width
    const h = swap ? width : height
    const c = Math.abs(cos)
    const s = Math.abs(sin)
    const scale = !width || !height ? 1 : Math.min(w / (width * c + height * s), h / (height * c + width * s))
    const a = cos * scale
    const b = sin * scale
    return { a, b, x: (w - a * width + b * height) / 2, y: (h - b * width - a * height) / 2 }
  }

  function point(width: number, height: number, x: number, y: number, inverse: boolean) {
    const m = matrix(width, height)
    if (!inverse) {
      return { x: m.a * x - m.b * y + m.x, y: m.b * x + m.a * y + m.y }
    }
    const dx = x - m.x
    const dy = y - m.y
    const norm = m.a * m.a + m.b * m.b
    return { x: (m.a * dx + m.b * dy) / norm, y: (m.a * dy - m.b * dx) / norm }
  }

  return { angle, swap, matrix, point }
}

export type CanvasRotation = ReturnType<typeof createRotation>
export const canvasRotation = Symbol.for('@wevu/echarts/rotation')

/** 只变换主画布，离屏层仍使用引擎坐标，最终合成时旋转一次。 */
export function rotateContext(context: CanvasRenderingContext2D, rotation: CanvasRotation) {
  if (typeof context.setTransform !== 'function') {
    throw new TypeError('Canvas rotation requires setTransform support.')
  }
  let m = rotation.matrix(0, 0)
  function set(a: number, b: number, c: number, d: number, e: number, f: number) {
    context.setTransform(m.a * a - m.b * b, m.b * a + m.a * b, m.a * c - m.b * d, m.b * c + m.a * d, m.a * e - m.b * f + m.x, m.b * e + m.a * f + m.y)
  }
  function reset() {
    context.setTransform(m.a, m.b, -m.b, m.a, m.x, m.y)
  }
  const methods = new Map<PropertyKey, unknown>()
  const proxy = new Proxy(context, {
    get(target, key) {
      if (key === 'setTransform') {
        return set
      }
      if (key === 'resetTransform') {
        return reset
      }
      const value = Reflect.get(target, key, target)
      if (typeof value !== 'function') {
        return value
      }
      if (!methods.has(key)) {
        methods.set(key, value.bind(target))
      }
      return methods.get(key)
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  })
  return {
    context: proxy,
    resize(width: number, height: number) {
      m = rotation.matrix(width, height)
      reset()
    },
  }
}
