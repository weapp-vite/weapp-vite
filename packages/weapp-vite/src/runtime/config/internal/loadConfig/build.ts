import type { RolldownPluginOption } from 'rolldown'
import type { InlineConfig, PluginOption } from 'vite'
import type { MpPlatform } from '../../../../types'
import type { WevuRuntimeAliasMode } from '../../../packageAliases'
import type { LoadConfigResult } from '../../types'
import logger from '../../../../logger'
import { supportsMultiPlatformTarget } from '../../../../multiPlatform'
import { DEFAULT_MP_PLATFORM } from '../../../../platform'
import { resolveWeappViteTarget } from '../../../../runtimeTarget'
import { getProjectConfigFileName } from '../../../../utils'
import { createLibEntryFileNameResolver } from '../../../lib'
import { createLegacyEs5Plugin } from '../../legacyEs5'
import { getDefaultBuildTarget, isNonConcreteBuildTarget, sanitizeBuildTarget } from '../../targets'
import { formatProjectConfigPath, pluginMatchesName, resolveMultiPlatformConfig } from './shared'

export function resolveCliPlatformRuntime(cliPlatform?: string) {
  const target = resolveWeappViteTarget(cliPlatform)

  return {
    normalizedCliPlatform: target.platform ?? (target.runWeb ? target.label : undefined),
    isWebRuntime: target.runWeb && !target.runMini,
  }
}

export function resolveMultiPlatformProjectConfigHint(
  platform: MpPlatform,
  projectConfigRoot = 'config',
) {
  return `${projectConfigRoot}/${platform}/${getProjectConfigFileName(platform)}`
}

