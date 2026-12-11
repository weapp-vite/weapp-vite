/* eslint-disable ts/no-use-before-define */
import type { OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { SourceLike } from '../sourcemap'
import { Buffer } from 'node:buffer'
import { posix as path } from 'pathe'
import {
  applyMagicStringChunkRewrite,
  hasOutputChunkInlineSourceMap,
  replaceOutputChunkCode,
  resolveOutputChunkInlineSourceMapAny,
  syncOutputChunkInlineSourceMapAny,
} from '../../../utils/outputChunk'
import { normalizeEncodedSourceMapLike } from '../../../utils/sourcemap'
import { WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME } from '../../config/internal/injectRequestGlobals/nativeInject'
import { createChunkImporterIndex, findChunkImporters, updateImporters } from '../bundle'
import { resolveSubPackagePrefix } from '../collector'
import { collectChunkImportSpecifiers, resolveRelativeChunkSpecifier } from '../importSpecifiers'
import {
  cloneSourceLike,
  collectSourceMapKeys,
  collectSourceMapSectionFiles,
  findSourceMapAsset,
  parseSourceMapAsset,
  rebaseSourceMapLocation,
  rebaseSourceMapLocationAny,
  resolveEncodedSourceMap,
  resolveSourceMapSource,
} from '../sourcemap'
import { createRelativeImport } from '../utils'
import { createChunkImportSpecifiersRewrite, createChunkSourceFileNameCandidates } from './rewrite'

// 旧模式仅识别框架生成的 vendor 产物：稳定规则拆出的 `weapp-vendors/*`，以及
// 跨包共享策略聚合出的根级 `vendors.js`。用户 `manualChunks` 等自定义名称
// 无法判定是否为纯 vendor，继续留在原位置。
const LOCALIZABLE_VENDOR_CHUNK_RE = /^(?:weapp-vendors\/[^/]+|vendors)\.js$/u
const ROOT_ONLY_VENDOR_CHUNKS = new Set([
  // App Prelude 属于启动期入口依赖，落位必须与主包入口一致。
  WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME,
  // common 是 wevu 与其他打包模块的组合分组，后置运行时查找按根级文件名索引。
  'weapp-vendors/common.js',
])
const ROOT_ONLY_VENDOR_PREFIXES = [
  // wevu 运行时块在生成后仍按 `weapp-vendors/wevu-*` 名称二次解析。
  'weapp-vendors/wevu-',
]

export interface VendorChunkLocalizationDetail {
  sourceFileName: string
  targetFileName: string
  subPackageRoot: string
  importers: string[]
}

export interface ApplyVendorChunkLocalizationOptions {
  subPackageRoots: Iterable<string>
  /** usage 模式按产物依赖图判定所有非入口依赖的归属。 */
  usage?: boolean
  /**
   * 已通过 `emitFile` 落盘、但不再出现在 bundle 里的脚本代码。
   *
   * 共享复制等策略会以 asset 形式生成脚本，它们仍可能引用候选 vendor。
   */
  emittedChunkSources?: ReadonlyMap<string, string>
  onEmitChunk?: (fileName: string, chunk: OutputChunk) => void
  onLocalize?: (detail: VendorChunkLocalizationDetail) => void
}

/**
 * 把仅被单个普通分包消费的依赖 chunk 下沉到该分包。
 *
 * 主包文件对分包可见，但主包不能引用分包文件；因此只有入口可达集合恰好落在
 * 一个分包、且所有直接引用者都位于该分包或同批下沉集合内时才移动。
 *
 * usage 模式按消费者判定所有非入口依赖。旧模式只处理框架生成的 vendor，
 * 并保留启动期和依赖根级名称解析的块。
 */
export function applyVendorChunkLocalization(
  this: PluginContext | undefined,
  bundle: OutputBundle,
  options: ApplyVendorChunkLocalizationOptions,
) {
  if (!this) {
    throw new Error('applyVendorChunkLocalization 需要 PluginContext。')
  }

  const subPackageRoots = [...new Set(options.subPackageRoots)].filter(Boolean)
  if (subPackageRoots.length === 0) {
    return
  }

  const chunks = new Map<string, OutputChunk>()
  for (const [fileName, output] of Object.entries(bundle)) {
    if (output?.type === 'chunk') {
      chunks.set(fileName, output as OutputChunk)
    }
  }
  if (chunks.size === 0) {
    return
  }

  const index = createChunkImporterIndex(bundle)
  const reachableRoots = collectEntryReachableRoots(bundle, chunks, subPackageRoots, index)
  const candidates = new Map<string, string>()
  for (const [fileName, chunk] of chunks) {
    if (chunk.isEntry) {
      continue
    }
    if (resolveSubPackagePrefix(fileName, subPackageRoots)) {
      continue
    }
    if (!options.usage && !LOCALIZABLE_VENDOR_CHUNK_RE.test(fileName)) {
      continue
    }
    if (!options.usage && (ROOT_ONLY_VENDOR_CHUNKS.has(fileName) || ROOT_ONLY_VENDOR_PREFIXES.some(prefix => fileName.startsWith(prefix)))) {
      continue
    }
    const roots = reachableRoots.get(fileName)
    if (!roots || roots.size !== 1) {
      continue
    }
    const [root] = roots
    if (root) {
      candidates.set(fileName, root)
    }
  }
  if (candidates.size === 0) {
    return
  }

  // `weapp-shared` 等策略会把脚本以 asset 形式复制到分包，它们不参与 chunk 图。
  // 这类产物里的相对引用无法随本次搬迁更新；仍引用候选 vendor 时保守保留在原位。
  const emittedAssetSources = collectEmittedJavaScriptAssetSources(bundle, options.emittedChunkSources)
  const hasOutputFile = (fileName: string) => Boolean(bundle[fileName]) || emittedAssetSources.has(fileName)
  for (const [fileName, source] of emittedAssetSources) {
    for (const { value } of collectChunkImportSpecifiers(source)) {
      const target = resolveRelativeChunkSpecifier(fileName, value, hasOutputFile)
      if (target) {
        candidates.delete(target)
      }
    }
  }
  if (candidates.size === 0) {
    return
  }

  let movable = resolveMovableCandidates(bundle, candidates, index, subPackageRoots)
  if (movable.size === 0) {
    return
  }

  const sourceMapAssets = new Map<string, ReturnType<typeof findSourceMapAsset>>()
  for (const fileName of candidates.keys()) {
    const chunk = chunks.get(fileName)!
    sourceMapAssets.set(fileName, findChunkSourceMapAsset(bundle, fileName, chunk))
  }

  // 引用方的原映射必须能与路径改写组合，避免 require 已改写而原映射仍指向旧列号。
  for (const [fileName] of candidates) {
    const importerHasUnsupportedMap = findChunkImporters(bundle, fileName, index).some((importer) => {
      const chunk = chunks.get(importer)
      if (!chunk) {
        return false
      }
      const asset = findChunkSourceMapAsset(bundle, importer, chunk)
      const source = resolveSourceMapSource(chunk.map, asset?.asset.source)
      let map: unknown = resolveOutputChunkInlineSourceMapAny(chunk)
      if (source !== undefined) {
        try {
          map = JSON.parse(typeof source === 'string' ? source : Buffer.from(source).toString('utf8'))
        }
        catch {
          // 无法读取原始映射时保留依赖，避免路径改写使旧映射失效。
          return true
        }
      }
      return hasLocalizedSourceMapInput(chunk, source) && !normalizeEncodedSourceMapLike(map)
    })
    if (importerHasUnsupportedMap) {
      candidates.delete(fileName)
    }
  }
  if (candidates.size === 0) {
    return
  }
  movable = resolveMovableCandidates(bundle, candidates, index, subPackageRoots)
  if (movable.size === 0) {
    return
  }

  const emittedFileNames = options.emittedChunkSources?.keys()
  const reservedFileNames = new Set([...Object.keys(bundle), ...(emittedFileNames ?? [])])
  let prepared = prepareLocalizedChunks(reservedFileNames, chunks, movable, sourceMapAssets)
  while (prepared.unsafe.size > 0) {
    // 改写后的代码无法与既有映射组合时保留原 chunk：连同原 `.map` 留在主包，
    // 避免搬迁后的 JS 指向已被删除或位置错误的映射。
    for (const fileName of prepared.unsafe) {
      movable.delete(fileName)
    }
    if (movable.size === 0) {
      return
    }
    movable = resolveMovableCandidates(bundle, movable, index, subPackageRoots)
    if (movable.size === 0) {
      return
    }
    prepared = prepareLocalizedChunks(reservedFileNames, chunks, movable, sourceMapAssets)
  }

  const { plans, targetFileNames } = prepared
  for (const plan of plans) {
    const { targetFileName, localizedChunk, sourceMapFileName, sourceMapOriginFileName, unchangedSourceMap } = plan
    this.emitFile({
      type: 'asset',
      fileName: targetFileName,
      source: localizedChunk.code,
    })
    options.onEmitChunk?.(targetFileName, localizedChunk)

    if (sourceMapFileName && localizedChunk.map) {
      const localizedSourceMap = normalizeEncodedSourceMapLike(localizedChunk.map)
      this.emitFile({
        type: 'asset',
        fileName: sourceMapFileName,
        source: JSON.stringify(rebaseSourceMapLocation(localizedSourceMap, sourceMapOriginFileName, sourceMapFileName) ?? localizedChunk.map),
      })
    }
    else if (sourceMapFileName && unchangedSourceMap) {
      this.emitFile({
        type: 'asset',
        fileName: sourceMapFileName,
        source: rebaseSourceMapSource(unchangedSourceMap, sourceMapOriginFileName, sourceMapFileName),
      })
    }
  }

  const localizedDetails: VendorChunkLocalizationDetail[] = []
  const movableFileNames = new Set(movable.keys())
  for (const [sourceFileName, root] of movable) {
    const targetFileName = targetFileNames.get(sourceFileName)!
    const remainingImporters = findChunkImporters(bundle, sourceFileName, index)
      .filter(importer => !movableFileNames.has(importer))
    if (remainingImporters.length > 0) {
      for (const importer of remainingImporters) {
        const chunk = chunks.get(importer)!
        const asset = findChunkSourceMapAsset(bundle, importer, chunk)
        const map = resolveEncodedSourceMap(chunk.map, asset?.asset.source)
        if (map) {
          chunk.map = map as OutputChunk['map']
        }
      }
      updateImporters(
        bundle,
        new Map(remainingImporters.map(importer => [importer, targetFileName])),
        sourceFileName,
        index,
      )
    }
    localizedDetails.push({
      sourceFileName,
      targetFileName,
      subPackageRoot: root,
      importers: remainingImporters,
    })
  }

  const retainedMapKeys = new Set<string>()
  for (const output of Object.values(bundle)) {
    if (output?.type === 'asset' && output.fileName.endsWith('.map')) {
      collectSourceMapSectionFiles(parseSourceMapAsset(output.source), output.fileName, retainedMapKeys)
    }
  }
  for (const [fileName, chunk] of chunks) {
    const mapFileName = sourceMapAssets.get(fileName)?.key ?? resolveReferencedSourceMap(fileName, chunk.code) ?? chunk.sourcemapFileName ?? fileName
    collectSourceMapSectionFiles(chunk.map, mapFileName, retainedMapKeys)
    collectSourceMapSectionFiles(resolveOutputChunkInlineSourceMapAny(chunk), fileName, retainedMapKeys)
    if (!movable.has(fileName)) {
      for (const key of collectSourceMapKeys(fileName, chunk)) {
        retainedMapKeys.add(key)
      }
      const referencedMap = resolveReferencedSourceMap(fileName, chunk.code)
      if (referencedMap) {
        retainedMapKeys.add(referencedMap)
      }
    }
  }
  for (const [fileName, source] of emittedAssetSources) {
    collectSourceMapSectionFiles(resolveOutputChunkInlineSourceMapAny({ code: source }), fileName, retainedMapKeys)
    const referencedMap = resolveReferencedSourceMap(fileName, source)
    if (referencedMap) {
      retainedMapKeys.add(referencedMap)
    }
  }
  for (const sourceFileName of movable.keys()) {
    delete bundle[sourceFileName]
    const sourceMapAsset = sourceMapAssets.get(sourceFileName)
    if (sourceMapAsset && !retainedMapKeys.has(sourceMapAsset.key) && bundle[sourceMapAsset.key] === sourceMapAsset.asset) {
      delete bundle[sourceMapAsset.key]
    }
  }

  for (const detail of localizedDetails) {
    options.onLocalize?.(detail)
  }
}

function collectEmittedJavaScriptAssetSources(
  bundle: OutputBundle,
  emittedChunkSources: ReadonlyMap<string, string> | undefined,
) {
  const sources = new Map(emittedChunkSources)
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'asset' || !/\.[cm]?js$/u.test(output.fileName)) {
      continue
    }
    const { source } = output
    if (typeof source === 'string') {
      sources.set(output.fileName, source)
    }
    else if (source instanceof Uint8Array || Buffer.isBuffer(source)) {
      sources.set(output.fileName, Buffer.from(source).toString('utf8'))
    }
  }
  return sources
}

