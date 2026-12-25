import type { OutputAsset, OutputBundle, OutputChunk } from 'rolldown'
import type { Plugin } from 'vite'
import type { DynamicImportToken, RequireCallbackToken, RequireToken } from '../utils/ast'
import type { CorePluginState } from './helpers'
import { Buffer } from 'node:buffer'
import MagicString from 'magic-string'
import path from 'pathe'
import logger from '../../logger'
import { bindNativeAsyncOutput, replaceNativeAsyncDependencies, resetNativeAsyncDependencies } from '../../moduleGraph/nativeAsync'
import { resolveSubPackagePrefix } from '../../runtime/chunkStrategy/collector'
import { invalidateSharedChunkNames } from '../../runtime/chunkStrategy/state'
import { applyOutputChunkTransform } from '../../utils/outputChunk'
import { normalizeEncodedSourceMapLike } from '../../utils/sourcemap'
import { collectRequireTokens } from '../utils/ast'
import { resolveRelativeOutputFileNameWithExtension } from '../utils/outputFileName'
import { validateBundleComponentPlaceholders } from './componentPlaceholderValidation'
import { collectRequireAsyncChunkTargets, createRequireAsyncTargetMarker, rewriteRequireAsyncChunkPaths } from './requireAsyncTarget'

export { rewriteRequireAsyncChunkPaths } from './requireAsyncTarget'

