import type {
  HeadlessWxSelectorQueryFieldsOption,
  HeadlessWxSelectorQueryRequest,
  HeadlessWxWindowInfoResult,
} from '../host'
import type { HeadlessPageInstance } from '../runtime'
import type { DomNodeLike } from '../runtime/render/types'
import type { SelectorQueryNode } from './selectorQueryTree'
import { getNativeScrollOffset } from './nativeNode'
import { collectNodeDataset } from './nodeDataset'
import { parseStyleDeclarations, resolveRect } from './nodeGeometry'
import { createSelectorQueryRoot, findSelectorQueryScope } from './selectorQueryTree'
import { querySelectorAll, queryWxSelectorTree } from './selectors'

export interface HeadlessSelectorQueryResolverOptions {
  page: HeadlessPageInstance
  resolveContext?: (node: DomNodeLike, scopeId?: string) => unknown
  root: DomNodeLike
  scopeId?: string | null
  windowInfo: HeadlessWxWindowInfoResult
}

interface ResolvedSelectorQueryOptions extends HeadlessSelectorQueryResolverOptions {
  unprojected?: boolean
}

const LEADING_MARK_PREFIX_RE = /^mark[:\-]?/
const MARK_NAME_RE = /[:\-]([a-z])/g

function toMarkKey(attributeName: string) {
  return attributeName
    .replace(LEADING_MARK_PREFIX_RE, '')
    .replace(MARK_NAME_RE, (_match, char: string) => char.toUpperCase())
}

function collectMark(node: DomNodeLike) {
  const mark: Record<string, string> = {}
  for (const [key, value] of Object.entries(node.attribs ?? {})) {
    if (!(key.startsWith('mark:') || key.startsWith('mark-'))) {
      continue
    }
    mark[toMarkKey(key)] = value
  }
  return mark
}

function createScopedRoot(node: DomNodeLike): DomNodeLike {
  return {
    children: [node],
    type: 'root',
  }
}

function findNodeByScopeId(root: DomNodeLike, scopeId: string): DomNodeLike | null {
  if (root.attribs?.['data-sim-scope'] === scopeId) {
    return root
  }

  for (const child of root.children ?? []) {
    const match = findNodeByScopeId(child, scopeId)
    if (match) {
      return match
    }
  }

  return null
}

export function resolveSelectorScrollTop(root: DomNodeLike, selector?: string | null) {
  const normalizedSelector = selector?.trim()
  if (!normalizedSelector) {
    return null
  }

  const match = querySelectorAll(root, normalizedSelector)[0]
  return match ? resolveRect(match).top : null
}

function resolvePropertyValue(node: DomNodeLike, propertyName: string) {
  const normalizedPropertyName = propertyName.trim()
  if (!normalizedPropertyName) {
    return undefined
  }

  if (normalizedPropertyName === 'id') {
    return node.attribs?.id ?? ''
  }
  if (normalizedPropertyName === 'class') {
    return node.attribs?.class ?? ''
  }
  if (normalizedPropertyName === 'dataset') {
    return collectNodeDataset(node)
  }
  return node.attribs?.[normalizedPropertyName]
}

function pickProperties(node: DomNodeLike, propertyNames: string[]) {
  const result: Record<string, unknown> = {}
  for (const propertyName of propertyNames) {
    result[propertyName] = resolvePropertyValue(node, propertyName)
  }
  return result
}

function pickComputedStyle(node: DomNodeLike, propertyNames: string[]) {
  const style = parseStyleDeclarations(node.attribs?.style)
  const result: Record<string, string> = {}
  for (const propertyName of propertyNames) {
    result[propertyName] = style[propertyName] ?? ''
  }
  return result
}

