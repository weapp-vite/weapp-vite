import type { HeadlessWxRect, HeadlessWxWindowInfoResult } from '../host'
import { getNativeBooleanValue } from './nativeBoolean'

interface GeometryNode {
  attribs?: Record<string, string>
  children?: GeometryNode[]
  data?: string
  name?: string
  parent?: GeometryNode | null
  type?: string
}

const NUMERIC_LIKE_VALUE_RE = /-?\d+(?:\.\d+)?/
const SCROLL_BOX_LENGTH_RE = /^(\d+(?:\.\d+)?|\.\d+)(r?px)$/
const UNSUPPORTED_SCROLL_STYLE_RE = /^(?:min-|max-|padding|margin|border|box-sizing|position|(?:-webkit-)?transform|inset|(?:row-|column-)?gap|flex-(?:wrap|flow)|writing-mode|direction|justify-content)/

export function parseStyleDeclarations(styleValue?: string) {
  const declarations: Record<string, string> = {}
  if (!styleValue) {
    return declarations
  }

  for (const declaration of styleValue.split(';')) {
    const [rawProperty, ...rawValueParts] = declaration.split(':')
    const property = rawProperty?.trim()
    if (!property) {
      continue
    }
    declarations[property] = rawValueParts.join(':').trim()
  }

  return declarations
}

function parseNumericLikeValue(value?: string) {
  if (!value) {
    return 0
  }
  const match = value.match(NUMERIC_LIKE_VALUE_RE)
  return match ? Number(match[0]) : 0
}

export function resolveRect(node: GeometryNode, windowInfo?: HeadlessWxWindowInfoResult): HeadlessWxRect {
  const style = parseStyleDeclarations(node.attribs?.style)
  const left = parseNumericLikeValue(node.attribs?.['data-sim-left'] ?? style.left)
  const top = parseNumericLikeValue(node.attribs?.['data-sim-top'] ?? style.top)
  const rawWidth = node.attribs?.['data-sim-width'] ?? style.width
  const rawHeight = node.attribs?.['data-sim-height'] ?? style.height
  const isTopLevelView = node.name === 'view' && node.parent?.name === 'page' && windowInfo?.windowWidth != null
  const width = rawWidth != null
    ? parseNumericLikeValue(rawWidth)
    : isTopLevelView && windowInfo
      ? windowInfo.windowWidth
      : 0
  const height = rawHeight != null
    ? parseNumericLikeValue(rawHeight)
    : isTopLevelView && windowInfo
      ? windowInfo.windowHeight
      : 0
  return {
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
  }
}

function scrollBoxLength(value: string | undefined, windowWidth: number) {
  if (value === '0') {
    return 0
  }
  const match = value?.match(SCROLL_BOX_LENGTH_RE)
  if (!match) {
    return undefined
  }
  const size = Number(match[1])
  const pixels = match[2] === 'rpx' ? size * windowWidth / 750 : size
  return Number.isFinite(pixels) ? pixels : undefined
}

/** 仅测量显式尺寸的块级盒或不缩小、不换行的 flex 行；不猜测未知布局。 */
export function resolveNativeScrollBounds(node: GeometryNode, windowWidth: number) {
  const viewport = parseStyleDeclarations(node.attribs?.style)
  const row = viewport.display === 'flex' && getNativeBooleanValue(node, 'enable-flex')
    && (!viewport['flex-direction'] || viewport['flex-direction'] === 'row')
  const empty = { maxTop: 0, maxLeft: 0 }
  if ((!row && viewport.display) || Object.keys(viewport).some(key => UNSUPPORTED_SCROLL_STYLE_RE.test(key))) {
    return empty
  }
  let width: number | undefined = 0
  let height: number | undefined = 0
  const visit = (parent: GeometryNode): boolean => {
    for (const child of parent.children ?? []) {
      if (child.type === 'comment' || (child.type === 'text' && !child.data?.trim())) {
        continue
      }
      if (child.name === 'block') {
        if (!visit(child)) {
          return false
        }
        continue
      }
      if (child.name !== 'view') {
        return false
      }
      const box = parseStyleDeclarations(child.attribs?.style)
      if (box.display || Object.keys(box).some(key => UNSUPPORTED_SCROLL_STYLE_RE.test(key))
        || (row && (box['flex-shrink'] !== '0' || box.flex || box['flex-basis'] || box['flex-grow']))) {
        return false
      }
      const boxWidth = scrollBoxLength(box.width, windowWidth)
      const boxHeight = scrollBoxLength(box.height, windowWidth)
      width = width === undefined || boxWidth === undefined ? undefined : row ? width + boxWidth : Math.max(width, boxWidth)
      height = height === undefined || boxHeight === undefined ? undefined : row ? Math.max(height, boxHeight) : height + boxHeight
    }
    return true
  }
  if (!visit(node)) {
    return empty
  }
  const extent = (value: string | undefined, content: number | undefined) => {
    const dimension = scrollBoxLength(value, windowWidth)
    return dimension && content !== undefined && Number.isFinite(content) ? Math.max(0, content - dimension) : 0
  }
  return { maxTop: extent(viewport.height, height), maxLeft: extent(viewport.width, width) }
}