const REQUIRE_ANALYSIS_FILTER_RE = /\.(?:[cm]?[jt]sx?|vue)(?:[?#].*)?$/
const URL_SUFFIX_RE = /[?#].*$/
// 只探测左括号或注释起始符；分隔符与表达式是否合法交给解析器判断。
const DYNAMIC_IMPORT_CALL_RE = /\bimport\s*[(/]/
// 排除组件中常见的 required 等属性，注释、类型参数和调用形式留给解析器判断。
const REQUIRE_IDENTIFIER_RE = /\brequire\b/
const NON_SCRIPT_BLOCK_TYPES = new Set(['style', 'template', 'json', 'custom'])

interface ResolvedAsyncDependency {
  fileName: string
  id: string
}

interface DependencyRewrite {
  end: number
  start: number
  value: string
}

interface RewriteAsyncDependenciesOptions {
  dependencyRewrites?: DependencyRewrite[]
  nativeImportTokens?: DynamicImportToken[]
  requireCallbackTokens?: RequireCallbackToken[]
}

interface NativeImportEligibilityOptions {
  dynamicImports: string
  importerPackageRoot: string
  independentTarget: boolean
  platform: string
  request: string
  targetPackageRoot: string
}

function cleanModuleId(id: string) {
  return id.replace(URL_SUFFIX_RE, '')
}

/**
 * 判断模块 ID 是否属于虚拟模块或非脚本子请求（如 Vue 样式/模板块、raw/url 资源），
 * 避免将其送入 JS/TS 语法分析。
 */
function shouldSkipRequireAnalysisModule(id: string) {
  if (id.startsWith('\0')) {
    return true
  }

  const queryStart = id.indexOf('?')
  if (queryStart === -1) {
    return false
  }

  const hashStart = id.indexOf('#', queryStart)
  const queryString = hashStart === -1 ? id.slice(queryStart + 1) : id.slice(queryStart + 1, hashStart)
  const params = new URLSearchParams(queryString)
  const blockType = params.get('type')
  if (params.has('weapp-vite-vue') && blockType !== 'script') {
    return true
  }
  if (blockType && NON_SCRIPT_BLOCK_TYPES.has(blockType)) {
    return true
  }
  if (params.has('raw') || params.has('url') || params.has('inline')) {
    return true
  }

  return false
}

/**
 * 根据 Rolldown 模块类型或文件路径后缀推导 AST 解析语言。
 */
function resolveRequireAnalysisLang(id: string, moduleType?: string) {
  if (moduleType === 'ts' || moduleType === 'tsx' || moduleType === 'jsx' || moduleType === 'js') {
    return moduleType
  }

  const cleanedId = cleanModuleId(id)
  if (/\.[cm]?tsx$/i.test(cleanedId)) {
    return 'tsx'
  }
  if (/\.[cm]?ts$/i.test(cleanedId)) {
    return 'ts'
  }
  if (/\.[cm]?jsx$/i.test(cleanedId)) {
    return 'jsx'
  }
  return 'js'
}

/**
 * 改写以 `OutputAsset` 形式发射的复制/本地化 JS 资产中的 `require.async` 路径标记，
 * 并在存在对应 `.map` 资产时同步组合源码映射。
 */
function rewriteRequireAsyncAsset(bundle: OutputBundle, asset: OutputAsset, analysis?: Map<string, string[]>) {
  const isStringSource = typeof asset.source === 'string'
  const source = typeof asset.source === 'string'
    ? asset.source
    : Buffer.from(asset.source).toString('utf8')
  const rewritten = rewriteRequireAsyncChunkPaths(source, asset.fileName)
  if (!rewritten) {
    return
  }

  const mapAsset = bundle[`${asset.fileName}.map`]
  let previousMap: ReturnType<typeof normalizeEncodedSourceMapLike> = null
  if (mapAsset?.type === 'asset') {
    try {
      const mapSource = typeof mapAsset.source === 'string'
        ? mapAsset.source
        : Buffer.from(mapAsset.source).toString('utf8')
      previousMap = normalizeEncodedSourceMapLike(JSON.parse(mapSource))
    }
    catch {
      previousMap = null
    }
  }

  const stagedChunk = {
    fileName: asset.fileName,
    code: source,
    map: previousMap,
  } as OutputChunk
  if (!applyOutputChunkTransform(stagedChunk, rewritten.code, rewritten.map)) {
    return
  }

  analysis?.set(asset.fileName, [...collectRequireAsyncChunkTargets(source)].sort())
  asset.source = isStringSource ? stagedChunk.code : Buffer.from(stagedChunk.code, 'utf8')
  if (mapAsset?.type === 'asset' && stagedChunk.map) {
    const serializedMap = JSON.stringify(stagedChunk.map)
    mapAsset.source = typeof mapAsset.source === 'string'
      ? serializedMap
      : Buffer.from(serializedMap, 'utf8')
  }
}

function resolveModulePackageRoot(
  id: string,
  relativeAbsoluteSrcRoot: (id: string) => string,
  subPackageRoots: string[],
) {
  return resolveSubPackagePrefix(
    relativeAbsoluteSrcRoot(cleanModuleId(id)),
    subPackageRoots,
  )
}

/**
 * 判断静态导入是否能安全交给微信普通分包的原生异步加载器。
 */
export function isNativeSubPackageImport(options: NativeImportEligibilityOptions) {
  return options.dynamicImports === 'native'
    && options.platform === 'weapp'
    && options.request.startsWith('.')
    && Boolean(options.targetPackageRoot)
    && options.targetPackageRoot !== options.importerPackageRoot
    && !options.independentTarget
}

export function rewriteAsyncDependencies(
  code: string,
  options: RewriteAsyncDependenciesOptions,
) {
  const {
    dependencyRewrites = [],
    nativeImportTokens = [],
    requireCallbackTokens = [],
  } = options

  if (
    dependencyRewrites.length === 0
    && nativeImportTokens.length === 0
    && requireCallbackTokens.length === 0
  ) {
    return null
  }

  const source = new MagicString(code)
  for (const token of requireCallbackTokens) {
    source.overwrite(token.callStart, token.start, 'void require.async(')
    source.overwrite(token.end, token.successCallbackStart, ').then(')
  }
  for (const token of nativeImportTokens) {
    source.overwrite(token.callStart, token.start, 'require.async(')
  }
  for (const rewrite of dependencyRewrites) {
    source.overwrite(rewrite.start, rewrite.end, JSON.stringify(rewrite.value))
  }

  return {
    code: source.toString(),
    map: source.generateMap({ hires: 'boundary' }),
  }
}

export function rewriteRequireCallbacks(code: string, tokens: RequireCallbackToken[]) {
  return rewriteAsyncDependencies(code, { requireCallbackTokens: tokens })
}

export function createRequireAnalysisPlugin(state: CorePluginState): Plugin {
  const { ctx, requireAsyncEmittedChunks } = state
  const { configService, scanService } = ctx
  const resolveDynamicImports = () => configService.weappViteConfig?.chunks?.dynamicImports ?? 'preserve'
  let warnedInlineFallback = false
  let removedTargets: Set<string> | undefined
  let addedTarget = false

  return {
    name: 'weapp-vite:post',
    enforce: 'post',

    buildStart: {
      order: 'pre',
      sequential: true,
      handler() {
        // classic 快照复用插件闭包；发射身份只属于当前原生构建，必须先于入口预加载重置。
        removedTargets = configService.isDev && requireAsyncEmittedChunks.size ? new Set(requireAsyncEmittedChunks) : undefined
        addedTarget = false
        requireAsyncEmittedChunks.clear()
        resetNativeAsyncDependencies(state)
        const dynamicImports = resolveDynamicImports()
        if (dynamicImports === 'inline' && state.buildTarget === 'app' && !warnedInlineFallback) {
          warnedInlineFallback = true
          logger.warn('`weapp.chunks.dynamicImports: "inline"` 已废弃，当前会回退为 `preserve`；请改用 `preserve`，或在微信分包场景使用 `native`。')
        }
      },
    },

    transform: {
      filter: {
        id: REQUIRE_ANALYSIS_FILTER_RE,
      },
      async handler(code, id, options) {
        if (shouldSkipRequireAnalysisModule(id)) {
          return null
        }
        try {
          const dynamicImports = resolveDynamicImports()
          // 标识符可能用 Unicode 转义拼写 require，不能仅按字面量排除。
          if (!REQUIRE_IDENTIFIER_RE.test(code) && !code.includes('\\u')
            && (dynamicImports !== 'native' || !DYNAMIC_IMPORT_CALL_RE.test(code))) {
            return {
              code,
              map: null,
              meta: { requireAsyncDependencies: [] },
            }
          }
          // bundled-dev 的原生转换可以晚于 JS hook，按当前模块语言分析原始源码。
          const lang = resolveRequireAnalysisLang(id, options?.moduleType)
          const ast = this.parse(code, { lang })
          const {
            dynamicImportTokens,
            requireCallbackTokens,
            requireTokens,
          } = collectRequireTokens(ast)
          const dependencyRewrites: DependencyRewrite[] = []
          const nativeImportTokens: DynamicImportToken[] = []
          const resolvedDependencies: ResolvedAsyncDependency[] = []
          const resolveDependency = async (token: RequireToken | DynamicImportToken) => {
            if (!token.value.startsWith('.') || shouldSkipRequireAnalysisModule(token.value)) {
              return null
            }

            const absoluteRequest = path.resolve(path.dirname(cleanModuleId(id)), token.value)
            const resolved = await this.resolve(absoluteRequest, id)
            if (!resolved || resolved.external || shouldSkipRequireAnalysisModule(resolved.id)) {
              return null
            }

            const resolvedId = cleanModuleId(resolved.id)
            const fileName = resolveRelativeOutputFileNameWithExtension(configService, resolvedId, '.js')
            return {
              dependency: {
                fileName,
                id: resolvedId,
              },
              specifier: createRequireAsyncTargetMarker(fileName),
            }
          }

          for (const token of requireTokens) {
            const resolved = await resolveDependency(token)
            if (!resolved) {
              continue
            }
            dependencyRewrites.push({
              end: token.end,
              start: token.start,
              value: resolved.specifier,
            })
            resolvedDependencies.push(resolved.dependency)
          }

          if (dynamicImports === 'native' && configService.platform === 'weapp' && dynamicImportTokens.length > 0) {
            const subPackageRoots = [...scanService.subPackageMap.keys()]
              .filter(Boolean)
              .sort((left, right) => right.length - left.length)
            const importerPackageRoot = resolveModulePackageRoot(id, configService.relativeAbsoluteSrcRoot, subPackageRoots)
            for (const token of dynamicImportTokens) {
              const resolved = await resolveDependency(token)
              if (!resolved) {
                continue
              }

              const targetPackageRoot = resolveModulePackageRoot(
                resolved.dependency.id,
                configService.relativeAbsoluteSrcRoot,
                subPackageRoots,
              )
              if (!isNativeSubPackageImport({
                dynamicImports,
                importerPackageRoot,
                independentTarget: scanService.independentSubPackageMap.has(targetPackageRoot),
                platform: configService.platform,
                request: token.value,
                targetPackageRoot,
              })) {
                continue
              }

              dependencyRewrites.push({
                end: token.end,
                start: token.start,
                value: resolved.specifier,
              })
              nativeImportTokens.push(token)
              resolvedDependencies.push(resolved.dependency)
            }
          }

          const rewritten = rewriteAsyncDependencies(code, {
            dependencyRewrites,
            nativeImportTokens,
            requireCallbackTokens,
          })

          return {
            code: rewritten?.code ?? code,
            ...(rewritten ? {} : { ast }),
            map: rewritten?.map ?? null,
            meta: { requireAsyncDependencies: resolvedDependencies },
          }
        }
        catch (error) {
          logger.error(error)
        }
      },
    },

    buildEnd() {
      // 入口集合变化会同时改变传递依赖的包归属；普通增量仍复用稳定名称。
      if (addedTarget || removedTargets?.size) {
        invalidateSharedChunkNames()
      }
      removedTargets = undefined
    },

    generateBundle(_options, bundle) {
      const outputBundle = bundle as OutputBundle
      const analysis = ctx.runtimeState?.build?.output?.analysisNativeImports
      for (const output of Object.values(outputBundle)) {
        if (output?.type === 'chunk') {
          const chunk = output as OutputChunk
          const rewritten = rewriteRequireAsyncChunkPaths(chunk.code, chunk.fileName)
          if (!rewritten) {
            continue
          }

          analysis?.set(chunk.fileName, [...collectRequireAsyncChunkTargets(chunk.code)].sort())
          applyOutputChunkTransform(chunk, rewritten.code, rewritten.map)
        }
        else if (output?.type === 'asset' && output.fileName.endsWith('.js')) {
          rewriteRequireAsyncAsset(outputBundle, output as OutputAsset, analysis)
        }
      }

      const buildTarget = state.buildTarget ?? ctx.currentBuildTarget
      if (buildTarget !== 'plugin' && configService.platform === 'weapp') {
        const subPackages = Array.from(scanService?.subPackageMap?.keys() ?? [])
          .filter(Boolean)
          .map(root => ({
            root,
            independent: scanService?.independentSubPackageMap?.has(root) ?? false,
          }))
        const diagnostics = validateBundleComponentPlaceholders(outputBundle, {
          platform: configService.platform,
          subPackages,
        })
        for (const diagnostic of diagnostics) {
          logger.warn(diagnostic.message)
        }
      }
    },

    async moduleParsed(moduleInfo) {
      const dependencies = moduleInfo.meta.requireAsyncDependencies as ResolvedAsyncDependency[]
      if (!Array.isArray(dependencies) || !dependencies.length) {
        return
      }

      // 发射按目标去重，依赖按调用方登记；多个分包可异步访问同一入口。
      replaceNativeAsyncDependencies(state, moduleInfo.id, dependencies.map(dependency => dependency.id))
      for (const dependency of dependencies) {
        if (requireAsyncEmittedChunks.has(dependency.id)) {
          continue
        }

        requireAsyncEmittedChunks.add(dependency.id)
        try {
          const target = await this.load({ id: dependency.id })
          this.emitFile({
            type: 'chunk',
            id: dependency.id,
            fileName: dependency.fileName,
            preserveSignature: 'exports-only',
          })
          bindNativeAsyncOutput(state, dependency.id, target.meta, dependency.fileName)
          if (configService.isDev && !removedTargets?.delete(dependency.id)) {
            addedTarget = true
          }
        }
        catch (error) {
          requireAsyncEmittedChunks.delete(dependency.id)
          replaceNativeAsyncDependencies(state, moduleInfo.id, [])
          throw error
        }
      }
    },
  }
}
