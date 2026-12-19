/** 两轴均为数据坐标，包含边界。 */
export interface DenseBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface ScatterHitOptions {
  /** 同时限制触点和候选点的可见范围。 */
  bounds?: DenseBounds
  /** 每单位数据对应的逻辑像素数。不指定比例时，容差使用数据单位。 */
  xScale?: number
  yScale?: number
}

function contains(bounds: DenseBounds, x: number, y: number) {
  return x >= bounds.xMin && x <= bounds.xMax && y >= bounds.yMin && y <= bounds.yMax
}

function createGrid<Row extends readonly number[]>(source: readonly Row[]) {
  let left = Infinity
  let right = -Infinity
  let bottom = Infinity
  let top = -Infinity
  for (let i = 0; i < source.length; i++) {
    const x = source[i][0]
    const y = source[i][1]
    if (Number.isFinite(x) && Number.isFinite(y)) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      bottom = Math.min(bottom, y)
      top = Math.max(top, y)
    }
  }

  // 按点数而非坐标跨度分配网格，避免稀疏类目、时间戳等撑大索引。
  const side = Math.max(1, Math.ceil(Math.sqrt(source.length / 8)))
  const heads = new Int32Array(side * side).fill(-1)
  const next = new Int32Array(source.length)
  function cell(value: number, min: number, max: number) {
    if (min === max || value <= min || !Number.isFinite(max - min)) {
      return 0
    }
    return Math.min(side - 1, Math.floor((value - min) / (max - min) * side))
  }

  // 链表只保存源下标，后绘制的点在桶首。
  for (let i = 0; i < source.length; i++) {
    const x = source[i][0]
    const y = source[i][1]
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const bucket = cell(y, bottom, top) * side + cell(x, left, right)
      next[i] = heads[bucket]
      heads[bucket] = i
    }
  }

  function visit(xMin: number, xMax: number, yMin: number, yMax: number, accept: (index: number) => void) {
    if (xMax < left || xMin > right || yMax < bottom || yMin > top) {
      return
    }
    const first = cell(xMin, left, right)
    const last = cell(xMax, left, right)
    const end = cell(yMax, bottom, top)
    for (let row = cell(yMin, bottom, top); row <= end; row++) {
      for (let col = first; col <= last; col++) {
        for (let i = heads[row * side + col]; i !== -1; i = next[i]) {
          const point = source[i]
          if (point[0] >= xMin && point[0] <= xMax && point[1] >= yMin && point[1] <= yMax) {
            accept(i)
          }
        }
      }
    }
  }

  function window(bounds: DenseBounds) {
    const sourceIndices: number[] = []
    // 全景直接按源顺序取数，局部窗口只对命中的下标排序，保持绘制顺序。
    if (contains(bounds, left, bottom) && contains(bounds, right, top)) {
      for (let i = 0; i < source.length; i++) {
        if (Number.isFinite(source[i][0]) && Number.isFinite(source[i][1])) {
          sourceIndices.push(i)
        }
      }
    }
    else {
      visit(bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax, i => sourceIndices.push(i))
      sourceIndices.sort((a, b) => a - b)
    }
    return { data: sourceIndices.map(i => source[i]), sourceIndices }
  }

  function hit(x: number, y: number, bounds?: DenseBounds) {
    if (!(x >= left && x <= right && y >= bottom && y <= top) || (bounds && !contains(bounds, x, y))) {
      return -1
    }
    const bucket = cell(y, bottom, top) * side + cell(x, left, right)
    for (let i = heads[bucket]; i !== -1; i = next[i]) {
      if (source[i][0] === x && source[i][1] === y) {
        return i
      }
    }
    return -1
  }

  return { window, hit, visit }
}

/**
 * 为 [列, 行, 值] 建立索引。hit 精确返回源下标，同格取最后一项，未命中为 -1。
 * window 保留原始数据行，sourceIndices 将窗口内下标映射回源下标。坐标或顺序改变后需重建。
 */
export function createHeatmapIndex<Row extends readonly number[]>(source: readonly Row[]) {
  const { window, hit } = createGrid(source)
  return { window, hit }
}

/**
 * 为 [x, y, ...] 建立索引。nearest 在容差半径内返回最近的源下标，等距取最小下标，未命中为 -1。
 * window 与热力图使用相同的数据窗。缩放只需更新范围和比例，坐标或顺序改变后需重建。
 */
export function createScatterIndex<Row extends readonly number[]>(source: readonly Row[]) {
  const { window, visit } = createGrid(source)
  function nearest(x: number, y: number, tolerance: number, options?: ScatterHitOptions) {
    const bounds = options?.bounds
    const sx = Math.abs(options?.xScale ?? 1)
    const sy = Math.abs(options?.yScale ?? 1)
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(tolerance) || tolerance < 0
      || !Number.isFinite(sx) || !Number.isFinite(sy) || !sx || !sy || (bounds && !contains(bounds, x, y))) {
      return -1
    }
    const dx = tolerance / sx
    const dy = tolerance / sy
    let best = -1
    let distance = tolerance
    visit(
      Math.max(x - dx, bounds?.xMin ?? -Infinity),
      Math.min(x + dx, bounds?.xMax ?? Infinity),
      Math.max(y - dy, bounds?.yMin ?? -Infinity),
      Math.min(y + dy, bounds?.yMax ?? Infinity),
      (i) => {
        const point = source[i]
        const d = Math.hypot((point[0] - x) * sx, (point[1] - y) * sy)
        if (d < distance || (d === distance && (best < 0 || i < best))) {
          best = i
          distance = d
        }
      },
    )
    return best
  }
  return { window, nearest }
}
