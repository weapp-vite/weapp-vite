import type { InlineConfig, Plugin, PluginOption } from 'vite'
import type { MutableCompilerContext } from '../../../../context'
import type { SubPackageMetaValue } from '../../../../types'
import { vitePluginWeapp, WEAPP_VITE_CONTEXT_PLUGIN_NAME } from '../../../../plugins'
import { isWeappCompilerPlugin } from '../../../../plugins/compilerPlugin'
import { WEAPP_VITE_NPM_PRUNING_PLUGIN_NAME } from '../../../../runtime/buildPlugin/npmPruning'

const WEAPP_VITE_OUTPUT_FINALIZER_PLUGIN_NAME = 'weapp-vite:output-finalizer'
const WEAPP_VITE_ASSET_COPY_PLUGIN_NAME = 'weapp-vite:asset-copy'
const WEAPP_VITE_OUTPUT_PUBLICATION_PLUGIN_NAME = 'weapp-vite:output-publication'

export function normalizePluginOptions(option: PluginOption | PluginOption[] | undefined): PluginOption[] {
  const normalized: PluginOption[] = []
  if (!option) {
    return normalized
  }
  if (Array.isArray(option)) {
    for (const entry of option) {
      normalized.push(...normalizePluginOptions(entry))
    }
    return normalized
  }
  normalized.push(option)
  return normalized
}

function isNamedPlugin(option: PluginOption, name: string): option is Exclude<PluginOption, null | boolean | undefined> & { name: string } {
  return typeof option === 'object' && option !== null && 'name' in option && option.name === name
}

export function arrangePlugins(
  config: InlineConfig,
  ctx: MutableCompilerContext,
  subPackageMeta: SubPackageMetaValue | undefined,
) {
  const existing = normalizePluginOptions(config.plugins)
  const internal = normalizePluginOptions(vitePluginWeapp(ctx as any, subPackageMeta))
  const tsconfigPlugins: PluginOption[] = []
  const others: PluginOption[] = []
  const finalizers: PluginOption[] = []
  const assetCopies: PluginOption[] = []
  const publishers: PluginOption[] = []
  const sourceCompilers: PluginOption[] = []
  const outputCompilers: PluginOption[] = []
  const cssPlugins: PluginOption[] = []
  const coreOutputPlugins: PluginOption[] = []

  for (const entry of internal) {
    if (!entry) {
      continue
    }
    if (isNamedPlugin(entry, WEAPP_VITE_OUTPUT_FINALIZER_PLUGIN_NAME) || isNamedPlugin(entry, WEAPP_VITE_NPM_PRUNING_PLUGIN_NAME)) {
      finalizers.push(entry)
      continue
    }
    if (isNamedPlugin(entry, WEAPP_VITE_ASSET_COPY_PLUGIN_NAME)) {
      assetCopies.push(entry)
      continue
    }
    if (isNamedPlugin(entry, WEAPP_VITE_OUTPUT_PUBLICATION_PLUGIN_NAME)) {
      publishers.push(entry)
      continue
    }
    if (isWeappCompilerPlugin(entry, 'source')) {
      // 保持 source compiler 在用户插件之后、Vite CSS 之前消费内存源码。
      sourceCompilers.push(entry)
      continue
    }
    if (isWeappCompilerPlugin(entry, 'output')) {
      outputCompilers.push(entry)
      continue
    }
    if (isNamedPlugin(entry, 'weapp-vite:css')) {
      cssPlugins.push(entry)
      continue
    }
    if (isNamedPlugin(entry, 'weapp-vite:core-output') || isNamedPlugin(entry, 'weapp-vite:require-async-output')) {
      coreOutputPlugins.push(entry)
      continue
    }
    others.push(entry)
  }

  for (const entry of existing) {
    if (!entry) {
      continue
    }
    if (isNamedPlugin(entry, 'vite-tsconfig-paths')) {
      tsconfigPlugins.push(entry)
      continue
    }
    if (
      isNamedPlugin(entry, WEAPP_VITE_CONTEXT_PLUGIN_NAME)
      || isNamedPlugin(entry, WEAPP_VITE_OUTPUT_FINALIZER_PLUGIN_NAME)
      || isNamedPlugin(entry, WEAPP_VITE_NPM_PRUNING_PLUGIN_NAME)
      || isNamedPlugin(entry, WEAPP_VITE_OUTPUT_PUBLICATION_PLUGIN_NAME)
    ) {
      continue
    }
    others.push(entry)
  }

  const rolldownOptions = config.build?.rolldownOptions
  const legacyOutputPlugins: Plugin[] = []
  if (rolldownOptions && coreOutputPlugins.some(plugin => isNamedPlugin(plugin, 'weapp-vite:core-output'))) {
    const rolldownPlugins = normalizePluginOptions(rolldownOptions.plugins as PluginOption)
    const legacyEs5 = rolldownPlugins.find(plugin => isNamedPlugin(plugin, 'weapp-runtime:swc-es5-transform'))
    if (legacyEs5) {
      // Vite 在宿主插件之前注册 Rolldown 输入插件，降级需要看到核心收尾发射的脚本。
      rolldownOptions.plugins = rolldownPlugins.filter(plugin => plugin !== legacyEs5) as typeof rolldownOptions.plugins
      legacyOutputPlugins.push({ ...legacyEs5 as Plugin, enforce: 'post' })
    }
  }
  config.plugins = [...others, ...tsconfigPlugins, ...sourceCompilers, ...cssPlugins, ...coreOutputPlugins, ...legacyOutputPlugins, ...finalizers, ...assetCopies, ...outputCompilers, ...publishers]
}
