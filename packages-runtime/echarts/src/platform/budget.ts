export interface CanvasBudgetOptions {
  /** 同一提供者下所有已初始化画布的主缓冲区及预估图层总像素数。 */
  maxPixels: number
  /** 同时存活实例上限。指定后为尚未初始化的图表预留像素。 */
  maxInstances?: number
}

export interface CanvasBudgetUsage {
  readonly usedPixels: number
  readonly activeCount: number
}

export interface CanvasRequest {
  width: number
  height: number
  ratio: number
  maxPixels?: number
  maxSide?: number
  layers?: number
  legacy: boolean
}

/** 只降低物理分辨率，逻辑坐标保持不变。旧版上下文不能修改像素比。 */
export function fitCanvas(request: CanvasRequest, available = Infinity) {
  const { width, height, ratio, maxPixels, maxSide, layers = 1, legacy } = request
  if (!(width > 0 && height > 0 && ratio > 0 && Number.isFinite(width * height * ratio))) {
    throw new RangeError('Invalid canvas dimensions or pixel ratio.')
  }
  const limit = Math.min(available, maxPixels && maxPixels > 0 ? maxPixels : Infinity)
  const side = maxSide && maxSide > 0 ? maxSide : Infinity
  const scale = Math.min(ratio, side / Math.max(width, height), Math.sqrt(limit / (width * height * layers)))
  const w = Math.floor(width * scale)
  const h = Math.floor(height * scale)
  if (w < 1 || h < 1 || (legacy && scale < 1)) {
    throw new RangeError('Insufficient canvas pixel budget.')
  }
  return { ratio: scale, pixels: w * h * layers }
}

/** 临时文件的目标尺寸是物理像素，不能再乘设备像素比或改变源裁剪区域。 */
export function fitImageDestination(
  options: Record<string, unknown>,
  source: { width: number, height: number },
  maxPixels: number,
  maxSide: number,
) {
  if (options.destWidth == null && options.destHeight == null && options.width == null && options.height == null) {
    return options
  }
  const width = Number(options.destWidth ?? options.width ?? (source.width - Number(options.x ?? 0)))
  const height = Number(options.destHeight ?? options.height ?? (source.height - Number(options.y ?? 0)))
  const { ratio } = fitCanvas({ width, height, ratio: 1, maxPixels, maxSide, legacy: false })
  if (ratio === 1) {
    return options
  }
  return { ...options, destWidth: Math.floor(width * ratio), destHeight: Math.floor(height * ratio) }
}

/** 仅记录画布标识和像素数，不持有图表、页面或原生节点。 */
export function createCanvasBudget({ maxPixels, maxInstances }: CanvasBudgetOptions) {
  if (!Number.isSafeInteger(maxPixels) || maxPixels < 1
    || (maxInstances != null && (!Number.isSafeInteger(maxInstances) || maxInstances < 1))) {
    throw new RangeError('Canvas budget limits must be positive integers.')
  }
  const allocations = new Map<string, number>()
  let usedPixels = 0
  const usage: CanvasBudgetUsage = {
    get activeCount() { return allocations.size },
    get usedPixels() { return usedPixels },
  }
  return {
    usage,
    reserve(id: string, request: CanvasRequest) {
      const previous = allocations.get(id) ?? 0
      if (!previous && maxInstances != null && allocations.size >= maxInstances) {
        throw new RangeError('Canvas instance limit reached.')
      }
      // 未分配的名额均分剩余像素，避免首批高 DPR 画布挤占后加载的图表。
      const available = maxPixels - usedPixels + previous
      const slots = maxInstances == null ? 1 : maxInstances - allocations.size + (previous ? 1 : 0)
      const allowance = Math.max(previous, Math.floor(available / slots))
      const next = fitCanvas(request, allowance)
      usedPixels += next.pixels - previous
      allocations.set(id, next.pixels)
      return next
    },
    release(id: string) {
      usedPixels -= allocations.get(id) ?? 0
      allocations.delete(id)
    },
  }
}
