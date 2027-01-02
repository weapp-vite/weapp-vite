import type { OutputChunk } from 'rolldown'
import type { BundleChunkSnapshot } from './bundle'
import {
  appendOutputChunkCode,
  replaceOutputChunkCode,
} from '../../../utils/outputChunk'

const WEVU_SRC_CHUNK_RE = /(?:^|\/)wevu-src\.js$/
const WEVU_EXPORT_ALIASES = [
  ['defineComponent', '__wevuDefineComponent'],
  ['createWevuComponent', '__wevuCreateWevuComponent'],
] as const
const WEVU_SYNTHETIC_SINGLE_PAGE_HOOK_EXPORTS = [
  'onAddToFavorites',
  'onSaveExitState',
  'onShareAppMessage',
  'onShareTimeline',
] as const
const JS_IDENTIFIER_RE = /^[A-Z_$][\w$]*$/i

interface WevuRuntimeChunkUsage {
  chunk: OutputChunk
  runtimeRefs: Set<string>
  inlineMembers: Set<string>
  members: Set<string>
}

/** 稳定化 wevu 运行时 chunk 访问所需的纯工具依赖。 */
export interface StabilizeWevuRuntimeAccessHelpers {
  stripQuotes: (value: string) => string
  resolveRelativeImport: (fromFile: string, specifier: string) => string
  normalizeRelativeRequireSpecifier: (fromFile: string, targetFile: string) => string
  collectExistingExportNames: (code: string) => Set<string>
}

