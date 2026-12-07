import valueParser from 'postcss-value-parser'

const BORDER_SIZE_PROPERTY_RE = /^border(?:-(top|right|bottom|left|block(?:-start|-end)?|inline(?:-start|-end)?))?(?:-(width|style))?$/
const ZERO_WIDTH_RE = /^[+-]?(?:0+(?:\.0+)?|\.0+)(?:r?px)?$/i
const INVISIBLE_STYLE_RE = /^(?:none|hidden)$/
const VISIBLE_STYLE_RE = /^(?:dotted|dashed|solid|double|groove|ridge|inset|outset)$/
const UNRESOLVED_SHORTHAND_RE = /\\|\b(?:var|env|attr)\(|\b(?:inherit|initial|unset|revert(?:-layer)?)\b/i

interface BorderEdge {
  width?: boolean
  style?: boolean
}

const physicalEdges = ['top', 'right', 'bottom', 'left'] as const
const logicalEdges = ['block-start', 'inline-end', 'block-end', 'inline-start'] as const
type Edge = typeof physicalEdges[number] | typeof logicalEdges[number]
type BorderEdges = Partial<Record<Edge, BorderEdge>>

function recordBorderEdge(edges: BorderEdges, side: Edge, property: keyof BorderEdge, mayOccupySpace: boolean) {
  const edge = edges[side] ??= {}
  // 各声明独立保留可能占位的证据，不把重复声明或优先级当作可安全抵消的尺寸。
  edge[property] = edge[property] || mayOccupySpace
}

/** 只有宽度恒为零或样式恒不绘制时，才可忽略该边框。 */
function canIgnoreEdge(physical?: BorderEdge, logical?: BorderEdge) {
  const alwaysZeroWidth = (physical?.width === false || logical?.width === false)
    && physical?.width !== true && logical?.width !== true
  const alwaysInvisible = (physical?.style === false || logical?.style === false)
    && physical?.style !== true && logical?.style !== true
  return (!physical && !logical)
    || alwaysZeroWidth || alwaysInvisible
}

export function recordScrollBoxBorder(edges: BorderEdges, property: string, value: string) {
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
  if (!part) {
    const unresolved = !tokens.length || UNRESOLVED_SHORTHAND_RE.test(value)
    for (const edge of sides) {
      // 简写中省略样式时默认为 none，省略宽度时使用默认边框宽度。
      recordBorderEdge(edges, edge, 'width', unresolved || !tokens.some(token => ZERO_WIDTH_RE.test(token)))
      recordBorderEdge(edges, edge, 'style', unresolved || tokens.some(token => VISIBLE_STYLE_RE.test(token)))
    }
  }
  else {
    const isNeutral = part === 'width' ? ZERO_WIDTH_RE : INVISIBLE_STYLE_RE
    // 物理四边按上、右、下、左展开，逻辑轴按起、止展开。
    for (const [index, edge] of sides.entries()) {
      const token = tokens[index] ?? tokens[index % 2] ?? tokens[0]
      recordBorderEdge(edges, edge, part as keyof BorderEdge, tokens.length > sides.length || !token || !isNeutral.test(token))
    }
  }
}

export function scrollBoxHasUnmeasuredBorder(edges: BorderEdges) {
  // 逻辑边可能随继承的书写方向变化，物理边与逻辑边在任一组合下都须可测。
  return Object.keys(edges).length > 0
    && physicalEdges.some(physical => logicalEdges.some(logical => !canIgnoreEdge(edges[physical], edges[logical])))
}
