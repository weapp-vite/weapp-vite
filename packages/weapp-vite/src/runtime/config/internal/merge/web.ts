import type { WeappWebPluginOptions } from '@weapp-vite/web/plugin'
import type { InlineConfig, PluginOption } from 'vite'
import type { MutableCompilerContext } from '../../../../context'
import type { ReExportResolutionCache } from '../../../../utils/reExport'
import type { WevuRuntimeAliasMode } from '../../../packageAliases'
import type { ConfigService, ResolvedWeappWebConfig } from '../../types'
import { readFile } from 'node:fs/promises'
import { WEAPP_VITE_RUNTIME_VIRTUAL_ID } from '@weapp-core/constants'
import { defu } from '@weapp-core/shared'
import { createBabelBackendLoader } from '@weapp-vite/ast/babelLoader'
import { resolveWeappAutoRoutesConfig } from '../../../../autoRoutesConfig'
import { applyWeappViteHostMeta } from '../../../../pluginHost'
import { autoRoutes } from '../../../../plugins/autoRoutes'
import { markOwnedPlugin, markOwnedPlugins } from '../../../../plugins/ownedInstances'
import { createPackageImportsQueryPlugin } from '../../../../plugins/packageImports'
import {
  createSelectedRuntimeProviderPlugin,
  resolveRuntimeProvider,
  resolveRuntimeProviderHmrFooter,
} from '../../../../runtimeProviders'
import { resolveReExportedName } from '../../../../utils/reExport'
import { normalizePreserveModulesRolldownOptions } from '../../../preserveModules'
import { resolvePollingWatchOptions } from '../../../watch/options'
import { stripRollupOptions } from './inline'

const loadWebPlugin = createBabelBackendLoader(() => import('@weapp-vite/web/plugin'))

interface MergeWebOptions {
  ctx?: MutableCompilerContext
  configService?: ConfigService
  config: InlineConfig
  web: ResolvedWeappWebConfig | undefined
  mode: string
  isDev: boolean
  applyRuntimePlatform: (runtime: 'miniprogram' | 'web') => void
  injectBuiltinAliases: (config: InlineConfig, wevuRuntime?: WevuRuntimeAliasMode) => void
  getDefineImportMetaEnv: () => Record<string, any>
  uniApp?: false | { include: string[] }
  autoImportResolvers?: WeappWebPluginOptions['__autoImportResolvers']
  resolveAppConfig?: WeappWebPluginOptions['__resolveAppConfig']
}

export function mergeWebPlugins(
  rawPlugins: InlineConfig['plugins'],
  webPlugin: PluginOption,
  runtimeProviderPlugin?: PluginOption,
  internalPlugins: PluginOption[] = [],
): InlineConfig['plugins'] {
  // Vite 会解析 Promise 插件；等待适配器后再按真实插件名去重，保持既有排序。
  if (webPlugin instanceof Promise) {
    return [webPlugin.then(plugin => mergeWebPlugins(rawPlugins, plugin, runtimeProviderPlugin, internalPlugins))] as InlineConfig['plugins']
  }
  const remaining: PluginOption[] = []
  const ownedPluginNames = new Set(
    [webPlugin, runtimeProviderPlugin, ...internalPlugins]
      .map(option => option && typeof option === 'object' && 'name' in option ? option.name : undefined)
      .filter((name): name is string => typeof name === 'string'),
  )
  const collect = (option: PluginOption | undefined) => {
    if (!option) {
      return
    }
    if (Array.isArray(option)) {
      option.forEach(item => collect(item))
      return
    }
    if (typeof option === 'object'
      && option !== null
      && 'name' in option
      && typeof option.name === 'string'
      && ownedPluginNames.has(option.name)) {
      return
    }
    remaining.push(option)
  }

  if (Array.isArray(rawPlugins)) {
    rawPlugins.forEach(entry => collect(entry))
  }
  else if (rawPlugins) {
    collect(rawPlugins)
  }

  return [runtimeProviderPlugin, webPlugin, ...internalPlugins, ...remaining].filter(Boolean) as InlineConfig['plugins']
}

