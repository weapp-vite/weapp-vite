import type { SourceMapInput } from '@jridgewell/remapping'
import remapping from '@jridgewell/remapping'
import { TraceMap } from '@jridgewell/trace-mapping'
import { LRUCache } from 'lru-cache'

export interface EncodedSourceMapLike {
  version: number | string
  file?: string
  names: string[]
  sourceRoot?: string
  sources: string[]
  sourcesContent?: Array<string | null>
  mappings: string
}

export function isEncodedSourceMapLike(value: unknown): value is EncodedSourceMapLike {
  return Boolean(
    value
    && typeof value === 'object'
    && 'version' in value
    && 'mappings' in value
    && 'names' in value
    && 'sources' in value,
  )
}

type ComposedMap = EncodedSourceMapLike & { ignoreList?: number[] }

/** 只保留成功合成的编码映射。键覆盖两份输入的映射字段，文本按 UTF-16 保守计量。 */
const composedMaps = new LRUCache<string, ComposedMap>({
  max: 128,
  maxSize: 8 * 1024 * 1024,
  sizeCalculation: (map, key) => 2 * (key.length + JSON.stringify(map).length),
})

function compositionKey(transformed: EncodedSourceMapLike, original: EncodedSourceMapLike) {
  // 编译器生成的单源映射只包含 JSON 字段。多源、已解码或超大输入保留原路径。
  for (const map of [transformed, original]) {
    if (typeof map.mappings !== 'string' || map.mappings.length > 256 * 1024
      || map.sources?.length !== 1 || (map.sourcesContent?.[0]?.length ?? 0) > 256 * 1024
      || 'toJSON' in map || 'sections' in map || '_decodedMemo' in map) {
      return
    }
  }
  // TraceMap 读取的字段可能来自原型。忽略调试附加对象，同时保留旧版忽略列表。
  return JSON.stringify([transformed, original].map((map: ComposedMap & { x_google_ignoreList?: number[] }) => ({
    version: map.version,
    file: map.file,
    sourceRoot: map.sourceRoot,
    sources: map.sources,
    sourcesContent: map.sourcesContent,
    names: map.names,
    mappings: map.mappings,
    ignoreList: map.ignoreList ?? map.x_google_ignoreList,
  })))
}

/** 保留 remapping 的原型及 toString，调用方可独立修改每次返回的数组。 */
function copyComposedMap(map: ComposedMap): ComposedMap {
  const result: ComposedMap = Object.assign(Object.create(Object.getPrototypeOf(map)), map)
  result.names = [...map.names]
  result.sources = [...map.sources]
  if (map.sourcesContent) {
    result.sourcesContent = [...map.sourcesContent]
  }
  if (map.ignoreList) {
    result.ignoreList = [...map.ignoreList]
  }
  return result
}

export function composeSourceMaps(
  transformedMap: EncodedSourceMapLike | null | undefined,
  originalMap: EncodedSourceMapLike | null | undefined,
): EncodedSourceMapLike | null {
  if (isEncodedSourceMapLike(transformedMap) && isEncodedSourceMapLike(originalMap)) {
    const key = compositionKey(transformedMap, originalMap)
    const cached = key && composedMaps.get(key)
    if (cached) {
      return copyComposedMap(cached)
    }
    const result = remapping(
      [
        transformedMap as unknown as SourceMapInput,
        originalMap as unknown as SourceMapInput,
      ],
      () => null,
    ) as EncodedSourceMapLike
    if (key) {
      composedMaps.set(key, copyComposedMap(result))
    }
    return result
  }
  if (isEncodedSourceMapLike(transformedMap)) {
    return transformedMap
  }
  if (isEncodedSourceMapLike(originalMap)) {
    return originalMap
  }
  return null
}

export function composeSourceMapForSource(
  transformedMap: EncodedSourceMapLike | null | undefined,
  originalMap: EncodedSourceMapLike | null | undefined,
  sourceFile: string,
): EncodedSourceMapLike | null {
  if (!isEncodedSourceMapLike(transformedMap)) {
    return null
  }
  if (!isEncodedSourceMapLike(originalMap)) {
    return transformedMap
  }
  const transformedMapInput = transformedMap as unknown as SourceMapInput
  const sourceIndex = transformedMap.sources.indexOf(sourceFile)
  if (sourceIndex < 0) {
    return transformedMap
  }
  const resolvedSourceFile = new TraceMap(transformedMapInput).resolvedSources[sourceIndex]
  return remapping(
    transformedMapInput,
    (file, context) => {
      if (context.depth !== 1 || file !== resolvedSourceFile) {
        return null
      }
      // 原 map 的 sources 已使用入口标识，不能再相对该入口的目录解析。
      context.source = ''
      return originalMap as unknown as SourceMapInput
    },
  ) as EncodedSourceMapLike
}