function resolveRequireTarget(
  fromFile: string,
  specifier: string,
  resolveRelativeImport: (fromFile: string, specifier: string) => string,
) {
  if (!specifier.startsWith('.')) {
    return ''
  }
  return resolveRelativeImport(fromFile, specifier)
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function collectLocalRuntimeIdentifiers(code: string) {
  const identifiers = new Set<string>()
  for (const match of code.matchAll(/\b(?:function|class)\s+([A-Za-z_$][\w$]*)\b/g)) {
    identifiers.add(match[1])
  }
  for (const match of code.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) {
    identifiers.add(match[1])
  }
  return identifiers
}

function resolveWevuExportAliasMap(wevuChunk: OutputChunk, localIdentifiers: Set<string>) {
  const aliases = new Map<string, string>()
  const code = wevuChunk.code

  for (const [exportName] of WEVU_EXPORT_ALIASES) {
    // 大部分 CJS chunk 不含 ESM 别名，避免逐个单词回溯匹配前导标识符。
    if (!code.includes(exportName) || !/\bas\s+(?:defineComponent|createWevuComponent)\b/.test(code)) {
      continue
    }
    const exportRe = new RegExp(`\\b([A-Za-z_$][\\w$]*)\\s+as\\s+${exportName}\\b`)
    const exportMatch = exportRe.exec(code)
    if (exportMatch?.[1]) {
      aliases.set(exportName, exportMatch[1])
    }
  }

  const propertyExports = Array.from(
    code.matchAll(/Object\.defineProperty\(exports,\s*(["'`])([^"'`]+)\1,\s*\{[^{}]*\bget\s*:\s*function\s*\(\)\s*\{([^{}]*)\}\s*\}\s*\)/g),
  ).flatMap((match) => {
    const getterReturn = /^return\s+([A-Za-z_$][\w$]*);?$/.exec((match[3] ?? '').trim())
    return getterReturn?.[1] ? [[match[2], getterReturn[1]] as const] : []
  })
  for (const [exportName] of WEVU_EXPORT_ALIASES) {
    if (aliases.has(exportName)) {
      continue
    }
    const semanticExport = propertyExports.find(match => match[0] === exportName)
    if (semanticExport?.[1]) {
      aliases.set(exportName, semanticExport[1])
      continue
    }
    const stableExport = propertyExports.find(match => match[0] === `__wevu${exportName[0].toUpperCase()}${exportName.slice(1)}`)
    if (stableExport?.[1]) {
      aliases.set(exportName, stableExport[1])
      continue
    }
  }

  if (WEVU_SRC_CHUNK_RE.test(wevuChunk.fileName) && !aliases.has('defineComponent') && localIdentifiers.has('eo')) {
    aliases.set('defineComponent', 'eo')
  }
  if (WEVU_SRC_CHUNK_RE.test(wevuChunk.fileName) && !aliases.has('createWevuComponent') && localIdentifiers.has('to')) {
    aliases.set('createWevuComponent', 'to')
  }

  if (!aliases.has('defineComponent')) {
    const createWevuComponentExport = propertyExports.find(match => match[0] === 'createWevuComponent')
      ?? propertyExports.find(match => match[0] === '__wevuCreateWevuComponent')
    const createWevuComponentLocal = createWevuComponentExport?.[1]
    if (createWevuComponentLocal) {
      const functionRe = new RegExp(`function\\s+${createWevuComponentLocal}\\s*\\([^)]*\\)\\s*\\{[\\s\\S]{0,500}?\\b([A-Za-z_$][\\w$]*)\\s*\\(`)
      const functionMatch = functionRe.exec(code)
      if (functionMatch?.[1]) {
        aliases.set('defineComponent', functionMatch[1])
      }
    }
  }

  return aliases
}

function getWevuRuntimeChunkUsage(
  usageByRuntimeChunk: Map<string, Map<string, WevuRuntimeChunkUsage>>,
  runtimeChunkFileName: string,
  chunk: OutputChunk,
) {
  let usageByChunk = usageByRuntimeChunk.get(runtimeChunkFileName)
  if (!usageByChunk) {
    usageByChunk = new Map()
    usageByRuntimeChunk.set(runtimeChunkFileName, usageByChunk)
  }

  let usage = usageByChunk.get(chunk.fileName)
  if (!usage) {
    usage = {
      chunk,
      runtimeRefs: new Set(),
      inlineMembers: new Set(),
      members: new Set(),
    }
    usageByChunk.set(chunk.fileName, usage)
  }

  return usage
}

function collectWevuRuntimeChunkUsage(
  wevuChunkFileNames: Set<string>,
  snapshot: BundleChunkSnapshot,
  helpers: StabilizeWevuRuntimeAccessHelpers,
) {
  const usageByRuntimeChunk = new Map<string, Map<string, WevuRuntimeChunkUsage>>()
  if (!wevuChunkFileNames.size) {
    return usageByRuntimeChunk
  }

  for (const chunk of snapshot.chunks) {
    if (typeof chunk.code !== 'string' || !chunk.code.includes('weapp-vendors/')) {
      continue
    }

    const localRequireRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\((`[^`]+`|'[^']+'|"[^"]+")\);?/g
    for (const match of chunk.code.matchAll(localRequireRe)) {
      const resolved = resolveRequireTarget(chunk.fileName, helpers.stripQuotes(match[2]), helpers.resolveRelativeImport)
      if (!resolved || resolved === chunk.fileName || !wevuChunkFileNames.has(resolved)) {
        continue
      }

      getWevuRuntimeChunkUsage(usageByRuntimeChunk, resolved, chunk).runtimeRefs.add(match[1])
    }

    const inlineRequireRe = /require\((`[^`]+`|'[^']+'|"[^"]+")\)\.([A-Za-z_$][\w$]*)\b/g
    for (const match of chunk.code.matchAll(inlineRequireRe)) {
      const resolved = resolveRequireTarget(chunk.fileName, helpers.stripQuotes(match[1]), helpers.resolveRelativeImport)
      if (!resolved || resolved === chunk.fileName || !wevuChunkFileNames.has(resolved)) {
        continue
      }

      const usage = getWevuRuntimeChunkUsage(usageByRuntimeChunk, resolved, chunk)
      usage.inlineMembers.add(match[2])
      usage.members.add(match[2])
    }
  }

  for (const usageByChunk of usageByRuntimeChunk.values()) {
    for (const usage of usageByChunk.values()) {
      for (const ref of usage.runtimeRefs) {
        const memberRe = new RegExp(`\\b${escapeRegExp(ref)}\\.([A-Za-z_$][\\w$]*)\\b`, 'g')
        for (const match of usage.chunk.code.matchAll(memberRe)) {
          usage.members.add(match[1])
        }
      }
    }
  }

  return usageByRuntimeChunk
}

function collectImportedWevuRuntimeMembers(
  usageByChunk: Map<string, WevuRuntimeChunkUsage> | undefined,
) {
  const members = new Set<string>()
  for (const usage of usageByChunk?.values() ?? []) {
    for (const member of usage.members) {
      members.add(member)
    }
  }
  return members
}

function appendWevuRuntimeExports(
  chunk: OutputChunk,
  aliases: Map<string, string>,
  importedMembers: Set<string>,
  existingExports: Set<string>,
  localIdentifiers: Set<string>,
) {
  const lines: string[] = []

  for (const [exportName, stableName] of WEVU_EXPORT_ALIASES) {
    const localName = aliases.get(exportName)
    if (!localName || !localIdentifiers.has(localName) || existingExports.has(stableName)) {
      continue
    }
    lines.push(`Object.defineProperty(exports, ${JSON.stringify(stableName)}, { enumerable: false, get: function() { return ${localName}; } });`)
    existingExports.add(stableName)
  }

  for (const member of importedMembers) {
    if (!JS_IDENTIFIER_RE.test(member) || existingExports.has(member) || !localIdentifiers.has(member)) {
      continue
    }
    lines.push(`Object.defineProperty(exports, ${JSON.stringify(member)}, { enumerable: true, get: function() { return ${member}; } });`)
    existingExports.add(member)
  }

  if (lines.length) {
    appendOutputChunkCode(chunk, `\n${lines.join('\n')}`)
  }
}

function formatSyntheticSinglePageHookExport(exportName: string) {
  return [
    `function ${exportName}(handler) {`,
    `\tconst instance = require_weapp_vendors_wevu_base.assertInSetup(${JSON.stringify(exportName)});`,
    `\trequire_weapp_vendors_wevu_base.pushHook(instance, ${JSON.stringify(exportName)}, handler, { single: true });`,
    `}`,
    `Object.defineProperty(exports, ${JSON.stringify(exportName)}, { enumerable: true, get: function() { return ${exportName}; } });`,
  ].join('\n')
}

function appendSyntheticWevuHookExports(
  chunk: OutputChunk,
  importedMembers: Set<string>,
  existingExports: Set<string>,
) {
  if (!chunk.code.includes('require_weapp_vendors_wevu_base')) {
    return
  }

  const lines: string[] = []
  for (const exportName of WEVU_SYNTHETIC_SINGLE_PAGE_HOOK_EXPORTS) {
    if (!importedMembers.has(exportName) || existingExports.has(exportName)) {
      continue
    }
    lines.push(formatSyntheticSinglePageHookExport(exportName))
    existingExports.add(exportName)
  }

  if (lines.length) {
    appendOutputChunkCode(chunk, `\n${lines.join('\n')}`)
  }
}

function formatSyntheticSinglePageHookFallback(
  hookName: string,
  receiverAccess: string,
  baseRequireSpecifier: string,
) {
  const baseRequire = `require(${JSON.stringify(baseRequireSpecifier)})`
  return `(${receiverAccess} || function(handler) { const instance = ${baseRequire}.assertInSetup(${JSON.stringify(hookName)}); ${baseRequire}.pushHook(instance, ${JSON.stringify(hookName)}, handler, { single: true }); })(`
}

function rewriteSyntheticWevuHookAccess(
  chunk: OutputChunk,
  wevuChunkFileName: string,
  baseChunkFileName: string,
  importedMembers: Set<string>,
  usage: WevuRuntimeChunkUsage,
  helpers: StabilizeWevuRuntimeAccessHelpers,
) {
  const hookNames = WEVU_SYNTHETIC_SINGLE_PAGE_HOOK_EXPORTS.filter((name) => {
    return importedMembers.has(name) && usage.members.has(name)
  })
  if (!hookNames.length) {
    return
  }

  const baseRequireSpecifier = helpers.normalizeRelativeRequireSpecifier(chunk.fileName, baseChunkFileName)
  for (const hookName of hookNames) {
    for (const ref of usage.runtimeRefs) {
      const memberRe = new RegExp(`\\b${escapeRegExp(ref)}\\.${hookName}\\s*\\(`, 'g')
      replaceOutputChunkCode(chunk, memberRe, () => {
        return formatSyntheticSinglePageHookFallback(hookName, `${ref}.${hookName}`, baseRequireSpecifier)
      })
    }

    if (!usage.inlineMembers.has(hookName)) {
      continue
    }

    const inlineRequireRe = /require\((`[^`]+`|'[^']+'|"[^"]+")\)\.([A-Za-z_$][\w$]*)\s*\(/g
    replaceOutputChunkCode(chunk, inlineRequireRe, (match) => {
      const rawSpecifier = match[1]
      const property = match[2]
      if (property !== hookName) {
        return undefined
      }
      const resolved = resolveRequireTarget(chunk.fileName, helpers.stripQuotes(rawSpecifier), helpers.resolveRelativeImport)
      if (resolved !== wevuChunkFileName) {
        return undefined
      }
      return formatSyntheticSinglePageHookFallback(
        hookName,
        `require(${rawSpecifier}).${hookName}`,
        baseRequireSpecifier,
      )
    })
  }
}

function rewriteStableWevuRuntimeAccess(
  chunk: OutputChunk,
  wevuChunkFileName: string,
  aliases: Map<string, string>,
  usage: WevuRuntimeChunkUsage,
  existingExports: Set<string>,
  helpers: StabilizeWevuRuntimeAccessHelpers,
) {
  if (!aliases.size) {
    return
  }

  for (const [exportName, stableName] of WEVU_EXPORT_ALIASES) {
    const localName = aliases.get(exportName)
    // 增量构建可能只保留稳定别名，不能根据局部标识符名称假定公开导出仍存在。
    // 公开导出仍存在时保持完整构建产物的调用文本；只有导出缺失时才生成稳定别名回退。
    if (!localName || (localName === exportName && existingExports.has(exportName))) {
      continue
    }
    if (usage.inlineMembers.has(localName) || usage.inlineMembers.has(stableName)) {
      const inlineRequireRe = /require\((`[^`]+`|'[^']+'|"[^"]+")\)\.([A-Za-z_$][\w$]*)\s*\(/g
      replaceOutputChunkCode(chunk, inlineRequireRe, (match) => {
        const rawSpecifier = match[1]
        const property = match[2]
        if (property !== localName && property !== stableName) {
          return undefined
        }
        const resolved = resolveRequireTarget(chunk.fileName, helpers.stripQuotes(rawSpecifier), helpers.resolveRelativeImport)
        if (resolved !== wevuChunkFileName) {
          return undefined
        }
        return `(require(${rawSpecifier}).${stableName} || require(${rawSpecifier}).${property})(`
      })
    }

    if (!usage.members.has(localName) && !usage.members.has(stableName)) {
      continue
    }

    for (const ref of usage.runtimeRefs) {
      const memberRe = new RegExp(`\\b${escapeRegExp(ref)}\\.(?:${stableName}|${localName})\\s*\\(`, 'g')
      replaceOutputChunkCode(chunk, memberRe, (match) => {
        const property = match[0].includes(`.${stableName}`) ? stableName : localName
        return `(${ref}.${stableName} || ${ref}.${property})(`
      })
    }
  }
}

// 增量构建重新创建 chunk 对象。只按完整源码和文件名复用纯分析，消费者和导出补丁每轮重新计算。
const runtimeFacts = new Map<string, {
  code: string
  aliases: Map<string, string>
  localIdentifiers: Set<string>
}>()

function readRuntimeFacts(chunk: OutputChunk) {
  const cached = runtimeFacts.get(chunk.fileName)
  if (cached && cached.code === chunk.code) {
    return cached
  }
  const localIdentifiers = collectLocalRuntimeIdentifiers(chunk.code)
  const facts = { code: chunk.code, localIdentifiers, aliases: resolveWevuExportAliasMap(chunk, localIdentifiers) }
  if (chunk.code.length <= 512 * 1024) {
    if (!cached && runtimeFacts.size >= 8) {
      runtimeFacts.delete(runtimeFacts.keys().next().value!)
    }
    runtimeFacts.set(chunk.fileName, facts)
  }
  return facts
}

/** 补齐 wevu 运行时共享 chunk 的稳定别名导出并重写消费者访问。 */
export function runStabilizeWevuRuntimeChunkAccess(
  snapshot: BundleChunkSnapshot,
  baseChunk: OutputChunk | undefined,
  helpers: StabilizeWevuRuntimeAccessHelpers,
) {
  const wevuChunks = snapshot.wevuChunks
  const wevuChunkFileNames = snapshot.wevuChunkFileNames
  if (!wevuChunks.length) {
    return
  }
  const usageByRuntimeChunk = collectWevuRuntimeChunkUsage(
    wevuChunkFileNames,
    snapshot,
    helpers,
  )

  for (const wevuChunk of wevuChunks) {
    const { aliases, localIdentifiers } = readRuntimeFacts(wevuChunk)
    const usageByChunk = usageByRuntimeChunk.get(wevuChunk.fileName)
    const importedMembers = collectImportedWevuRuntimeMembers(usageByChunk)
    const existingExports = helpers.collectExistingExportNames(wevuChunk.code)
    const missingMembers = new Set([...importedMembers].filter(name => !existingExports.has(name)))

    // 消费者重写判断基于追加前的原始导出，两个追加阶段共享本轮的新集合。
    const patchedExports = new Set(existingExports)
    appendWevuRuntimeExports(wevuChunk, aliases, importedMembers, patchedExports, localIdentifiers)
    appendSyntheticWevuHookExports(wevuChunk, importedMembers, patchedExports)
    for (const usage of usageByChunk?.values() ?? []) {
      const chunk = usage.chunk
      rewriteStableWevuRuntimeAccess(chunk, wevuChunk.fileName, aliases, usage, existingExports, helpers)
      if (baseChunk?.fileName) {
        rewriteSyntheticWevuHookAccess(chunk, wevuChunk.fileName, baseChunk.fileName, missingMembers, usage, helpers)
        if (chunk.code.includes(helpers.normalizeRelativeRequireSpecifier(chunk.fileName, baseChunk.fileName))) {
          const nextImports = new Set(Array.isArray(chunk.imports) ? chunk.imports : [])
          nextImports.add(baseChunk.fileName)
          chunk.imports = [...nextImports]
        }
      }
    }
  }
}
