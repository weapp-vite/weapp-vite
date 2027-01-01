import type { OutputBundle, OutputChunk } from 'rolldown'
import type { ChunkScriptAnalysisCache } from './platform'
import MagicString from 'magic-string'
import path from 'pathe'
import { toPosixPath } from '../../../../../utils'
import { parseJsLike, traverse } from '../../../../../utils/babel'
import { applyMagicStringChunkRewrite } from '../../../../../utils/outputChunk'
import { createPlatformApiAccessCollector } from '../../platformApiRewrite'
import {
  getRequireImportLiteral,
  normalizeWeappLocalNpmImport,
} from './literals'
import { createLocalRootNpmCandidateCheck } from './localRoot/candidates'
import { mayNeedScopedLocalRootRewrite } from './localRoot/scopedTraversal'
import { applyNativeChunkRewrite, createNativeChunkMagicString, createNativeLocalRootNpmEdits } from './nativeNpmChunks'
import { discardChunkNpmAnalysis, getChunkNpmChunkAnalysis, rememberProjectedNpmChunkAnalysis } from './npmChunkCache'
import { getChunkScriptAnalysis, matchesSubPackageDependency, rememberChunkScriptAnalysis } from './platform'

export interface LocalRootNpmRewriteSubPackageMeta {
  root: string
  dependencies: (string | RegExp)[] | undefined
}

export interface LocalRootNpmRewriteOptions {
  collectPlatformApiAccess?: boolean
  analysisCache?: ChunkScriptAnalysisCache
  astEngine?: 'babel' | 'oxc'
  basedir?: string
}

function isRelativeMiniprogramNpmImport(importee: string) {
  return importee === 'miniprogram_npm'
    || importee.startsWith('./miniprogram_npm/')
    || importee.startsWith('../miniprogram_npm/')
    || importee.includes('/miniprogram_npm/')
}

function isToEsmCall(node: any) {
  const callee = node?.callee
  if (!callee) {
    return false
  }

  if (callee.type === 'Identifier') {
    return callee.name === '__toESM'
  }

  return callee.type === 'MemberExpression'
    && !callee.computed
    && callee.property?.type === 'Identifier'
    && callee.property.name === '__toESM'
}

function isNumericOneLiteral(node: any) {
  return (node?.type === 'NumericLiteral' || node?.type === 'Literal') && node.value === 1
}

function hasNodeRange(node: any): node is { start: number, end: number } {
  return Number.isInteger(node?.start) && Number.isInteger(node?.end) && node.start >= 0 && node.end >= node.start
}

function findPreviousCommaIndex(code: string, start: number) {
  for (let index = start - 1; index >= 0; index--) {
    const char = code[index]
    if (char === ',') {
      return index
    }
    if (!/\s/.test(char)) {
      return start
    }
  }
  return start
}

function getLocalizedBindingNameFromExpression(node: any, localizedRequireBindings: Set<string>) {
  if (!node) {
    return
  }

  if (node.type === 'Identifier' && localizedRequireBindings.has(node.name)) {
    return node.name
  }

  if (
    node.type === 'CallExpression'
    && node.callee?.type === 'Identifier'
    && node.callee.name === 'require'
  ) {
    const importee = getRequireImportLiteral(node.arguments?.[0])
    if (typeof importee === 'string' && isRelativeMiniprogramNpmImport(importee)) {
      return importee
    }
  }
}

export function toRelativeRuntimeNpmImport(fileName: string, root: string, importee: string, basedir?: string) {
  const normalized = normalizeWeappLocalNpmImport(importee, basedir)
  const target = root
    ? `${root}/miniprogram_npm/${normalized}`
    : `miniprogram_npm/${normalized}`
  const relative = toPosixPath(path.relative(path.dirname(fileName), target))
  return relative.startsWith('.') ? relative : `./${relative}`
}

