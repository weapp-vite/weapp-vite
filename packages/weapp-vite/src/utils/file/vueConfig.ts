import type { MutableCompilerContext } from '../../context'
import type { AutoRoutesInlineSnapshot } from './autoRoutes'
import process from 'node:process'
import { fs } from '@weapp-core/shared/fs'
import { recursive as mergeRecursive } from 'merge'
import path from 'pathe'
import { parse } from 'vue/compiler-sfc'
import { readCompilerSourceSnapshotInput } from '../../plugins/utils/sourceSnapshot/registry'
import { hasAutoRoutesMacroImport, inlineAutoRoutesImports, resolveAutoRoutesInlineSnapshot } from './autoRoutes'

// 仅读取配置宏时没有 Babel 转换插件。由实际的 JSX、Web 或脚本转换入口负责加载后端。
let pendingCompiler: Promise<typeof import('wevu/compiler')> | undefined
function loadVueCompiler() {
  return pendingCompiler ??= import('wevu/compiler').catch((error) => {
    pendingCompiler = undefined
    throw error
  })
}

const vueConfigCache = new Map<string, {
  config?: Record<string, any>
  autoRoutesSignature?: string
  fileMtimeMs?: number
  dependencies: string[]
  dependencyMtimeMs: Map<string, number>
}>()
const contextConfigCaches = new WeakMap<MutableCompilerContext, typeof vueConfigCache>()
const configMtimeInFlight = new Map<string, Promise<number | undefined>>()
const NODE_MODULES_RE = /[\\/]node_modules[\\/]/
const JSON_MACRO_HINT_RE = /\bdefine(?:App|Page|Component|Sitemap|Theme)Json\s*\(/

export interface VueStaticConfigFacts {
  readonly source: string
  readonly config?: Record<string, any>
}

interface VueStaticConfigCache {
  get: (filename: string) => VueStaticConfigFacts | undefined
  set: (filename: string, facts: VueStaticConfigFacts) => unknown
  delete: (filename: string) => unknown
}

interface ExtractConfigFromVueOptions {
  compilerContext?: MutableCompilerContext
  readSource?: () => Promise<string | undefined>
  source?: string
  force?: boolean
  staticConfigCache?: VueStaticConfigCache
}

function freezeJsonValue<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      freezeJsonValue(child)
    }
    Object.freeze(value)
  }
  return value
}

function getMtimeCached(filePath: string) {
  const pending = configMtimeInFlight.get(filePath)
  if (pending) {
    return pending
  }
  const next = fs.stat(filePath)
    .then(stat => stat.mtimeMs)
    .catch(() => undefined)
    .finally(() => {
      configMtimeInFlight.delete(filePath)
    })
  configMtimeInFlight.set(filePath, next)
  return next
}

async function isVueConfigCacheValid(vueFilePath: string, cache: {
  fileMtimeMs?: number
  dependencies: string[]
  dependencyMtimeMs: Map<string, number>
}) {
  const nextMtime = await getMtimeCached(vueFilePath)
  if (nextMtime === undefined || cache.fileMtimeMs === undefined) {
    return false
  }
  if (nextMtime !== cache.fileMtimeMs) {
    return false
  }
  if (cache.dependencies.length === 0) {
    return true
  }
  for (const dep of cache.dependencies) {
    const nextDepMtime = await getMtimeCached(dep)
    const cachedDepMtime = cache.dependencyMtimeMs.get(dep)
    if (nextDepMtime === undefined || cachedDepMtime === undefined || nextDepMtime !== cachedDepMtime) {
      return false
    }
  }
  return true
}

/**
 * 从 .vue 文件中提取 <json> 块的内容
 * @param vueFilePath .vue 文件的路径
 * @returns 提取的配置对象，如果不存在或解析失败则返回 undefined
 */
