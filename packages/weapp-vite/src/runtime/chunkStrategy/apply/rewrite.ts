/* eslint-disable ts/no-use-before-define */
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { SHARED_CHUNK_VIRTUAL_PREFIX } from '../constants'
import { collectChunkImportSpecifiers, resolveRelativeChunkSpecifier, rewriteChunkImportRanges } from '../importSpecifiers'
import { createRelativeImport } from '../utils'

const ROLLDOWN_RUNTIME_FILE_NAME = 'rolldown-runtime.js'

export function createChunkSourceFileNameCandidates(fileName: string) {
  const candidates = [fileName]
  const normalized = resolveChunkSourceFileNameForRewrite(fileName)
  if (normalized !== fileName) {
    candidates.push(normalized)
  }
  return candidates
}

export function reserveUniqueFileName(reservedFileNames: Set<string>, fileName: string) {
  if (!reservedFileNames.has(fileName)) {
    reservedFileNames.add(fileName)
    return fileName
  }

  const { dir, name, ext } = path.parse(fileName)
  let index = 1
  let candidate = fileName
  while (reservedFileNames.has(candidate)) {
    const nextName = `${name}.${index}`
    candidate = dir ? path.join(dir, `${nextName}${ext}`) : `${nextName}${ext}`
    index += 1
  }
  reservedFileNames.add(candidate)
  return candidate
}

interface ChunkImportRewriteOptions {
  sourceFileName?: string
  sourceFileNames?: string[]
  targetFileName: string
  imports: string[]
  dynamicImports: string[]
  runtimeFileName?: string
  resolveImportTarget?: (specifier: string) => string | undefined
  hasOutputFile?: (fileName: string) => boolean
  /**
   * 同时重定基代码中已存在的相对模块引用。
   *
   * 前序 hook（如 npm 本地根改写）会直接写入相对路径，这些引用不在
   * `imports`/`dynamicImports` 元数据里；chunk 目录变化后必须按同一规则重算。
   */
  rebaseRelativeSpecifiers?: boolean
}

export function rewriteChunkImportSpecifiersInCode(
  sourceCode: string,
  options: ChunkImportRewriteOptions,
) {
  return createChunkImportSpecifiersRewrite(sourceCode, options).toString()
}

export function createChunkImportSpecifiersRewrite(
  sourceCode: string,
  options: ChunkImportRewriteOptions,
) {
  const { sourceFileName, sourceFileNames, targetFileName, imports, dynamicImports, runtimeFileName, resolveImportTarget, hasOutputFile, rebaseRelativeSpecifiers } = options
  const sourceFileNameCandidates = (sourceFileNames ?? [sourceFileName ?? '']).filter(Boolean)
  const specifiers = new Set([...imports, ...dynamicImports].filter(Boolean))
  const replacements = new Map<string, string>()
  for (const specifier of specifiers) {
    const resolvedTargetSpecifier = runtimeFileName && path.basename(specifier) === ROLLDOWN_RUNTIME_FILE_NAME
      ? runtimeFileName
      : resolveImportTarget?.(specifier) ?? specifier
    const targetImportPath = createRelativeImport(targetFileName, resolvedTargetSpecifier)
    for (const sourceCandidate of sourceFileNameCandidates) {
      const sourceImportPath = createRelativeImport(sourceCandidate, specifier)
      if (sourceImportPath !== targetImportPath && !replacements.has(sourceImportPath)) {
        replacements.set(sourceImportPath, targetImportPath)
      }
    }
  }
  const sourceFileNameForRebase = sourceFileNameCandidates[0]
  const relativeSpecifiers = rebaseRelativeSpecifiers && sourceFileNameForRebase
    ? collectChunkImportSpecifiers(sourceCode)
    : undefined
  if (relativeSpecifiers && sourceFileNameForRebase) {
    for (const { value } of relativeSpecifiers) {
      const resolvedSourcePath = resolveRelativeChunkSpecifier(sourceFileNameForRebase, value)
      if (!resolvedSourcePath || replacements.has(value)) {
        continue
      }
      const resolvedOutput = resolveRelativeChunkSpecifier(sourceFileNameForRebase, value, hasOutputFile)!
      const relocatedOutput = resolveImportTarget?.(resolvedOutput)
      const resolvedTargetPath = relocatedOutput && relocatedOutput !== resolvedOutput ? relocatedOutput : resolvedSourcePath
      const targetImportPath = createRelativeImport(targetFileName, resolvedTargetPath)
      if (targetImportPath !== value) {
        replacements.set(value, targetImportPath)
      }
    }
  }
  return rewriteChunkImportRanges(sourceCode, replacements, relativeSpecifiers) ?? new MagicString(sourceCode)
}

function resolveChunkSourceFileNameForRewrite(fileName: string) {
  if (!fileName.startsWith(`${SHARED_CHUNK_VIRTUAL_PREFIX}/`)) {
    return fileName
  }
  return fileName.slice(SHARED_CHUNK_VIRTUAL_PREFIX.length + 1)
}