function rewriteChunkNpmImportsToLocalRootWithCandidates(
  chunk: OutputChunk,
  root: string,
  dependencyPatterns: (string | RegExp)[] | undefined,
  dependencies: Record<string, string> | undefined,
  options?: LocalRootNpmRewriteOptions,
  candidateCheck?: ReturnType<typeof createLocalRootNpmCandidateCheck>,
) {
  const analysis = getChunkScriptAnalysis(chunk, {
    astEngine: options?.astEngine,
    cache: options?.analysisCache,
  })
  if (!analysis.hasStaticRequireLiteral) {
    return
  }
  if (candidateCheck && !candidateCheck.mayNeedRewrite(chunk.code)) {
    return
  }

  const nativeAnalysis = getChunkNpmChunkAnalysis(chunk, options?.analysisCache)
  if (nativeAnalysis) {
    let nativeEdits: ReturnType<typeof createNativeLocalRootNpmEdits>
    try {
      nativeEdits = createNativeLocalRootNpmEdits(chunk.code, nativeAnalysis, (importee) => {
        return matchesSubPackageDependency(dependencyPatterns, importee, dependencies)
          ? toRelativeRuntimeNpmImport(chunk.fileName, root, importee, options?.basedir)
          : importee
      })
      if (nativeEdits) {
        if (nativeEdits.length > 0) {
          applyNativeChunkRewrite(chunk, createNativeChunkMagicString(chunk.code, nativeEdits))
        }
      }
    }
    catch {
      nativeEdits = undefined
    }
    if (nativeEdits) {
      rememberProjectedNpmChunkAnalysis(chunk, nativeAnalysis, nativeEdits, options?.analysisCache)
      rememberChunkScriptAnalysis(chunk, {
        ...analysis,
        hasPlatformApiAccess: nativeAnalysis.platformApiRanges.length > 0,
      }, { cache: options?.analysisCache })
      return
    }
    discardChunkNpmAnalysis(chunk, options?.analysisCache)
  }

  try {
    const collectPlatformApiAccess = options?.collectPlatformApiAccess !== false
    const entry = options?.analysisCache?.contentCache?.localRootEntry(chunk.code, options.astEngine, chunk.fileName)
    const facts = entry?.localRoot
    // 仅负判定可以复用。依赖规则与分包可能变化，逐个重新核验已解码的静态请求。
    const reusable = facts && candidateCheck && (!collectPlatformApiAccess || facts.platformChecked)
      && !facts.importees.some(candidateCheck.mayNeedLiteralRewrite)
    const ast = reusable ? undefined : parseJsLike(chunk.code)
    const importees = entry && !reusable ? new Set<string>() : undefined
    if (reusable || (candidateCheck
      && !mayNeedScopedLocalRootRewrite(ast, candidateCheck.mayNeedLiteralRewrite, collectPlatformApiAccess, importees))) {
      if (entry && importees && importees.size <= 64) {
        entry.localRoot = { importees: [...importees], platformChecked: collectPlatformApiAccess }
      }
      if (collectPlatformApiAccess) {
        rememberChunkScriptAnalysis(chunk, {
          ...analysis,
          hasPlatformApiAccess: false,
        }, { cache: options?.analysisCache })
      }
      return
    }
    const platformApiAccess = collectPlatformApiAccess ? createPlatformApiAccessCollector() : undefined
    const magicString = new MagicString(chunk.code)
    let mutated = false
    const localizedRequireBindings = new Set<string>()

    traverse(ast as any, {
      ...platformApiAccess?.visitor,
      VariableDeclarator(path: any) {
        const id = path.node?.id
        const init = path.node?.init
        if (!id || id.type !== 'Identifier') {
          return
        }
        if (!init || (init.type !== 'CallExpression' && init.type !== 'Identifier')) {
          return
        }

        if (path.scope?.hasBinding?.('require')) {
          return
        }

        if (getLocalizedBindingNameFromExpression(init, localizedRequireBindings)) {
          localizedRequireBindings.add(id.name)
        }
      },

      AssignmentExpression(path: any) {
        const left = path.node?.left
        const right = path.node?.right
        if (!left || left.type !== 'Identifier') {
          return
        }
        if (!right || (right.type !== 'CallExpression' && right.type !== 'Identifier')) {
          return
        }
        if (path.scope?.hasBinding?.('require')) {
          return
        }

        if (getLocalizedBindingNameFromExpression(right, localizedRequireBindings)) {
          localizedRequireBindings.add(left.name)
        }
      },

      CallExpression(path: any) {
        const callee = path.node?.callee
        if (callee?.type === 'Identifier' && callee.name === 'require') {
          if (path.scope?.hasBinding?.('require')) {
            return
          }

          const args = path.node.arguments
          if (!Array.isArray(args) || args.length === 0) {
            return
          }

          const firstArg = args[0]
          const currentValue = getRequireImportLiteral(firstArg)
          if (typeof currentValue !== 'string' || !matchesSubPackageDependency(dependencyPatterns, currentValue, dependencies)) {
            return
          }

          const nextValue = toRelativeRuntimeNpmImport(chunk.fileName, root, currentValue, options?.basedir)
          if (nextValue === currentValue) {
            return
          }

          if (!hasNodeRange(firstArg)) {
            return
          }

          magicString.update(firstArg.start, firstArg.end, JSON.stringify(nextValue))
          if (isRelativeMiniprogramNpmImport(nextValue) && path.parentPath?.node?.type === 'VariableDeclarator' && path.parentPath.node.id?.type === 'Identifier') {
            localizedRequireBindings.add(path.parentPath.node.id.name)
          }
          if (isRelativeMiniprogramNpmImport(nextValue) && path.parentPath?.node?.type === 'AssignmentExpression' && path.parentPath.node.left?.type === 'Identifier') {
            localizedRequireBindings.add(path.parentPath.node.left.name)
          }
          mutated = true
          return
        }

        if (!isToEsmCall(path.node)) {
          return
        }

        const args = path.node.arguments
        if (!Array.isArray(args) || args.length < 2 || !isNumericOneLiteral(args[1])) {
          return
        }

        const firstArg = args[0]
        const shouldDropNodeInterop = Boolean(getLocalizedBindingNameFromExpression(firstArg, localizedRequireBindings))

        if (!shouldDropNodeInterop) {
          return
        }

        const secondArg = args[1]
        if (!hasNodeRange(firstArg) || !hasNodeRange(secondArg)) {
          return
        }

        magicString.remove(findPreviousCommaIndex(chunk.code, secondArg.start), secondArg.end)
        mutated = true
      },
    })

    if (mutated) {
      applyMagicStringChunkRewrite(chunk, magicString)
    }
    rememberChunkScriptAnalysis(chunk, {
      ...analysis,
      hasPlatformApiAccess: platformApiAccess?.hasPlatformApiAccess() ?? analysis.hasPlatformApiAccess,
    }, { cache: options?.analysisCache })
  }
  catch {
  }
}

