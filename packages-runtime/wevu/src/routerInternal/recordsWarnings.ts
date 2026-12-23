import type { RouteLocationNormalizedLoaded, RouteRecordRaw } from '../router'
import type { FlattenedRouteRecordSeed, RouteOptionSource, RouteRecordNormalized } from './types'
import { normalizeRoutePathMatchKey } from './matching'
import { createAbsoluteRoutePath, resolvePath } from './path'

export function warnRouteConfig(message: string): void {
  // eslint-disable-next-line no-console
  if (typeof console === 'undefined' || typeof console.warn !== 'function') {
    return
  }
  // eslint-disable-next-line no-console
  console.warn(`[wevu/router] ${message}`)
}

function formatRoutePathForWarning(path: string): string {
  const normalizedPath = resolvePath(path, '')
  if (!normalizedPath) {
    return '/'
  }
  return createAbsoluteRoutePath(normalizedPath)
}

function hasCircularChildrenReference(
  routeRecord: RouteRecordRaw,
  ancestorRecords: ReadonlySet<RouteRecordRaw> = new Set<RouteRecordRaw>(),
): boolean {
  if (ancestorRecords.has(routeRecord)) {
    return true
  }

  if (!Array.isArray(routeRecord.children) || routeRecord.children.length === 0) {
    return false
  }

  const nextAncestorRecords = new Set(ancestorRecords)
  nextAncestorRecords.add(routeRecord)
  for (const childRecord of routeRecord.children) {
    if (hasCircularChildrenReference(childRecord, nextAncestorRecords)) {
      return true
    }
  }

  return false
}

export function assertValidAddRouteInput(routeRecord: RouteRecordRaw): void {
  const routeName = typeof routeRecord.name === 'string'
    ? routeRecord.name.trim()
    : ''
  if (!routeName) {
    throw new Error('Route name is required when adding a named route')
  }
  if (typeof routeRecord.path !== 'string' || !routeRecord.path) {
    throw new Error(`Route path is required when adding named route "${routeName}"`)
  }
  if (hasCircularChildrenReference(routeRecord)) {
    throw new Error(`Circular children reference detected when adding named route "${routeName}"`)
  }
}

export function warnDuplicateRouteEntries(routeEntries: readonly FlattenedRouteRecordSeed[]): void {
  const latestRouteInfoByName = new Map<string, { source: RouteOptionSource, path: string }>()
  const duplicateMessages: string[] = []

  for (const routeEntry of routeEntries) {
    const routeName = typeof routeEntry.route.name === 'string'
      ? routeEntry.route.name.trim()
      : ''
    if (!routeName) {
      continue
    }

    const currentSource = routeEntry.source ?? 'namedRoutes'
    const currentPath = formatRoutePathForWarning(routeEntry.route.path)
    const previousInfo = latestRouteInfoByName.get(routeName)
    if (previousInfo) {
      duplicateMessages.push(`"${routeName}" (${previousInfo.source}:${previousInfo.path} -> ${currentSource}:${currentPath})`)
    }
    latestRouteInfoByName.set(routeName, {
      source: currentSource,
      path: currentPath,
    })
  }

  if (duplicateMessages.length === 0) {
    return
  }

  warnRouteConfig(`duplicate route names detected, later entries override earlier ones: ${duplicateMessages.join(', ')}`)
}

/**
 * 检测不同路由记录之间在当前 `caseSensitive` 策略下发生归一化的同路径/别名冲突。
 *
 * 传入 `targetRouteNames` 时，仅检测目标路由与既有路由或目标路由彼此之间的冲突，
 * 避免 `addRoute()` 重复报出历史既有冲突。
 */
export function warnConflictingRoutePaths(
  recordByName: ReadonlyMap<string, RouteRecordNormalized>,
  caseSensitive = true,
  targetRouteNames?: ReadonlySet<string>,
): void {
  const ownerByMatchKey = new Map<string, { name: string, path: string }>()
  const conflictMessages: string[] = []

  const registerRecordPaths = (name: string, record: RouteRecordNormalized, checkConflict: boolean) => {
    const candidatePaths = [record.path, ...record.aliasPaths]
    for (const candidatePath of candidatePaths) {
      const matchKey = normalizeRoutePathMatchKey(candidatePath, caseSensitive)
      const existingOwner = ownerByMatchKey.get(matchKey)
      if (existingOwner) {
        if (checkConflict && existingOwner.name !== name) {
          conflictMessages.push(
            `"${name}" (${createAbsoluteRoutePath(candidatePath)}) conflicts with "${existingOwner.name}" (${createAbsoluteRoutePath(existingOwner.path)})`,
          )
        }
        continue
      }
      ownerByMatchKey.set(matchKey, {
        name,
        path: candidatePath,
      })
    }
  }

  if (targetRouteNames) {
    for (const [name, record] of recordByName.entries()) {
      if (!targetRouteNames.has(name)) {
        registerRecordPaths(name, record, false)
      }
    }
    for (const [name, record] of recordByName.entries()) {
      if (targetRouteNames.has(name)) {
        registerRecordPaths(name, record, true)
      }
    }
  }
  else {
    for (const [name, record] of recordByName.entries()) {
      registerRecordPaths(name, record, true)
    }
  }

  if (conflictMessages.length === 0) {
    return
  }

  warnRouteConfig(`conflicting route paths detected, earlier entries take precedence: ${conflictMessages.join(', ')}`)
}

/**
 * 判定当前导航在未匹配任何路由记录时是否应输出告警。
 */
export function shouldWarnUnmatchedNavigation(
  warnUnmatched: boolean | undefined,
  hasRegisteredRoutes: boolean,
): boolean {
  if (warnUnmatched === false) {
    return false
  }
  if (warnUnmatched === true) {
    return true
  }
  return hasRegisteredRoutes
}

/**
 * 判断当前是否处于开发态。
 *
 * 在 `tsdown` 发布构建中 `process.env.NODE_ENV` 会被静态替换为 `"production"` 或 `"development"`；
 * 若在未注入 `define` 的纯小程序宿主环境直接运行源码，捕获 `ReferenceError` 并按非开发态兜底。
 */
export function isRouterDevEnvironment(): boolean {
  try {
    // eslint-disable-next-line mini-program/no-unsupported-runtime-api, node/prefer-global/process -- 构建期常量，两个发布入口分别替换为 production/development
    return process.env.NODE_ENV !== 'production'
  }
  catch {
    return false
  }
}

/**
 * 开发态导航到未匹配任何路由记录的位置时输出告警（对照 `vuejs/router#2974`）。
 */
export function warnUnmatchedNavigation(
  location: Pick<RouteLocationNormalizedLoaded, 'fullPath' | 'path'>,
): void {
  if (!isRouterDevEnvironment()) {
    return
  }
  const displayLocation = location.fullPath || createAbsoluteRoutePath(location.path)
  warnRouteConfig(
    `未匹配到路由记录，目标位置为 "${displayLocation}"。请确认该路径已在 routes/namedRoutes 中注册，或通过 warnUnmatched: false 关闭此告警。`,
  )
}
