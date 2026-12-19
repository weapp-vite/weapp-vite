import type { InlineConfig } from 'vite'
import type { SharedChunkMode, SharedChunkOverride } from '../types'
import type { AdvancedChunkNameResolver } from './advancedChunks'
import type { ConfigService } from './config/types'
import type { ScanService } from './scanPlugin'
import path from 'pathe'
import picomatch from 'picomatch'
import { logger } from '../context/shared'
import { isResolvedGraphWrapper } from '../moduleGraph/protocol'
import { REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME } from '../plugins/core/lifecycle/emit/constants'
import { normalizeNpmImportLookupPath } from '../utils/npmImport'
import { isPathInside, normalizeRelativePath } from '../utils/path'
import { isRegexp } from '../utils/regexp'
import { normalizeViteId } from '../utils/viteId'
import { createAdvancedChunkNameResolver } from './advancedChunks'
import { DEFAULT_SHARED_CHUNK_STRATEGY } from './chunkStrategy'
import { resolveSubPackagePrefix } from './chunkStrategy/collector'
import { NATIVE_APP_PRELUDE_CHUNK_PRIORITY, WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME, WEB_RUNTIME_APP_PRELUDE_RESOLVED_ID } from './config/internal/injectRequestGlobals/nativeInject'
import { createPreserveModulesGroup } from './preserveModules'
import { resolveVirtualChunkFileName } from './sharedBuildConfig/virtualChunk'
import { isWevuOwnedModuleId, isWevuStableVendorFileName, resolveWevuStableVendorFileName } from './wevuModules'

