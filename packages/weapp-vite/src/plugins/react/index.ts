import type { Plugin, ResolvedConfig } from 'vite'
import type { CompilerContext } from '../../context'
import type { WeappReactConfig } from '../../types'
import type { ReactEntryType, ReactRootRenderMode } from './entry'
import type { ReactPageEvent } from './pageEvents'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { transformWithOxc } from 'vite'
import { readFile as readFileCached } from '../utils/cache'
import { createViteResolverAdapter } from '../utils/viteResolverAdapter'
import { baseTemplate } from './baseTemplate'
import { injectReactEntryRegistration, resolveReactEntryType } from './entry'
import { validateNativeBridgeConfiguration } from './nativeBridge'
import { createReactPageEventAnalyzer } from './pageEvents'
import { isReactTransformSource, observeReactSourceInput } from './sourceInput'
import { compileStaticReactPage, hasNativeComponentBridge } from './staticTemplate/index'
import { ReactStaticTemplateUnsupportedError } from './staticTemplate/types'

export const REACT_PLUGIN_NAME = 'weapp-vite:react'

interface ReactTemplateAsset {
  entryName: string
  /** 入口模块自身默认导出组件，由编译器生成注册代码。 */
  autoEntry: boolean
  fileName: string
  nativeComponents: string[]
  source: string
}

interface CompiledReactSource {
  code: string
  template?: ReactTemplateAsset
  warning?: string
}

function removeSourceExtension(relativePath: string) {
  return relativePath.replace(/\.(?:jsx|tsx)$/, '')
}

/** 视图模块 `view.tsx` 的模板归属同目录的 `index` 入口。 */
function resolveTemplateOwnerName(relativePath: string) {
  return removeSourceExtension(relativePath).replace(/\/view$/, '/index')
}

function resolveTemplateOwner(ctx: CompilerContext, id: string, autoEntry: boolean) {
  const resolveName = autoEntry ? removeSourceExtension : resolveTemplateOwnerName
  return {
    entryName: resolveName(ctx.configService.relativeAbsoluteSrcRoot(id)),
    fileName: `${resolveName(ctx.configService.relativeOutputPath(id))}.wxml`,
  }
}

function isTemplateEntry(ctx: CompilerContext, entryName: string) {
  const entry = ctx.runtimeState?.build?.hmr?.entriesMap.get(entryName)
  return entry !== undefined && entry.type !== 'app'
}

function createDynamicTemplate(fileName: string) {
  const relative = path.posix.relative(path.posix.dirname(fileName), 'runtime/base.wxml')
  const importPath = relative.startsWith('.') ? relative : `./${relative}`
  return `<import src="${importPath}" />\n<template is="react_root" data="{{root:root}}" />`
}

/** 模板与注册代码来自同一次编译，页面 root 的渲染模式始终匹配输出的 WXML。 */
function compileReactSource(
  ctx: CompilerContext,
  config: { devWarnings: boolean, renderMode: 'auto' | 'dynamic' | 'static' },
  source: string,
  id: string,
  entryType: ReactEntryType | undefined,
  events: readonly ReactPageEvent[],
): CompiledReactSource {
  const cleanId = id.split('?', 1)[0]!
  if (entryType === 'app') {
    return { code: injectReactEntryRegistration(source, { type: 'app' }) }
  }
  const autoEntry = entryType === 'page'
  const register = (code: string, renderMode: ReactRootRenderMode) => autoEntry
    ? injectReactEntryRegistration(code, { type: 'page', events, renderMode })
    : code
  const template = { ...resolveTemplateOwner(ctx, cleanId, autoEntry), autoEntry, nativeComponents: [] }
  const createDynamic = (warning?: string): CompiledReactSource => ({
    code: register(source, 'tree'),
    template: { ...template, source: createDynamicTemplate(template.fileName) },
    warning,
  })

  if (config.renderMode === 'dynamic') {
    if (hasNativeComponentBridge(source)) {
      throw new Error(`[react] ${id} 使用了原生组件 bridge，renderMode: 'dynamic' 不支持自定义组件`)
    }
    return createDynamic()
  }
  try {
    const compiled = compileStaticReactPage(source, id, autoEntry ? 'default' : undefined)
    return {
      code: register(compiled.code, 'static-bindings'),
      template: { ...template, nativeComponents: compiled.nativeComponents, source: compiled.template },
    }
  }
  catch (error) {
    if (config.renderMode === 'static' || !(error instanceof ReactStaticTemplateUnsupportedError)) {
      throw error
    }
    return createDynamic(config.devWarnings
      ? `[react] dynamic island fallback for ${id}: ${error.message}`
      : undefined)
  }
}

function resolveReactConfig(value: boolean | WeappReactConfig | undefined): WeappReactConfig | undefined {
  if (!value) {
    return undefined
  }
  return value === true ? {} : value
}

export function isReactEnabled(ctx: CompilerContext) {
  return Boolean(resolveReactConfig(ctx.configService?.weappViteConfig?.react))
}

export function resolveReactConfigValue(value: boolean | WeappReactConfig | undefined) {
  const config = resolveReactConfig(value)
  if (!config) {
    return undefined
  }
  return {
    compiler: config.compiler ?? false,
    renderMode: config.renderMode ?? 'auto',
    devWarnings: config.devWarnings ?? true,
  } as const
}

