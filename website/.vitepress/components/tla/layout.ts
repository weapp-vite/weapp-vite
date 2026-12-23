import type { PlacedCell, PlacedLink, StatechartLayout, TlaModelDataset } from './types'

const CARD_HEIGHT = 44
const ROW_GAP = 86
const COL_GAP = 42
const MARGIN = 44

function measureTextWidth(text: string): number {
  let total = 0
  for (const ch of text) {
    total += ch.charCodeAt(0) > 127 ? 13 : 7.6
  }
  return total
}

function estimateCardWidth(label: string, subText: string): number {
  const w1 = measureTextWidth(label) + 42
  const w2 = measureTextWidth(subText) + 36
  return Math.max(152, Math.min(248, Math.ceil(Math.max(w1, w2))))
}

/** 生成卡片第二行的精简变量摘要。 */
export function compactVarSummary(vars: Record<string, string | number | boolean>): string {
  return Object.entries(vars)
    .slice(0, 2)
    .map(([k, v]) => `${k.replace(/State$|Recorded$|Forwarded$|Confirmed$|Verified$/, '')}=${String(v)}`)
    .join(' · ')
}

/**
 * 计算分层 DAG 布局（按 BFS depth 分层、4 轮父节点重心排序减少连线交叉，并生成平滑贝塞尔路径与箭头）。
 */
