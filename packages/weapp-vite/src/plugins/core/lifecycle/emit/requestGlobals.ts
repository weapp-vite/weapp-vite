import type { MiniProgramNetworkDefaults } from '@wevu/web-apis'
import type { OutputBundle, OutputChunk } from 'rolldown'
import type { WeappInjectRequestGlobalsTarget } from '../../../../types'
import type { RequestGlobalsAnalysisOptions } from './requestGlobals/analysis'
import {
  REQUEST_GLOBAL_ACTUALS_KEY,
  REQUEST_GLOBAL_BUNDLE_HOST_REF,
  REQUEST_GLOBAL_BUNDLE_MARKER,
  REQUEST_GLOBAL_CHUNK_HOST_REF,
  REQUEST_GLOBAL_CHUNK_MODULE_REF,
  REQUEST_GLOBAL_INSTALLER_HOST_REF,
  REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER,
  REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER,
  REQUEST_GLOBAL_PRELUDE_GUARD_KEY,
  REQUEST_GLOBAL_PRELUDE_MARKER,
  REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME,
} from '@weapp-core/constants'
import path from 'pathe'
import { resolveSubPackagePrefix } from '../../../../runtime/chunkStrategy/collector'
import { collectChunkImportSpecifiers, resolveRelativeChunkSpecifier } from '../../../../runtime/chunkStrategy/importSpecifiers'
import {
  createRequestGlobalsInstallerOptionsCode,
  createRequestGlobalsPassiveBindingsCode,
  createRequestGlobalsUsageCollector,
  resolveAutoRequestGlobalsTargets,
  resolveRequestGlobalsBindingTargets,
} from '../../../../runtime/config/internal/injectRequestGlobals'
import { toPosixPath } from '../../../../utils'
import { parseJsLike, traverse } from '../../../../utils/babel'
import {
  appendOutputChunkCode,
  editOutputChunkCode,
  prependOutputChunkCode,
  replaceOutputChunkCode,
  replaceOutputChunkCodeRanges,
} from '../../../../utils/outputChunk'
import {
  AXIOS_MODULE_ID_RE,
  REQUEST_GLOBAL_ENTRY_NAME_RE,
  REQUEST_GLOBAL_EXPORT_RE,
  REQUEST_GLOBAL_REQUIRE_CALL_RE,
  REQUEST_GLOBAL_REQUIRE_DECLARATOR_RE,
  REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME,
} from './constants'
import { getRequestGlobalsContentFacts } from './requestGlobals/analysis'
import { collectTopLevelDeclaredIdentifiers } from './requestGlobals/bindings'
import { synchronizeInlineInstallerBindings } from './requestGlobals/inlineBindings'
import { findRequestGlobalsInstaller } from './requestGlobals/installer'
import { getStaticStringLiteral, normalizeRelativeChunkImport } from './rewrite'

const REQUEST_GLOBAL_APP_MODULE_KEY_PREFIX = '__weappViteRequestGlobalsModule:'
// 同一轮 emit 的后续 local 安装可以更新框架占位绑定，但不能覆盖模块原有绑定。
const bundlePassiveBindingTargets = new WeakMap<OutputChunk, Set<string>>()

function resolveChunkRequestGlobalsTargets(
  code: string,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  analysis?: RequestGlobalsAnalysisOptions,
  filename = '',
  suppressWebSocketHint = false,
) {
  if (mode === 'auto' && suppressWebSocketHint) {
    let usage = getRequestGlobalsContentFacts(code, filename, analysis)?.usage
    if (!usage) {
      const collector = createRequestGlobalsUsageCollector(code, targets, true)
      try {
        traverse(parseJsLike(collector.source) as any, collector.visitor)
        usage = collector.analysis()
      }
      catch {
        usage = undefined
      }
    }
    if (!usage) {
      return resolveAutoRequestGlobalsTargets(code, targets)
    }
    return resolveAutoRequestGlobalsTargets(code, targets, { ...usage, hasWebSocketUsageHint: false })
  }
  return mode === 'auto'
    ? resolveAutoRequestGlobalsTargets(code, targets, getRequestGlobalsContentFacts(code, filename, analysis)?.usage)
    : targets
}

function resolvePreludeRequestGlobalsTargets(
  code: string,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
) {
  return mode === 'auto' ? targets : resolveChunkRequestGlobalsTargets(code, targets, mode)
}

export function resolveRequestGlobalsInstallerName(code: string, analysis?: RequestGlobalsAnalysisOptions, filename = '') {
  const facts = getRequestGlobalsContentFacts(code, filename, analysis)
  return facts ? facts.installerName : findRequestGlobalsInstaller(code)
}

function removeRequestGlobalsInstallerImplementation(code: string, installerName: string) {
  try {
    const replacements: Array<{ end: number, start: number, value: string }> = []
    traverse(parseJsLike(code) as any, {
      FunctionDeclaration(path: any) {
        if (path.node.id?.name === installerName
          && typeof path.node.start === 'number'
          && typeof path.node.end === 'number') {
          replacements.push({
            start: path.node.start,
            end: path.node.end,
            value: `function ${installerName}(){}`,
          })
        }
      },
      VariableDeclarator(path: any) {
        if (path.node.id?.type === 'Identifier'
          && path.node.id.name === installerName
          && ['ArrowFunctionExpression', 'FunctionExpression'].includes(path.node.init?.type)
          && typeof path.node.init.start === 'number'
          && typeof path.node.init.end === 'number') {
          replacements.push({
            start: path.node.init.start,
            end: path.node.init.end,
            value: 'function(){}',
          })
        }
      },
    })
    for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
      code = code.slice(0, replacement.start) + replacement.value + code.slice(replacement.end)
    }
    return code
  }
  catch {
    return code
  }
}

