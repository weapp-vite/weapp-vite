import type {
  RouteLocationNormalizedLoaded,
  RouteMeta,
  RouteParams,
} from '../router'
import type {
  MatchedRouteRecordResolveResult,
  NamedRouteLookup,
  RouteRecordNormalized,
} from './types'
import { decodeRouteParamSegment, parsePathParamToken } from './params'
import { isDynamicRoutePath } from './path'

function splitRoutePathSegments(path: string): string[] {
  return path.split('/').filter(Boolean)
}

/**
 * 按大小写匹配策略归一化路由路径键值。
 *
 * 大小写不敏感时，仅折叠静态路径段的大小写，动态参数段名保持原样。
 */
export function normalizeRoutePathMatchKey(path: string, caseSensitive = true): string {
  if (caseSensitive || !path) {
    return path
  }
  if (!isDynamicRoutePath(path)) {
    return path.toLowerCase()
  }
  return path
    .split('/')
    .map(segment => (parsePathParamToken(segment) ? segment : segment.toLowerCase()))
    .join('/')
}

function isStaticSegmentMatched(templateSegment: string, targetSegment: string, caseSensitive: boolean): boolean {
  return caseSensitive
    ? templateSegment === targetSegment
    : templateSegment.toLowerCase() === targetSegment.toLowerCase()
}

function resolveStaticMatchedPath(
  record: RouteRecordNormalized,
  targetPathKey: string,
  caseSensitive: boolean,
): string {
  if (normalizeRoutePathMatchKey(record.path, caseSensitive) === targetPathKey) {
    return record.path
  }
  for (const aliasPath of record.aliasPaths) {
    if (normalizeRoutePathMatchKey(aliasPath, caseSensitive) === targetPathKey) {
      return aliasPath
    }
  }
  return record.path
}

function listRouteRecordMatchPaths(record: RouteRecordNormalized): readonly string[] {
  return [record.path, ...record.aliasPaths]
}

function resolveMatchedRouteRecordChain(
  record: RouteRecordNormalized,
  lookup: NamedRouteLookup,
): RouteRecordNormalized[] {
  const matchedRecords: RouteRecordNormalized[] = []
  const visitedNames = new Set<string>()
  let currentRecord: RouteRecordNormalized | undefined = record

  while (currentRecord) {
    if (visitedNames.has(currentRecord.name)) {
      break
    }
    visitedNames.add(currentRecord.name)
    matchedRecords.unshift(currentRecord)
    if (!currentRecord.parentName) {
      break
    }
    currentRecord = lookup.recordByName.get(currentRecord.parentName)
  }

  return matchedRecords
}

export function mergeMatchedRouteMeta(matchedRecords: readonly RouteRecordNormalized[]): RouteMeta | undefined {
  let mergedRouteMeta: RouteMeta | undefined
  for (const matchedRecord of matchedRecords) {
    if (!matchedRecord.meta) {
      continue
    }
    if (!mergedRouteMeta) {
      mergedRouteMeta = Object.create(null) as RouteMeta
    }
    Object.assign(mergedRouteMeta, matchedRecord.meta)
  }
  return mergedRouteMeta
}

export function collectRouteNamesForRemoval(
  routeName: string,
  recordByName: ReadonlyMap<string, RouteRecordNormalized>,
): Set<string> {
  const namesToRemove = new Set<string>()
  if (!recordByName.has(routeName)) {
    return namesToRemove
  }

  namesToRemove.add(routeName)
  let expanded = true
  while (expanded) {
    expanded = false
    for (const [name, record] of recordByName.entries()) {
      if (!record.parentName || namesToRemove.has(name)) {
        continue
      }
      if (namesToRemove.has(record.parentName)) {
        namesToRemove.add(name)
        expanded = true
      }
    }
  }

  return namesToRemove
}

function buildRouteParamsFromMatch(matchValues: ReadonlyMap<string, string[]>): RouteParams {
  const params: RouteParams = {}
  for (const [key, values] of matchValues.entries()) {
    if (values.length === 0) {
      continue
    }
    params[key] = values.length === 1 ? values[0] : values
  }
  return params
}

interface DynamicPathMatchResult {
  params: RouteParams
  canonicalPath: string
}