export function computeStatechartLayout(model: TlaModelDataset): StatechartLayout {
  const layers = new Map<number, PlacedCell[]>()
  const cells: PlacedCell[] = model.states.map((s) => {
    const sub = compactVarSummary(s.vars)
    const width = estimateCardWidth(s.label, sub)
    const cell: PlacedCell = {
      ...s,
      sub,
      width,
      height: CARD_HEIGHT,
      x: 0,
      top: MARGIN + s.depth * (CARD_HEIGHT + ROW_GAP),
    }
    const list = layers.get(s.depth) ?? []
    list.push(cell)
    layers.set(s.depth, list)
    return cell
  })

  const depths = [...layers.keys()].sort((a, b) => a - b)

  const layoutLayer = (list: PlacedCell[]) => {
    const totalW = list.reduce((sum, c) => sum + c.width, 0) + Math.max(0, list.length - 1) * COL_GAP
    let cursor = -totalW / 2
    for (const c of list) {
      c.x = cursor + c.width / 2
      cursor += c.width + COL_GAP
    }
  }

  for (const d of depths) {
    layoutLayer(layers.get(d)!)
  }

  for (let pass = 0; pass < 4; pass++) {
    for (const d of depths.slice(1)) {
      const list = layers.get(d)!
      list.sort((a, b) => {
        const pa = a.parent !== null ? cells[a.parent].x : a.x
        const pb = b.parent !== null ? cells[b.parent].x : b.x
        return pa - pb || a.id - b.id
      })
      layoutLayer(list)
    }
  }

  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = 0
  for (const c of cells) {
    minX = Math.min(minX, c.x - c.width / 2)
    maxX = Math.max(maxX, c.x + c.width / 2)
    maxY = Math.max(maxY, c.top + c.height)
  }

  const shiftX = Number.isFinite(minX) ? MARGIN - minX : MARGIN
  for (const c of cells) {
    c.x += shiftX
  }

  const width = Number.isFinite(minX) ? maxX - minX + MARGIN * 2 : MARGIN * 2
  const height = maxY + MARGIN + 20

  const outMap = new Map<number, number[]>()
  const inMap = new Map<number, number[]>()
  model.edges.forEach((e, idx) => {
    const outs = outMap.get(e.from) ?? []
    outs.push(idx)
    outMap.set(e.from, outs)

    const ins = inMap.get(e.to) ?? []
    ins.push(idx)
    inMap.set(e.to, ins)
  })

  const links: PlacedLink[] = model.edges.map((e, idx) => {
    const u = cells[e.from]
    const v = cells[e.to]
    const isUp = v.depth < u.depth
    const isSide = v.depth === u.depth

    const outs = outMap.get(e.from) ?? [idx]
    const ins = inMap.get(e.to) ?? [idx]
    const outOrder = outs.indexOf(idx) - (outs.length - 1) / 2
    const inOrder = ins.indexOf(idx) - (ins.length - 1) / 2

    const x1 = u.x + outOrder * Math.min(20, (u.width - 28) / Math.max(1, outs.length))
    const x2 = v.x + inOrder * Math.min(20, (v.width - 28) / Math.max(1, ins.length))

    let dPath: string
    let labelX: number
    let labelY: number
    let tipX: number
    let tipY: number
    let ang: number

    if (isSide) {
      const dir = x2 >= x1 ? 1 : -1
      const sx = dir > 0 ? u.x + u.width / 2 : u.x - u.width / 2
      const sy = u.top + u.height / 2
      const ex = dir > 0 ? v.x - v.width / 2 : v.x + v.width / 2
      const ey = v.top + v.height / 2
      const arcY = sy - 26
      dPath = `M ${sx} ${sy} Q ${(sx + ex) / 2} ${arcY} ${ex} ${ey}`
      labelX = (sx + ex) / 2
      labelY = arcY + 8
      tipX = ex
      tipY = ey
      ang = Math.atan2(ey - arcY, ex - (sx + ex) / 2)
    }
    else if (isUp) {
      const side = u.x >= v.x ? 1 : -1
      const sx = u.x + side * (u.width / 2)
      const sy = u.top + u.height * 0.45
      const ex = v.x + side * (v.width / 2)
      const ey = v.top + v.height * 0.55
      const bow = side * (46 + Math.abs(u.depth - v.depth) * 14)
      const cx = (side > 0 ? Math.max(sx, ex) : Math.min(sx, ex)) + bow
      dPath = `M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ey}, ${ex} ${ey}`
      labelX = cx * 0.75 + ((sx + ex) / 2) * 0.25
      labelY = (sy + ey) / 2
      tipX = ex
      tipY = ey
      ang = Math.atan2(0, ex - cx)
    }
    else {
      const sy = u.top + u.height
      const ey = v.top
      const dy = Math.max(36, (ey - sy) * 0.48)
      dPath = `M ${x1} ${sy} C ${x1} ${sy + dy}, ${x2} ${ey - dy}, ${x2} ${ey}`
      labelX = (x1 + x2) / 2
      labelY = (sy + ey) / 2
      tipX = x2
      tipY = ey
      ang = Math.atan2(dy, 0)
    }

    const headLen = 7
    const headW = 4
    const hx1 = tipX - headLen * Math.cos(ang) + headW * Math.sin(ang)
    const hy1 = tipY - headLen * Math.sin(ang) - headW * Math.cos(ang)
    const hx2 = tipX - headLen * Math.cos(ang) - headW * Math.sin(ang)
    const hy2 = tipY - headLen * Math.sin(ang) + headW * Math.cos(ang)
    const head = `M ${tipX} ${tipY} L ${hx1.toFixed(1)} ${hy1.toFixed(1)} L ${hx2.toFixed(1)} ${hy2.toFixed(1)} Z`

    return {
      ...e,
      idx,
      isUp,
      isSide,
      dPath,
      head,
      labelX,
      labelY,
    }
  })

  return { cells, links, width, height }
}

/** 回溯指定状态到初始态 Init 的因果祖先节点与边集合。 */
export function getAncestorChain(model: TlaModelDataset, targetId: number): {
  nodes: Set<number>
  edges: Set<string>
} {
  const nodes = new Set<number>()
  const edges = new Set<string>()
  let cur: number | null | undefined = targetId
  while (cur !== null && cur !== undefined) {
    nodes.add(cur)
    const p = model.states[cur]?.parent
    if (p !== null && p !== undefined) {
      edges.add(`${p}->${cur}`)
    }
    cur = p
  }
  return { nodes, edges }
}
