import type { HeadlessWxRect, HeadlessWxWindowInfoResult } from '../host'
import { getNativeBooleanValue } from './nativeBoolean'
import { recordScrollBoxBorder, scrollBoxHasUnmeasuredBorder } from './scrollBoxBorder'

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
const UNSUPPORTED_SCROLL_STYLE_RE = /^(?:min-|max-|padding|margin|position|(?:-webkit-)?transform|inset|(?:row-|column-)?gap|flex-(?:wrap|flow)|writing-mode|direction|justify-content)/
const BOX_SIZING_RE = /^(?:border-box|content-box)$/i
const IMPORTANT_RE = /\s*!\s*important\s*$/i
const SCROLL_SPACING_SIDE_RE = /^(?:margin|padding)-(?:top|right|bottom|left)$/
const ZERO_SCROLL_LENGTH_RE = /^[+-]?(?:0+(?:\.0+)?|\.0+)(?:r?px)?$/i

function isUnsupportedScrollDeclaration(property: string, value: string) {
  if (!UNSUPPORTED_SCROLL_STYLE_RE.test(property)) {
    return false
  }
  if (property === 'margin' || property === 'padding') {
    const sides = value.split(/\s+/, 5)
    return sides.length > 4 || !sides.every(side => ZERO_SCROLL_LENGTH_RE.test(side))
  }
  return !SCROLL_SPACING_SIDE_RE.test(property) || !ZERO_SCROLL_LENGTH_RE.test(value)
}

function collectStyleDeclarations(
  styleValue: string | undefined,
  declarations: Record<string, string>,
  accept?: (property: string, value: string) => boolean,
) {
  if (!styleValue) {
    return true
  }

  for (const declaration of styleValue.split(';')) {
    const [rawProperty, ...rawValueParts] = declaration.split(':')
    const property = rawProperty?.trim()
    if (!property) {
      continue
    }
    const value = rawValueParts.join(':').trim()
    if (accept && !accept(property.toLowerCase(), value)) {
      return false
    }
    declarations[property] = value
  }

  return true
}

export function parseStyleDeclarations(styleValue?: string) {
  const declarations: Record<string, string> = {}
  collectStyleDeclarations(styleValue, declarations)
  return declarations
}

function parseScrollBoxStyle(styleValue?: string) {
  const declarations: Record<string, string> = {}
  const borders = {}
  const accepted = collectStyleDeclarations(styleValue, declarations, (property, rawValue) => {
    const value = rawValue.replace(IMPORTANT_RE, '')
    // 边框与内边距均不占尺寸时，两种 box-sizing 的测量一致。
    if (property === 'box-sizing') {
      return BOX_SIZING_RE.test(value)
    }
    recordScrollBoxBorder(borders, property, value)
    return !isUnsupportedScrollDeclaration(property, value)
  })
  return accepted && !scrollBoxHasUnmeasuredBorder(borders) ? declarations : undefined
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
  const viewport = parseScrollBoxStyle(node.attribs?.style)
  const empty = { maxTop: 0, maxLeft: 0 }
  if (!viewport) {
    return empty
  }
  const row = viewport.display === 'flex' && getNativeBooleanValue(node, 'enable-flex')
    && (!viewport['flex-direction'] || viewport['flex-direction'] === 'row')
  if (!row && viewport.display) {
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
      const box = parseScrollBoxStyle(child.attribs?.style)
      if (!box || box.display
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