function collectEntryReachableRoots(
  bundle: OutputBundle,
  chunks: Map<string, OutputChunk>,
  subPackageRoots: string[],
  index: ReturnType<typeof createChunkImporterIndex>,
) {
  const entriesByRoot = new Map<string, string[]>()
  for (const [fileName, chunk] of chunks) {
    if (!chunk.isEntry) {
      continue
    }
    const root = resolveSubPackagePrefix(fileName, subPackageRoots)
    const entries = entriesByRoot.get(root)
    if (entries) {
      entries.push(fileName)
    }
    else {
      entriesByRoot.set(root, [fileName])
    }
  }

  const forward = new Map<string, Set<string>>()
  for (const dependency of chunks.keys()) {
    for (const importer of findChunkImporters(bundle, dependency, index)) {
      const dependencies = forward.get(importer) ?? new Set<string>()
      dependencies.add(dependency)
      forward.set(importer, dependencies)
    }
  }

  const reachableRoots = new Map<string, Set<string>>()
  const markRoot = (fileName: string, root: string) => {
    const roots = reachableRoots.get(fileName)
    if (roots) {
      roots.add(root)
    }
    else {
      reachableRoots.set(fileName, new Set([root]))
    }
  }
  for (const [root, entries] of entriesByRoot) {
    const visited = new Set<string>()
    const pending = [...entries]
    while (pending.length > 0) {
      const fileName = pending.pop()!
      if (visited.has(fileName)) {
        continue
      }
      visited.add(fileName)
      markRoot(fileName, root)
      for (const dependency of forward.get(fileName) ?? []) {
        pending.push(dependency)
      }
    }
  }
  return reachableRoots
}

