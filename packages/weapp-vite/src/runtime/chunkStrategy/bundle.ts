import type { OutputBundle, OutputChunk } from 'rolldown'
import { posix as path } from 'pathe'
import { applyMagicStringChunkRewrite } from '../../utils/outputChunk'
import { collectChunkImportSpecifiers, resolveRelativeChunkSpecifier, rewriteChunkImportRanges } from './importSpecifiers'
import { createRelativeImport } from './utils'

export interface ChunkImporterIndex {
  directImporters: Map<string, Set<string>>
  codeImporters: Map<string, Set<string>>
  chunks: Map<string, OutputChunk>
}

const RELATIVE_IMPORT_LITERAL_RE = /['"`][.\\]/

type BundleEntry = [string, OutputBundle[string]]

function addDirectImporter(
  directImporters: Map<string, Set<string>>,
  imported: unknown,
  importer: string,
) {
  if (typeof imported !== 'string' || !imported || imported === importer) {
    return
  }
  let importers = directImporters.get(imported)
  if (!importers) {
    importers = new Set<string>()
    directImporters.set(imported, importers)
  }
  importers.add(importer)
}

function removeDirectImporter(
  directImporters: Map<string, Set<string>>,
  imported: string,
  importer: string,
) {
  const importers = directImporters.get(imported)
  if (!importers) {
    return
  }
  importers.delete(importer)
  if (!importers.size) {
    directImporters.delete(imported)
  }
}

function addCollectionImporters(
  directImporters: Map<string, Set<string>>,
  collection: unknown,
  importer: string,
) {
  if (collection instanceof Set) {
    for (const imported of collection) {
      addDirectImporter(directImporters, imported, importer)
    }
    return
  }
  if (Array.isArray(collection)) {
    for (const imported of collection) {
      addDirectImporter(directImporters, imported, importer)
    }
    return
  }
  if (collection instanceof Map) {
    for (const imported of collection.keys()) {
      addDirectImporter(directImporters, imported, importer)
    }
  }
}

function addCodeImporters(
  codeImporters: Map<string, Set<string>>,
  code: string | undefined,
  importer: string,
  hasFile: (fileName: string) => boolean,
) {
  if (!code || !RELATIVE_IMPORT_LITERAL_RE.test(code)) {
    return
  }

  for (const { value } of collectChunkImportSpecifiers(code)) {
    const imported = resolveRelativeChunkSpecifier(importer, value, hasFile)
    if (!imported) {
      continue
    }
    addDirectImporter(codeImporters, imported, importer)
  }
}

function removeImporterFromCodeImporters(
  codeImporters: Map<string, Set<string>>,
  importer: string,
) {
  for (const [target, importers] of codeImporters) {
    importers.delete(importer)
    if (!importers.size) {
      codeImporters.delete(target)
    }
  }
}

function replaceInArray(
  list: string[] | undefined,
  searchValues: readonly string[],
  replaceValue: string,
  shouldInsert?: boolean,
) {
  const values = Array.isArray(list) ? [...list] : []
  let replaced = false
  for (let index = 0; index < values.length; index++) {
    const current = values[index]
    if (searchValues.includes(current)) {
      values[index] = replaceValue
      replaced = true
    }
  }
  if ((replaced || shouldInsert) && replaceValue && !values.includes(replaceValue)) {
    values.push(replaceValue)
  }
  return values
}

function updateViteMetadata(
  importerChunk: OutputChunk,
  originalFileNames: readonly string[],
  newChunkFile: string,
) {
  const metadata = (importerChunk as any).viteMetadata
  if (!metadata || typeof metadata !== 'object') {
    return
  }

  const candidateKeys = ['importedChunks', 'importedScripts', 'importedScriptsByUrl'] as const
  for (const key of candidateKeys) {
    const collection = metadata[key]
    if (collection instanceof Set) {
      let hadOriginal = false
      for (const originalFileName of originalFileNames) {
        hadOriginal = collection.delete(originalFileName) || hadOriginal
      }
      if (hadOriginal) {
        collection.add(newChunkFile)
      }
    }
    else if (Array.isArray(collection)) {
      metadata[key] = replaceInArray(collection, originalFileNames, newChunkFile)
    }
    else if (collection instanceof Map) {
      let originalValue: unknown
      let hadOriginal = false
      for (const originalFileName of originalFileNames) {
        if (!collection.has(originalFileName)) {
          continue
        }
        if (!hadOriginal) {
          originalValue = collection.get(originalFileName)
        }
        hadOriginal = true
        collection.delete(originalFileName)
      }
      if (hadOriginal) {
        collection.set(newChunkFile, originalValue)
      }
    }
  }
}

export function createChunkImporterIndex(
  bundle: OutputBundle,
  entries: BundleEntry[] = Object.entries(bundle),
): ChunkImporterIndex {
  const directImporters = new Map<string, Set<string>>()
  const codeImporters = new Map<string, Set<string>>()
  const chunks = new Map<string, OutputChunk>()
  const addImporter = (target: string | undefined, importer: string) => {
    if (!target || target === importer) {
      return
    }
    let importers = directImporters.get(target)
    if (!importers) {
      importers = new Set<string>()
      directImporters.set(target, importers)
    }
    importers.add(importer)
  }

  for (const [fileName, output] of entries) {
    if (output?.type !== 'chunk') {
      continue
    }

    const chunk = output as OutputChunk
    chunks.set(fileName, chunk)

    for (const imported of chunk.imports ?? []) {
      addImporter(imported, fileName)
    }
    for (const imported of chunk.dynamicImports ?? []) {
      addImporter(imported, fileName)
    }
    const references = chunk as OutputChunk & { referencedFiles?: string[], implicitlyLoadedBefore?: string[] }
    addCollectionImporters(directImporters, references.referencedFiles, fileName)
    addCollectionImporters(directImporters, references.implicitlyLoadedBefore, fileName)

    addCodeImporters(codeImporters, chunk.code, fileName, file => Boolean(bundle[file]))

    const metadata = (chunk as any).viteMetadata
    if (metadata) {
      addCollectionImporters(directImporters, metadata.importedChunks, fileName)
      addCollectionImporters(directImporters, metadata.importedScripts, fileName)
      addCollectionImporters(directImporters, metadata.importedScriptsByUrl, fileName)
    }
  }

  return { directImporters, codeImporters, chunks }
}

export function removeChunkFromImporterIndex(index: ChunkImporterIndex, fileName: string) {
  index.chunks.delete(fileName)
  index.directImporters.delete(fileName)
  removeImporterFromCodeImporters(index.codeImporters, fileName)
  for (const [target, importers] of index.directImporters) {
    importers.delete(fileName)
    if (!importers.size) {
      index.directImporters.delete(target)
    }
  }
}

function updateChunkImporterIndex(
  index: ChunkImporterIndex,
  importerFile: string,
  originalFileNames: readonly string[],
  newChunkFile: string,
  shouldInsert: boolean,
) {
  if (!newChunkFile || originalFileNames.includes(newChunkFile)) {
    return
  }
  let hadOriginal = false
  for (const originalFileName of originalFileNames) {
    hadOriginal = index.directImporters.get(originalFileName)?.has(importerFile) === true || hadOriginal
    removeDirectImporter(index.directImporters, originalFileName, importerFile)
  }
  if (hadOriginal || shouldInsert) {
    addDirectImporter(index.directImporters, newChunkFile, importerFile)
  }
}

export function findChunkImporters(
  bundle: OutputBundle,
  target: string,
  index: ChunkImporterIndex = createChunkImporterIndex(bundle),
) {
  const importers = new Set(index.directImporters.get(target))
  for (const importer of index.codeImporters.get(target) ?? []) {
    importers.add(importer)
  }
  return Array.from(importers)
}

export function ensureUniqueFileName(bundle: OutputBundle, fileName: string) {
  if (!bundle[fileName]) {
    return fileName
  }

  const { dir, name, ext } = path.parse(fileName)
  let index = 1
  let candidate = fileName

  while (bundle[candidate]) {
    const nextName = `${name}.${index}`
    candidate = dir ? path.join(dir, `${nextName}${ext}`) : `${nextName}${ext}`
    index += 1
  }

  return candidate
}

export function updateImporters(
  bundle: OutputBundle,
  importerToChunk: Map<string, string>,
  originalFileName: string | readonly string[],
  index?: ChunkImporterIndex,
) {
  const originalFileNames = Array.isArray(originalFileName)
    ? originalFileName
    : [originalFileName]
  for (const [importerFile, newChunkFile] of importerToChunk.entries()) {
    const importer = bundle[importerFile]
    if (!importer || importer.type !== 'chunk') {
      continue
    }

    const importerChunk = importer as OutputChunk
    const newImportPath = createRelativeImport(importerFile, newChunkFile)

    const replacements = new Map<string, string>()
    const specifiers = RELATIVE_IMPORT_LITERAL_RE.test(importerChunk.code)
      ? collectChunkImportSpecifiers(importerChunk.code)
      : []
    let staticImport = false
    let dynamicImport = false
    const hasDynamicEdge = importerChunk.dynamicImports?.some(file => originalFileNames.includes(file))
    const hasFile = (file: string) => Boolean(bundle[file]) || originalFileNames.includes(file) || file === newChunkFile
    for (const { value, dynamic, loweredDynamic } of specifiers) {
      const target = resolveRelativeChunkSpecifier(importerFile, value, hasFile)
      if (value !== newImportPath && target && originalFileNames.includes(target)) {
        replacements.set(value, newImportPath)
        staticImport ||= !dynamic && !(hasDynamicEdge && loweredDynamic)
        dynamicImport ||= dynamic
      }
    }
    const rewrite = rewriteChunkImportRanges(importerChunk.code, replacements, specifiers)
    const codeUpdated = rewrite ? applyMagicStringChunkRewrite(importerChunk, rewrite) : false

    // CJS 输出可能把 import() 降级成回调中的 require()，此时以打包器的动态依赖记录为准。
    importerChunk.imports = replaceInArray(importerChunk.imports, originalFileNames, newChunkFile, codeUpdated && staticImport)
    importerChunk.dynamicImports = replaceInArray(importerChunk.dynamicImports, originalFileNames, newChunkFile, codeUpdated && dynamicImport)

    const implicitlyLoadedBefore = (importerChunk as any).implicitlyLoadedBefore
    if (Array.isArray(implicitlyLoadedBefore)) {
      (importerChunk as any).implicitlyLoadedBefore = replaceInArray(
        implicitlyLoadedBefore,
        originalFileNames,
        newChunkFile,
      )
    }

    const referencedFiles = (importerChunk as any).referencedFiles
    if (Array.isArray(referencedFiles)) {
      (importerChunk as any).referencedFiles = replaceInArray(
        referencedFiles,
        originalFileNames,
        newChunkFile,
      )
    }

    updateViteMetadata(importerChunk, originalFileNames, newChunkFile)
    if (index) {
      updateChunkImporterIndex(index, importerFile, originalFileNames, newChunkFile, codeUpdated)
      if (codeUpdated) {
        removeImporterFromCodeImporters(index.codeImporters, importerFile)
        addCodeImporters(index.codeImporters, importerChunk.code, importerFile, hasFile)
      }
    }
  }
}