export function isReactStaticTemplateSource(
  value: boolean | WeappReactConfig | undefined,
  id: string,
) {
  const config = resolveReactConfigValue(value)
  return Boolean(
    config
    && config.renderMode !== 'dynamic'
    && isReactTransformSource(id),
  )
}

async function transformWithSwc(source: string, id: string, compilationMode: 'infer' | 'syntax' | 'annotation' | 'all') {
  try {
    const { transform } = await import('@swc/core')
    const result = await transform(source, {
      filename: id,
      jsc: {
        parser: { syntax: 'typescript', tsx: true },
        target: 'es2020',
        transform: {
          react: { importSource: 'react', runtime: 'automatic' },
          reactCompiler: { compilationMode },
        },
      },
      module: { type: 'es6' },
      sourceMaps: true,
    })
    return { code: result.code, map: result.map }
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      fallback: true as const,
      warning: `[react] React Compiler transform failed for ${id}; falling back to Oxc: ${message}`,
    }
  }
}

export function createReactPlugin(ctx: CompilerContext): Plugin[] {
  const resolved = resolveReactConfigValue(ctx.configService?.weappViteConfig?.react)
  if (!resolved) {
    return []
  }
  let config: ResolvedConfig | undefined
  // 以源码为键：入口和同目录视图可以同时声明 `index.wxml`，在产物阶段再选择归属。
  const templates = new Map<string, ReactTemplateAsset>()
  const analyzePageEvents = createReactPageEventAnalyzer()
  function compileSource(
    source: string,
    id: string,
    entryType: ReactEntryType | undefined,
    events: readonly ReactPageEvent[],
    warn: (message: string) => void,
  ) {
    const { code, template, warning } = compileReactSource(ctx, resolved!, source, id, entryType, events)
    const sourceName = ctx.configService.relativeAbsoluteSrcRoot(id.split('?', 1)[0]!)
    if (template) {
      templates.set(sourceName, template)
    }
    else {
      templates.delete(sourceName)
    }
    if (warning) {
      warn(warning)
    }
    return code
  }
  async function refreshStaticTemplate(
    id: string,
    event: 'create' | 'delete' | 'update',
    warn: (message: string) => void,
  ) {
    if (!isReactStaticTemplateSource(resolved, id)) {
      return
    }
    const cleanId = id.split('?', 1)[0]!
    if (event === 'delete') {
      templates.delete(ctx.configService.relativeAbsoluteSrcRoot(cleanId))
      return
    }
    const source = await readFile(cleanId, 'utf8')
    // 这里只更新模板；注册代码和页面事件由随后的 transform 生成。
    compileSource(source, cleanId, resolveReactEntryType(ctx, source, cleanId), [], warn)
  }
  return [{
    name: REACT_PLUGIN_NAME,
    enforce: 'pre',
    configResolved(next) {
      config = next
    },
    async watchChange(id, change) {
      await refreshStaticTemplate(id, change.event, message => this.warn(message))
    },
    async handleHotUpdate(context) {
      await refreshStaticTemplate(context.file, 'update', message => this.warn(message))
    },
    transform: async function transformReact(source, id) {
      if (!isReactTransformSource(id)) {
        return null
      }
      observeReactSourceInput(ctx, source, id)

      const entryType = resolveReactEntryType(ctx, source, id)
      let events: ReactPageEvent[] = []
      if (entryType === 'page') {
        const resolver = createViteResolverAdapter(
          { resolve: (target, importer) => this.resolve(target, importer) },
          { readFile: readFileCached },
          { checkMtime: true },
        )
        events = await analyzePageEvents(source, id.split('?', 1)[0]!, resolver, message => this.warn(message))
      }
      const transformedSource = compileSource(source, id, entryType, events, message => this.warn(message))
      const useCompiler = resolved.compiler !== false
      if (useCompiler) {
        const compilerConfig = typeof resolved.compiler === 'object' ? resolved.compiler : {}
        const result = await transformWithSwc(
          transformedSource,
          id,
          compilerConfig.compilationMode ?? 'infer',
        )
        if (!result.fallback) {
          return result
        }
        if (resolved.devWarnings !== false) {
          this.warn(result.warning)
        }
      }

      return await transformWithOxc(transformedSource, id, {
        jsx: {
          importSource: 'react',
          runtime: 'automatic',
        },
        lang: 'tsx',
        sourcemap: Boolean(config?.command === 'serve'),
      })
    },
    generateBundle(_options, bundle) {
      const outputs = new Map<string, ReactTemplateAsset>()
      for (const template of templates.values()) {
        if (template.autoEntry || !outputs.get(template.fileName)?.autoEntry) {
          outputs.set(template.fileName, template)
        }
      }
      for (const [fileName, template] of outputs) {
        if (template.nativeComponents.length > 0) {
          validateNativeBridgeConfiguration(ctx, bundle, fileName, template.nativeComponents)
        }
        // 入口可能晚于自身源码的 transform 登记，因此在产物阶段判断归属。
        if (!isTemplateEntry(ctx, template.entryName)) {
          continue
        }
        const existing = bundle[fileName]
        if (existing?.type === 'asset') {
          existing.source = template.source
        }
        else {
          this.emitFile({ type: 'asset', fileName, source: template.source })
        }
      }
      if (resolved.renderMode !== 'static' && !bundle['runtime/base.wxml']) {
        this.emitFile({
          type: 'asset',
          fileName: 'runtime/base.wxml',
          source: baseTemplate,
        })
      }
    },
  }]
}
