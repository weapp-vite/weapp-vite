import type { OutputAsset, OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import { Buffer } from 'node:buffer'
import { encodedMap, FlattenMap } from '@jridgewell/trace-mapping'
import { posix as path } from 'pathe'
import { normalizeEncodedSourceMapLike } from '../../utils/sourcemap'

export type SourceLike = string | Uint8Array | Buffer

export interface SourceMapAssetInfo {
  asset: OutputAsset
  key: string
}

function isSourceLike(source: unknown): source is SourceLike {
  return typeof source === 'string' || source instanceof Uint8Array || Buffer.isBuffer(source)
}

export function cloneSourceLike(source: SourceLike): SourceLike {
  if (typeof source === 'string') {
    return source
  }
  return Buffer.from(source)
}

export function collectSourceMapKeys(fileName: string, chunk: OutputChunk): Set<string> {
  const keys = new Set<string>()
  if (fileName) {
    keys.add(`${fileName}.map`)
  }
  if (typeof chunk.sourcemapFileName === 'string' && chunk.sourcemapFileName) {
    keys.add(chunk.sourcemapFileName)
  }
  return keys
}

export function findSourceMapAsset(bundle: OutputBundle, candidateKeys: Set<string>): SourceMapAssetInfo | undefined {
  for (const key of candidateKeys) {
    if (!key) {
      continue
    }
    const entry = bundle[key]
    if (entry?.type === 'asset') {
      return {
        asset: entry as OutputAsset,
        key,
      }
    }
  }
  return undefined
}

function isRelativeSourcePath(value: string) {
  return Boolean(
    value
    && !value.startsWith('/')
    && !value.startsWith('data:')
    && !/^[a-z][a-z\d+.-]*:/iu.test(value),
  )
}

/**
 * 把 sourcemap 中相对源码路径重定基到新的发射目录。
 *
 * chunk 搬到子包后 `.map` 的目录层级变化，未调整的 `sources` 会解析到错误位置。
 */
export function rebaseSourceMapLocation(
  map: EncodedSourceMapLike | null | undefined,
  sourceFileName: string,
  targetFileName: string,
): EncodedSourceMapLike | null | undefined {
  if (!map?.sources?.length) {
    return map
  }
  const sourceDir = path.dirname(sourceFileName)
  const targetDir = path.dirname(targetFileName)
  if (sourceDir === targetDir) {
    return map
  }

  // sources 可能指到输出目录之外（如仓库根或祖先 node_modules）；直接用两个
  // 目录的相对差值前缀拼接，保留完整的上级路径，避免固定虚拟根截断 `../`。
  const directoryDelta = path.relative(targetDir, sourceDir)
  const rebase = (value: string) => {
    if (!isRelativeSourcePath(value)) {
      return value
    }
    return path.normalize(path.join(directoryDelta, value))
  }

  if (typeof map.sourceRoot === 'string' && map.sourceRoot) {
    if (!isRelativeSourcePath(map.sourceRoot)) {
      return map
    }
    return {
      ...map,
      sourceRoot: rebase(map.sourceRoot),
    }
  }

  return {
    ...map,
    sources: map.sources.map(rebase),
  }
}

interface IndexedSourceMapSection {
  offset: { line: number, column: number }
  map?: unknown
  url?: string
}

interface IndexedSourceMapLike {
  version: number
  file?: string
  sections: IndexedSourceMapSection[]
}

function normalizeIndexedSourceMapLike(value: unknown): IndexedSourceMapLike | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const record = value as { version?: unknown, sections?: unknown }
  if (typeof record.version !== 'number' || !Array.isArray(record.sections)) {
    return null
  }
  const sections = record.sections.filter((section): section is IndexedSourceMapSection => {
    return Boolean(
      section
      && typeof section === 'object'
      && typeof (section as IndexedSourceMapSection).offset?.line === 'number'
      && typeof (section as IndexedSourceMapSection).offset?.column === 'number',
    )
  })
  return sections.length === record.sections.length ? { ...value, version: record.version, sections } : null
}

