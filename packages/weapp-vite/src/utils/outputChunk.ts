import type { OutputBundle, OutputChunk } from 'rolldown'
import type { EncodedSourceMapLike } from './sourcemap'
import { Buffer } from 'node:buffer'
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { parse } from './babel'
import { composeSourceMaps, normalizeEncodedSourceMapLike } from './sourcemap'

const SOURCE_MAP_COMMENT_RE = /(?:\/\/[#@][^\S\r\n]*sourceMappingURL=(\S+)|\/\*[#@]\s*sourceMappingURL=([^\s*]+)\s*\*\/)\s*$/iu
const INLINE_MAP_URL_RE = /^data:application\/json(?=[;,]|$)/iu

/** 查找脚本末尾真实的源码映射注释。 */
export function findOutputSourceMapComment(code: string) {
  const match = SOURCE_MAP_COMMENT_RE.exec(code)
  if (!match) {
    return
  }
  try {
    const { comments } = parse(code, { sourceType: 'unambiguous', allowReturnOutsideFunction: true })
    if (comments?.some(comment => comment.start === match.index)) {
      const url = (match[1] ?? match[2])!
      return { url, start: match.index, urlStart: match.index + match[0].indexOf('=') + 1 }
    }
  }
  catch {
    // 无法确认注释位置时保留原脚本。
  }
}

/** 移除脚本末尾已无法随本轮代码转换更新的映射声明。 */
export function stripOutputSourceMapReference(code: string) {
  const comment = findOutputSourceMapComment(code)
  return comment ? code.slice(0, comment.start) : code
}

/** 读取相对映射地址及其在脚本中的位置。 */
export function findRelativeOutputSourceMapComment(code: string) {
  const comment = findOutputSourceMapComment(code)
  return comment && !/^(?:[a-z][a-z\d+.-]*:|\/)/iu.test(comment.url) ? comment : undefined
}

/** 从脚本末尾的映射注释解析 bundle 中相对的映射文件名。 */
export function resolveReferencedSourceMap(fileName: string, code: string) {
  const pathname = findRelativeOutputSourceMapComment(code)?.url.split(/[?#]/u, 1)[0]
  if (pathname) {
    try {
      return path.join(path.dirname(fileName), decodeURI(pathname))
    }
    catch {
      return path.join(path.dirname(fileName), pathname)
    }
  }
}

/** 判断脚本末尾是否声明了内联映射，包括无法解析的数据。 */
export function hasOutputChunkInlineSourceMap(code: string) {
  const comment = findOutputSourceMapComment(code)
  return Boolean(comment && INLINE_MAP_URL_RE.test(comment.url))
}

export interface OutputChunkCodeReplacement {
  content: string
  end: number
  start: number
}

interface OutputChunkRewriteOptions {
  hires?: boolean | 'boundary'
}

function resolveInlineSourceMapAny(code: string) {
  const comment = findOutputSourceMapComment(code)
  if (!comment || !INLINE_MAP_URL_RE.test(comment.url)) {
    return null
  }
  const dataUrl = comment.url
  const start = code[comment.start - 1] === '\n' ? comment.start - 1 : comment.start
  const commaIndex = dataUrl.indexOf(',')
  if (commaIndex < 0) {
    return null
  }

  try {
    const metadata = dataUrl.slice(0, commaIndex)
    const payload = dataUrl.slice(commaIndex + 1)
    const json = metadata.includes(';base64')
      ? Buffer.from(payload, 'base64').toString('utf8')
      : decodeURIComponent(payload)
    const map = JSON.parse(json) as unknown
    return map
      ? {
          code: code.slice(0, start),
          map,
          start,
        }
      : null
  }
  catch {
    return null
  }
}

function resolveInlineSourceMap(code: string) {
  const inline = resolveInlineSourceMapAny(code)
  const map = normalizeEncodedSourceMapLike(inline?.map)
  return inline && map ? { ...inline, map } : null
}

function appendInlineSourceMap(code: string, map: unknown) {
  const separator = code.endsWith('\n') ? '' : '\n'
  const payload = Buffer.from(JSON.stringify(map)).toString('base64')
  return `${code}${separator}//# sourceMappingURL=data:application/json;charset=utf-8;base64,${payload}`
}

/**
 * 返回不含 inline sourcemap 数据 URI 的实际脚本，供 AST 转换使用。
 */
export function resolveOutputChunkTransformCode(chunk: OutputChunk) {
  return resolveInlineSourceMap(chunk.code)?.code ?? chunk.code
}

/**
 * 应用 MagicString 改写，并把本轮映射与 chunk 既有映射组合。
 */
export function applyMagicStringChunkRewrite(
  chunk: OutputChunk,
  magicString: MagicString,
  options?: OutputChunkRewriteOptions,
) {
  const previousCode = chunk.code
  const inlineSourceMap = resolveInlineSourceMap(previousCode)
  if (inlineSourceMap) {
    magicString.remove(inlineSourceMap.start, previousCode.length)
  }
  const nextCode = magicString.toString()
  const previousTransformCode = inlineSourceMap?.code ?? previousCode
  if (nextCode === previousTransformCode) {
    return false
  }

  const previousMap = normalizeEncodedSourceMapLike(chunk.map)
    ?? normalizeEncodedSourceMapLike(inlineSourceMap?.map)
  if (previousMap) {
    const nextMap = magicString.generateMap({
      hires: options?.hires ?? 'boundary',
      includeContent: true,
      source: chunk.fileName,
    })
    const composedMap = composeSourceMaps(nextMap as any, previousMap)
    chunk.map = composedMap as any
    chunk.code = inlineSourceMap && composedMap
      ? appendInlineSourceMap(nextCode, composedMap)
      : nextCode
  }
  else {
    chunk.code = nextCode
  }
  return true
}

/**
 * 原子地提交一次 chunk 改写；映射组合失败时保留原始 chunk。
 */
export function applyAtomicMagicStringChunkRewrite(
  chunk: OutputChunk,
  magicString: MagicString,
  options?: OutputChunkRewriteOptions,
) {
  const staged = { ...chunk }
  const changed = applyMagicStringChunkRewrite(staged, magicString, options)
  Object.assign(chunk, { code: staged.code, map: staged.map })
  return changed
}

/**
 * 在 chunk 当前代码上执行一次可追踪编辑。
 */
export function editOutputChunkCode(
  chunk: OutputChunk,
  edit: (magicString: MagicString, code: string) => void,
  options?: OutputChunkRewriteOptions,
) {
  const code = chunk.code
  const magicString = new MagicString(code)
  edit(magicString, code)
  return applyMagicStringChunkRewrite(chunk, magicString, options)
}

/**
 * 在 chunk 前方插入无源代码，同时保留原代码映射。
 */
export function prependOutputChunkCode(chunk: OutputChunk, code: string) {
  if (!code) {
    return false
  }
  return editOutputChunkCode(chunk, magicString => magicString.prepend(code))
}

/**
 * 在 chunk 后方插入无源代码，同时保留原代码映射。
 */
export function appendOutputChunkCode(chunk: OutputChunk, code: string) {
  if (!code) {
    return false
  }
  return editOutputChunkCode(chunk, magicString => magicString.append(code))
}

/**
 * 按原始代码坐标批量替换互不重叠的区间。
 */
export function replaceOutputChunkCodeRanges(
  chunk: OutputChunk,
  replacements: OutputChunkCodeReplacement[],
) {
  if (replacements.length === 0) {
    return false
  }

  const sorted = [...replacements].sort((left, right) => left.start - right.start)
  let previousEnd = -1
  for (const replacement of sorted) {
    if (
      replacement.start < 0
      || replacement.end < replacement.start
      || replacement.end > chunk.code.length
      || replacement.start < previousEnd
    ) {
      throw new RangeError(`Invalid or overlapping output chunk replacement: ${replacement.start}-${replacement.end}`)
    }
    previousEnd = replacement.end
  }

  return editOutputChunkCode(chunk, (magicString) => {
    for (const replacement of sorted) {
      magicString.overwrite(replacement.start, replacement.end, replacement.content)
    }
  })
}

/**
 * 使用正则匹配的原始坐标改写 chunk，避免整段字符串替换破坏映射。
 */
export function replaceOutputChunkCode(
  chunk: OutputChunk,
  pattern: RegExp,
  replace: (match: RegExpExecArray) => string | undefined,
) {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
  const matcher = new RegExp(pattern.source, flags)
  const replacements: OutputChunkCodeReplacement[] = []

  for (const match of chunk.code.matchAll(matcher)) {
    if (typeof match.index !== 'number') {
      continue
    }
    const content = replace(match)
    if (content == null || content === match[0]) {
      continue
    }
    replacements.push({
      content,
      end: match.index + match[0].length,
      start: match.index,
    })
  }

  return replaceOutputChunkCodeRanges(chunk, replacements)
}

/**
 * 应用自带映射的完整代码转换，并组合 chunk 既有映射。
 */
export function applyOutputChunkTransform(
  chunk: OutputChunk,
  code: string,
  map: EncodedSourceMapLike | null | undefined,
) {
  const previousInlineSourceMap = resolveInlineSourceMap(chunk.code)
  const transformedInlineSourceMap = resolveInlineSourceMap(code)
  const previousCode = previousInlineSourceMap?.code ?? chunk.code
  const transformedCode = transformedInlineSourceMap?.code ?? code
  if (transformedCode === previousCode) {
    return false
  }

  const previousMap = normalizeEncodedSourceMapLike(chunk.map)
    ?? normalizeEncodedSourceMapLike(previousInlineSourceMap?.map)
  const transformedMap = normalizeEncodedSourceMapLike(map)
  if (previousMap && !transformedMap) {
    throw new Error(`Output chunk transform for ${chunk.fileName} must provide a source map`)
  }

  if (previousMap && transformedMap) {
    const composedMap = composeSourceMaps(transformedMap, previousMap)
    chunk.map = composedMap as any
    chunk.code = previousInlineSourceMap && composedMap
      ? appendInlineSourceMap(transformedCode, composedMap)
      : transformedCode
  }
  else {
    chunk.code = transformedCode
  }
  return true
}

/**
 * 读取 chunk 代码中内联 sourcemap 的映射数据。
 */
export function resolveOutputChunkInlineSourceMap(chunk: OutputChunk) {
  return resolveInlineSourceMap(chunk.code)?.map ?? null
}

/** 读取内联映射的原始数据，供分段映射重定基使用。 */
export function resolveOutputChunkInlineSourceMapAny(chunk: Pick<OutputChunk, 'code'>) {
  return resolveInlineSourceMapAny(chunk.code)?.map ?? null
}

/**
 * 把 chunk 当前映射重新写回代码中的内联 sourcemap，保持内联输出形式。
 */
export function syncOutputChunkInlineSourceMap(chunk: OutputChunk) {
  const inlineSourceMap = resolveInlineSourceMap(chunk.code)
  const map = normalizeEncodedSourceMapLike(chunk.map)
  if (!inlineSourceMap || !map) {
    return false
  }
  const nextCode = appendInlineSourceMap(inlineSourceMap.code, map)
  if (nextCode === chunk.code) {
    return false
  }
  chunk.code = nextCode
  return true
}

/** 将任意形态的映射写回内联 sourcemap。 */
export function syncOutputChunkInlineSourceMapAny(chunk: OutputChunk, map: unknown) {
  const inlineSourceMap = resolveInlineSourceMapAny(chunk.code)
  if (!inlineSourceMap || !map || typeof map !== 'object') {
    return false
  }
  const nextCode = appendInlineSourceMap(inlineSourceMap.code, map)
  if (nextCode === chunk.code) {
    return false
  }
  chunk.code = nextCode
  return true
}

/**
 * 将 generateBundle 阶段组合后的 chunk map 提交到 Rolldown 管理的 map asset。
 */
export function syncOutputChunkSourceMapAssets(bundle: OutputBundle) {
  let synced = 0
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const map = normalizeEncodedSourceMapLike(output.map)
    if (!map) {
      continue
    }
    const referencedFileName = resolveReferencedSourceMap(output.fileName, output.code)
    const referencedAsset = referencedFileName && bundle[referencedFileName]
    const mapAsset = referencedAsset && referencedAsset.type === 'asset'
      ? referencedAsset
      : bundle[output.sourcemapFileName ?? `${output.fileName}.map`]
    if (!mapAsset || mapAsset.type !== 'asset') {
      continue
    }
    mapAsset.source = JSON.stringify(map)
    synced += 1
  }
  return synced
}
