import type { PageStackEntry } from './options'
import { emitRuntimeWarning } from '../../warning'
import { getEntryWebviewId } from './events'

export type WebRoutingMode = 'memory' | 'history' | 'hash'
export type WebCustomRouteValue = string | string[]

export interface WebRoutingConfig {
  mode?: WebRoutingMode
  /** 部署目录前缀，例如 /mini-program。 */
  base?: string
  /** 页面 pageId 到自定义短路径或别名数组的映射（首项为主路径，键值均自动归一化前导与末尾 `/`）。 */
  customRoutes?: Record<string, WebCustomRouteValue>
  /** 旧路径或老 H5 路径到目标路径的重定向映射（透传 query，不覆盖有效页面与自定义路由）。 */
  redirects?: Record<string, string>
}

export interface ResolvedWebRoutingConfig {
  mode: WebRoutingMode
  base: string
  customRoutes: Record<string, WebCustomRouteValue>
  redirects: Record<string, string>
}

export interface WebRouteTarget {
  id: string
  query: Record<string, string>
}

export interface WebRouteHistoryState {
  __weappWebRuntime?: {
    stack: Array<WebRouteTarget & { webviewId?: number }>
  }
}

const MAX_REDIRECT_HOPS = 5

function createDefaultConfig(): ResolvedWebRoutingConfig {
  return {
    mode: 'memory',
    base: '/',
    customRoutes: {},
    redirects: {},
  }
}

let resolvedConfig = createDefaultConfig()
let knownPageIds = new Set<string>()
let primaryCustomRoutes = new Map<string, string>()
let reverseCustomRoutes = new Map<string, string>()
let customRoutePageIds = new Set<string>()
let popstateHandler: (() => void) | undefined
let hashchangeHandler: (() => void) | undefined
let scrollRestorationHistory: History | undefined
let previousScrollRestoration: ScrollRestoration | undefined
// 浏览器同步在配置时接入，避免仅使用内存路由的入口保留 history 实现。
let syncBrowserRouting: typeof syncBrowserHistory | undefined

function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

function splitPathAndQuery(raw: string): [string, string] {
  const withoutHash = raw.split('#')[0]!
  const queryIndex = withoutHash.indexOf('?')
  return queryIndex >= 0
    ? [withoutHash.slice(0, queryIndex), withoutHash.slice(queryIndex + 1)]
    : [withoutHash, '']
}

