import type { MiniProgramNetworkDefaults } from '@wevu/web-apis'
import type { OutputBundle, OutputChunk } from 'rolldown'
import type {
  WeappAppPreludeMode,
  WeappInjectRequestGlobalsTarget,
} from '../../../../types'
import type { ImportMetaDefineRegistry } from '../../../../utils/importMeta'
import type { CorePluginState } from '../../helpers'
import type { RequestGlobalsAnalysisOptions } from './requestGlobals/analysis'
import { readFile } from 'node:fs/promises'
import MagicString from 'magic-string'
import path from 'pathe'
import { transformWithOxc } from 'vite'
import { toPosixPath } from '../../../../utils'
import { parseJsLike, traverse } from '../../../../utils/babel'
import { changeFileExtension } from '../../../../utils/file'
import { applyMagicStringChunkRewrite } from '../../../../utils/outputChunk'
import { replaceImportMetaAccess } from '../transform/importMeta'
import {
  APP_PRELUDE_CHUNK_MARKER,
  APP_PRELUDE_GUARD_KEY,
  APP_PRELUDE_REQUIRE_FILE_BASENAME,
  APP_PRELUDE_REQUIRE_MARKER,
  DIRECTIVE_PROLOGUE_RE,
  REQUEST_GLOBAL_BUNDLE_MARKER,
  REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER,
  REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER,
  USE_STRICT_PREFIX_RE,
} from './constants'
import {
  createRequestGlobalsPreludeAssetCode,
  createRequestGlobalsPreludeCode,
  resolveRequestGlobalsInstallerImport,
} from './requestGlobals'
import { collectRequestGlobalsInstallerDependencies } from './requestGlobals/chunkGraph'

interface ResolvedAppPreludeOptions {
  enabled: boolean
  mode: WeappAppPreludeMode
}

export function resolveAppPreludeOptions(state: CorePluginState): ResolvedAppPreludeOptions {
  const option = state.ctx.configService.weappViteConfig?.appPrelude
  if (option === false) {
    return { enabled: false, mode: 'require' }
  }
  if (option === true || option == null) {
    return { enabled: true, mode: 'require' }
  }
  return {
    enabled: option.enabled !== false,
    mode: option.mode ?? 'require',
  }
}

export function collectAppPreludeEntryChunkFileNames(state: CorePluginState) {
  const entryChunkFileNames = new Set<string>()
  for (const entry of state.entriesMap.values()) {
    if (!entry || (entry.type !== 'app' && entry.type !== 'page' && entry.type !== 'component')) {
      continue
    }
    const relative = state.ctx.configService.relativeAbsoluteSrcRoot(entry.path)
    entryChunkFileNames.add(changeFileExtension(relative, '.js'))
  }
  return entryChunkFileNames
}

