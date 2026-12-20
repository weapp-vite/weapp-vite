/** 单个状态空间节点（由 TLA-ts BFS 探索脚本预生成）。 */
export interface TlaStateNode {
  id: number
  depth: number
  parent: number | null
  via: string | null
  label: string
  vars: Record<string, string | number | boolean>
  isStart: boolean
  isFailing: boolean
  isTerminal: boolean
}

/** 单个状态迁移边。 */
export interface TlaStateEdge {
  from: number
  to: number
  label: string
  isOnBugPath: boolean
}

/** 单个形式化模型的完整状态空间数据集。 */
export interface TlaModelDataset {
  id: string
  name: string
  subtitle: string
  file: string
  pkg: string
  bugMode: boolean
  summary: string
  invariantName: string
  invariantDesc: string
  status: 'violated' | 'verified'
  failingId: number | null
  bugPathNodes: number[]
  truncated: boolean
  stats: {
    states: number
    transitions: number
    depth: number
    violations: number
  }
  states: TlaStateNode[]
  edges: TlaStateEdge[]
}

/** 布局后的状态节点坐标与尺寸。 */
export interface PlacedCell extends TlaStateNode {
  sub: string
  width: number
  height: number
  x: number
  top: number
}

/** 布局后的贝塞尔迁移边与箭头路径。 */
export interface PlacedLink extends TlaStateEdge {
  idx: number
  isUp: boolean
  isSide: boolean
  dPath: string
  head: string
  labelX: number
  labelY: number
}

/** 单个状态空间模型的完整画布布局结果。 */
export interface StatechartLayout {
  cells: PlacedCell[]
  links: PlacedLink[]
  width: number
  height: number
}