const REG_NODE_MODULES_DIR = /[\\/]node_modules[\\/]/gi
const REG_COMMONJS_HELPERS = /commonjsHelpers\.js$/
const REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID = /(?:^|[/\\])(?:@wevu[/\\]web-apis|web-apis[/\\]dist[/\\]index\.(?:m?js|cjs)|weapp-vite[/\\](?:dist[/\\]web-apis\.mjs|src[/\\](?:webApis\.ts|runtime[/\\]webApis[/\\]index\.ts)))(?:$|[?#])/
const REG_WEAPP_VITE_RUNTIME_VENDOR_ID = /(?:^|[/\\])weapp-vite[/\\](?:dist[/\\]runtime\.mjs|src[/\\]plugins[/\\]vue[/\\]runtime\.ts)(?:$|[?#])/
const REG_HASHED_DIST_CHUNK_ID = /(?:^|[/\\])dist[/\\](?:dev[/\\])?([^/\\-]+)-([\w-]{6,})\.(?:m?js|cjs)(?:$|[?#])/
const REG_WEVU_RUNTIME_SUPPORT_ID = /(?:^|\/)@weapp-core\/(?:constants|shared)\/dist\//
const STABLE_HASHED_DIST_CHUNK_PRIORITY = ['src']
const STABLE_HASHED_DIST_CHUNK_PRIORITY_BY_PACKAGE: Record<string, string[]> = {
  wevu: [
    'index',
    'internal-runtime',
    'watch',
    'templateRef',
    'router',
    'base',
    'computed',
    'toRefs',
    'store',
    'template',
    'ref',
  ],
}

function resolveSharedPathRoot(
  configService: ConfigService,
  sharedPathRoot?: string,
) {
  const absoluteSrcRoot = configService.absoluteSrcRoot
  const configuredRoot = sharedPathRoot
    ? path.resolve(configService.cwd, sharedPathRoot)
    : absoluteSrcRoot
  const resolvedRoot = isPathInside(absoluteSrcRoot, configuredRoot)
    ? configuredRoot
    : absoluteSrcRoot

  return {
    configuredRoot,
    resolvedRoot,
  }
}

function normalizeSharedPathCandidate(absoluteId: string) {
  return normalizeViteId(absoluteId, {
    stripQuery: true,
    fileProtocolToPath: true,
    stripAtFsPrefix: true,
    stripLeadingNullByte: true,
  })
}

function resolveNodeModulesSharedPath(cleanedAbsoluteId: string) {
  const normalized = cleanedAbsoluteId.replaceAll('\\', '/')
  const marker = '/node_modules/'
  const markerIndex = normalized.lastIndexOf(marker)
  if (markerIndex < 0) {
    return undefined
  }

  const packageRelativePath = normalizeNpmImportLookupPath(normalized.slice(markerIndex))
  return packageRelativePath ? normalizeRelativePath(packageRelativePath) : undefined
}

function createStringOrRegExpMatcher(pattern: string | RegExp) {
  if (typeof pattern === 'string') {
    const matcher = picomatch(pattern, { dot: true })
    return (value: string) => matcher(value)
  }

  if (isRegexp(pattern)) {
    return (value: string) => {
      pattern.lastIndex = 0
      return pattern.test(value)
    }
  }

  return undefined
}

function createDualIdMatcher(matchers: Array<(value: string) => boolean>) {
  if (!matchers.length) {
    return undefined
  }

  return (relativeId: string, absoluteId: string) => {
    for (const matcher of matchers) {
      if (matcher(relativeId) || matcher(absoluteId)) {
        return true
      }
    }
    return false
  }
}

function createForceDuplicateTester(patterns?: (string | RegExp)[]) {
  if (!patterns || patterns.length === 0) {
    return undefined
  }

  const matchers = patterns
    .map(pattern => createStringOrRegExpMatcher(pattern))
    .filter((matcher): matcher is (value: string) => boolean => typeof matcher === 'function')

  return createDualIdMatcher(matchers)
}

function createSharedModeResolver(
  sharedMode: SharedChunkMode,
  overrides?: SharedChunkOverride[],
) {
  if (!overrides || overrides.length === 0) {
    return undefined
  }

  const matchers = overrides
    .map((override) => {
      const { test, mode } = override
      const matches = createStringOrRegExpMatcher(test)
      if (matches) {
        return { mode, matches }
      }

      return undefined
    })
    .filter((entry): entry is { mode: SharedChunkMode, matches: (value: string) => boolean } => !!entry)

  if (!matchers.length) {
    return undefined
  }

  return (relativeId: string, absoluteId: string) => {
    const matchedEntry = matchers.find(({ matches }) => matches(relativeId) || matches(absoluteId))
    return matchedEntry?.mode ?? sharedMode
  }
}

function createSharedPathResolver(
  configService: ConfigService,
  sharedPathRoot?: string,
) {
  const { configuredRoot, resolvedRoot } = resolveSharedPathRoot(configService, sharedPathRoot)

  if (configuredRoot !== resolvedRoot) {
    logger.warn(
      `[chunks] sharedPathRoot "${sharedPathRoot}" 不在 srcRoot 内，已回退到 srcRoot。`,
    )
  }

  return (absoluteId: string) => {
    const cleaned = normalizeSharedPathCandidate(absoluteId)
    if (!path.isAbsolute(cleaned)) {
      return undefined
    }
    if (!isPathInside(resolvedRoot, cleaned)) {
      return resolveNodeModulesSharedPath(cleaned)
    }
    return normalizeRelativePath(path.relative(resolvedRoot, cleaned))
  }
}

function resolveSharedBuildChunksOptions(configService: ConfigService) {
  const chunksConfig = configService.weappViteConfig?.chunks

  return {
    sharedStrategy: chunksConfig?.sharedStrategy ?? DEFAULT_SHARED_CHUNK_STRATEGY,
    forceDuplicatePatterns: chunksConfig?.forceDuplicatePatterns,
    sharedMode: chunksConfig?.sharedMode ?? 'common',
    sharedOverrides: chunksConfig?.sharedOverrides,
    sharedPathRoot: chunksConfig?.sharedPathRoot,
  }
}

/**
 * @description 判断当前构建是否需要把自定义 App Prelude 拆成独立 vendor chunk。
 * @description 只有 usage 模式才会生成 `weapp-vite:web-runtime:app-prelude.js` 模块，旧 inline/entry/require 模式沿用 `app.prelude.js`；
 *              因此规则只在该模块可能存在时注册，避免给无关构建注入一条永不命中的分组。
 * @param configService - 配置服务实例。
 * @returns 选中 usage App Prelude 模式且未关闭时返回 `true`。
 */
function isNativeAppPreludeChunkEnabled(configService: ConfigService) {
  const appPrelude = configService.weappViteConfig?.appPrelude

  return typeof appPrelude === 'object'
    && appPrelude.enabled !== false
    && appPrelude.mode === 'usage'
}

function isRequestGlobalsRuntimeChunk(chunk: { name: string, moduleIds?: string[] | readonly string[], facadeModuleId?: string | null }) {
  if (chunk.name !== 'dist') {
    return false
  }

  const candidateIds = [
    chunk.facadeModuleId,
    ...(chunk.moduleIds ?? []),
  ].filter((id): id is string => typeof id === 'string')

  return candidateIds.some((id) => {
    REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.lastIndex = 0
    return REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.test(id)
  })
}

function sanitizePackageToken(value: string) {
  return value
    .replace(/^@/, '')
    .replaceAll(/[\\/]/g, '-')
    .replaceAll(/[^\w-]/g, '-')
    .replaceAll(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function resolveDistChunkPackageToken(cleanedAbsoluteId: string) {
  const npmRelativePath = resolveNodeModulesSharedPath(cleanedAbsoluteId)
  if (npmRelativePath) {
    const [packagePath] = npmRelativePath.split('/dist/')
    if (packagePath) {
      return sanitizePackageToken(packagePath)
    }
  }

  const normalized = cleanedAbsoluteId.replaceAll('\\', '/')
  const segments = normalized.split('/')
  const distIndex = segments.lastIndexOf('dist')
  if (distIndex <= 0) {
    return undefined
  }

  const packageToken = segments[distIndex - 1]
  if (!packageToken) {
    return undefined
  }

  return sanitizePackageToken(packageToken)
}

function isRequestGlobalsRuntimeModuleId(id: string) {
  const cleanedAbsoluteId = normalizeSharedPathCandidate(id)
  REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.lastIndex = 0
  if (REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.test(cleanedAbsoluteId)) {
    return true
  }

  return resolveDistChunkPackageToken(cleanedAbsoluteId)?.endsWith('web-apis') === true
}

function isWeappViteRuntimeModuleId(id: string) {
  const cleanedAbsoluteId = normalizeSharedPathCandidate(id)
  REG_WEAPP_VITE_RUNTIME_VENDOR_ID.lastIndex = 0
  return REG_WEAPP_VITE_RUNTIME_VENDOR_ID.test(cleanedAbsoluteId)
}

function isPackagedRuntimeModuleId(id: string) {
  const cleanedAbsoluteId = normalizeSharedPathCandidate(id)
  REG_NODE_MODULES_DIR.lastIndex = 0
  return REG_NODE_MODULES_DIR.test(cleanedAbsoluteId)
    || Boolean(resolveDistChunkPackageToken(cleanedAbsoluteId))
}

function isWevuRuntimeSupportModuleId(id: string) {
  return REG_WEVU_RUNTIME_SUPPORT_ID.test(normalizeSharedPathCandidate(id))
}

function resolveStableHashedDistChunkFileName(
  chunk: { moduleIds?: string[] | readonly string[], facadeModuleId?: string | null },
) {
  const candidateIds = [
    chunk.facadeModuleId,
    ...(chunk.moduleIds ?? []),
  ].filter((id): id is string => typeof id === 'string')
  const matchedChunks: Array<{ baseName: string, fileName: string }> = []
  let facadeMatchedChunk: { baseName: string, fileName: string } | undefined

  // 分组回调一次只有一个模块，不可能命中混合包规则。
  if (candidateIds.length > 1) {
    const wevuOwnedCandidates = candidateIds.map(id => isWevuOwnedModuleId(id))
    if (wevuOwnedCandidates.some(Boolean) && candidateIds.some((id, index) => (
      !wevuOwnedCandidates[index]
      && !isWevuRuntimeSupportModuleId(id)
      && isPackagedRuntimeModuleId(id)
    ))) {
      return 'weapp-vendors/common.js'
    }
  }
  for (const id of candidateIds) {
    const vendor = resolveWevuStableVendorFileName(id)
    if (vendor) {
      return vendor
    }
  }

  for (const id of candidateIds) {
    if (isWeappViteRuntimeModuleId(id)) {
      return 'weapp-vendors/weapp-vite-runtime.js'
    }

    const cleanedAbsoluteId = normalizeSharedPathCandidate(id)
    if (!path.isAbsolute(cleanedAbsoluteId)) {
      continue
    }

    const matched = cleanedAbsoluteId.match(REG_HASHED_DIST_CHUNK_ID)
    if (!matched) {
      continue
    }

    const baseName = matched[1]
    const packageToken = resolveDistChunkPackageToken(cleanedAbsoluteId)
    if (!baseName || !packageToken) {
      continue
    }

    REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.lastIndex = 0
    if (REG_REQUEST_GLOBAL_RUNTIME_VENDOR_ID.test(cleanedAbsoluteId) || packageToken.endsWith('web-apis')) {
      return `weapp-vendors/request-globals-${packageToken}-${baseName}.js`
    }

    const matchedChunk = {
      baseName,
      fileName: `weapp-vendors/${packageToken}-${baseName}.js`,
    }
    matchedChunks.push(matchedChunk)
    if (id === chunk.facadeModuleId) {
      facadeMatchedChunk = matchedChunk
    }
  }

  if (matchedChunks.length <= 1) {
    return matchedChunks[0]?.fileName
  }
  const packageTokens = new Set<string>()
  for (const { fileName } of matchedChunks) {
    const fileNameBase = fileName.replace(/^weapp-vendors\//, '').replace(/\.js$/, '')
    const packageToken = Object.keys(STABLE_HASHED_DIST_CHUNK_PRIORITY_BY_PACKAGE)
      .find(token => fileNameBase.startsWith(`${token}-`))
    if (packageToken) {
      packageTokens.add(packageToken)
    }
  }

  for (const packageToken of packageTokens) {
    const priorityBaseNames = STABLE_HASHED_DIST_CHUNK_PRIORITY_BY_PACKAGE[packageToken]
    for (const priorityBaseName of priorityBaseNames) {
      const matched = matchedChunks.find(chunk => (
        chunk.fileName === `weapp-vendors/${packageToken}-${priorityBaseName}.js`
      ))
      if (matched) {
        return matched.fileName
      }
    }
  }

  if (facadeMatchedChunk) {
    return facadeMatchedChunk.fileName
  }

  for (const priorityBaseName of STABLE_HASHED_DIST_CHUNK_PRIORITY) {
    const matched = matchedChunks.find(chunk => chunk.baseName === priorityBaseName)
    if (matched) {
      return matched.fileName
    }
  }

  if (matchedChunks[0]) {
    return matchedChunks[0].fileName
  }

  return undefined
}

function resolveStableHashedDistChunkName(
  chunk: { moduleIds?: string[] | readonly string[], facadeModuleId?: string | null },
) {
  return resolveStableHashedDistChunkFileName(chunk)?.replace(/\.js$/, '')
}

function isStableHashedDistChunkModule(id: string) {
  return !isResolvedGraphWrapper(id) && Boolean(resolveStableHashedDistChunkName({ facadeModuleId: id }))
}

function createSharedBuildResolver(
  configService: ConfigService,
  getSubPackageRoots: () => Iterable<string>,
) {
  const preserveModulesGroup = createPreserveModulesGroup(configService, getSubPackageRoots)
  const nodeModulesDeps: RegExp[] = [REG_NODE_MODULES_DIR]
  const commonjsHelpersDeps: RegExp[] = [REG_COMMONJS_HELPERS]
  const {
    sharedStrategy,
    forceDuplicatePatterns,
    sharedMode,
    sharedOverrides,
    sharedPathRoot,
  } = resolveSharedBuildChunksOptions(configService)
  const forceDuplicateTester = createForceDuplicateTester(forceDuplicatePatterns)
  const resolveSharedMode = createSharedModeResolver(sharedMode, sharedOverrides)
  const resolveSharedPath = createSharedPathResolver(configService, sharedPathRoot)

  const resolveAdvancedChunkName = createAdvancedChunkNameResolver({
    vendorsMatchers: [nodeModulesDeps, commonjsHelpersDeps],
    resolvePreservedName: (id, ctx) => preserveModulesGroup?.test(id)
      ? preserveModulesGroup.name(id, ctx)
      : undefined,
    relativeAbsoluteSrcRoot: configService.relativeAbsoluteSrcRoot,
    getSubPackageRoots,
    strategy: sharedStrategy,
    forceDuplicateTester,
    sharedMode,
    resolveSharedMode,
    resolveSharedPath,
  })

  const resolveSharedBuildChunkName: AdvancedChunkNameResolver = (id, ctx) => {
    // 包装模块没有物理包身份，但多消费者、动态消费和 take 仍由常规分块处理。
    if (isResolvedGraphWrapper(id)) {
      return resolveAdvancedChunkName(id, ctx)
    }
    if (isRequestGlobalsRuntimeModuleId(id)) {
      return REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME.replace(/\.js$/, '')
    }
    if (isWeappViteRuntimeModuleId(id)) {
      return 'weapp-vendors/weapp-vite-runtime'
    }
    if (configService.isDev) {
      const stableHashedDistChunkName = resolveStableHashedDistChunkName({
        facadeModuleId: id,
      })
      if (stableHashedDistChunkName) {
        return stableHashedDistChunkName
      }
    }
    return resolveAdvancedChunkName(id, ctx)
  }

  return { resolveAdvancedChunkName: resolveSharedBuildChunkName, preserveModulesGroup }
}

/**
 * 跨包共享分组的优先级：高于默认的分包内分组，低于 preserveModules 与 app prelude。
 *
 * Rolldown 分组默认 `includeDependenciesRecursively: true`。只被某个分包内多个页面引用的模块会得到
 * `<分包>/common` 名称，若它与跨包共享模块位于同一分组，会把后者一并收进该分包 chunk，覆盖其已解析的
 * 组合分包名称；其他分包随后只能整块复制这个分包 chunk。先由更高优先级的分组认领所有不属于单个分包的
 * 名称，分包内分组的依赖收集就不会再抢走它们。这里只认领带多个分包前缀的虚拟共享名称，
 * 主包 `common` 和 vendor 分组仍交给原有规则，避免递归收集时把独立的运行时 vendor 合并进去。
 */
export const CROSS_PACKAGE_SHARED_CHUNK_PRIORITY = 1
export const STABLE_VENDOR_CHUNK_PRIORITY = 2

function isCrossPackageSharedChunkName(name: string, subPackageRoots: string[]) {
  return name !== 'common'
    && !resolveSubPackagePrefix(name, subPackageRoots)
}

export function createSharedBuildOutput(
  configService: ConfigService,
  getSubPackageRoots: () => Iterable<string>,
  options: { runtime?: 'miniprogram' | 'web' } = {},
) {
  const nativeAppPreludeChunkEnabled = options.runtime !== 'web' && isNativeAppPreludeChunkEnabled(configService)
  const { resolveAdvancedChunkName, preserveModulesGroup } = createSharedBuildResolver(configService, getSubPackageRoots)

  const output = {
    codeSplitting: {
      groups: [
        ...(preserveModulesGroup ? [preserveModulesGroup] : []),
        {
          debugName: 'weapp-vite:stable-hashed-dist-chunk',
          priority: STABLE_VENDOR_CHUNK_PRIORITY,
          test: (id: string) => (configService.isDev || !configService.pluginOnly) && isStableHashedDistChunkModule(id),
          minShareCount: 1,
          minSize: 0,
          minModuleSize: 0,
          name: (
            id: string,
          ) => resolveStableHashedDistChunkName({ facadeModuleId: id })!,
        },
        ...(nativeAppPreludeChunkEnabled
          ? [{
              debugName: 'weapp-vite:web-runtime-app-prelude',
              priority: NATIVE_APP_PRELUDE_CHUNK_PRIORITY,
              test: (id: string) => id === WEB_RUNTIME_APP_PRELUDE_RESOLVED_ID,
              minShareCount: 1,
              minSize: 0,
              minModuleSize: 0,
              name: WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME.replace(/\.js$/, ''),
            }]
          : []),
        {
          debugName: 'weapp-vite:cross-package-shared-chunk',
          priority: CROSS_PACKAGE_SHARED_CHUNK_PRIORITY,
          name: (
            id: string,
            ctx: Parameters<typeof resolveAdvancedChunkName>[1],
          ) => {
            const name = resolveAdvancedChunkName(id, ctx)
            if (!name || !isCrossPackageSharedChunkName(name, [...getSubPackageRoots()])) {
              return undefined
            }
            return name
          },
        },
        {
          debugName: 'weapp-vite:advanced-chunk',
          name: (
            id: string,
            ctx: Parameters<typeof resolveAdvancedChunkName>[1],
          ) => resolveAdvancedChunkName(id, ctx),
        },
      ],
    },
    minifyInternalExports: false,
    chunkFileNames: (chunk: { name: string, moduleIds?: string[] | readonly string[], facadeModuleId?: string | null }) => {
      if (nativeAppPreludeChunkEnabled && chunk.name === WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME.replace(/\.js$/, '')) {
        return WEB_RUNTIME_APP_PRELUDE_CHUNK_FILE_BASENAME
      }
      if (isRequestGlobalsRuntimeChunk(chunk)) {
        return REQUEST_GLOBAL_RUNTIME_CHUNK_FILE_BASENAME
      }
      if (options.runtime !== 'web') {
        const namedStableVendorFileName = `${chunk.name}.js`
        if (isWevuStableVendorFileName(namedStableVendorFileName)) {
          return namedStableVendorFileName
        }
        const stableHashedDistChunkFileName = resolveStableHashedDistChunkFileName(chunk)
        if (stableHashedDistChunkFileName) {
          return stableHashedDistChunkFileName
        }
      }
      return resolveVirtualChunkFileName(chunk, configService.absoluteSrcRoot) ?? '[name].js'
    },
  }

  // `codeSplitting` is always enabled for shared chunk naming. Rolldown ignores
  // `inlineDynamicImports` with `codeSplitting` and prints a warning, so skip it.
  return output
}

export function createSharedBuildConfig(
  configService: ConfigService,
  scanService: ScanService,
): Partial<InlineConfig> {
  const output = createSharedBuildOutput(configService, () => scanService.subPackageMap.keys())
  const preserveEntrySignatures = configService.weappViteConfig?.chunks?.preserveModules?.length
    ? 'allow-extension' as const
    : undefined
  return {
    build: {
      rolldownOptions: {
        ...(preserveEntrySignatures ? { preserveEntrySignatures } : {}),
        output,
      },
    },
  }
}

export {
  createDualIdMatcher,
  createForceDuplicateTester,
  createSharedModeResolver,
  createSharedPathResolver,
  createStringOrRegExpMatcher,
  isRequestGlobalsRuntimeChunk,
  isRequestGlobalsRuntimeModuleId,
  isStableHashedDistChunkModule,
  isWeappViteRuntimeModuleId,
  normalizeSharedPathCandidate,
  resolveNodeModulesSharedPath,
  resolveSharedBuildChunksOptions,
  resolveSharedPathRoot,
  resolveStableHashedDistChunkFileName,
  resolveStableHashedDistChunkName,
}