/** 记录分段映射引用的输出文件，供搬迁后的清理逻辑使用。 */
export function collectSourceMapSectionFiles(value: unknown, fileName: string, files: Set<string>) {
  for (const section of normalizeIndexedSourceMapLike(value)?.sections ?? []) {
    if (typeof section.url === 'string' && isRelativeSourcePath(section.url)) {
      const pathname = section.url.split(/[?#]/u, 1)[0]!
      try {
        files.add(path.join(path.dirname(fileName), decodeURI(pathname)))
      }
      catch {
        files.add(path.join(path.dirname(fileName), pathname))
      }
    }
    collectSourceMapSectionFiles(section.map, fileName, files)
  }
}

/** 读取文本或二进制映射资产中的 JSON。 */
export function parseSourceMapAsset(source: unknown): unknown {
  if (!isSourceLike(source)) {
    return null
  }
  try {
    return JSON.parse(typeof source === 'string' ? source : Buffer.from(source).toString('utf8'))
  }
  catch {
    return null
  }
}

/** 展平可从当前 bundle 读取的分段映射，供脚本转换组合生成位置。 */
export function resolveTransformSourceMap(bundle: OutputBundle, fileName: string, value: unknown) {
  const flat = normalizeEncodedSourceMapLike(value)
  if (flat) {
    return flat
  }
  const visited = new Set([fileName])
  const resolveSections = (map: unknown, origin: string): Parameters<typeof FlattenMap>[0] | undefined => {
    const flat = normalizeEncodedSourceMapLike(map)
    if (flat) {
      const rebased = rebaseSourceMapLocation(flat, origin, fileName)
      return rebased?.version === 3 ? { ...rebased, version: 3 } : undefined
    }
    const indexed = normalizeIndexedSourceMapLike(map)
    if (!indexed) {
      return
    }
    const sections = []
    for (const section of indexed.sections) {
      let sectionMap
      if (typeof section.url === 'string' && isRelativeSourcePath(section.url)) {
        const pathname = decodeURI(section.url.split(/[?#]/u, 1)[0]!)
        const key = path.join(path.dirname(origin), pathname)
        const asset = bundle[key]
        if (asset?.type !== 'asset' || visited.has(key)) {
          return
        }
        visited.add(key)
        sectionMap = resolveSections(parseSourceMapAsset(asset.source), key)
        visited.delete(key)
      }
      else {
        sectionMap = resolveSections(section.map, origin)
      }
      if (!sectionMap || typeof sectionMap === 'string') {
        return
      }
      sections.push({ offset: section.offset, map: sectionMap })
    }
    return { version: 3, file: indexed.file, sections }
  }
  try {
    const resolved = resolveSections(value, fileName)
    return resolved && encodedMap(FlattenMap(resolved))
  }
  catch {
    return undefined
  }
}

/**
 * 重定基任意 sourcemap 形态：平铺映射与带 `sections` 的分段映射。
 *
 * 分段映射的每个 section 都可能是独立映射，目录层级变化后需要逐段处理。
 */
export function rebaseSourceMapLocationAny(
  value: unknown,
  sourceFileName: string,
  targetFileName: string,
): unknown {
  const indexed = normalizeIndexedSourceMapLike(value)
  if (indexed) {
    const sourceDir = path.dirname(sourceFileName)
    const targetDir = path.dirname(targetFileName)
    // `url` section 引用的是相对当前 `.map` 的独立映射；chunk 搬迁后引用基准
    // 也随之改变，需要按同样的目录差值重算，直觉上的绝对地址保持不变。
    const rebaseUrl = sourceDir === targetDir
      ? undefined
      : (url: string) => isRelativeSourcePath(url)
          ? path.normalize(path.join(path.relative(targetDir, sourceDir), url))
          : url
    return {
      ...indexed,
      sections: indexed.sections.map((section) => {
        const url = rebaseUrl && section.url != null ? rebaseUrl(section.url) : section.url
        if (section.map == null) {
          return url === section.url ? section : { ...section, url }
        }
        return {
          ...section,
          ...(url !== section.url ? { url } : {}),
          map: rebaseSourceMapLocationAny(section.map, sourceFileName, targetFileName),
        }
      }),
    }
  }
  return rebaseSourceMapLocation(normalizeEncodedSourceMapLike(value), sourceFileName, targetFileName)
}

export function resolveSourceMapSource(
  originalMap: OutputChunk['map'],
  assetSource: unknown,
): SourceLike | undefined {
  if (originalMap) {
    if (typeof originalMap === 'string') {
      return originalMap
    }
    if (originalMap instanceof Uint8Array || Buffer.isBuffer(originalMap)) {
      return Buffer.from(originalMap)
    }
    return JSON.stringify(originalMap)
  }

  if (isSourceLike(assetSource)) {
    return cloneSourceLike(assetSource)
  }

  return undefined
}

export function resolveEncodedSourceMap(
  originalMap: OutputChunk['map'],
  assetSource: unknown,
) {
  const chunkMap = normalizeEncodedSourceMapLike(originalMap)
  if (chunkMap) {
    return chunkMap
  }
  return normalizeEncodedSourceMapLike(parseSourceMapAsset(assetSource))
}

export function emitSourceMapAsset(
  ctx: PluginContext,
  targetFileName: string,
  sourceMapAssetInfo: SourceMapAssetInfo | undefined,
  fallbackSource: SourceLike | undefined,
) {
  if (!targetFileName) {
    return
  }

  if (sourceMapAssetInfo?.asset && isSourceLike(sourceMapAssetInfo.asset.source)) {
    const [name] = sourceMapAssetInfo.asset.names ?? []
    ctx.emitFile({
      type: 'asset',
      fileName: targetFileName,
      source: cloneSourceLike(sourceMapAssetInfo.asset.source),
      ...(name ? { name } : {}),
    })
    return
  }

  if (fallbackSource) {
    ctx.emitFile({
      type: 'asset',
      fileName: targetFileName,
      source: cloneSourceLike(fallbackSource),
    })
  }
}