export function rewriteChunkNpmImportsToLocalRoot(
  chunk: OutputChunk,
  root: string,
  dependencyPatterns: (string | RegExp)[] | undefined,
  dependencies: Record<string, string> | undefined,
  options?: {
    collectPlatformApiAccess?: boolean
    analysisCache?: ChunkScriptAnalysisCache
    basedir?: string
    astEngine?: 'babel' | 'oxc'
  },
) {
  // 文本负判定不消费平台 API 事实；AST 双重负判定才记录无需 API 改写。
  const candidateCheck = createLocalRootNpmCandidateCheck(dependencyPatterns, dependencies)
  rewriteChunkNpmImportsToLocalRootWithCandidates(chunk, root, dependencyPatterns, dependencies, options, candidateCheck)
}

export function rewriteJsonNpmImportsToLocalRoot(
  bundle: OutputBundle,
  root: string,
  dependencyPatterns: (string | RegExp)[] | undefined,
  dependencies: Record<string, string> | undefined,
  basedir?: string,
  options?: {
    excludeRoots?: string[]
  },
) {
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'asset' || typeof output.fileName !== 'string' || !output.fileName.endsWith('.json')) {
      continue
    }
    if (options?.excludeRoots?.some(excludeRoot => output.fileName === excludeRoot || output.fileName.startsWith(`${excludeRoot}/`))) {
      continue
    }
    if (root && (output.fileName === `${root}.json` || !output.fileName.startsWith(`${root}/`))) {
      continue
    }

    const source = typeof output.source === 'string' ? output.source : output.source?.toString()
    if (!source) {
      continue
    }

    try {
      const parsed = JSON.parse(source)
      if (!parsed || typeof parsed !== 'object' || !parsed.usingComponents || typeof parsed.usingComponents !== 'object' || Array.isArray(parsed.usingComponents)) {
        continue
      }

      let mutated = false
      for (const [componentName, importee] of Object.entries(parsed.usingComponents as Record<string, string>)) {
        if (typeof importee !== 'string' || !matchesSubPackageDependency(dependencyPatterns, importee, dependencies)) {
          continue
        }
        parsed.usingComponents[componentName] = toRelativeRuntimeNpmImport(output.fileName, root, importee, basedir)
        mutated = true
      }

      if (mutated) {
        output.source = `${JSON.stringify(parsed, null, 2)}\n`
      }
    }
    catch {
    }
  }
}