function resolveMovableCandidates(
  bundle: OutputBundle,
  candidates: Map<string, string>,
  index: ReturnType<typeof createChunkImporterIndex>,
  subPackageRoots: string[],
) {
  const movable = new Map(candidates)
  let changed = true
  while (changed) {
    changed = false
    for (const [fileName, root] of movable) {
      for (const importer of findChunkImporters(bundle, fileName, index)) {
        if (movable.get(importer) === root) {
          continue
        }
        if (resolveSubPackagePrefix(importer, subPackageRoots) !== root) {
          movable.delete(fileName)
          changed = true
          break
        }
      }
    }
  }
  return movable
}

const SOURCE_MAPPING_URL_RE = /(?:\/\/[#@][^\S\r\n]*sourceMappingURL=((?![a-z][a-z\d+.-]*:|\/)\S+)|\/\*[#@]\s*sourceMappingURL=((?![a-z][a-z\d+.-]*:|\/)[^\s*]+)\s*\*\/)\s*$/iu

function resolveReferencedSourceMap(fileName: string, code: string) {
  const match = SOURCE_MAPPING_URL_RE.exec(code)
  const url = match?.[1] ?? match?.[2]
  const pathname = url?.split(/[?#]/u, 1)[0]
  if (pathname) {
    try {
      return path.join(path.dirname(fileName), decodeURI(pathname))
    }
    catch {
      return path.join(path.dirname(fileName), pathname)
    }
  }
}

function findChunkSourceMapAsset(bundle: OutputBundle, fileName: string, chunk: OutputChunk) {
  const keys = new Set([
    resolveReferencedSourceMap(fileName, chunk.code),
    chunk.sourcemapFileName,
    ...collectSourceMapKeys(fileName, chunk),
  ].filter((key): key is string => Boolean(key)))
  return findSourceMapAsset(bundle, keys)
}

function rebaseInlineSourceMap(
  chunk: OutputChunk,
  sourceFileName: string,
  targetFileName: string,
) {
  const inlineMap = resolveOutputChunkInlineSourceMapAny(chunk)
  if (!inlineMap) {
    return false
  }
  const map = normalizeEncodedSourceMapLike(chunk.map) ?? inlineMap
  const rebased = rebaseSourceMapLocationAny(map, sourceFileName, targetFileName)
  if (!rebased) {
    return false
  }
  if (normalizeEncodedSourceMapLike(rebased)) {
    chunk.map = rebased as any
  }
  syncOutputChunkInlineSourceMapAny(chunk, rebased)
  return true
}

function rewriteLocalizedSourceMapReference(chunk: OutputChunk, sourceMapFileName: string) {
  if (!chunk.code.includes('sourceMappingURL=')) {
    return
  }
  replaceOutputChunkCode(
    chunk,
    SOURCE_MAPPING_URL_RE,
    (match) => {
      const url = match[1] ?? match[2]!
      const start = match[0].indexOf('=') + 1
      const nextUrl = createRelativeImport(chunk.fileName, sourceMapFileName).replace(/^\.\//u, '')
      return match[0].slice(0, start) + nextUrl + match[0].slice(start + url.length)
    },
  )
}

function rebaseSourceMapSource(source: SourceLike, sourceFileName: string, targetFileName: string) {
  const text = typeof source === 'string' ? source : Buffer.from(source).toString('utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  }
  catch {
    return cloneSourceLike(source)
  }
  const rebased = rebaseSourceMapLocationAny(parsed, sourceFileName, targetFileName)
  return rebased ? JSON.stringify(rebased) : cloneSourceLike(source)
}

interface LocalizedChunkPlan {
  sourceFileName: string
  targetFileName: string
  localizedChunk: OutputChunk
  sourceMapFileName?: string
  /**
   * 原映射文件的所在路径。
   *
   * 外置映射的 `sources` 相对 `.map` 自身目录，而不是相邻 JS；自定义
   * `sourcemapFileName` 时两者目录可能不同。
   */
  sourceMapOriginFileName: string
  unchangedSourceMap?: SourceLike
}

interface PreparedLocalizedChunks {
  plans: LocalizedChunkPlan[]
  targetFileNames: Map<string, string>
  unsafe: Set<string>
}

function prepareLocalizedChunks(
  occupiedFileNames: ReadonlySet<string>,
  chunks: Map<string, OutputChunk>,
  movable: Map<string, string>,
  sourceMapAssets: Map<string, ReturnType<typeof findSourceMapAsset>>,
): PreparedLocalizedChunks {
  const reservedFileNames = new Set(occupiedFileNames)
  const targetFileNames = new Map<string, string>()
  const unsafe = new Set<string>()
  for (const [fileName, root] of movable) {
    const target = path.join(root, fileName)
    if (reservedFileNames.has(target)) {
      unsafe.add(fileName)
      continue
    }
    reservedFileNames.add(target)
    targetFileNames.set(fileName, target)
  }

  const plans: LocalizedChunkPlan[] = []
  if (unsafe.size > 0) {
    return { plans, targetFileNames, unsafe }
  }
  for (const [sourceFileName] of movable) {
    const sourceChunk = chunks.get(sourceFileName)!
    const targetFileName = targetFileNames.get(sourceFileName)!
    const sourceMapAssetInfo = sourceMapAssets.get(sourceFileName)
    const sourceMapAssetSource = sourceMapAssetInfo?.asset.source
    const { localizedChunk, codeChanged } = rewriteLocalizedChunk(
      sourceFileName,
      targetFileName,
      sourceChunk,
      sourceMapAssetSource,
      targetFileNames,
      occupiedFileNames,
    )
    if (codeChanged && !localizedChunk.map && hasLocalizedSourceMapInput(sourceChunk, sourceMapAssetSource)) {
      // 改写代码后必须能把新生成位置组合回原映射；分段或无法解析的外部映射
      // 无法参与组合，此时保留原 chunk 与其 `.map`。
      unsafe.add(sourceFileName)
      continue
    }

    const inlineSourceMap = hasOutputChunkInlineSourceMap(sourceChunk.code)
    if (inlineSourceMap) {
      // 内联映射保持在 JS 内，按新目录重定基；不能额外落一份 JS 未引用的 .map。
      if (!rebaseInlineSourceMap(localizedChunk, sourceFileName, targetFileName)) {
        // 无法解析的内联映射无法随 chunk 目录变化重定基，保留原始产物。
        unsafe.add(sourceFileName)
        continue
      }
      localizedChunk.sourcemapFileName = null
    }

    const unchangedSourceMap = localizedChunk.code === sourceChunk.code
      ? resolveSourceMapSource(sourceChunk.map, sourceMapAssetSource)
      : undefined
    const sourceMapFileName = !inlineSourceMap && (localizedChunk.map || unchangedSourceMap)
      ? `${targetFileName}.map`
      : undefined
    if (sourceMapFileName) {
      if (reservedFileNames.has(sourceMapFileName)) {
        unsafe.add(sourceFileName)
        continue
      }
      reservedFileNames.add(sourceMapFileName)
      localizedChunk.sourcemapFileName = sourceMapFileName
      rewriteLocalizedSourceMapReference(localizedChunk, sourceMapFileName)
    }
    else if (!inlineSourceMap) {
      const referencedMap = resolveReferencedSourceMap(sourceFileName, sourceChunk.code)
      if (referencedMap) {
        rewriteLocalizedSourceMapReference(localizedChunk, referencedMap)
      }
    }

    plans.push({
      sourceFileName,
      targetFileName,
      localizedChunk,
      sourceMapFileName,
      // 内联映射的源码路径相对 JS 自身；外置映射则相对实际 `.map` 文件。
      sourceMapOriginFileName: inlineSourceMap
        ? sourceFileName
        : sourceMapAssetInfo?.key ?? sourceChunk.sourcemapFileName ?? sourceFileName,
      unchangedSourceMap,
    })
  }
  return { plans, targetFileNames, unsafe }
}

function hasLocalizedSourceMapInput(chunk: OutputChunk, sourceMapAssetSource: unknown) {
  return Boolean(chunk.map)
    || sourceMapAssetSource !== undefined
    || chunk.code.includes('sourceMappingURL=')
}

function rewriteLocalizedChunk(
  sourceFileName: string,
  targetFileName: string,
  sourceChunk: OutputChunk,
  sourceMapAssetSource: unknown,
  targetFileNames: Map<string, string>,
  occupiedFileNames: ReadonlySet<string>,
) {
  const localizedChunk = {
    ...sourceChunk,
    fileName: targetFileName,
    preliminaryFileName: targetFileName,
    map: resolveEncodedSourceMap(sourceChunk.map, sourceMapAssetSource),
  } as OutputChunk
  const rewrite = createChunkImportSpecifiersRewrite(localizedChunk.code, {
    sourceFileNames: createChunkSourceFileNameCandidates(sourceFileName),
    targetFileName,
    imports: sourceChunk.imports,
    dynamicImports: sourceChunk.dynamicImports,
    resolveImportTarget: specifier => targetFileNames.get(specifier) ?? specifier,
    hasOutputFile: fileName => occupiedFileNames.has(fileName),
    // npm 本地根改写等前序 hook 写入的相对引用不在 imports 元数据里，搬迁时必须一起重定基。
    rebaseRelativeSpecifiers: true,
  })
  const codeChanged = applyMagicStringChunkRewrite(localizedChunk, rewrite)
  rewriteLocalizedChunkReferences(localizedChunk, sourceChunk, targetFileNames)
  return { localizedChunk, codeChanged }
}

function rewriteLocalizedChunkReferences(
  localizedChunk: OutputChunk,
  sourceChunk: OutputChunk,
  targetFileNames: Map<string, string>,
) {
  const resolveTarget = (fileName: string) => targetFileNames.get(fileName) ?? fileName
  localizedChunk.imports = sourceChunk.imports.map(resolveTarget)
  localizedChunk.dynamicImports = sourceChunk.dynamicImports.map(resolveTarget)

  const localizedReferences = localizedChunk as OutputChunk & {
    implicitlyLoadedBefore?: string[]
    referencedFiles?: string[]
  }
  const sourceReferences = sourceChunk as OutputChunk & {
    implicitlyLoadedBefore?: string[]
    referencedFiles?: string[]
  }
  if (Array.isArray(sourceReferences.implicitlyLoadedBefore)) {
    localizedReferences.implicitlyLoadedBefore = sourceReferences.implicitlyLoadedBefore.map(resolveTarget)
  }
  if (Array.isArray(sourceReferences.referencedFiles)) {
    localizedReferences.referencedFiles = sourceReferences.referencedFiles.map(resolveTarget)
  }

  const sourceMetadata = (sourceChunk as any).viteMetadata
  if (!sourceMetadata || typeof sourceMetadata !== 'object') {
    return
  }
  const localizedMetadata: Record<string, unknown> = {}
  for (const [key, collection] of Object.entries(sourceMetadata as Record<string, unknown>)) {
    localizedMetadata[key] = rewriteReferenceCollection(collection, resolveTarget)
  }
  ;(localizedChunk as any).viteMetadata = localizedMetadata
}

function rewriteReferenceCollection(
  collection: unknown,
  resolveTarget: (fileName: string) => string,
) {
  const rewriteItem = (item: unknown) => typeof item === 'string' ? resolveTarget(item) : item
  if (collection instanceof Set) {
    return new Set([...collection].map(rewriteItem))
  }
  if (Array.isArray(collection)) {
    return collection.map(rewriteItem)
  }
  if (collection instanceof Map) {
    return new Map([...collection].map(([key, value]) => [rewriteItem(key), value]))
  }
  return collection
}