function collectPreludeReachableChunks(
  chunks: Map<string, OutputChunk>,
  subPackageRoots: string[],
  root: string,
) {
  const sortedRoots = [...subPackageRoots].sort((a, b) => b.length - a.length)
  const packageOf = (fileName: string) => resolveSubPackagePrefix(fileName, sortedRoots)
  const pending = [...chunks.values()]
    .filter(chunk => chunk.isEntry && packageOf(chunk.fileName) === root)
    .map(chunk => chunk.fileName)
  const visited = new Set<string>()
  while (pending.length > 0) {
    const fileName = pending.pop()!
    if (visited.has(fileName)) {
      continue
    }
    visited.add(fileName)
    const chunk = chunks.get(fileName)
    if (!chunk) {
      continue
    }
    const dependencies = new Set(chunk.imports)
    for (const { value, dynamic, loweredDynamic } of collectChunkImportSpecifiers(chunk.code)) {
      const dependency = resolveRelativeChunkSpecifier(fileName, value, file => chunks.has(file))
      if (dependency && !dynamic && !(loweredDynamic && chunk.dynamicImports?.includes(dependency))) {
        dependencies.add(dependency)
      }
    }
    const metadata = (chunk as any).viteMetadata
    for (const collection of [metadata?.importedChunks, metadata?.importedScripts, metadata?.importedScriptsByUrl]) {
      const dependenciesFromMetadata = collection instanceof Map ? collection.keys() : collection
      if (collection instanceof Map || collection instanceof Set || Array.isArray(collection)) {
        for (const dependency of dependenciesFromMetadata) {
          if (typeof dependency === 'string') {
            dependencies.add(dependency)
          }
        }
      }
    }
    for (const dependency of dependencies) {
      const dependencyRoot = packageOf(dependency)
      if (chunks.has(dependency) && (!dependencyRoot || dependencyRoot === root)) {
        pending.push(dependency)
      }
    }
  }
  return visited
}

export function resolveRequestGlobalsEagerTargets(
  bundle: OutputBundle,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  eagerTargets: WeappInjectRequestGlobalsTarget[],
  subPackageRoots: string[] = [],
  appPreludeCode?: string,
  analysis?: RequestGlobalsAnalysisOptions,
  root = '',
) {
  if (mode !== 'auto') {
    return eagerTargets
  }

  const resolvedTargets = new Set(eagerTargets)
  const chunks = new Map(Object.entries(bundle).filter((entry): entry is [string, OutputChunk] => entry[1]?.type === 'chunk'))
  const reachable = collectPreludeReachableChunks(chunks, subPackageRoots, root)
  for (const fileName of reachable) {
    const chunk = chunks.get(fileName)!
    const installerName = resolveRequestGlobalsInstallerName(chunk.code, analysis, chunk.fileName)
    const usageCode = installerName
      ? removeRequestGlobalsInstallerImplementation(chunk.code, installerName)
      : chunk.code
    const usageTargets = resolveChunkRequestGlobalsTargets(usageCode, targets, mode, analysis, chunk.fileName, !chunk.isEntry)
    for (const target of usageTargets) {
      resolvedTargets.add(target)
    }
  }

  if (appPreludeCode) {
    for (const target of resolveAutoRequestGlobalsTargets(appPreludeCode, targets)) {
      resolvedTargets.add(target)
    }
  }

  return [...resolvedTargets]
}

export function resolveRequestGlobalsExportName(code: string, installerName = resolveRequestGlobalsInstallerName(code), analysis?: RequestGlobalsAnalysisOptions, filename = '') {
  if (!installerName) {
    return null
  }

  for (const match of code.matchAll(REQUEST_GLOBAL_EXPORT_RE)) {
    const candidateExportName = match[1] ?? match[2] ?? match[3]
    const returnedIdentifier = match[4]
    if (candidateExportName && returnedIdentifier === installerName) {
      return candidateExportName
    }
  }

  const facts = getRequestGlobalsContentFacts(code, filename, analysis)
  if (facts) {
    return facts.exports.find(([local]) => local === installerName)?.[1] ?? null
  }

  try {
    const ast = parseJsLike(code)
    let exportName: string | null = null

    traverse(ast as any, {
      CallExpression(path: any) {
        if (exportName) {
          return
        }
        const callee = path.node?.callee
        if (
          !callee
          || callee.type !== 'MemberExpression'
          || callee.object?.type !== 'Identifier'
          || callee.object.name !== 'Object'
          || callee.property?.type !== 'Identifier'
          || callee.property.name !== 'defineProperty'
        ) {
          return
        }
        const args = path.node.arguments
        if (!Array.isArray(args) || args.length < 3) {
          return
        }
        if (args[0]?.type !== 'Identifier' || args[0].name !== 'exports') {
          return
        }
        const candidateExportName = getStaticStringLiteral(args[1])
        if (!candidateExportName || args[2]?.type !== 'ObjectExpression') {
          return
        }
        const getterProperty = args[2].properties.find((property: any) => {
          return (
            (property?.type === 'ObjectProperty' && property.key?.type === 'Identifier' && property.key.name === 'get')
            || (property?.type === 'ObjectMethod' && property.key?.type === 'Identifier' && property.key.name === 'get')
          )
        })
        const getterValue = getterProperty?.type === 'ObjectMethod' ? getterProperty : getterProperty?.value
        if (!getterValue) {
          return
        }
        const getterBody = getterValue.body
        const returnIdentifier = getterBody?.type === 'BlockStatement'
          ? getterBody.body.find((statement: any) => statement?.type === 'ReturnStatement')?.argument
          : getterBody

        if (returnIdentifier?.type === 'Identifier' && returnIdentifier.name === installerName) {
          exportName = candidateExportName
        }
      },
    })

    return exportName
  }
  catch {
    return null
  }
}

