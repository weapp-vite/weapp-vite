import type { Plugin, ResolvedConfig } from 'vite'
import type { CompilerContext } from '../../context'
import type { WeappReactConfig } from '../../types'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { transformWithOxc } from 'vite'
import { baseTemplate } from './baseTemplate'
import { validateNativeBridgeConfiguration } from './nativeBridge'
import { isReactTransformSource, observeReactSourceInput } from './sourceInput'
import { compileStaticReactPage, hasNativeComponentBridge } from './staticTemplate/index'
import { ReactStaticTemplateUnsupportedError } from './staticTemplate/types'

export const REACT_PLUGIN_NAME = 'weapp-vite:react'

interface ReactTemplateAsset {
  entryName: string
  nativeComponents: string[]
  source: string
}

/** 视图模块 `view.tsx` 的模板归属同目录的 `index` 入口。 */
function resolveTemplateOwnerName(relativePath: string) {
  return relativePath
    .replace(/\.(?:jsx|tsx)$/, '')
    .replace(/\/view$/, '/index')
}

function resolveTemplateOwner(ctx: CompilerContext, id: string) {
  const cleanId = id.split('?', 1)[0] ?? id
  return {
    entryName: resolveTemplateOwnerName(ctx.configService.relativeAbsoluteSrcRoot(cleanId)),
    fileName: `${resolveTemplateOwnerName(ctx.configService.relativeOutputPath(cleanId))}.wxml`,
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
  const reactConfig = resolved

  let config: ResolvedConfig | undefined
  const templates = new Map<string, ReactTemplateAsset>()
  async function refreshStaticTemplate(
    id: string,
    event: 'create' | 'delete' | 'update',
    warn: (message: string) => void,
  ) {
    if (!isReactStaticTemplateSource(reactConfig, id)) {
      return
    }
    const cleanId = id.split('?', 1)[0] ?? id
    const { entryName, fileName } = resolveTemplateOwner(ctx, cleanId)
    if (event === 'delete') {
      templates.delete(fileName)
      return
    }
    try {
      const source = await readFile(cleanId, 'utf8')
      const compiled = compileStaticReactPage(source, cleanId)
      templates.set(fileName, {
        entryName,
        nativeComponents: compiled.nativeComponents,
        source: compiled.template,
      })
    }
    catch (error) {
      if (reactConfig.renderMode === 'static' || !(error instanceof ReactStaticTemplateUnsupportedError)) {
        throw error
      }
      templates.set(fileName, {
        entryName,
        nativeComponents: [],
        source: createDynamicTemplate(fileName),
      })
      if (reactConfig.devWarnings && error instanceof Error) {
        warn(`[react] dynamic island fallback for ${cleanId}: ${error.message}`)
      }
    }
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

      let transformedSource = source
      const { entryName, fileName } = resolveTemplateOwner(ctx, id)
      if (resolved.renderMode === 'dynamic' && hasNativeComponentBridge(source)) {
        throw new Error(`[react] ${id} 使用了原生组件 bridge，renderMode: 'dynamic' 不支持自定义组件`)
      }
      if (resolved.renderMode !== 'dynamic') {
        try {
          const compiled = compileStaticReactPage(source, id)
          templates.set(fileName, {
            entryName,
            nativeComponents: compiled.nativeComponents,
            source: compiled.template,
          })
          transformedSource = compiled.code
        }
        catch (error) {
          if (resolved.renderMode === 'static' || !(error instanceof ReactStaticTemplateUnsupportedError)) {
            throw error
          }
          templates.set(fileName, {
            entryName,
            nativeComponents: [],
            source: createDynamicTemplate(fileName),
          })
          if (resolved.devWarnings && error instanceof Error) {
            this.warn(`[react] dynamic island fallback for ${id}: ${error.message}`)
          }
        }
      }
      else {
        templates.set(fileName, {
          entryName,
          nativeComponents: [],
          source: createDynamicTemplate(fileName),
        })
      }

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
      for (const [fileName, template] of templates) {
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
