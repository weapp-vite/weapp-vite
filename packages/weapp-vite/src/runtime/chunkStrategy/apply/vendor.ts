/* eslint-disable ts/no-use-before-define */
import type { OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { SourceLike } from '../sourcemap'
import { Buffer } from 'node:buffer'
import { posix as path } from 'pathe'
import { applyMagicStringChunkRewrite, replaceOutputChunkCode } from '../../../utils/outputChunk'
import { normalizeEncodedSourceMapLike } from '../../../utils/sourcemap'
import { WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME } from '../../config/internal/injectRequestGlobals/nativeInject'
import { createChunkImporterIndex, findChunkImporters, updateImporters } from '../bundle'
import { resolveSubPackagePrefix } from '../collector'
import {
  cloneSourceLike,
  collectSourceMapKeys,
  findSourceMapAsset,
  rebaseSourceMapLocation,
  resolveEncodedSourceMap,
  resolveSourceMapSource,
} from '../sourcemap'
import { createChunkImportSpecifiersRewrite, createChunkSourceFileNameCandidates, reserveUniqueFileName } from './rewrite'

const LOCALIZABLE_VENDOR_CHUNK_RE = /^weapp-vendors\/[^/]+\.js$/u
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
const ROLLDOWN_RUNTIME_FILE_NAME = 'rolldown-runtime.js'

export interface VendorChunkLocalizationDetail {
  sourceFileName: string
  targetFileName: string
  subPackageRoot: string
  importers: string[]
}

export interface ApplyVendorChunkLocalizationOptions {
  subPackageRoots: Iterable<string>
  onEmitChunk?: (fileName: string, chunk: OutputChunk) => void
  onLocalize?: (detail: VendorChunkLocalizationDetail) => void
}

/**
 * 把仅被单个普通分包消费的框架 vendor chunk 下沉到该分包。
 *
 * 主包文件对分包可见，但主包不能引用分包文件；因此只有入口可达集合恰好落在
 * 一个分包、且所有直接引用者都位于该分包或同批下沉集合内时才移动。启动期或
 * 需要按根级名称后置解析的 vendor 块始终保留在主包。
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

  const reachableRoots = collectEntryReachableRoots(chunks, subPackageRoots)
  const candidates = new Map<string, string>()
  for (const [fileName, chunk] of chunks) {
    if (chunk.isEntry || chunk.isDynamicEntry) {
      continue
    }
    if (resolveSubPackagePrefix(fileName, subPackageRoots)) {
      continue
    }
    if (!LOCALIZABLE_VENDOR_CHUNK_RE.test(fileName)) {
      continue
    }
    if (ROOT_ONLY_VENDOR_CHUNKS.has(fileName) || ROOT_ONLY_VENDOR_PREFIXES.some(prefix => fileName.startsWith(prefix))) {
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

  const index = createChunkImporterIndex(bundle)
  const movable = resolveMovableCandidates(bundle, candidates, index, subPackageRoots)
  if (movable.size === 0) {
    return
  }

  const reservedFileNames = new Set(Object.keys(bundle))
  const targetFileNames = new Map<string, string>()
  for (const [fileName, root] of movable) {
    targetFileNames.set(fileName, reserveUniqueFileName(reservedFileNames, path.join(root, fileName)))
  }

  const sourceMapAssets = new Map<string, ReturnType<typeof findSourceMapAsset>>()
  for (const fileName of movable.keys()) {
    const chunk = chunks.get(fileName)!
    const sourceMapKeys = collectSourceMapKeys(fileName, chunk)
    sourceMapAssets.set(fileName, findSourceMapAsset(bundle, sourceMapKeys))
  }

  for (const [sourceFileName] of movable) {
    const sourceChunk = chunks.get(sourceFileName)!
    const targetFileName = targetFileNames.get(sourceFileName)!
    const localizedChunk = rewriteLocalizedChunk(sourceFileName, targetFileName, sourceChunk, sourceMapAssets.get(sourceFileName)?.asset.source, targetFileNames)

    const unchangedSourceMap = localizedChunk.code === sourceChunk.code
      ? resolveSourceMapSource(sourceChunk.map, sourceMapAssets.get(sourceFileName)?.asset.source)
      : undefined
    const sourceMapFileName = localizedChunk.map || unchangedSourceMap
      ? reserveUniqueFileName(reservedFileNames, `${targetFileName}.map`)
      : undefined
    if (sourceMapFileName) {
      localizedChunk.sourcemapFileName = sourceMapFileName
      rewriteLocalizedSourceMapReference(localizedChunk, sourceMapFileName)
    }

    this.emitFile({
      type: 'asset',
      fileName: targetFileName,
      source: localizedChunk.code,
    })
    options.onEmitChunk?.(targetFileName, localizedChunk)

    if (localizedChunk.map) {
      const localizedSourceMap = normalizeEncodedSourceMapLike(localizedChunk.map)
      this.emitFile({
        type: 'asset',
        fileName: sourceMapFileName!,
        source: JSON.stringify(rebaseSourceMapLocation(localizedSourceMap, sourceFileName, sourceMapFileName!) ?? localizedChunk.map),
      })
    }
    else if (unchangedSourceMap) {
      this.emitFile({
        type: 'asset',
        fileName: sourceMapFileName!,
        source: rebaseSourceMapSource(unchangedSourceMap, sourceFileName, sourceMapFileName!),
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

  for (const sourceFileName of movable.keys()) {
    delete bundle[sourceFileName]
    for (const key of collectSourceMapKeys(sourceFileName, chunks.get(sourceFileName)!)) {
      if (bundle[key]?.type === 'asset') {
        delete bundle[key]
      }
    }
  }

  for (const detail of localizedDetails) {
    options.onLocalize?.(detail)
  }
}

function collectEntryReachableRoots(
  chunks: Map<string, OutputChunk>,
  subPackageRoots: string[],
) {
  const entriesByRoot = new Map<string, string[]>()
  for (const [fileName, chunk] of chunks) {
    if (!chunk.isEntry && !chunk.isDynamicEntry) {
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
  for (const [fileName, chunk] of chunks) {
    const dependencies = new Set<string>()
    for (const dependency of [...chunk.imports, ...chunk.dynamicImports]) {
      if (chunks.has(dependency)) {
        dependencies.add(dependency)
      }
    }
    const metadata = (chunk as any).viteMetadata
    const importedChunks = metadata?.importedChunks
    if (importedChunks instanceof Set || Array.isArray(importedChunks)) {
      for (const dependency of importedChunks) {
        if (chunks.has(dependency)) {
          dependencies.add(dependency)
        }
      }
    }
    forward.set(fileName, dependencies)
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
        if (movable.has(importer)) {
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

const SOURCE_MAPPING_URL_RE = /(\/\/[#@]\s*sourceMappingURL=)(?!data:)(\S+)\s*$/u

function rewriteLocalizedSourceMapReference(chunk: OutputChunk, sourceMapFileName: string) {
  if (!chunk.code.includes('sourceMappingURL=')) {
    return
  }
  replaceOutputChunkCode(
    chunk,
    SOURCE_MAPPING_URL_RE,
    match => `${match[1]}${path.basename(sourceMapFileName)}`,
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
  const map = normalizeEncodedSourceMapLike(parsed)
  const rebased = rebaseSourceMapLocation(map, sourceFileName, targetFileName)
  return rebased ? JSON.stringify(rebased) : cloneSourceLike(source)
}

function rewriteLocalizedChunk(
  sourceFileName: string,
  targetFileName: string,
  sourceChunk: OutputChunk,
  sourceMapAssetSource: unknown,
  targetFileNames: Map<string, string>,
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
    runtimeFileName: ROLLDOWN_RUNTIME_FILE_NAME,
    resolveImportTarget: specifier => targetFileNames.get(specifier) ?? specifier,
  })
  applyMagicStringChunkRewrite(localizedChunk, rewrite)
  rewriteLocalizedChunkReferences(localizedChunk, sourceChunk, targetFileNames)
  return localizedChunk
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