export async function extractConfigFromVue(
  vueFilePath: string,
  options?: ExtractConfigFromVueOptions,
): Promise<Record<string, any> | undefined> {
  try {
    const context = options?.compilerContext
    const hasExplicitSource = options?.source !== undefined || options?.readSource !== undefined
    let snapshotSource: string | undefined
    if (!hasExplicitSource && context?.configService) {
      snapshotSource = readCompilerSourceSnapshotInput(context.configService, vueFilePath)
    }
    // 固定输入不能复用或覆盖磁盘缓存，避免连续保存时串用不同代际的配置。
    const useDiskCache = !hasExplicitSource && snapshotSource === undefined
    const cache = context ? contextConfigCaches.get(context) ?? new Map() : vueConfigCache
    if (context) {
      contextConfigCaches.set(context, cache)
    }
    const cached = options?.force || !useDiskCache ? undefined : cache.get(vueFilePath)
    let autoRoutesInline: AutoRoutesInlineSnapshot | undefined
    if (cached?.autoRoutesSignature !== undefined) {
      autoRoutesInline = await resolveAutoRoutesInlineSnapshot(context)
    }
    if (cached && (cached.autoRoutesSignature === undefined || cached.autoRoutesSignature === JSON.stringify(autoRoutesInline))
      && await isVueConfigCacheValid(vueFilePath, cached)) {
      return cached.config
    }

    const content = options?.source ?? (
      options?.readSource
        ? await options.readSource()
        : snapshotSource ?? await fs.readFile(vueFilePath, 'utf-8')
    )
    if (content === undefined) {
      options?.staticConfigCache?.delete(vueFilePath)
      return undefined
    }
    const staticFacts = options?.force ? undefined : options?.staticConfigCache?.get(vueFilePath)
    if (staticFacts?.source === content) {
      return staticFacts.config === undefined ? undefined : structuredClone(staticFacts.config)
    }
    options?.staticConfigCache?.delete(vueFilePath)
    const { descriptor, errors } = parse(content, { filename: vueFilePath })

    if (errors.length > 0) {
      return undefined
    }

    const mergedConfig: Record<string, any> = {}
    const macroDependencies: string[] = []
    let hasJsonParseError = false
    const jsonBlocks = descriptor.customBlocks.filter(block => block.type === 'json')
    if (jsonBlocks.length) {
      const { parse: parseJson } = await import('comment-json')
      for (const block of jsonBlocks) {
        try {
          const lang = (block.lang || 'json').toLowerCase()
          if (lang === 'json' || lang === 'jsonc' || lang === 'json5' || lang === 'txt') {
            const config = parseJson(block.content, undefined, true)
            if (config && typeof config === 'object' && !Array.isArray(config)) {
              Object.assign(mergedConfig, config)
            }
            continue
          }
        }
        catch {
          hasJsonParseError = true
          // 忽略解析错误
        }
      }
    }

    const setupContent = descriptor.scriptSetup?.content
    const hasMacroHint = typeof setupContent === 'string'
      && JSON_MACRO_HINT_RE.test(setupContent)
    let hasStaticMacroConfig = false

    if (hasMacroHint) {
      const { extractJsonMacroFromScriptSetup } = await loadVueCompiler()
      try {
        const preambleContent = descriptor.script?.content
        // 普通 JSON 宏不依赖路由扫描，也不应触及其他编译上下文的支持文件。
        autoRoutesInline = hasAutoRoutesMacroImport(setupContent)
          || (preambleContent !== undefined && hasAutoRoutesMacroImport(preambleContent))
          ? autoRoutesInline ?? await resolveAutoRoutesInlineSnapshot(options?.compilerContext)
          : undefined
        const macroEvalPreamble = preambleContent && autoRoutesInline
          ? inlineAutoRoutesImports(preambleContent, autoRoutesInline)
          : preambleContent
        const macroEvalContent = autoRoutesInline
          ? inlineAutoRoutesImports(setupContent, autoRoutesInline)
          : setupContent
        const extracted = await extractJsonMacroFromScriptSetup(
          macroEvalContent,
          vueFilePath,
          descriptor.scriptSetup?.lang,
          {
            preambleContent: macroEvalPreamble,
          },
        )
        if (extracted.dependencies?.length) {
          macroDependencies.push(...extracted.dependencies)
        }
        if (extracted.config && typeof extracted.config === 'object' && !Array.isArray(extracted.config)) {
          mergeRecursive(mergedConfig, extracted.config)
        }
        hasStaticMacroConfig = extracted.isStatic === true
      }
      catch (error) {
        if (jsonBlocks.length === 0) {
          throw error
        }
      }
    }

    const hasConfig = Object.keys(mergedConfig).length > 0
    // 仅共享普通 JSON 或编译器证明的纯字面量宏；不能把空依赖列表当作静态证明。
    if ((!hasMacroHint || hasStaticMacroConfig) && !hasJsonParseError) {
      options?.staticConfigCache?.set(vueFilePath, Object.freeze({
        source: content,
        config: hasConfig ? freezeJsonValue(structuredClone(mergedConfig)) : undefined,
      }))
    }
    if (useDiskCache) {
      const normalizedDependencies = [...new Set(
        macroDependencies
          .filter(dep => dep && !NODE_MODULES_RE.test(dep))
          .map(dep => path.normalize(dep)),
      )]
      const dependencyMtimeMs = new Map<string, number>()
      await Promise.all(
        normalizedDependencies.map(async (dep) => {
          const mtime = await getMtimeCached(dep)
          if (mtime !== undefined) {
            dependencyMtimeMs.set(dep, mtime)
          }
        }),
      )
      const fileMtimeMs = await getMtimeCached(vueFilePath)
      cache.set(vueFilePath, {
        config: hasConfig ? mergedConfig : undefined,
        autoRoutesSignature: autoRoutesInline && JSON.stringify(autoRoutesInline),
        fileMtimeMs,
        dependencies: normalizedDependencies,
        dependencyMtimeMs,
      })
    }

    return hasConfig ? mergedConfig : undefined
  }
  catch (error) {
    options?.staticConfigCache?.delete(vueFilePath)
    if (process.env.__WEAPP_VITE_DEBUG_VUE_CONFIG__) {
      // eslint-disable-next-line no-console
      console.error('[extractConfigFromVue] failed:', vueFilePath, error)
    }
    return undefined
  }
}