export async function resolveAppPreludeCode(
  preludePath: string | undefined,
  options?: {
    importMetaDefineRegistry?: ImportMetaDefineRegistry
    relativePath?: string
    exportRunner?: boolean
  },
) {
  if (!preludePath) {
    return undefined
  }
  const source = await readFile(preludePath, 'utf8')
  if (!source.trim()) {
    return undefined
  }

  const ast = parseJsLike(source)
  let hasModuleSyntax = false
  traverse(ast as any, {
    ImportDeclaration() { hasModuleSyntax = true },
    ExportAllDeclaration() { hasModuleSyntax = true },
    ExportDefaultDeclaration() { hasModuleSyntax = true },
    ExportNamedDeclaration() { hasModuleSyntax = true },
  })
  if (hasModuleSyntax) {
    throw new Error('[app.prelude] 当前仅支持无 import/export 的自包含脚本。')
  }

  const transformed = await transformWithOxc(source, preludePath)
  const importMetaCode = options?.relativePath
    ? replaceImportMetaAccess(transformed.code, {
        importMetaDefineRegistry: options.importMetaDefineRegistry,
        nativeEnv: options.exportRunner === true,
        extension: path.extname(preludePath),
        relativePath: options.relativePath,
      })
    : transformed.code
  const normalizedCode = importMetaCode.replace(USE_STRICT_PREFIX_RE, '').trim()
  if (!normalizedCode) {
    return undefined
  }

  if (options?.exportRunner) {
    return [
      `/* ${APP_PRELUDE_CHUNK_MARKER} */`,
      'export function runAppPrelude() {',
      `  if (globalThis[${JSON.stringify(APP_PRELUDE_GUARD_KEY)}]) {`,
      '    return',
      '  }',
      `  globalThis[${JSON.stringify(APP_PRELUDE_GUARD_KEY)}] = true`,
      '  {',
      normalizedCode,
      '  }',
      '}',
    ].join('\n')
  }

  return [
    `/* ${APP_PRELUDE_CHUNK_MARKER} */`,
    `(() => {`,
    `  if (globalThis[${JSON.stringify(APP_PRELUDE_GUARD_KEY)}]) {`,
    `    return`,
    `  }`,
    `  globalThis[${JSON.stringify(APP_PRELUDE_GUARD_KEY)}] = true`,
    normalizedCode,
    `})();`,
  ].join('\n')
}

export function resolveAppPreludeRequireFileName(fileName: string, state: CorePluginState) {
  const matchedIndependentRoot = state.subPackageMeta?.subPackage.root
  if (matchedIndependentRoot) {
    return `${matchedIndependentRoot}/${APP_PRELUDE_REQUIRE_FILE_BASENAME}`
  }
  const roots = [...(state.ctx.scanService.subPackageMap?.keys() ?? [])].filter(Boolean).sort((l, r) => r.length - l.length)
  const matchedRoot = roots.find(root => fileName === root || fileName.startsWith(`${root}/`))
  if (!matchedRoot) {
    return APP_PRELUDE_REQUIRE_FILE_BASENAME
  }
  return `${matchedRoot}/${APP_PRELUDE_REQUIRE_FILE_BASENAME}`
}

export function createAppPreludeRequireStatement(chunkFileName: string, preludeFileName: string) {
  const relativePath = toPosixPath(path.relative(path.dirname(chunkFileName), preludeFileName))
  const requestPath = relativePath.startsWith('.') ? relativePath : `./${relativePath}`
  return `/* ${APP_PRELUDE_REQUIRE_MARKER} */require(${JSON.stringify(requestPath)})`
}

function prependChunkCodeWithSourcemap(chunk: OutputChunk, injectedCode: string) {
  const directiveMatch = chunk.code.match(DIRECTIVE_PROLOGUE_RE)
  const insertIndex = directiveMatch?.[0] ? directiveMatch[0].length : 0
  const magicString = new MagicString(chunk.code)
  magicString.prependLeft(insertIndex, `${injectedCode}\n`)
  applyMagicStringChunkRewrite(chunk, magicString, { hires: true })
}

function hasRequestGlobalsPreludeDependency(
  chunk: OutputChunk,
  requestGlobalsPreludeOptions: {
    enabled: boolean
    installerChunks: Map<string, string>
  },
  analysis?: RequestGlobalsAnalysisOptions,
) {
  if (!requestGlobalsPreludeOptions.enabled) {
    return false
  }

  return requestGlobalsPreludeOptions.installerChunks.has(toPosixPath(chunk.fileName))
    || chunk.code.includes(REQUEST_GLOBAL_BUNDLE_MARKER)
    || chunk.code.includes(REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER)
    || chunk.code.includes(REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER)
    || Boolean(resolveRequestGlobalsInstallerImport(chunk, requestGlobalsPreludeOptions.installerChunks, analysis))
}