function matchRoutePathParams(
  pathTemplate: string,
  targetPath: string,
  caseSensitive = true,
): DynamicPathMatchResult | undefined {
  const templateSegments = splitRoutePathSegments(pathTemplate)
  const targetSegments = splitRoutePathSegments(targetPath)
  const matchedValues = new Map<string, string[]>()
  const canonicalSegments: string[] = []

  const pushValue = (key: string, value: string) => {
    const previous = matchedValues.get(key)
    if (previous) {
      previous.push(value)
      return
    }
    matchedValues.set(key, [value])
  }

  const popValue = (key: string) => {
    const previous = matchedValues.get(key)
    if (!previous || previous.length === 0) {
      return
    }
    previous.pop()
    if (previous.length === 0) {
      matchedValues.delete(key)
    }
  }

  const consumeRepeatableToken = (key: string, startIndex: number, count: number): () => void => {
    for (let index = 0; index < count; index += 1) {
      const rawSegment = targetSegments[startIndex + index]
      pushValue(key, decodeRouteParamSegment(rawSegment))
      canonicalSegments.push(rawSegment)
    }
    return () => {
      for (let index = 0; index < count; index += 1) {
        popValue(key)
        canonicalSegments.pop()
      }
    }
  }

  const matchRecursively = (templateIndex: number, targetIndex: number): boolean => {
    if (templateIndex >= templateSegments.length) {
      return targetIndex >= targetSegments.length
    }

    const templateSegment = templateSegments[templateIndex]
    const token = parsePathParamToken(templateSegment)
    if (!token) {
      if (
        targetIndex >= targetSegments.length
        || !isStaticSegmentMatched(templateSegment, targetSegments[targetIndex], caseSensitive)
      ) {
        return false
      }
      canonicalSegments.push(templateSegment)
      const matched = matchRecursively(templateIndex + 1, targetIndex + 1)
      if (!matched) {
        canonicalSegments.pop()
      }
      return matched
    }

    if (token.modifier === '') {
      if (targetIndex >= targetSegments.length) {
        return false
      }
      const rawSegment = targetSegments[targetIndex]
      pushValue(token.key, decodeRouteParamSegment(rawSegment))
      canonicalSegments.push(rawSegment)
      const matched = matchRecursively(templateIndex + 1, targetIndex + 1)
      if (!matched) {
        popValue(token.key)
        canonicalSegments.pop()
      }
      return matched
    }

    if (token.modifier === '?') {
      if (targetIndex < targetSegments.length) {
        const rawSegment = targetSegments[targetIndex]
        pushValue(token.key, decodeRouteParamSegment(rawSegment))
        canonicalSegments.push(rawSegment)
        const consumeMatched = matchRecursively(templateIndex + 1, targetIndex + 1)
        if (consumeMatched) {
          return true
        }
        popValue(token.key)
        canonicalSegments.pop()
      }
      return matchRecursively(templateIndex + 1, targetIndex)
    }

    const minimumCount = token.modifier === '+' ? 1 : 0
    const maximumCount = targetSegments.length - targetIndex

    for (let count = maximumCount; count >= minimumCount; count -= 1) {
      const rollback = consumeRepeatableToken(token.key, targetIndex, count)
      const matched = matchRecursively(templateIndex + 1, targetIndex + count)
      if (matched) {
        return true
      }
      rollback()
    }

    return false
  }

  if (!matchRecursively(0, 0)) {
    return undefined
  }

  return {
    params: buildRouteParamsFromMatch(matchedValues),
    canonicalPath: canonicalSegments.join('/'),
  }
}

export function resolveMatchedRouteRecord(
  target: RouteLocationNormalizedLoaded,
  lookup: NamedRouteLookup,
): MatchedRouteRecordResolveResult | undefined {
  const caseSensitive = lookup.caseSensitive
  if (target.name) {
    const byName = lookup.recordByName.get(target.name)
    if (byName) {
      return {
        record: byName,
        matchedRecords: resolveMatchedRouteRecordChain(byName, lookup),
      }
    }
  }

  const staticTargetKey = normalizeRoutePathMatchKey(target.path, caseSensitive)
  const staticNamedRoute = lookup.nameByStaticPath.get(staticTargetKey)
  if (staticNamedRoute) {
    const record = lookup.recordByName.get(staticNamedRoute)
    if (record) {
      const matchedPath = resolveStaticMatchedPath(record, staticTargetKey, caseSensitive)
      return {
        record,
        matchedRecords: resolveMatchedRouteRecordChain(record, lookup),
        matchedPath,
        canonicalPath: matchedPath,
      }
    }
  }

  for (const record of lookup.recordByName.values()) {
    for (const routePath of listRouteRecordMatchPaths(record)) {
      if (!isDynamicRoutePath(routePath)) {
        continue
      }
      const matchedDynamic = matchRoutePathParams(routePath, target.path, caseSensitive)
      if (!matchedDynamic) {
        continue
      }
      return {
        record,
        matchedRecords: resolveMatchedRouteRecordChain(record, lookup),
        matchedPath: routePath,
        canonicalPath: matchedDynamic.canonicalPath,
        params: matchedDynamic.params,
      }
    }
  }

  return undefined
}