function rewriteJsonAssetNpmImportsToLocalRoot(
  output: OutputBundle[string],
  root: string,
  dependencyPatterns: (string | RegExp)[] | undefined,
  dependencies: Record<string, string> | undefined,
  basedir?: string,
) {
  if (output?.type !== 'asset' || typeof output.fileName !== 'string' || !output.fileName.endsWith('.json')) {
    return
  }

  const source = typeof output.source === 'string' ? output.source : output.source?.toString()
  if (!source) {
    return
  }

  try {
    const parsed = JSON.parse(source)
    if (!parsed || typeof parsed !== 'object' || !parsed.usingComponents || typeof parsed.usingComponents !== 'object' || Array.isArray(parsed.usingComponents)) {
      return
    }

    let mutated = false
    for (const [componentName, importee] of Object.entries(parsed.usingComponents as Record<string, string>)) {
      if (typeof importee !== 'string' || !matchesSubPackageDependency(dependencyPatterns, importee, dependencies)) {
        continue
      }
      parsed.usingComponents[componentName] = toRelativeRuntimeNpmImport(output.fileName, root, importee, basedir)
      mutated = true
    }

    if (mutated) {
      output.source = `${JSON.stringify(parsed, null, 2)}\n`
    }
  }
  catch {
  }
}

function matchesRootFile(fileName: string, root: string) {
  return fileName.startsWith(`${root}/`)
}

function createLocalRootRewriteTargetResolver(
  localSubPackages: LocalRootNpmRewriteSubPackageMeta[],
) {
  const orderedLocalSubPackages = localSubPackages.length > 1
    ? [...localSubPackages].sort((a, b) => b.root.length - a.root.length)
    : localSubPackages
  const cache = new Map<string, LocalRootNpmRewriteSubPackageMeta | undefined>()

  return (fileName: string) => {
    if (cache.has(fileName)) {
      return cache.get(fileName)
    }
    const matched = orderedLocalSubPackages.find(meta => meta.root && matchesRootFile(fileName, meta.root))
    cache.set(fileName, matched)
    return matched
  }
}

function rewriteJsonNpmImportsToLocalRoots(
  bundle: OutputBundle,
  dependencies: Record<string, string> | undefined,
  resolveLocalRootRewriteTarget: (fileName: string) => LocalRootNpmRewriteSubPackageMeta | undefined,
  basedir?: string,
) {
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'asset' || typeof output.fileName !== 'string' || !output.fileName.endsWith('.json')) {
      continue
    }

    const subPackageTarget = resolveLocalRootRewriteTarget(output.fileName)
    if (subPackageTarget) {
      rewriteJsonAssetNpmImportsToLocalRoot(output, subPackageTarget.root, subPackageTarget.dependencies, dependencies, basedir)
      continue
    }

    rewriteJsonAssetNpmImportsToLocalRoot(output, '', undefined, dependencies, basedir)
  }
}

export function rewriteBundleNpmImportsToLocalRoots(
  bundle: OutputBundle,
  dependencies: Record<string, string> | undefined,
  localSubPackages: LocalRootNpmRewriteSubPackageMeta[],
  options?: LocalRootNpmRewriteOptions,
) {
  const resolveLocalRootRewriteTarget = createLocalRootRewriteTargetResolver(localSubPackages)
  const candidateChecks = new Map<LocalRootNpmRewriteSubPackageMeta | undefined, ReturnType<typeof createLocalRootNpmCandidateCheck>>()
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }

    const chunk = output as OutputChunk
    const subPackageTarget = resolveLocalRootRewriteTarget(chunk.fileName)
    let candidateCheck = candidateChecks.get(subPackageTarget)
    if (!candidateCheck) {
      candidateCheck = createLocalRootNpmCandidateCheck(subPackageTarget?.dependencies, dependencies)
      candidateChecks.set(subPackageTarget, candidateCheck)
    }
    rewriteChunkNpmImportsToLocalRootWithCandidates(
      chunk,
      subPackageTarget?.root ?? '',
      subPackageTarget?.dependencies,
      dependencies,
      options,
      candidateCheck,
    )
  }

  rewriteJsonNpmImportsToLocalRoots(bundle, dependencies, resolveLocalRootRewriteTarget, options?.basedir)
}