export function emitAppPreludeRequireAssets(
  bundle: OutputBundle,
  appPreludeCode: string | undefined,
  state: CorePluginState,
  requestGlobalsPreludeOptions: {
    enabled: boolean
    installerChunks: Map<string, string>
    mode: 'auto' | 'explicit'
    networkDefaults?: MiniProgramNetworkDefaults
    targets: WeappInjectRequestGlobalsTarget[]
    targetsByRoot?: ReadonlyMap<string, WeappInjectRequestGlobalsTarget[]>
  },
  emitFile?: (asset: { type: 'asset', fileName: string, source: string }) => void,
  analysis?: RequestGlobalsAnalysisOptions,
) {
  const preservedRequestGlobalsInstallerChunks = new Set<string>()
  if (!appPreludeCode && !requestGlobalsPreludeOptions.enabled) {
    return preservedRequestGlobalsInstallerChunks
  }
  const preludeFileNames = new Set<string>()
  if (state.subPackageMeta?.subPackage.root) {
    preludeFileNames.add(`${state.subPackageMeta.subPackage.root}/${APP_PRELUDE_REQUIRE_FILE_BASENAME}`)
  }
  else {
    preludeFileNames.add(APP_PRELUDE_REQUIRE_FILE_BASENAME)
    for (const [root, meta] of state.ctx.scanService.subPackageMap) {
      if (root && meta?.subPackage?.independent !== true) {
        preludeFileNames.add(`${root}/${APP_PRELUDE_REQUIRE_FILE_BASENAME}`)
      }
    }
  }
  for (const fileName of preludeFileNames) {
    if (bundle[fileName]) {
      continue
    }
    const root = fileName === APP_PRELUDE_REQUIRE_FILE_BASENAME ? '' : path.dirname(fileName)
    const scopeChunks = Object.values(bundle).filter((output): output is OutputChunk => {
      return output?.type === 'chunk' && resolveAppPreludeRequireFileName(output.fileName, state) === fileName
    })
    const sortedScopeChunks = [
      ...scopeChunks.filter(chunk => !requestGlobalsPreludeOptions.installerChunks.has(toPosixPath(chunk.fileName))),
      ...scopeChunks.filter(chunk => requestGlobalsPreludeOptions.installerChunks.has(toPosixPath(chunk.fileName))),
      // 普通分包本代没有页面 JS 时，仍可引用当前主包的安装器；独立分包只使用自身 bundle。
      ...(!state.subPackageMeta && fileName !== APP_PRELUDE_REQUIRE_FILE_BASENAME
        ? Object.values(bundle).filter((output): output is OutputChunk => output.type === 'chunk'
          && resolveAppPreludeRequireFileName(output.fileName, state) === APP_PRELUDE_REQUIRE_FILE_BASENAME
          && requestGlobalsPreludeOptions.installerChunks.has(toPosixPath(output.fileName)))
        : []),
    ]
    let requestGlobalsPreludeCode: string | undefined
    if (requestGlobalsPreludeOptions.enabled) {
      for (const chunk of sortedScopeChunks) {
        const code = createRequestGlobalsPreludeAssetCode(
          fileName,
          chunk,
          requestGlobalsPreludeOptions.installerChunks,
          requestGlobalsPreludeOptions.targetsByRoot?.get(root) ?? requestGlobalsPreludeOptions.targets,
          requestGlobalsPreludeOptions.mode,
          requestGlobalsPreludeOptions.networkDefaults,
          analysis,
          root,
        )
        if (!code) {
          continue
        }
        requestGlobalsPreludeCode = code
        const installerImport = resolveRequestGlobalsInstallerImport(chunk, requestGlobalsPreludeOptions.installerChunks, analysis)
        const installerChunkFileName = installerImport?.installerChunkFileName
          ?? (requestGlobalsPreludeOptions.installerChunks.has(toPosixPath(chunk.fileName))
            ? toPosixPath(chunk.fileName)
            : undefined)
        if (installerChunkFileName) {
          preservedRequestGlobalsInstallerChunks.add(installerChunkFileName)
        }
        break
      }
    }
    const source = [requestGlobalsPreludeCode, appPreludeCode].filter(Boolean).join('\n')
    emitFile?.({ type: 'asset', fileName, source: `${source}\n` })
  }
  return preservedRequestGlobalsInstallerChunks
}