export function configureBuildAndPlugins(options: {
  config: InlineConfig
  pluginOnly: boolean
  wevuJsx?: boolean
  oxcRolldownPlugin: RolldownPluginOption<any> | undefined
  oxcVitePlugin: PluginOption | undefined
  injectBuiltinAliases: (config: InlineConfig, wevuRuntime?: WevuRuntimeAliasMode) => void
  resolvedLibConfig: LoadConfigResult['weappLib']
  cliPlatform?: string
  explicitPlatform?: boolean
  projectConfigPath?: string
  cwd: string
}) {
  const {
    config,
    oxcRolldownPlugin,
    oxcVitePlugin,
    injectBuiltinAliases,
    resolvedLibConfig,
    cliPlatform,
    projectConfigPath,
    cwd,
  } = options

  const buildConfig = config.build ?? (config.build = {})
  const runtime = resolveCliPlatformRuntime(cliPlatform)
  if (runtime.isWebRuntime) {
    injectBuiltinAliases(config, 'build')
    return {
      buildConfig,
      platform: DEFAULT_MP_PLATFORM,
      multiPlatform: resolveMultiPlatformConfig(config.weapp?.multiPlatform),
      ...runtime,
    }
  }
  const jsFormat = config.weapp?.jsFormat ?? 'cjs'
  const enableLegacyEs5 = config.weapp?.es5 === true
  if (enableLegacyEs5) {
    logger.warn('`weapp.es5` / `@swc/core` 降级方案已废弃，建议改为保持 `build.target >= es2020`，并在开发者工具中开启“将 JS 编译成 ES5”功能。')
  }

  if (resolvedLibConfig?.enabled && resolvedLibConfig.outDir) {
    buildConfig.outDir = resolvedLibConfig.outDir
  }

  if ('rollupOptions' in buildConfig) {
    delete (buildConfig as { rollupOptions?: unknown }).rollupOptions
  }

  if (enableLegacyEs5 && jsFormat !== 'cjs') {
    throw new Error('`weapp.es5` 仅支持在 `weapp.jsFormat` 为 "cjs" 时使用，请切换到 CommonJS 或关闭该选项。')
  }

  const originalTarget = buildConfig.target
  const targetInfo = sanitizeBuildTarget(originalTarget, { allowEs5: enableLegacyEs5 })
  if (enableLegacyEs5) {
    buildConfig.target = 'es2015'
  }
  else if (targetInfo.hasTarget && targetInfo.sanitized !== undefined) {
    const defaultTarget = getDefaultBuildTarget(config.weapp?.platform === 'web' ? undefined : config.weapp?.platform)
    const shouldUseDefaultForNonConcrete = Boolean(defaultTarget && isNonConcreteBuildTarget(originalTarget))
    buildConfig.target = shouldUseDefaultForNonConcrete ? defaultTarget : targetInfo.sanitized
  }
  else if (!targetInfo.hasTarget) {
    const defaultTarget = getDefaultBuildTarget(config.weapp?.platform === 'web' ? undefined : config.weapp?.platform)
    if (defaultTarget) {
      buildConfig.target = defaultTarget
    }
  }

  const rdOptions = buildConfig.rolldownOptions ?? (buildConfig.rolldownOptions = {})
  if (config.oxc !== false) {
    const oxcOptions = (config.oxc ?? {}) as Record<string, unknown>
    if (!Object.prototype.hasOwnProperty.call(oxcOptions, 'tsconfig')) {
      oxcOptions.tsconfig = false
    }
    if (
      config.esbuild !== false
      && (config.esbuild?.jsx === 'preserve' || (config.esbuild?.jsx === undefined && options.wevuJsx))
      && !Object.prototype.hasOwnProperty.call(oxcOptions, 'jsx')
    ) {
      oxcOptions.jsx = 'preserve'
    }
    // preserve 只保留 JSX，不保留类型。Wevu 必须先从 TSX 声明中提取宿主 props/emits。
    if (options.wevuJsx && oxcOptions.jsx === 'preserve' && oxcOptions.exclude === undefined) {
      oxcOptions.exclude = /\.[jt]sx(?:$|\?)/
    }
    config.oxc = oxcOptions as InlineConfig['oxc']
  }
  const rdTransform = (rdOptions.transform ?? {}) as Record<string, unknown>
  if (!Object.prototype.hasOwnProperty.call(rdTransform, 'tsconfig')) {
    rdTransform.tsconfig = false
  }
  rdOptions.transform = rdTransform
  if (
    config.weapp?.chunks?.preserveModules?.length
    && (rdOptions.preserveEntrySignatures === undefined
      || rdOptions.preserveEntrySignatures === 'exports-only')
  ) {
    rdOptions.preserveEntrySignatures = 'allow-extension'
  }
  else {
    rdOptions.preserveEntrySignatures ??= 'exports-only'
  }
  if (Array.isArray(rdOptions.output)) {
    rdOptions.output = rdOptions.output.map(output => ({ ...output, format: jsFormat }))
  }
  else {
    const output = rdOptions.output ?? (rdOptions.output = {})
    output.format = jsFormat
  }

  if (resolvedLibConfig?.enabled) {
    const entryFileNames = createLibEntryFileNameResolver(resolvedLibConfig)
    if (entryFileNames) {
      if (Array.isArray(rdOptions.output)) {
        rdOptions.output = rdOptions.output.map(output => ({ ...output, entryFileNames }))
      }
      else {
        const output = rdOptions.output ?? (rdOptions.output = {})
        output.entryFileNames = entryFileNames
      }
    }
  }

  const rawPlugins = rdOptions.plugins
  const pluginArray: RolldownPluginOption<any>[] = rawPlugins == null
    ? []
    : Array.isArray(rawPlugins)
      ? [...rawPlugins]
      : [rawPlugins]

  if (enableLegacyEs5) {
    const swcPluginName = 'weapp-runtime:swc-es5-transform'
    const hasSwcPlugin = pluginArray.some(plugin => pluginMatchesName(plugin, swcPluginName))
    if (!hasSwcPlugin) {
      pluginArray.push(createLegacyEs5Plugin())
    }
  }

  if (pluginArray.length > 0) {
    rdOptions.plugins = pluginArray
  }

  if (oxcRolldownPlugin) {
    const rd = buildConfig.rolldownOptions ?? (buildConfig.rolldownOptions = {})
    const raw = rd.plugins
    const arr: RolldownPluginOption<any>[] = raw == null ? [] : Array.isArray(raw) ? [...raw] : [raw]
    rd.plugins = arr.includes(oxcRolldownPlugin) ? arr : [oxcRolldownPlugin, ...arr]
  }

  const {
    normalizedCliPlatform,
    isWebRuntime,
  } = resolveCliPlatformRuntime(cliPlatform)
  injectBuiltinAliases(config, isWebRuntime ? 'build' : undefined)
  if (oxcVitePlugin) {
    // defu 可能借用 sourceConfig 的数组；内部插件只能注入本次规范化配置。
    config.plugins = [oxcVitePlugin, ...(config.plugins ?? [])]
  }

  const platform = config.weapp?.platform === 'web' ? DEFAULT_MP_PLATFORM : (config.weapp?.platform ?? DEFAULT_MP_PLATFORM)
  const multiPlatform = resolveMultiPlatformConfig(config.weapp?.multiPlatform)
  if (multiPlatform.enabled && !isWebRuntime && !normalizedCliPlatform && !options.explicitPlatform) {
    throw new Error('已开启 weapp.multiPlatform，请通过 weapp.platform 或 --platform 指定目标小程序平台，例如：weapp-vite dev -p weapp')
  }
  if (multiPlatform.enabled && !isWebRuntime && !supportsMultiPlatformTarget(multiPlatform, platform)) {
    throw new Error(`当前平台 "${platform}" 不在 weapp.multiPlatform.targets 配置中，可选平台：${multiPlatform.targets.join(', ')}`)
  }
  if (multiPlatform.enabled && !isWebRuntime && projectConfigPath) {
    const expectedPath = resolveMultiPlatformProjectConfigHint(
      platform as MpPlatform,
      multiPlatform.projectConfigRoot,
    )
    throw new Error(`已开启 weapp.multiPlatform，--project-config 不再支持，请使用 ${formatProjectConfigPath(cwd, expectedPath)}`)
  }

  return {
    buildConfig,
    platform,
    multiPlatform,
    normalizedCliPlatform,
    isWebRuntime,
  }
}