/**
 * 把安装器登记从原产物路径迁移到新路径。
 *
 * vendor 下沉后 chunk 以新路径重新发射；若只补登记新路径而不清理旧键，
 * 后续按产物路径查找时会同时命中已不存在的根级 chunk。
 */
export function moveInstallerChunkPath(
  installerChunks: Map<string, string>,
  sourceFileName: string,
  targetFileName: string,
) {
  const sourceKey = toPosixPath(sourceFileName)
  const installerExportName = installerChunks.get(sourceKey)
  if (!installerExportName) {
    return
  }
  installerChunks.delete(sourceKey)
  installerChunks.set(toPosixPath(targetFileName), installerExportName)
}

export function injectRequestGlobalsBundleRuntime(
  bundle: OutputBundle,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  networkDefaults?: MiniProgramNetworkDefaults,
  analysis?: RequestGlobalsAnalysisOptions,
) {
  const installerChunks = new Map<string, string>()
  if (targets.length === 0) {
    return installerChunks
  }
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    const installerName = resolveRequestGlobalsInstallerName(chunk.code, analysis, chunk.fileName)
    const exportName = resolveRequestGlobalsExportName(chunk.code, installerName, analysis, chunk.fileName)
    if (!installerName) {
      continue
    }
    const resolvedExportName = exportName ?? REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME

    installerChunks.set(toPosixPath(chunk.fileName), resolvedExportName)
    // 已后处理的 chunk 仍参与本轮依赖和 prelude 归属，只跳过重复代码注入。
    if (chunk.code.includes(REQUEST_GLOBAL_BUNDLE_MARKER)) {
      continue
    }
    const chunkTargets = resolveChunkRequestGlobalsTargets(chunk.code, targets, mode, analysis, chunk.fileName)
    if (chunkTargets.length === 0) {
      continue
    }

    const bindingTargets = resolveRequestGlobalsBindingTargets(chunkTargets)
    if (bindingTargets.length === 0) {
      continue
    }
    const topLevelDeclaredIdentifiers = new Set(getRequestGlobalsContentFacts(chunk.code, chunk.fileName, analysis)?.declaredIdentifiers ?? collectTopLevelDeclaredIdentifiers(chunk.code))
    const passiveBindingTargets = bindingTargets.filter(target => !topLevelDeclaredIdentifiers.has(target))
    const passiveBindingsCode = createRequestGlobalsPassiveBindingsCode(chunkTargets, passiveBindingTargets)
    bundlePassiveBindingTargets.set(chunk, new Set(passiveBindingTargets))
    const syntheticExportCode = exportName
      ? ''
      : `Object.defineProperty(exports,${JSON.stringify(REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME)},{enumerable:false,get:function(){return ${installerName}}});`
    const installerOptionsCode = createRequestGlobalsInstallerOptionsCode(chunkTargets, networkDefaults)
    const runtimeBindingCode = [
      `const ${REQUEST_GLOBAL_BUNDLE_HOST_REF} = ${installerName}(${installerOptionsCode}) || globalThis`,
      ...bindingTargets.map(target => `${REQUEST_GLOBAL_ACTUALS_KEY}[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_BUNDLE_HOST_REF}.${target}`),
      ...bindingTargets.map(target => `try{globalThis[${JSON.stringify(target)}]=${REQUEST_GLOBAL_BUNDLE_HOST_REF}.${target}}catch{}`),
    ].join(';')
    const actualsDeclaration = `const ${REQUEST_GLOBAL_ACTUALS_KEY} = globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] || (globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] = Object.create(null));`
    const bundlePrelude = `/* ${REQUEST_GLOBAL_BUNDLE_MARKER} */ ${passiveBindingsCode || actualsDeclaration}\n`
    editOutputChunkCode(chunk, (magicString) => {
      magicString.prepend(`${bundlePrelude}${syntheticExportCode}`)
      magicString.append(`\n;${runtimeBindingCode};\n`)
    })
  }

  return installerChunks
}