export function mergeWeb(options: MergeWebOptions, ...configs: Partial<InlineConfig | undefined>[]) {
  const {
    config,
    mode,
    isDev,
    applyRuntimePlatform,
    injectBuiltinAliases,
    getDefineImportMetaEnv,
  } = options

  const web = options.web
  if (!web?.enabled) {
    return undefined
  }

  applyRuntimePlatform('web')

  const inline = defu<InlineConfig, (InlineConfig | undefined)[]>(
    config,
    web.userConfig,
    ...configs,
    {
      root: web.root,
      mode,
      configFile: false,
      define: getDefineImportMetaEnv(),
      build: {
        outDir: web.outDir,
        emptyOutDir: !isDev,
      },
    },
  )
  stripRollupOptions(inline)
  if (options.configService) {
    normalizePreserveModulesRolldownOptions(options.configService, inline.build?.rolldownOptions as Record<string, unknown> ?? (inline.build!.rolldownOptions = {}))
  }

  inline.root = web.root
  inline.configFile = false

  if (isDev) {
    const requestedWatch = [config, web.userConfig, ...configs].find(source => source?.server?.watch !== undefined)?.server?.watch
    // 使用 Vite 原生写入稳定分支，避免内置 watcher 的前沿节流丢失快速恢复保存。
    // 保留显式关闭和用户选项；复制配置，避免修改调用方持有的对象。
    inline.server = {
      ...inline.server,
      watch: requestedWatch === null
        ? null
        : {
            ...inline.server?.watch,
            // Vite 的 macOS watcher 在读取环境变量前选择 FSEvents，必须提前归一化后端选项。
            ...resolvePollingWatchOptions({ inlineConfig: inline }),
            awaitWriteFinish: inline.server?.watch?.awaitWriteFinish ?? { stabilityThreshold: 50, pollInterval: 10 },
          },
    }
  }

  const runtimeProvider = resolveRuntimeProvider('web', 'web')
  const runtimeProviderPlugin = markOwnedPlugin(createSelectedRuntimeProviderPlugin(runtimeProvider, isDev))
  const componentExports: ReExportResolutionCache = new Map()
  const webPlugin = loadWebPlugin().then(({ weappWebPlugin }) => markOwnedPlugins(weappWebPlugin({
    ...web.pluginOptions,
    __uniApp: options.uniApp || undefined,
    __autoImportResolvers: options.autoImportResolvers,
    __resolveComponentExport: (file, name, resolveId) => resolveReExportedName(file, name, {
      cache: componentExports,
      resolveId,
      readFile: id => readFile(id, 'utf8'),
    }),
    __resolveAppConfig: options.resolveAppConfig,
    __runtimeProvider: {
      moduleId: WEAPP_VITE_RUNTIME_VIRTUAL_ID,
      hmrAcceptCode: resolveRuntimeProviderHmrFooter(runtimeProvider),
    },
  })))
  const autoRoutesPlugins = options.ctx
    && !options.configService?.weappLibConfig?.enabled
    && resolveWeappAutoRoutesConfig(options.configService?.weappViteConfig?.autoRoutes).enabled
    ? autoRoutes(options.ctx)
    : []
  inline.plugins = mergeWebPlugins(inline.plugins, webPlugin, runtimeProviderPlugin, markOwnedPlugins([createPackageImportsQueryPlugin(), ...autoRoutesPlugins]))

  inline.build ??= {}
  inline.build.outDir = web.outDir
  inline.build.emptyOutDir ??= !isDev

  applyWeappViteHostMeta(inline, 'web', 'web')
  inline.define = defu(inline.define, getDefineImportMetaEnv())
  injectBuiltinAliases(inline, 'build')

  // `weapp-vite/runtime` is a public compatibility entry used by native
  // pages. In the Web target it must enter the selected runtime provider,
  // otherwise package resolution loads the native-only implementation first.
  const runtimeAlias = {
    find: 'weapp-vite/runtime',
    replacement: WEAPP_VITE_RUNTIME_VIRTUAL_ID,
  }
  inline.resolve ??= {}
  const aliases = inline.resolve.alias
  if (Array.isArray(aliases)) {
    inline.resolve!.alias = [
      runtimeAlias,
      ...aliases.filter(alias => !(typeof alias === 'object' && alias !== null && 'find' in alias && alias.find === runtimeAlias.find)),
    ]
  }
  else {
    inline.resolve!.alias = [
      runtimeAlias,
      ...Object.entries(aliases ?? {})
        .filter(([find]) => find !== runtimeAlias.find)
        .map(([find, replacement]) => ({ find, replacement })),
    ]
  }

  return inline
}
