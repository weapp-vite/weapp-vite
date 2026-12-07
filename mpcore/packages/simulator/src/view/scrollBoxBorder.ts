import valueParser from 'postcss-value-parser'

const BORDER_SIZE_PROPERTY_RE = /^border(?:-(top|right|bottom|left|block(?:-start|-end)?|inline(?:-start|-end)?))?(?:-(width|style))?$/
const ZERO_WIDTH_RE = /^[+-]?(?:0+(?:\.0+)?|\.0+)(?:r?px)?$/i
const INVISIBLE_STYLE_RE = /^(?:none|hidden)$/
const VISIBLE_STYLE_RE = /^(?:dotted|dashed|solid|double|groove|ridge|inset|outset)$/
const UNRESOLVED_SHORTHAND_RE = /\\|\b(?:var|env|attr|calc|min|max|clamp)\(|\b(?:inherit|initial|unset|revert(?:-layer)?)\b/i

interface BorderEdge {
  width?: number
  visible?: boolean
}

const physicalEdges = ['top', 'right', 'bottom', 'left'] as const
const logicalAxes = [['block-start', 'block-end'], ['inline-start', 'inline-end']] as const
const emptyBorderExtents = { width: 0, height: 0 }
type PhysicalEdge = typeof physicalEdges[number]
type Edge = PhysicalEdge | typeof logicalAxes[number][number]
type BorderEdges = Partial<Record<Edge, BorderEdge>>

function maxBorderWidth(physical?: BorderEdge, logical?: BorderEdge) {
  const alwaysInvisible = (physical?.visible === false || logical?.visible === false)
    && physical?.visible !== true && logical?.visible !== true
  if ((!physical && !logical) || alwaysInvisible) {
    return 0
  }
  if (physical?.width === undefined && logical?.width === undefined) {
    return Infinity
  }
  return Math.max(physical?.width ?? 0, logical?.width ?? 0)
}

export function recordScrollBoxBorder(
  edges: BorderEdges,
  property: string,
  value: string,
  resolveLength: (value: string) => number | undefined,
) {
  const match = property.match(BORDER_SIZE_PROPERTY_RE)
  if (!match) {
    return
  }
  const [, side, part] = match
  let sides: readonly Edge[]
  switch (side) {
    case undefined:
      sides = physicalEdges
      break
    case 'block':
      sides = ['block-start', 'block-end']
      break
    case 'inline':
      sides = ['inline-start', 'inline-end']
      break
    default:
      sides = [side as Edge]
  }
  const nodes = valueParser(value.toLowerCase()).nodes.filter(node => node.type !== 'space' && node.type !== 'comment')
  const tokens = nodes.map(node => node.type === 'word' ? node.value : '')
  const readWidth = (token: string) => ZERO_WIDTH_RE.test(token) ? 0 : resolveLength(token)
  if (!part) {
    const unresolved = !tokens.length || UNRESOLVED_SHORTHAND_RE.test(value)
    const visible = unresolved || tokens.some(token => VISIBLE_STYLE_RE.test(token))
    const widths = unresolved ? [] : tokens.map(readWidth).filter(width => width !== undefined)
    const width = widths.length > 1 ? Infinity : (widths[0] ?? Infinity)
    for (const side of sides) {
      const edge = edges[side] ??= {}
      // 保留各个声明可能产生的最大宽度，避免未知优先级低估边框。
      edge.width = Math.max(edge.width ?? 0, width)
      edge.visible ||= visible
    }
  }
  else {
    // 物理四边按上、右、下、左展开，逻辑轴按起、止展开。
    for (const [index, side] of sides.entries()) {
      const token = tokens.length > sides.length ? '' : (tokens[index] ?? tokens[index % 2] ?? tokens[0] ?? '')
      const edge = edges[side] ??= {}
      if (part === 'width') {
        edge.width = Math.max(edge.width ?? 0, readWidth(token) ?? Infinity)
      }
      else {
        edge.visible ||= !INVISIBLE_STYLE_RE.test(token)
      }
    }
  }
}

export function resolveScrollBoxBorderExtents(edges: BorderEdges) {
  if (!Object.keys(edges).length) {
    return emptyBorderExtents
  }
  const maxAxisWidth = (start: PhysicalEdge, end: PhysicalEdge) => {
    // 书写方向可继承，两条对边必须映射到同一个逻辑轴。
    return Math.max(...logicalAxes.flatMap(([first, last]) => [
      maxBorderWidth(edges[start], edges[first]) + maxBorderWidth(edges[end], edges[last]),
      maxBorderWidth(edges[start], edges[last]) + maxBorderWidth(edges[end], edges[first]),
    ]))
  }
  return { width: maxAxisWidth('left', 'right'), height: maxAxisWidth('top', 'bottom') }
}