export function injectRequestGlobalsPassiveBindings(
  bundle: OutputBundle,
  installerChunks: Map<string, string>,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  entriesMap: Map<string, { type?: string } | undefined> | undefined,
  analysis?: RequestGlobalsAnalysisOptions,
) {
  if (targets.length === 0) {
    return
  }
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    if (installerChunks.has(toPosixPath(chunk.fileName))) {
      continue
    }
    if (
      chunk.code.includes(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
      || chunk.code.includes(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
      || chunk.code.includes(REQUEST_GLOBAL_BUNDLE_MARKER)
    ) {
      continue
    }
    const entryName = chunk.fileName.replace(REQUEST_GLOBAL_ENTRY_NAME_RE, '')
    const entryType = entriesMap?.get(entryName)?.type
    if (entryType === 'page' || entryType === 'component' || entryType === 'app') {
      continue
    }
    const chunkTargets = resolveChunkRequestGlobalsTargets(chunk.code, targets, mode, analysis, chunk.fileName)
    if (chunkTargets.length === 0) {
      continue
    }
    const bindingTargets = resolveRequestGlobalsBindingTargets(chunkTargets)
    const declaredBindings = new Set(getRequestGlobalsContentFacts(chunk.code, chunk.fileName, analysis)?.declaredIdentifiers ?? collectTopLevelDeclaredIdentifiers(chunk.code))
    const passiveBindingsCode = createRequestGlobalsPassiveBindingsCode(chunkTargets, bindingTargets.filter(target => !declaredBindings.has(target)))
    if (!passiveBindingsCode) {
      continue
    }
    prependOutputChunkCode(chunk, `/* ${REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER} */ ${passiveBindingsCode}\n`)
  }
}

export function injectRequestGlobalsLocalBindings(
  bundle: OutputBundle,
  installerChunks: Map<string, string>,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  entriesMap: Map<string, { type?: string } | undefined> | undefined,
  networkDefaults?: MiniProgramNetworkDefaults,
  analysis?: RequestGlobalsAnalysisOptions,
) {
  if (targets.length === 0) {
    return
  }
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    const entryName = chunk.fileName.replace(REQUEST_GLOBAL_ENTRY_NAME_RE, '')
    const entryType = entriesMap?.get(entryName)?.type
    if (entryType !== 'page' && entryType !== 'component' && entryType !== 'app') {
      continue
    }
    if (chunk.code.includes(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)) {
      continue
    }
    const chunkTargets = resolveChunkRequestGlobalsTargets(chunk.code, targets, mode, analysis, chunk.fileName)
    if (chunkTargets.length === 0) {
      continue
    }
    const bindingTargets = resolveRequestGlobalsBindingTargets(chunkTargets)
    if (bindingTargets.length === 0) {
      continue
    }
    const declaredBindings = new Set(getRequestGlobalsContentFacts(chunk.code, chunk.fileName, analysis)?.declaredIdentifiers ?? collectTopLevelDeclaredIdentifiers(chunk.code))
    const generatedBindings = bundlePassiveBindingTargets.get(chunk)
    const localBindingTargets = bindingTargets.filter(target => !declaredBindings.has(target) || generatedBindings?.has(target))
    const inlineInstallerName = resolveRequestGlobalsInstallerName(chunk.code, analysis, chunk.fileName)
    if (inlineInstallerName && synchronizeInlineInstallerBindings(chunk, inlineInstallerName, bindingTargets, localBindingTargets, analysis)) {
      continue
    }
    const firstRequireMatch = chunk.code.matchAll(REQUEST_GLOBAL_REQUIRE_DECLARATOR_RE).next().value
    let requireImportLiteral: string | null = null
    let exportName: string | undefined
    for (const requireMatch of chunk.code.matchAll(REQUEST_GLOBAL_REQUIRE_DECLARATOR_RE)) {
      const importee = requireMatch[3] ?? requireMatch[4] ?? requireMatch[5]
      if (!importee) {
        continue
      }
      const installerChunkFileName = normalizeRelativeChunkImport(chunk.fileName, importee)
      exportName = installerChunks.get(installerChunkFileName)
      if (!exportName) {
        continue
      }
      requireImportLiteral = requireMatch[2] ?? null
      break
    }
    const installerOptionsCode = createRequestGlobalsInstallerOptionsCode(chunkTargets, networkDefaults)
    const installerHostExpression = inlineInstallerName
      ? `${inlineInstallerName}(${installerOptionsCode}) || globalThis`
      : requireImportLiteral && exportName
        ? `${REQUEST_GLOBAL_CHUNK_MODULE_REF}[${JSON.stringify(exportName)}](${installerOptionsCode}) || globalThis`
        : null
    if (!installerHostExpression) {
      const passiveBindingsCode = createRequestGlobalsPassiveBindingsCode(chunkTargets, localBindingTargets)
      if (!passiveBindingsCode) {
        continue
      }
      prependOutputChunkCode(chunk, `/* ${REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER} */ ${passiveBindingsCode}\n`)
      continue
    }
    const injectionCode = [
      ...(!inlineInstallerName && requireImportLiteral
        ? [`const ${REQUEST_GLOBAL_CHUNK_MODULE_REF} = require(${requireImportLiteral})`]
        : []),
      `const ${REQUEST_GLOBAL_CHUNK_HOST_REF} = ${installerHostExpression}`,
      ...(!declaredBindings.has(REQUEST_GLOBAL_ACTUALS_KEY)
        ? [`const ${REQUEST_GLOBAL_ACTUALS_KEY} = globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] || (globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] = Object.create(null))`]
        : []),
      ...bindingTargets.map(target => `${REQUEST_GLOBAL_ACTUALS_KEY}[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.${target}`),
      ...bindingTargets.map(target => `try{globalThis[${JSON.stringify(target)}]=${REQUEST_GLOBAL_CHUNK_HOST_REF}.${target}}catch{}`),
      ...localBindingTargets.map(target => `var ${target} = ${REQUEST_GLOBAL_CHUNK_HOST_REF}.${target}`),
    ].join(';')
    if (inlineInstallerName && firstRequireMatch?.[0] && typeof firstRequireMatch.index === 'number') {
      const firstRequireIndex = firstRequireMatch.index
      editOutputChunkCode(chunk, (magicString) => {
        magicString.prepend(`/* ${REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER} */ `)
        magicString.overwrite(
          firstRequireIndex,
          firstRequireIndex + firstRequireMatch[0].length,
          `${firstRequireMatch[0]};${injectionCode}`,
        )
        magicString.append('\n')
      })
      continue
    }
    prependOutputChunkCode(chunk, `/* ${REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER} */ ${injectionCode};\n`)
  }
}

