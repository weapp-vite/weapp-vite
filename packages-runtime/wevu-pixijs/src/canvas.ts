export interface CanvasTarget {
  width: number
  height: number
  getContext: {
    (type: '2d'): unknown
    (type: 'webgl'): unknown
  }
}

export function resizeCanvas(canvas: CanvasTarget, width: number, height: number, pixelRatio = 1): void {
  const pixelWidth = width * pixelRatio
  const pixelHeight = height * pixelRatio
  if (!(width > 0 && height > 0 && pixelRatio > 0 && Number.isFinite(pixelWidth) && Number.isFinite(pixelHeight))) {
    throw new RangeError('Canvas dimensions and pixel ratio must be positive and finite')
  }

  const nextWidth = Math.max(1, Math.round(pixelWidth))
  const nextHeight = Math.max(1, Math.round(pixelHeight))
  if (canvas.width !== nextWidth) {
    canvas.width = nextWidth
  }
  if (canvas.height !== nextHeight) {
    canvas.height = nextHeight
  }
}
