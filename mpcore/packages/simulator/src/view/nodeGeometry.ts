import type { HeadlessWxRect, HeadlessWxWindowInfoResult } from '../host'
import { getNativeBooleanValue } from './nativeBoolean'
import { recordScrollBoxBorder, resolveScrollBoxBorderExtents } from './scrollBoxBorder'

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
const UNSUPPORTED_SCROLL_STYLE_RE = /^(?:min-|max-|padding|margin|(?:-webkit-)?transform|(?:row-|column-)?gap|flex-(?:wrap|flow)|writing-mode|direction|justify-content)/
const IMPORTANT_RE = /\s*!\s*important\s*$/i
const SCROLL_POSITION_OFFSET_RE = /^(?:top|right|bottom|left|inset(?:-(?:block|inline)(?:-start|-end)?)?)$/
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

function measureScrollBox(
  styleValue: string | undefined,
  windowWidth: number,
  role: 'viewport' | 'content',
) {
  const style: Record<string, string> = {}
  const borders = {}
  const boxSizing = new Set<'border-box' | 'content-box'>()
  let relative = false
  let hasPositionOffset = false
  let hasFloatOrClear = false
  const accepted = collectStyleDeclarations(styleValue, style, (property, rawValue) => {
    const value = rawValue.replace(IMPORTANT_RE, '').toLowerCase()
    if (property === 'box-sizing') {
      if (value !== 'border-box' && value !== 'content-box') {
        return false
      }
      boxSizing.add(value)
    }
    if (property === 'position') {
      relative ||= value === 'relative'
      return value === 'static' || value === 'relative'
    }
    if (SCROLL_POSITION_OFFSET_RE.test(property)) {
      const offsets = value.split(/\s+/, 5)
      hasPositionOffset ||= offsets.length > 4 || offsets.some(offset => offset !== 'auto' && !ZERO_SCROLL_LENGTH_RE.test(offset))
    }
    if (property === 'float' || property === 'clear') {
      hasFloatOrClear ||= value !== 'none'
    }
    recordScrollBoxBorder(borders, property, value, token => scrollBoxLength(token, windowWidth))
    return !isUnsupportedScrollDeclaration(property, value)
  })
  if (!accepted || (relative && hasPositionOffset)) {
    return undefined
  }

  const width = scrollBoxLength(style.width, windowWidth)
  const height = scrollBoxLength(style.height, windowWidth)
  const box = { style, width, height, hasFloatOrClear }
  // 视口取内尺寸，明确的 content-box 声明已给出内尺寸。
  if (role === 'viewport' && boxSizing.size === 1 && boxSizing.has('content-box')) {
    return box
  }
  const border = resolveScrollBoxBorderExtents(borders)
  if (!border.width && !border.height) {
    return box
  }
  // 内容取外尺寸。边框占空间时，只有明确的 border-box 声明已将其计入。
  if (role !== 'content' || boxSizing.size !== 1 || !boxSizing.has('border-box')) {
    return undefined
  }
  return {
    ...box,
    width: width !== undefined && width >= border.width ? width : undefined,
    height: height !== undefined && height >= border.height ? height : undefined,
  }
}

/** 仅测量显式尺寸的块级盒或不缩小、不换行的 flex 行；不猜测未知布局。 */
export function resolveNativeScrollBounds(node: GeometryNode, windowWidth: number) {
  const viewport = measureScrollBox(node.attribs?.style, windowWidth, 'viewport')
  const empty = { maxTop: 0, maxLeft: 0 }
  if (!viewport) {
    return empty
  }
  const row = viewport.style.display === 'flex' && getNativeBooleanValue(node, 'enable-flex')
    && (!viewport.style['flex-direction'] || viewport.style['flex-direction'] === 'row')
  if (!row && viewport.style.display) {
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
      const box = measureScrollBox(child.attribs?.style, windowWidth, 'content')
      if (!box || box.style.display || (!row && box.hasFloatOrClear)
        || (row && (box.style['flex-shrink'] !== '0' || box.style.flex || box.style['flex-basis'] || box.style['flex-grow']))) {
        return false
      }
      width = width === undefined || box.width === undefined ? undefined : row ? width + box.width : Math.max(width, box.width)
      height = height === undefined || box.height === undefined ? undefined : row ? Math.max(height, box.height) : height + box.height
    }
    return true
  }
  if (!visit(node)) {
    return empty
  }
  const extent = (dimension: number | undefined, content: number | undefined) => {
    return dimension && content !== undefined && Number.isFinite(content) ? Math.max(0, content - dimension) : 0
  }
  return { maxTop: extent(viewport.height, height), maxLeft: extent(viewport.width, width) }
}