export function resolveRequestGlobalsInstallerImport(chunk: OutputChunk, installerChunks: Map<string, string>, analysis?: RequestGlobalsAnalysisOptions) {
  for (const requireMatch of chunk.code.matchAll(REQUEST_GLOBAL_REQUIRE_DECLARATOR_RE)) {
    const importee = requireMatch[3] ?? requireMatch[4] ?? requireMatch[5]
    if (!importee) {
      continue
    }
    const installerChunkFileName = normalizeRelativeChunkImport(chunk.fileName, importee)
    const exportName = installerChunks.get(installerChunkFileName)
    if (!exportName) {
      continue
    }

    return {
      exportName,
      installerChunkFileName,
    }
  }

  const facts = getRequestGlobalsContentFacts(chunk.code, chunk.fileName, analysis)
  if (facts) {
    for (const item of facts.staticImports) {
      const installerChunkFileName = normalizeRelativeChunkImport(chunk.fileName, item.source)
      const exportName = installerChunks.get(installerChunkFileName)
      if (exportName) {
        return { exportName, installerChunkFileName }
      }
    }
    return null
  }

  try {
    const ast = parseJsLike(chunk.code)
    let resolvedImport: {
      exportName: string
      installerChunkFileName: string
    } | null = null

    traverse(ast as any, {
      ImportDeclaration(path: any) {
        if (resolvedImport) {
          return
        }

        const importee = getStaticStringLiteral(path.node?.source)
        if (!importee) {
          return
        }

        const installerChunkFileName = normalizeRelativeChunkImport(chunk.fileName, importee)
        const exportName = installerChunks.get(installerChunkFileName)
        if (!exportName) {
          return
        }

        resolvedImport = {
          exportName,
          installerChunkFileName,
        }
      },
    })

    if (resolvedImport) {
      return resolvedImport
    }
  }
  catch {
    // 忽略解析失败，回退为未匹配。
  }

  return null
}

function toRequireRequestPath(fromFileName: string, toFileName: string) {
  const relativePath = toPosixPath(path.relative(path.dirname(fromFileName), toFileName))
  return relativePath.startsWith('.') ? relativePath : `./${relativePath}`
}

