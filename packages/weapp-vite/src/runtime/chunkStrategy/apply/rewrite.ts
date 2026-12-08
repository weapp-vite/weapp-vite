/* eslint-disable ts/no-use-before-define */
import MagicString from 'magic-string'
import { posix as path } from 'pathe'
import { SHARED_CHUNK_VIRTUAL_PREFIX } from '../constants'
import { rewriteChunkImportRanges } from '../importSpecifiers'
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
  runtimeFileName: string
  resolveImportTarget?: (specifier: string) => string | undefined
}

export function createChunkImportSpecifiersRewrite(
  sourceCode: string,
  options: ChunkImportRewriteOptions,
) {
  const { sourceFileName, sourceFileNames, targetFileName, imports, dynamicImports, runtimeFileName, resolveImportTarget } = options
  const sourceFileNameCandidates = (sourceFileNames ?? [sourceFileName ?? '']).filter(Boolean)
  const specifiers = new Set([...imports, ...dynamicImports].filter(Boolean))
  const replacements = new Map<string, string>()
  for (const specifier of specifiers) {
    const resolvedTargetSpecifier = path.basename(specifier) === ROLLDOWN_RUNTIME_FILE_NAME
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
  return rewriteChunkImportRanges(sourceCode, replacements) ?? new MagicString(sourceCode)
}

function resolveChunkSourceFileNameForRewrite(fileName: string) {
  if (!fileName.startsWith(`${SHARED_CHUNK_VIRTUAL_PREFIX}/`)) {
    return fileName
  }
  return fileName.slice(SHARED_CHUNK_VIRTUAL_PREFIX.length + 1)
}
