import type { OutputAsset, OutputBundle, OutputChunk, PluginContext } from 'rolldown'
import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import { Buffer } from 'node:buffer'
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

  // sources 可能指到输出目录之外（如 node_modules）；虚拟根留出项目层，
  // 避免解析到根目录后丢失相对层级。
  const virtualRoot = '/__weapp_vite_project__/__weapp_vite_out__'
  const rebase = (value: string) => {
    if (!isRelativeSourcePath(value)) {
      return value
    }
    const absolute = path.resolve(virtualRoot, sourceDir, value)
    return path.relative(path.resolve(virtualRoot, targetDir), absolute)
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
  if (!isSourceLike(assetSource)) {
    return null
  }

  try {
    const source = typeof assetSource === 'string'
      ? assetSource
      : Buffer.from(assetSource).toString('utf8')
    return normalizeEncodedSourceMapLike(JSON.parse(source))
  }
  catch {
    return null
  }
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