function hasBareRequireRegistration(code: string, requirePath: string) {
  const escapedRequireLiteral = JSON.stringify(requirePath).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[;\\n])\\s*require\\(${escapedRequireLiteral}\\);`).test(code)
}

function getRequireCallImportee(args: unknown[]) {
  return args[2] ?? args[3] ?? args[4]
}

function rewriteRequireCallLiterals(
  code: string,
  rewrite: (requireLiteral: string, importee: string) => string | undefined,
) {
  return code.replaceAll(REQUEST_GLOBAL_REQUIRE_CALL_RE, (...args) => {
    const match = args[0] as string
    const requireLiteral = args[1] as string
    const importee = getRequireCallImportee(args)
    if (typeof importee !== 'string') {
      return match
    }
    const replacement = rewrite(requireLiteral, importee)
    return replacement ?? match
  })
}

function rewriteEmbeddedRequirePaths(code: string, fromFileName: string, toFileName: string) {
  return rewriteRequireCallLiterals(code, (_requireLiteral, importee) => {
    const resolvedImport = normalizeRelativeChunkImport(fromFileName, importee)
    return `require(${JSON.stringify(toRequireRequestPath(toFileName, resolvedImport))})`
  })
}

function rewriteChunkRequireCallsToExpression(
  chunk: OutputChunk,
  targetFileName: string,
  expression: string,
) {
  return replaceOutputChunkCode(chunk, REQUEST_GLOBAL_REQUIRE_CALL_RE, (match) => {
    const importee = match[2] ?? match[3] ?? match[4]
    if (!importee) {
      return undefined
    }
    const resolvedImport = normalizeRelativeChunkImport(chunk.fileName, importee)
    if (resolvedImport !== targetFileName) {
      return undefined
    }
    return expression
  })
}

function createRequestGlobalsStaticImportReplacement(node: any, expression: string) {
  const declarations: string[] = []
  const namedSpecifiers: string[] = []

  for (const specifier of node.specifiers ?? []) {
    if (specifier?.type === 'ImportNamespaceSpecifier' && specifier.local?.type === 'Identifier') {
      declarations.push(`const ${specifier.local.name} = ${expression};`)
      continue
    }

    if (specifier?.type === 'ImportDefaultSpecifier' && specifier.local?.type === 'Identifier') {
      declarations.push(`const ${specifier.local.name} = ${expression}.default;`)
      continue
    }

    if (specifier?.type !== 'ImportSpecifier' || specifier.local?.type !== 'Identifier') {
      continue
    }

    const importedName = specifier.imported?.type === 'Identifier'
      ? specifier.imported.name
      : getStaticStringLiteral(specifier.imported)
    if (!importedName) {
      continue
    }

    const propertyName = /^[_a-z]\w*$/i.test(importedName)
      ? importedName
      : JSON.stringify(importedName)
    namedSpecifiers.push(
      specifier.local.name === importedName && propertyName === importedName
        ? importedName
        : `${propertyName}: ${specifier.local.name}`,
    )
  }

  if (namedSpecifiers.length > 0) {
    declarations.unshift(`const { ${namedSpecifiers.join(', ')} } = ${expression};`)
  }

  return declarations.length > 0
    ? declarations.join('\n')
    : `${expression};`
}

function rewriteChunkStaticImportsToExpression(
  chunk: OutputChunk,
  targetFileName: string,
  expression: string,
) {
  try {
    const ast = parseJsLike(chunk.code)
    const replacements: { end: number, start: number, value: string }[] = []

    traverse(ast as any, {
      ImportDeclaration(path: any) {
        const importee = getStaticStringLiteral(path.node?.source)
        if (!importee) {
          return
        }

        const resolvedImport = normalizeRelativeChunkImport(chunk.fileName, importee)
        if (resolvedImport !== targetFileName) {
          return
        }

        if (typeof path.node.start !== 'number' || typeof path.node.end !== 'number') {
          return
        }

        replacements.push({
          end: path.node.end,
          start: path.node.start,
          value: createRequestGlobalsStaticImportReplacement(path.node, expression),
        })
      },
    })

    if (replacements.length === 0) {
      return false
    }

    return replaceOutputChunkCodeRanges(
      chunk,
      replacements.map(replacement => ({
        content: replacement.value,
        end: replacement.end,
        start: replacement.start,
      })),
    )
  }
  catch {
    return false
  }
}

function hasAssetRequireCallToFile(
  source: string,
  fileName: string,
  targetFileName: string,
) {
  let hasRequireCall = false
  rewriteRequireCallLiterals(source, (_requireLiteral, importee) => {
    const resolvedImport = normalizeRelativeChunkImport(fileName, importee)
    if (resolvedImport === targetFileName) {
      hasRequireCall = true
    }
    return undefined
  })
  return hasRequireCall
}

function shouldInlineRequestGlobalsAppRegisteredInstallerChunk(fileName: string) {
  return fileName !== REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME
    && fileName.startsWith('weapp-vendors/request-globals-')
}

function toRequestGlobalsAppRegisteredModuleExpression(fileName: string) {
  return `globalThis[${JSON.stringify(`${REQUEST_GLOBAL_APP_MODULE_KEY_PREFIX}${fileName}`)}]`
}

function toRequestGlobalsRequireModuleExpression(fromFileName: string, installerChunkFileName: string) {
  return `require(${JSON.stringify(toRequireRequestPath(fromFileName, installerChunkFileName))})`
}

function toRequestGlobalsInstallerModuleExpression(
  fromFileName: string,
  installerChunkFileName: string,
  options: { appRegisteredModule?: boolean } = {},
) {
  return options.appRegisteredModule !== false && shouldInlineRequestGlobalsAppRegisteredInstallerChunk(installerChunkFileName)
    ? toRequestGlobalsAppRegisteredModuleExpression(installerChunkFileName)
    : toRequestGlobalsRequireModuleExpression(fromFileName, installerChunkFileName)
}

export function injectRequestGlobalsAppRegistration(
  bundle: OutputBundle,
  installerChunks: Map<string, string>,
) {
  if (installerChunks.size === 0) {
    return
  }
  const appOutput = bundle['app.js']
  if (!appOutput || appOutput.type !== 'chunk') {
    return
  }

  const appChunk = appOutput as OutputChunk
  const requireStatements: string[] = []
  for (const installerChunkFileName of installerChunks.keys()) {
    const installerOutput = bundle[installerChunkFileName]
    if (!installerOutput || installerOutput.type !== 'chunk') {
      continue
    }
    const requirePath = toRequireRequestPath(appChunk.fileName, installerChunkFileName)
    if (hasBareRequireRegistration(appChunk.code, requirePath)) {
      continue
    }
    requireStatements.push(`require(${JSON.stringify(requirePath)});`)
  }

  if (requireStatements.length === 0) {
    return
  }
  prependOutputChunkCode(appChunk, `${requireStatements.join('\n')}\n`)
}

export function inlineRequestGlobalsAppRegisteredInstallerChunks(
  bundle: OutputBundle,
  installerChunks: Map<string, string>,
  preservedInstallerChunks = new Set<string>(),
) {
  if (installerChunks.size === 0) {
    return
  }
  const appOutput = bundle['app.js']
  if (!appOutput || appOutput.type !== 'chunk') {
    return
  }
  const appChunk = appOutput as OutputChunk
  const inlinedModules: string[] = []
  let inlinedIndex = 0

  for (const installerChunkFileName of installerChunks.keys()) {
    if (!shouldInlineRequestGlobalsAppRegisteredInstallerChunk(installerChunkFileName)) {
      continue
    }

    const installerOutput = bundle[installerChunkFileName]
    if (!installerOutput || installerOutput.type !== 'chunk') {
      continue
    }

    const hasPreservedAssetRequire = preservedInstallerChunks.has(installerChunkFileName)
      || Object.values(bundle).some((output) => {
        if (!output || output.type !== 'asset' || typeof output.fileName !== 'string') {
          return false
        }
        const source = typeof output.source === 'string' ? output.source : output.source?.toString()
        return Boolean(source && hasAssetRequireCallToFile(source, output.fileName, installerChunkFileName))
      })
    // prelude 仍需读取此模块时，保留同一份 CommonJS 实例，避免在 app 中重复执行初始化器。
    if (hasPreservedAssetRequire) {
      continue
    }

    const moduleRef = `__wvRGA${inlinedIndex++}__`
    const globalModuleExpression = toRequestGlobalsAppRegisteredModuleExpression(installerChunkFileName)
    const installerChunk = installerOutput as OutputChunk
    const embeddedCode = rewriteEmbeddedRequirePaths(installerChunk.code, installerChunk.fileName, appChunk.fileName)
    inlinedModules.push([
      `const ${moduleRef} = (() => {`,
      '  const module = { exports: {} }',
      '  const exports = module.exports',
      embeddedCode,
      '  return module.exports',
      '})();',
      `try{${globalModuleExpression}=${moduleRef}}catch{}`,
    ].join('\n'))

    for (const output of Object.values(bundle)) {
      if (!output || output.type !== 'chunk') {
        continue
      }
      const chunk = output as OutputChunk
      const didRewriteRequire = rewriteChunkRequireCallsToExpression(chunk, installerChunkFileName, globalModuleExpression)
      const didRewriteImport = rewriteChunkStaticImportsToExpression(chunk, installerChunkFileName, globalModuleExpression)
      if ((didRewriteRequire || didRewriteImport) && Array.isArray(chunk.imports)) {
        chunk.imports = chunk.imports.filter(importee => importee !== installerChunkFileName)
      }
    }

    delete bundle[installerChunkFileName]
  }

  if (inlinedModules.length === 0) {
    return
  }
  prependOutputChunkCode(appChunk, `${inlinedModules.join('\n')}\n`)
}

export function createRequestGlobalsPreludeCode(
  chunk: OutputChunk,
  installerChunks: Map<string, string>,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  networkDefaults?: MiniProgramNetworkDefaults,
  analysis?: RequestGlobalsAnalysisOptions,
  root = '',
) {
  const chunkTargets = resolvePreludeRequestGlobalsTargets(chunk.code, targets, mode)
  if (chunkTargets.length === 0 || chunk.code.includes(REQUEST_GLOBAL_PRELUDE_MARKER)) {
    return undefined
  }
  const bindingTargets = resolveRequestGlobalsBindingTargets(chunkTargets)
  if (bindingTargets.length === 0) {
    return undefined
  }

  const installerName = resolveRequestGlobalsInstallerName(chunk.code, analysis, chunk.fileName)
  const exportName = resolveRequestGlobalsExportName(chunk.code, installerName, analysis, chunk.fileName)
  let installerHostCode: string | undefined

  if (installerName && exportName) {
    installerHostCode = `${installerName}(${createRequestGlobalsInstallerOptionsCode(chunkTargets, networkDefaults)}) || globalThis`
  }
  else {
    const installerImport = resolveRequestGlobalsInstallerImport(chunk, installerChunks, analysis)
    if (!installerImport?.exportName || !installerImport.installerChunkFileName) {
      return undefined
    }
    installerHostCode = `${toRequestGlobalsInstallerModuleExpression(chunk.fileName, installerImport.installerChunkFileName)}[${JSON.stringify(installerImport.exportName)}](${createRequestGlobalsInstallerOptionsCode(chunkTargets, networkDefaults)}) || globalThis`
  }

  const guard = JSON.stringify(root ? `${REQUEST_GLOBAL_PRELUDE_GUARD_KEY}:${root}` : REQUEST_GLOBAL_PRELUDE_GUARD_KEY)
  return [
    `/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`,
    `(() => {`,
    `  if (globalThis[${guard}]) {`,
    `    return`,
    `  }`,
    `  globalThis[${guard}] = true`,
    `  const ${REQUEST_GLOBAL_INSTALLER_HOST_REF} = ${installerHostCode}`,
    `  const ${REQUEST_GLOBAL_ACTUALS_KEY} = globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] || (globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] = Object.create(null))`,
    ...bindingTargets.map(target => `  ${REQUEST_GLOBAL_ACTUALS_KEY}[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.${target}`),
    ...bindingTargets.map(target => `  try { globalThis[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.${target} } catch {}`),
    `})();`,
  ].join('\n')
}

export function createRequestGlobalsPreludeAssetCode(
  preludeFileName: string,
  chunk: OutputChunk,
  installerChunks: Map<string, string>,
  targets: WeappInjectRequestGlobalsTarget[],
  mode: 'auto' | 'explicit',
  networkDefaults?: MiniProgramNetworkDefaults,
  analysis?: RequestGlobalsAnalysisOptions,
  root = '',
) {
  const chunkTargets = resolvePreludeRequestGlobalsTargets(chunk.code, targets, mode)
  if (chunkTargets.length === 0) {
    return undefined
  }
  const bindingTargets = resolveRequestGlobalsBindingTargets(chunkTargets)
  if (bindingTargets.length === 0) {
    return undefined
  }

  const installerImport = resolveRequestGlobalsInstallerImport(chunk, installerChunks, analysis)
  let installerChunkFileName = installerImport?.installerChunkFileName
  let exportName = installerImport?.exportName
  if (!installerChunkFileName || !exportName) {
    const ownExportName = installerChunks.get(toPosixPath(chunk.fileName))
    if (ownExportName) {
      installerChunkFileName = chunk.fileName
      exportName = ownExportName
    }
  }
  if (!installerChunkFileName || !exportName) {
    return undefined
  }

  const installerHostCode = `${toRequestGlobalsInstallerModuleExpression(preludeFileName, installerChunkFileName, { appRegisteredModule: false })}[${JSON.stringify(exportName)}](${createRequestGlobalsInstallerOptionsCode(chunkTargets, networkDefaults)}) || globalThis`

  const guard = JSON.stringify(root ? `${REQUEST_GLOBAL_PRELUDE_GUARD_KEY}:${root}` : REQUEST_GLOBAL_PRELUDE_GUARD_KEY)
  return [
    `/* ${REQUEST_GLOBAL_PRELUDE_MARKER} */`,
    `(() => {`,
    `  if (globalThis[${guard}]) {`,
    `    return`,
    `  }`,
    `  globalThis[${guard}] = true`,
    `  const ${REQUEST_GLOBAL_INSTALLER_HOST_REF} = ${installerHostCode}`,
    `  const ${REQUEST_GLOBAL_ACTUALS_KEY} = globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] || (globalThis[${JSON.stringify(REQUEST_GLOBAL_ACTUALS_KEY)}] = Object.create(null))`,
    ...bindingTargets.map(target => `  ${REQUEST_GLOBAL_ACTUALS_KEY}[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.${target}`),
    ...bindingTargets.map(target => `  try { globalThis[${JSON.stringify(target)}] = ${REQUEST_GLOBAL_INSTALLER_HOST_REF}.${target} } catch {}`),
    `})();`,
  ].join('\n')
}

export function injectAxiosFetchAdapterEnv(bundle: OutputBundle) {
  const createAxiosEnvPatchCode = (axiosIdentifier?: string) => {
    const resolveAxiosCode = axiosIdentifier
      ? [`const __wvAX__ = ${axiosIdentifier}`]
      : [
          'let __wvAX__ = null',
          'for (const __wvAXK__ in exports) {',
          '  const __wvAXC__ = exports[__wvAXK__]',
          '  if (__wvAXC__ && typeof __wvAXC__ === "function" && __wvAXC__.Axios && __wvAXC__.defaults) {',
          '    __wvAX__ = __wvAXC__',
          '    break',
          '  }',
          '}',
        ]
    return [
      '/* __wvAXFE__ */',
      ...resolveAxiosCode,
      'if (__wvAX__ && __wvAX__.Axios && __wvAX__.defaults) {',
      '  __wvAX__.defaults.env = {',
      '    ...(__wvAX__.defaults.env ?? {}),',
      '    Request,',
      '    Response,',
      '    fetch,',
      '  }',
      '}',
      '',
    ].join('\n')
  }

  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    if (chunk.code.includes('__wvAXFE__')) {
      continue
    }
    const moduleIds = Array.isArray(chunk.moduleIds) ? chunk.moduleIds : []
    const normalizedFileName = toPosixPath(chunk.fileName)
    const isAxiosChunk = moduleIds.some(id => AXIOS_MODULE_ID_RE.test(id))
      || normalizedFileName === 'axios.js'
      || normalizedFileName.endsWith('/axios.js')
    if (!isAxiosChunk) {
      continue
    }
    // axios 可能被内联进页面 chunk；同时识别打包后的局部实例，避免仅依赖模块导出。
    const defaultsIdentifier = [...chunk.code.matchAll(/([A-Za-z_$][\w$]*)\.defaults\s*=/gu)]
      .map(match => match[1])
      .find(identifier => identifier
        && identifier !== 'this'
        && new RegExp(`\\b${identifier}\\.Axios\\b`, 'u').test(chunk.code))
    const axiosConstructorMatch = chunk.code.match(/([A-Za-z_$][\w$]*)\.Axios\s*=/u)
    const axiosConstructorIdentifier = axiosConstructorMatch?.[1]
      && new RegExp(`(?:^|[;\\n])\\s*(?:(?:var|let|const)\\s+)?${axiosConstructorMatch[1]}\\s*=`, 'u').test(chunk.code)
      ? axiosConstructorMatch[1]
      : undefined
    const axiosIdentifier = defaultsIdentifier ?? axiosConstructorIdentifier
    appendOutputChunkCode(chunk, `\n${createAxiosEnvPatchCode(axiosIdentifier)}`)
  }
}