export function injectAppPreludeCode(
  bundle: OutputBundle,
  appPreludeCode: string | undefined,
  options: ResolvedAppPreludeOptions,
  state: CorePluginState,
  requestGlobalsPreludeOptions: {
    enabled: boolean
    installerChunks: Map<string, string>
    mode: 'auto' | 'explicit'
    networkDefaults?: MiniProgramNetworkDefaults
    targets: WeappInjectRequestGlobalsTarget[]
    targetsByRoot?: ReadonlyMap<string, WeappInjectRequestGlobalsTarget[]>
  },
  emitFile?: (asset: { type: 'asset', fileName: string, source: string }) => void,
  analysis?: RequestGlobalsAnalysisOptions,
) {
  let preservedRequestGlobalsInstallerChunks = new Set<string>()
  if (!options.enabled) {
    return preservedRequestGlobalsInstallerChunks
  }
  const installerDependencies = requestGlobalsPreludeOptions.enabled
    ? collectRequestGlobalsInstallerDependencies(bundle, requestGlobalsPreludeOptions.installerChunks.keys(), analysis)
    : new Set<string>()
  const preludeMode = options.mode
  const entryChunkFileNames = preludeMode === 'entry' ? collectAppPreludeEntryChunkFileNames(state) : undefined
  if (preludeMode === 'require' && (appPreludeCode || requestGlobalsPreludeOptions.enabled)) {
    preservedRequestGlobalsInstallerChunks = emitAppPreludeRequireAssets(bundle, appPreludeCode, state, requestGlobalsPreludeOptions, emitFile, analysis)
  }
  for (const output of Object.values(bundle)) {
    if (output?.type !== 'chunk') {
      continue
    }
    const chunk = output as OutputChunk
    if (installerDependencies.has(toPosixPath(chunk.fileName))) {
      continue
    }
    if (chunk.code.includes(APP_PRELUDE_CHUNK_MARKER) || chunk.code.includes(APP_PRELUDE_REQUIRE_MARKER)) {
      continue
    }
    const isTargetEntryChunk = chunk.isEntry === true || entryChunkFileNames?.has(chunk.fileName) === true
    if (entryChunkFileNames && !isTargetEntryChunk) {
      continue
    }
    const preludeFileName = resolveAppPreludeRequireFileName(chunk.fileName, state)
    const root = preludeFileName === APP_PRELUDE_REQUIRE_FILE_BASENAME ? '' : path.dirname(preludeFileName)
    const requestGlobalsPreludeCode = requestGlobalsPreludeOptions.enabled && preludeMode !== 'require'
      ? createRequestGlobalsPreludeCode(
          chunk,
          requestGlobalsPreludeOptions.installerChunks,
          requestGlobalsPreludeOptions.targetsByRoot?.get(root) ?? requestGlobalsPreludeOptions.targets,
          requestGlobalsPreludeOptions.mode,
          requestGlobalsPreludeOptions.networkDefaults,
          analysis,
          root,
        )
      : undefined
    const shouldInjectRequirePrelude = appPreludeCode
      || hasRequestGlobalsPreludeDependency(chunk, requestGlobalsPreludeOptions, analysis)
    const injectedCode = [
      requestGlobalsPreludeCode,
      preludeMode === 'require'
        ? shouldInjectRequirePrelude
          ? createAppPreludeRequireStatement(chunk.fileName, preludeFileName)
          : undefined
        : appPreludeCode,
    ].filter(Boolean).join('\n')
    if (!injectedCode) {
      continue
    }
    prependChunkCodeWithSourcemap(chunk, injectedCode)
  }
  return preservedRequestGlobalsInstallerChunks
}
