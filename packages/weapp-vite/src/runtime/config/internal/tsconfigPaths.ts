import type { TsConfigJson, TsConfigJsonResolved } from 'get-tsconfig'
import fs from 'node:fs/promises'
import { parse as parseJson } from 'comment-json'
import { createPathsMatcher, parseTsconfig } from 'get-tsconfig'
import path from 'pathe'

interface TsconfigPathAlias {
  find: string | RegExp
  replacement: string
  wildcard?: boolean
}

function resolveReferencePath(baseDir: string, referencePath: string) {
  const resolved = path.resolve(baseDir, referencePath)
  if (path.extname(resolved)) {
    return resolved
  }
  return path.join(resolved, 'tsconfig.json')
}

export interface TsconfigPathsUsage {
  enabled: boolean
  root: boolean
  references: boolean
  aliases: TsconfigPathAlias[]
  referenceAliases: TsconfigPathAlias[]
}

function parsePathPattern(pattern: string) {
  if (!pattern) {
    return undefined
  }
  const wildcardIndex = pattern.indexOf('*')
  if (wildcardIndex === -1) {
    return { prefix: pattern, suffix: '', wildcard: false }
  }
  if (wildcardIndex !== pattern.lastIndexOf('*') || (wildcardIndex > 0 && pattern[wildcardIndex - 1] !== '/')) {
    return undefined
  }
  return {
    prefix: pattern.slice(0, wildcardIndex),
    suffix: pattern.slice(wildcardIndex + 1),
    wildcard: true,
  }
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const pathAliasProbeSegment = '__weapp_vite_path__'

function extractPathAliases(filePath: string, config: TsConfigJsonResolved) {
  const aliases: TsconfigPathAlias[] = []
  const options = config?.compilerOptions
  if (!options?.paths || typeof options.paths !== 'object' || Array.isArray(options.paths)) {
    return aliases
  }
  // 保持既有无 baseUrl 时接受 src/* 写法的别名契约；继承锚点由解析器保存。
  const baseUrl = typeof options.baseUrl === 'string' ? options.baseUrl : undefined
  const paths: Record<string, string[]> = {}
  for (const [key, targets] of Object.entries(options.paths)) {
    if (!parsePathPattern(key) || !Array.isArray(targets)) {
      continue
    }
    const target = targets.find((value): value is string => typeof value === 'string')
    if (!target || !parsePathPattern(target)) {
      continue
    }
    paths[key] = [!baseUrl && !target.startsWith('.') && !path.isAbsolute(target) ? `./${target}` : target]
  }
  const match = createPathsMatcher({ path: filePath, config: { ...config, compilerOptions: { ...options, baseUrl, paths } } })
  for (const key of Object.keys(paths)) {
    const keyPattern = parsePathPattern(key)
    const target = paths[key]?.[0]
    const targetPattern = target ? parsePathPattern(target) : undefined
    if (!keyPattern || !target || !targetPattern) {
      continue
    }
    const marker = pathAliasProbeSegment
    const replacement = match?.(keyPattern.wildcard ? key.replace('*', marker) : key)[0]
    if (replacement) {
      const resolvedReplacement = path.resolve(replacement)
      if (!keyPattern.wildcard) {
        if (targetPattern.wildcard) {
          continue
        }
        aliases.push({ find: key, replacement: resolvedReplacement })
        continue
      }

      const markerIndex = resolvedReplacement.indexOf(marker)
      if (targetPattern.wildcard && markerIndex === -1) {
        const replacementSuffix = targetPattern.suffix && resolvedReplacement.endsWith(targetPattern.suffix)
          ? targetPattern.suffix
          : ''
        if (targetPattern.suffix && !replacementSuffix) {
          continue
        }
        const replacementPrefix = replacementSuffix
          ? resolvedReplacement.slice(0, -replacementSuffix.length)
          : resolvedReplacement
        if (keyPattern.suffix === '' && keyPattern.prefix.endsWith('/') && targetPattern.suffix === '') {
          aliases.push({
            find: keyPattern.prefix.slice(0, -1),
            replacement: replacementPrefix.endsWith('/') ? replacementPrefix.slice(0, -1) : replacementPrefix,
            wildcard: true,
          })
          continue
        }
        aliases.push({
          find: new RegExp(`^${escapeRegExp(keyPattern.prefix)}(.*)${escapeRegExp(keyPattern.suffix)}$`),
          replacement: `${replacementPrefix}$1${replacementSuffix}`,
        })
        continue
      }
      if (!targetPattern.wildcard) {
        aliases.push({
          find: new RegExp(`^${escapeRegExp(keyPattern.prefix)}(.*)${escapeRegExp(keyPattern.suffix)}$`),
          replacement: resolvedReplacement,
        })
        continue
      }

      const replacementPrefix = resolvedReplacement.slice(0, markerIndex)
      const replacementSuffix = resolvedReplacement.slice(markerIndex + marker.length)
      if (keyPattern.suffix === '' && keyPattern.prefix.endsWith('/') && targetPattern.suffix === '') {
        aliases.push({
          find: keyPattern.prefix.slice(0, -1),
          replacement: replacementPrefix.endsWith('/') ? replacementPrefix.slice(0, -1) : replacementPrefix,
          wildcard: true,
        })
        continue
      }

      aliases.push({
        find: new RegExp(`^${escapeRegExp(keyPattern.prefix)}(.*)${escapeRegExp(keyPattern.suffix)}$`),
        replacement: `${replacementPrefix}$1${replacementSuffix}`,
      })
    }
  }
  return aliases
}

function mergeAliases(
  current: TsconfigPathAlias[],
  incoming: TsconfigPathAlias[],
) {
  const merged = [...current]
  for (const entry of incoming) {
    if (merged.some((existing) => {
      return existing.find === entry.find
        || (existing.find instanceof RegExp && entry.find instanceof RegExp && existing.find.source === entry.find.source)
    })) {
      continue
    }
    merged.push(entry)
  }
  return merged
}

async function inspectTsconfigPathsState(
  filePath: string,
  visited: Set<string>,
): Promise<{
  root: boolean
  references: boolean
  aliases: TsconfigPathAlias[]
}> {
  if (visited.has(filePath)) {
    return {
      root: false,
      references: false,
      aliases: [],
    }
  }
  visited.add(filePath)

  try {
    await fs.access(filePath)
  }
  catch {
    return {
      root: false,
      references: false,
      aliases: [],
    }
  }

  let content = ''
  try {
    content = await fs.readFile(filePath, 'utf8')
  }
  catch {
    return {
      root: false,
      references: false,
      aliases: [],
    }
  }

  let parsed: TsConfigJsonResolved
  try {
    const local = parseJson(content) as TsConfigJson
    try {
      parsed = parseTsconfig(filePath)
    }
    catch {
      // 受管 extends 可能尚未生成；保留当前配置及 references 的既有 prepare 容错。
      parsed = local
    }
  }
  catch {
    return {
      root: false,
      references: false,
      aliases: [],
    }
  }

  const compilerOptions = parsed?.compilerOptions
  let aliases = extractPathAliases(filePath, parsed)
  const root = Boolean(compilerOptions?.paths || compilerOptions?.baseUrl)
  const baseDir = path.dirname(filePath)

  let references = false
  const refs = Array.isArray(parsed?.references) ? parsed.references : []
  for (const ref of refs) {
    if (!ref || typeof ref !== 'object' || typeof ref.path !== 'string') {
      continue
    }
    const referenceFile = resolveReferencePath(baseDir, ref.path)
    const referenceState = await inspectTsconfigPathsState(referenceFile, visited)
    if (referenceState.root || referenceState.references) {
      references = true
    }
    aliases = mergeAliases(aliases, referenceState.aliases)
  }

  return {
    root,
    references,
    aliases,
  }
}

export async function inspectTsconfigPathsUsage(cwd: string): Promise<TsconfigPathsUsage> {
  const candidates = [
    path.resolve(cwd, 'tsconfig.json'),
    path.resolve(cwd, 'jsconfig.json'),
  ]

  let root = false
  let references = false
  let referenceAliases: TsconfigPathAlias[] = []

  for (const filePath of candidates) {
    const state = await inspectTsconfigPathsState(filePath, new Set())
    root = root || state.root
    references = references || state.references
    referenceAliases = mergeAliases(referenceAliases, state.aliases)
  }

  return {
    enabled: root || references,
    root,
    references,
    aliases: referenceAliases,
    referenceAliases,
  }
}

export async function shouldEnableTsconfigPathsPlugin(cwd: string) {
  const usage = await inspectTsconfigPathsUsage(cwd)
  return usage.enabled
}