function normalizeBase(base?: string) {
  if (!base?.trim()) {
    return '/'
  }
  const normalized = base.trim().replace(/\\/g, '/').replace(/^\/*/, '/').replace(/\/*$/, '')
  return normalized || '/'
}

function stripSlashes(path: string) {
  const [withoutQuery] = splitPathAndQuery(path)
  return decodeURIComponentSafe(withoutQuery.trim())
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
}

function normalizePageId(path: string) {
  return stripSlashes(path).replace(/\.html$/, '')
}

function normalizeRoutePath(path: string) {
  const cleaned = stripSlashes(path)
  return cleaned ? `/${cleaned}` : '/'
}

function normalizeCustomRoutes(customRoutes?: Record<string, WebCustomRouteValue>) {
  const normalized: Record<string, WebCustomRouteValue> = {}
  const primary = new Map<string, string>()
  const reverse = new Map<string, string>()
  const grouped = new Map<string, string[]>()
  if (!customRoutes || typeof customRoutes !== 'object') {
    return {
      customRoutes: normalized,
      primaryCustomRoutes: primary,
      reverseCustomRoutes: reverse,
    }
  }
  for (const [rawPageId, rawValue] of Object.entries(customRoutes)) {
    const pageId = normalizePageId(rawPageId)
    if (!pageId) {
      continue
    }
    const rawList = Array.isArray(rawValue)
      ? rawValue
      : typeof rawValue === 'string'
        ? [rawValue]
        : []
    const resolvedPaths = grouped.get(pageId) ?? []
    for (const rawPath of rawList) {
      if (typeof rawPath !== 'string' || !rawPath.trim()) {
        continue
      }
      const routePath = normalizeRoutePath(rawPath)
      if (resolvedPaths.includes(routePath)) {
        continue
      }
      const existing = reverse.get(routePath)
      if (existing) {
        emitRuntimeWarning(
          `[@weapp-vite/web] runtime.routing.customRoutes 存在路径冲突："${routePath}" 同时映射了 "${existing}" 与 "${pageId}"，将保留 "${existing}"。`,
          {
            key: `routing:custom-routes-conflict:${routePath}:${existing}:${pageId}`,
            context: 'routing',
          },
        )
        continue
      }
      reverse.set(routePath, pageId)
      resolvedPaths.push(routePath)
    }
    if (!resolvedPaths.length) {
      continue
    }
    grouped.set(pageId, resolvedPaths)
    primary.set(pageId, resolvedPaths[0]!)
    normalized[pageId] = resolvedPaths.length === 1 ? resolvedPaths[0]! : resolvedPaths
  }
  return {
    customRoutes: normalized,
    primaryCustomRoutes: primary,
    reverseCustomRoutes: reverse,
  }
}

function normalizeRedirects(redirects?: Record<string, string>) {
  const normalized: Record<string, string> = {}
  if (!redirects || typeof redirects !== 'object') {
    return normalized
  }
  for (const [rawFrom, rawTo] of Object.entries(redirects)) {
    if (typeof rawFrom !== 'string' || typeof rawTo !== 'string') {
      continue
    }
    const trimmedFrom = rawFrom.trim()
    const trimmedTo = rawTo.trim()
    if (!trimmedFrom || !trimmedTo) {
      continue
    }
    const fromPath = normalizeRoutePath(trimmedFrom)
    const [toPathRaw, toQuery] = splitPathAndQuery(trimmedTo)
    const toPath = normalizeRoutePath(toPathRaw)
    normalized[fromPath] = toQuery ? `${toPath}?${toQuery}` : toPath
  }
  return normalized
}

function resolvePageIdFromPath(routePath: string, excludeCustomized: boolean) {
  const candidateId = routePath.slice(1).replace(/\.html$/, '')
  if (!candidateId) {
    return undefined
  }
  if (knownPageIds.has(candidateId) && (!excludeCustomized || !customRoutePageIds.has(candidateId))) {
    return candidateId
  }
  const indexId = `${candidateId}/index`
  if (knownPageIds.has(indexId) && (!excludeCustomized || !customRoutePageIds.has(indexId))) {
    return indexId
  }
  return undefined
}

function validateCustomRoutesAgainstPages(pageIds: Set<string>) {
  if (!pageIds.size) {
    return
  }
  for (const pageId of customRoutePageIds) {
    if (!pageIds.has(pageId)) {
      emitRuntimeWarning(
        `[@weapp-vite/web] runtime.routing.customRoutes 指向了未注册页面 "${pageId}"，该映射不会生效。`,
        {
          key: `routing:custom-routes-unknown-page:${pageId}`,
          context: 'routing',
        },
      )
    }
  }
  for (const [routePath, mappedPageId] of reverseCustomRoutes.entries()) {
    if (!pageIds.has(mappedPageId)) {
      continue
    }
    const collidingPageId = resolvePageIdFromPath(routePath, true)
    if (collidingPageId) {
      emitRuntimeWarning(
        `[@weapp-vite/web] runtime.routing.customRoutes 路径 "${routePath}"（映射自 "${mappedPageId}"）与未自定义页面 "${collidingPageId}" 的默认路径冲突。`,
        {
          key: `routing:custom-routes-page-collision:${routePath}:${mappedPageId}:${collidingPageId}`,
          context: 'routing',
        },
      )
    }
  }
}

function resolveWebRoutingConfigInternal(config?: WebRoutingConfig) {
  const {
    customRoutes,
    primaryCustomRoutes: nextPrimary,
    reverseCustomRoutes: nextReverse,
  } = normalizeCustomRoutes(config?.customRoutes)
  const redirects = normalizeRedirects(config?.redirects)
  return {
    config: {
      mode: config?.mode === 'history' || config?.mode === 'hash' ? config.mode : 'memory',
      base: normalizeBase(config?.base),
      customRoutes,
      redirects,
    } satisfies ResolvedWebRoutingConfig,
    primaryCustomRoutes: nextPrimary,
    reverseCustomRoutes: nextReverse,
    customRoutePageIds: new Set(Object.keys(customRoutes)),
  }
}

export function resolveWebRoutingConfig(config?: WebRoutingConfig): ResolvedWebRoutingConfig {
  return resolveWebRoutingConfigInternal(config).config
}

function isBrowserHistoryAvailable() {
  return typeof window !== 'undefined'
    && typeof window.history?.pushState === 'function'
    && typeof window.history?.replaceState === 'function'
}

function bindManualScrollRestoration() {
  if (typeof window === 'undefined' || !('scrollRestoration' in window.history)) {
    return
  }
  scrollRestorationHistory = window.history
  previousScrollRestoration = window.history.scrollRestoration
  window.history.scrollRestoration = 'manual'
}

function restoreBrowserScrollRestoration() {
  if (scrollRestorationHistory && previousScrollRestoration) {
    scrollRestorationHistory.scrollRestoration = previousScrollRestoration
  }
  scrollRestorationHistory = undefined
  previousScrollRestoration = undefined
}

function parseQuery(search: string) {
  const query: Record<string, string> = {}
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`)
  for (const [key, value] of params.entries()) {
    query[key] = value
  }
  return query
}

function toQueryString(query: Record<string, string>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    params.set(key, value)
  }
  const search = params.toString()
  return search ? `?${search}` : ''
}

function resolveDirectPageId(routePath: string) {
  const mapped = reverseCustomRoutes.get(routePath)
  if (mapped && knownPageIds.has(mapped)) {
    return mapped
  }
  return resolvePageIdFromPath(routePath, true)
}

function resolveTargetByPath(rawPath: string, incomingQuery: Record<string, string>): WebRouteTarget | undefined {
  const initialPath = normalizeRoutePath(rawPath)
  const directId = resolveDirectPageId(initialPath)
  if (directId) {
    return {
      id: directId,
      query: incomingQuery,
    }
  }
  let currentPath = initialPath
  let mergedQuery = incomingQuery
  const visited = new Set([currentPath])
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const redirectRaw = resolvedConfig.redirects[currentPath]
    if (!redirectRaw) {
      return undefined
    }
    const [targetPathPart, targetQueryPart] = splitPathAndQuery(redirectRaw)
    const nextPath = normalizeRoutePath(targetPathPart)
    if (targetQueryPart) {
      mergedQuery = {
        ...parseQuery(targetQueryPart),
        ...mergedQuery,
      }
    }
    const resolvedId = resolveDirectPageId(nextPath) ?? resolvePageIdFromPath(nextPath, false)
    if (resolvedId) {
      return {
        id: resolvedId,
        query: mergedQuery,
      }
    }
    if (visited.has(nextPath)) {
      emitRuntimeWarning(
        `[@weapp-vite/web] runtime.routing.redirects 检测到循环重定向："${initialPath}" -> "${nextPath}"，已终止解析。`,
        {
          key: `routing:redirect-loop:${initialPath}`,
          context: 'routing',
        },
      )
      return undefined
    }
    visited.add(nextPath)
    currentPath = nextPath
  }
  if (resolvedConfig.redirects[currentPath]) {
    emitRuntimeWarning(
      `[@weapp-vite/web] runtime.routing.redirects 重定向超过最大跳数（${MAX_REDIRECT_HOPS}）："${initialPath}"，已终止解析。`,
      {
        key: `routing:redirect-max-hops:${initialPath}`,
        context: 'routing',
      },
    )
  }
  return undefined
}

function resolveTargetFromUrl(url: URL) {
  if (resolvedConfig.mode === 'hash') {
    const [path, query] = splitPathAndQuery(url.hash.replace(/^#\/?/, ''))
    return resolveTargetByPath(path, parseQuery(query))
  }

  const base = resolvedConfig.base === '/' ? '' : resolvedConfig.base
  const matchesBase = !base || url.pathname === base || url.pathname.startsWith(`${base}/`)
  const path = matchesBase ? url.pathname.slice(base.length) : url.pathname
  return resolveTargetByPath(path, parseQuery(url.search))
}

export function readWebRouteTarget(pageIds: string[], url?: string): WebRouteTarget | undefined {
  knownPageIds = new Set(pageIds)
  if (resolvedConfig.mode === 'memory' || typeof URL === 'undefined') {
    return undefined
  }
  const runtimeUrl = url ?? (typeof window !== 'undefined' ? window.location.href : undefined)
  if (!runtimeUrl) {
    return undefined
  }
  try {
    return resolveTargetFromUrl(new URL(runtimeUrl, 'http://weapp-vite.local'))
  }
  catch {
    return undefined
  }
}

function formatRouteUrl(target: WebRouteTarget) {
  const query = toQueryString(target.query)
  const mapped = primaryCustomRoutes.get(target.id)
  const routePath = mapped !== undefined ? mapped.slice(1) : target.id
  const path = `${routePath}${query}`
  const prefix = resolvedConfig.base === '/' ? '' : resolvedConfig.base
  if (resolvedConfig.mode === 'hash') {
    return `${prefix}/#/${path}`
  }
  return `${prefix}/${path}`
}

function toHistoryState(entries: PageStackEntry[]): WebRouteHistoryState {
  return {
    __weappWebRuntime: {
      stack: entries.map(entry => ({
        id: entry.id,
        query: { ...entry.query },
        webviewId: getEntryWebviewId(entry),
      })),
    },
  }
}

function resolveCurrentUrl() {
  if (typeof window === 'undefined') {
    return undefined
  }
  return `${window.location.pathname}${window.location.search}${window.location.hash}`
}

function isSameHistoryStack(
  stack: Array<WebRouteTarget & { webviewId?: number }> | undefined,
  entries: PageStackEntry[],
) {
  if (!stack || stack.length !== entries.length) {
    return false
  }
  return stack.every((item, index) => {
    const entry = entries[index]!
    if (item.id !== entry.id || item.webviewId !== getEntryWebviewId(entry)) {
      return false
    }
    const itemKeys = Object.keys(item.query)
    const entryKeys = Object.keys(entry.query)
    return itemKeys.length === entryKeys.length
      && entryKeys.every(key => item.query[key] === entry.query[key])
  })
}

export function getWebHistoryStack(state: WebRouteHistoryState | undefined) {
  const stack = state?.__weappWebRuntime?.stack
  return Array.isArray(stack) ? stack : undefined
}

function syncBrowserHistory(entries: PageStackEntry[], operation: 'push' | 'replace') {
  if (!isBrowserHistoryAvailable() || !entries.length) {
    return
  }
  const target = entries[entries.length - 1]!
  const url = formatRouteUrl({ id: target.id, query: target.query })
  if (operation === 'replace'
    && resolveCurrentUrl() === url
    && isSameHistoryStack(getWebHistoryStack(window.history.state), entries)) {
    return
  }
  const state = toHistoryState(entries)
  if (operation === 'push') {
    window.history.pushState(state, '', url)
  }
  else {
    window.history.replaceState(state, '', url)
  }
}

export function disposeWebRouting() {
  syncBrowserRouting = undefined
  if (typeof window !== 'undefined') {
    if (popstateHandler) {
      window.removeEventListener('popstate', popstateHandler)
    }
    if (hashchangeHandler) {
      window.removeEventListener('hashchange', hashchangeHandler)
    }
  }
  popstateHandler = undefined
  hashchangeHandler = undefined
  restoreBrowserScrollRestoration()
  resolvedConfig = createDefaultConfig()
  knownPageIds = new Set()
  primaryCustomRoutes = new Map()
  reverseCustomRoutes = new Map()
  customRoutePageIds = new Set()
}

export function getWebRoutingConfig(): ResolvedWebRoutingConfig {
  const customRoutes: Record<string, WebCustomRouteValue> = {}
  for (const [pageId, value] of Object.entries(resolvedConfig.customRoutes)) {
    customRoutes[pageId] = Array.isArray(value) ? [...value] : value
  }
  return {
    ...resolvedConfig,
    customRoutes,
    redirects: { ...resolvedConfig.redirects },
  }
}

export function configureWebRouting(
  config: WebRoutingConfig | undefined,
  pageIds: string[],
  onPopState: (target: WebRouteTarget | undefined, state: WebRouteHistoryState | undefined) => void,
) {
  disposeWebRouting()
  const resolved = resolveWebRoutingConfigInternal(config)
  resolvedConfig = resolved.config
  primaryCustomRoutes = resolved.primaryCustomRoutes
  reverseCustomRoutes = resolved.reverseCustomRoutes
  customRoutePageIds = resolved.customRoutePageIds
  knownPageIds = new Set(pageIds)
  validateCustomRoutesAgainstPages(knownPageIds)
  syncBrowserRouting = resolvedConfig.mode === 'memory' ? undefined : syncBrowserHistory
  if (resolvedConfig.mode === 'memory' || typeof window === 'undefined') {
    return getWebRoutingConfig()
  }

  bindManualScrollRestoration()

  popstateHandler = () => {
    const state = window.history.state as WebRouteHistoryState | undefined
    onPopState(readWebRouteTarget(pageIds), state)
  }
  window.addEventListener('popstate', popstateHandler)
  if (resolvedConfig.mode === 'hash') {
    hashchangeHandler = () => {
      const state = window.history.state as WebRouteHistoryState | undefined
      onPopState(readWebRouteTarget(pageIds), state)
    }
    window.addEventListener('hashchange', hashchangeHandler)
  }
  return getWebRoutingConfig()
}

export function syncWebRouting(entries: PageStackEntry[], operation: 'push' | 'replace') {
  syncBrowserRouting?.(entries, operation)
}

export function getWebRoutingUrl() {
  return resolveCurrentUrl()
}