function resolveFieldsResult(
  node: SelectorQueryNode,
  fields: HeadlessWxSelectorQueryFieldsOption,
  options: ResolvedSelectorQueryOptions,
) {
  const result: Record<string, any> = {}

  if (fields.id) {
    result.id = node.attribs?.id ?? ''
  }
  if (fields.dataset) {
    result.dataset = collectNodeDataset(node)
  }
  if (fields.mark) {
    result.mark = collectMark(node)
  }
  if (fields.rect || fields.size) {
    const rect = options.unprojected
      ? { bottom: 0, height: 0, left: 0, right: 0, top: 0, width: 0 }
      : resolveRect(node.rendered, !node.scope && options.root.name === 'page' ? options.windowInfo : undefined)
    if (fields.rect) {
      Object.assign(result, rect)
    }
    if (fields.size) {
      result.width = rect.width
      result.height = rect.height
    }
  }
  if (fields.scrollOffset) {
    Object.assign(result, getNativeScrollOffset(options.page, node.rendered))
  }
  if (Array.isArray(fields.properties) && fields.properties.length > 0) {
    Object.assign(result, pickProperties(node, fields.properties))
  }
  if (Array.isArray(fields.computedStyle) && fields.computedStyle.length > 0) {
    Object.assign(result, pickComputedStyle(node, fields.computedStyle))
  }
  if (fields.context || fields.node) {
    const context = options.resolveContext?.(node.rendered, node.scope?.scopeId)
    if (fields.context) {
      result.context = context ?? { type: 'unsupported-context' }
    }
    if (fields.node) {
      result.node = node.name === 'canvas' && context
        ? { getContext: () => context, type: 'canvas' }
        : { type: node.name ?? 'unknown' }
    }
  }

  return result
}

function resolveViewportResult(
  fields: HeadlessWxSelectorQueryFieldsOption,
  options: HeadlessSelectorQueryResolverOptions,
) {
  const result: Record<string, any> = {}

  if (fields.rect || fields.size) {
    const rect = {
      bottom: options.windowInfo.windowHeight,
      height: options.windowInfo.windowHeight,
      left: 0,
      right: options.windowInfo.windowWidth,
      top: 0,
      width: options.windowInfo.windowWidth,
    }
    if (fields.rect) {
      Object.assign(result, rect)
    }
    if (fields.size) {
      result.width = rect.width
      result.height = rect.height
    }
  }

  if (fields.scrollOffset) {
    result.scrollLeft = 0
    result.scrollTop = options.page.__scrollTop__ ?? 0
  }

  return result
}

function resolveRequestResult(
  request: HeadlessWxSelectorQueryRequest,
  options: ResolvedSelectorQueryOptions,
  root: SelectorQueryNode | undefined,
) {
  if (request.target === 'viewport') {
    return resolveViewportResult(request.fields, options)
  }

  const matches = root ? queryWxSelectorTree(root, request.selector ?? '', request.single) : []
  if (!request.single) {
    return matches.map(node => resolveFieldsResult(node, request.fields, options))
  }

  const match = matches[0]
  return match ? resolveFieldsResult(match, request.fields, options) : null
}

export function executeSelectorQueryRequests(
  requests: HeadlessWxSelectorQueryRequest[],
  options: HeadlessSelectorQueryResolverOptions,
) {
  if (!requests.some(request => request.target === 'selector')) {
    return requests.map(request => resolveViewportResult(request.fields, options))
  }
  const projected = options.scopeId ? findSelectorQueryScope(options.root, options.scopeId) : options.root
  const declared = projected ?? (options.scopeId ? findSelectorQueryScope(options.root, options.scopeId, true) : undefined)
  const root = declared ? createSelectorQueryRoot(declared, options.scopeId) : undefined
  const resolved = projected ? options : { ...options, unprojected: true }
  return requests.map(request => resolveRequestResult(request, resolved, root))
}

export function resolveSelectorQueryScopeRoot(root: DomNodeLike, scopeId?: string | null) {
  if (!scopeId) {
    return root
  }

  const scopedNode = findNodeByScopeId(root, scopeId)
  return scopedNode ? createScopedRoot(scopedNode) : root
}
