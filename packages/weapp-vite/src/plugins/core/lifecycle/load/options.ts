import type { ResolvedId } from 'rolldown'
import type { LogicalEntryType } from '../../../../moduleGraph/protocol'
import type { AppEntry } from '../../../../types'
import type { ResolveEntryPathOptions } from '../../../../utils/entryResolve'
import type { CorePluginState } from '../../helpers'
import { removeExtension, removeExtensionDeep } from '@weapp-core/shared'
import path from 'pathe'
import logger from '../../../../logger'
import { createLogicalEntryId } from '../../../../moduleGraph/protocol'
import { normalizeSourceId } from '../../../../moduleGraph/traversal'
import { getSelectedAutoRouteSource } from '../../../../runtime/autoRoutesPlugin/selection'
import { prepareIndependentOutputs } from '../../../../runtime/buildPlugin/independentPlan'
import { resolveRequestRuntimeOptions } from '../../../../runtime/config/internal/injectRequestGlobals'
import { createWebRuntimeNativeInject } from '../../../../runtime/config/internal/injectRequestGlobals/nativeInject'
import { resolveWeappLibEntries } from '../../../../runtime/lib'
import { findJsEntry, findVueEntry, normalizeAppJson } from '../../../../utils'
import { createCachedEntryResolveOptions, resolveEntryPath } from '../../../../utils/entryResolve'
import { createNativeImportMetaEnvDefines } from '../../../../utils/importMeta'
import { resolveRealpath, withRealpathScope } from '../../../../utils/realpathScope'
import { normalizeFsResolvedId } from '../../../../utils/resolvedId'
import { collectImportedVueComponents } from './importedComponents'

interface LogicalInputSource {
  input: string
  source?: string
  type: LogicalEntryType
}

async function collectMainLogicalInputs(state: CorePluginState, appEntry: AppEntry) {
  const { absoluteSrcRoot } = state.ctx.configService
  const appJson = normalizeAppJson(appEntry.json ?? {})
  const inputs: Record<string, LogicalInputSource> = {
    app: {
      input: appEntry.path,
      type: 'app',
    },
  }
  const candidates: Array<{ entry: string, type: LogicalEntryType }> = []
  for (const entry of appJson.pages ?? []) {
    candidates.push({ entry, type: 'page' })
  }
  for (const subPackage of [...appJson.subPackages ?? [], ...appJson.subpackages ?? []]) {
    if (subPackage.independent || typeof subPackage.root !== 'string') {
      continue
    }
    for (const entry of subPackage.pages ?? []) {
      candidates.push({ entry: path.join(subPackage.root, entry), type: 'page' })
    }
  }
  for (const entry of Object.values(appJson.usingComponents ?? {})) {
    if (typeof entry === 'string') {
      candidates.push({ entry, type: 'component' })
    }
  }
  if (appJson.tabBar?.custom) {
    candidates.push({ entry: 'custom-tab-bar/index', type: 'component' })
  }
  if (appJson.appBar) {
    candidates.push({ entry: 'app-bar/index', type: 'component' })
  }

  for (const entry of await collectImportedVueComponents(state, candidates)) {
    candidates.push({ entry, type: 'component' })
  }

  for (const { entry: rawEntry, type } of candidates) {
    if (!rawEntry || rawEntry.includes(':')) {
      continue
    }
    const name = removeExtensionDeep(rawEntry).replace(/^[/\\]+/, '')
    if (!name || inputs[name]) {
      continue
    }
    inputs[name] = {
      input: path.resolve(absoluteSrcRoot, rawEntry.replace(/^[/\\]+/, '')),
      source: rawEntry,
      type,
    }
  }
  return inputs
}

async function resolveLogicalInput(
  pluginContext: any,
  source: LogicalInputSource,
  importer?: string,
  entryResolveOptions?: ResolveEntryPathOptions,
) {
  const resolveSource = async (id: string, sourceImporter?: string) => {
    if (typeof pluginContext?.resolve !== 'function') {
      return undefined
    }
    const resolved = await pluginContext.resolve(id, sourceImporter)
    return resolved?.external ? undefined : resolved?.id
  }
  const resolvePhysicalEntry = async (id: string) => {
    const normalized = normalizeFsResolvedId(id)
    if (path.extname(normalized)) {
      return id
    }
    const localEntry = await resolveEntryPath(normalized, entryResolveOptions)
    if (!localEntry) {
      return undefined
    }
    return await resolveSource(localEntry, importer) ?? localEntry
  }

  // 在宿主的脚本优先 resolver 前补全入口；显式扩展名始终保留。
  const normalizedInput = normalizeFsResolvedId(source.input)
  const physicalInput = path.extname(normalizedInput)
    ? source.input
    : await resolveEntryPath(normalizedInput, entryResolveOptions) ?? source.input
  const primaryId = await resolveSource(physicalInput, importer) ?? physicalInput
  const primaryEntry = await resolvePhysicalEntry(primaryId)
  if (primaryEntry) {
    return primaryEntry
  }
  if (!source.source || typeof pluginContext?.resolve !== 'function') {
    return undefined
  }
  const fallbackId = await resolveSource(source.source, importer)
  return fallbackId ? await resolvePhysicalEntry(fallbackId) : undefined
}

async function resolvePluginOnlyInput(state: CorePluginState) {
  const { scanService } = state.ctx
  const pluginJson = scanService.pluginJson
  const pluginJsonPath = scanService.pluginJsonPath
  const pluginMain = typeof pluginJson?.main === 'string' ? pluginJson.main.trim() : ''
  if (!pluginJsonPath || !pluginMain) {
    throw new Error('插件独立构建需要在 plugin.json 中声明有效的 main 入口。')
  }

  const pluginEntryBase = path.resolve(path.dirname(pluginJsonPath), removeExtensionDeep(pluginMain))
  const { path: pluginEntryPath } = await findJsEntry(pluginEntryBase)
  const pluginVueEntryPath = pluginEntryPath ? undefined : await findVueEntry(pluginEntryBase)
  const resolvedPath = pluginEntryPath ?? pluginVueEntryPath

  if (!resolvedPath) {
    throw new Error(`未找到插件主入口 ${pluginMain} 对应的脚本文件。`)
  }

  return {
    [removeExtensionDeep(pluginMain)]: resolvedPath,
  }
}

export function createOptionsHook(state: CorePluginState) {
  const { ctx, subPackageMeta } = state
  const { scanService, configService } = ctx
  const requestGlobalsOptions = resolveRequestRuntimeOptions({
    appPrelude: configService.weappViteConfig?.appPrelude,
    webRuntime: configService.weappViteConfig?.injectWebRuntimeGlobals,
    injectRequestGlobals: configService.weappViteConfig?.injectRequestGlobals,
  }, configService.packageJson)
  return async function options(this: any, options: any) {
    // Vite 会重建裸 env 对象；在其 options hook 后交还原生 define，保留小程序共享对象语义。
    // 注册表的 baseEnv 已同步 config.env（含 VITE_*），显式 import.meta.env 只覆盖同名成员。
    const importMetaEnvRegistry = configService.importMetaDefineRegistry
    const transform = {
      ...options.transform,
      define: {
        ...options.transform?.define,
        ...createNativeImportMetaEnvDefines(
          importMetaEnvRegistry?.explicitDefineEntries ?? state.resolvedConfig?.define ?? {},
          importMetaEnvRegistry?.baseEnv ?? {},
        ),
      },
    }
    options.transform = transform
    const appPreludeConfig = configService.weappViteConfig?.appPrelude
    const usesUsageAppPrelude = typeof appPreludeConfig === 'object'
      && appPreludeConfig !== null
      && appPreludeConfig.mode === 'usage'
      && appPreludeConfig.enabled !== false
    const mainAppEntry = !configService.weappLibConfig?.enabled && !subPackageMeta
      ? await scanService.loadAppEntry?.()
      : undefined
    const ignoredPreludePath = (mainAppEntry ?? scanService.appEntry)?.preludePath
    if (usesUsageAppPrelude && ignoredPreludePath) {
      logger.warn(`[weapp-vite] appPrelude.mode: 'usage' 下自定义 app prelude 无效，可安全移除 ${ignoredPreludePath}。`)
    }
    const nativeWebRuntimeInject = requestGlobalsOptions?.native === true
      ? createWebRuntimeNativeInject(
          requestGlobalsOptions.targets,
          requestGlobalsOptions.networkDefaults,
          transform.inject,
          requestGlobalsOptions.globalTargets,
        )
      : null
    state.nativeWebRuntimeInjectEnabled = Boolean(nativeWebRuntimeInject)
    state.nativeWebRuntimeInjectPlan = nativeWebRuntimeInject
    if (nativeWebRuntimeInject) {
      options.transform = {
        ...transform,
        inject: nativeWebRuntimeInject.inject,
      }
    }
    if (this) {
      ctx.moduleGraphService?.bindPluginContext(state, this)
    }
    state.hmrRootInputIds ??= new Set<string>()
    state.hmrRootInputIds.clear()
    let scannedInput: Record<string, LogicalInputSource>

    if (subPackageMeta) {
      scannedInput = subPackageMeta.entries.reduce<Record<string, LogicalInputSource>>((acc, entry: string) => {
        acc[entry] = {
          input: path.resolve(configService.absoluteSrcRoot, entry),
          type: 'page',
        }
        return acc
      }, {})
    }
    else if (configService.weappLibConfig?.enabled) {
      const libState = ctx.runtimeState.lib
      const entries = await resolveWeappLibEntries(configService, configService.weappLibConfig)
      const outputMap = new Map<string, string>()
      libState.entries.clear()

      scannedInput = entries.reduce<Record<string, LogicalInputSource>>((acc, entry) => {
        acc[entry.name] = {
          input: entry.input,
          type: 'component',
        }
        outputMap.set(entry.relativeBase, entry.outputBase)
        const normalized = normalizeFsResolvedId(entry.input)
        if (normalized) {
          libState.entries.set(normalized, entry)
          libState.entries.set(normalizeFsResolvedId(resolveRealpath(normalized)), entry)
        }
        return acc
      }, {})

      libState.enabled = true
      configService.options = {
        ...configService.options,
        weappLibOutputMap: outputMap,
      }
    }
    else {
      const libState = ctx.runtimeState.lib
      libState.enabled = false
      libState.entries.clear()
      if (configService.options.weappLibOutputMap) {
        configService.options = {
          ...configService.options,
          weappLibOutputMap: undefined,
        }
      }
      const appEntry = mainAppEntry ?? await scanService.loadAppEntry()
      if (configService.pluginOnly) {
        scannedInput = Object.fromEntries(
          Object.entries(await resolvePluginOnlyInput(state)).map(([name, input]) => [name, {
            input,
            type: 'app' as const,
          }]),
        )
      }
      else {
        if ((state.buildTarget === 'app' && ctx.runtimeState.build.hmr?.fullEntryScan)
          || (state.resolvedConfig?.build.watch && !configService.isDev)) {
          // 完整入口重建由 buildStart 刷新扫描并准备独立输出；options 仅解析主包逻辑输入。
          scanService.loadSubPackages()
        }
        else {
          await prepareIndependentOutputs(ctx)
        }
        scannedInput = await collectMainLogicalInputs(state, appEntry)
      }
    }

    const logicalInput: Record<string, string> = {}
    const entryResolveOptions = createCachedEntryResolveOptions(configService, { kind: 'default' })
    for (const [name, source] of Object.entries(scannedInput)) {
      const selected = source.type === 'page' ? getSelectedAutoRouteSource(ctx, source.input) : undefined
      const sourceId = await resolveLogicalInput(
        this,
        selected ? { ...source, input: selected } : source,
        state.ctx.scanService.appEntry?.path,
        entryResolveOptions,
      )
      if (!sourceId) {
        continue
      }
      // 仅复用 resolver 返回后的同步登记，不跨入口或异步解析保留文件身份。
      withRealpathScope(() => {
        // 完整重扫和生产 watch 的页面拓扑由 buildStart 注册，避免 options 的旧页面成为静态根。
        const dynamicWatchEntry = Boolean(
          ((state.resolvedConfig?.build.watch && !configService.isDev)
            || (!subPackageMeta && state.buildTarget === 'app' && ctx.runtimeState.build.hmr.fullEntryScan))
          && source.type !== 'app' && !configService.weappLibConfig?.enabled,
        )
        const normalized = normalizeFsResolvedId(sourceId)
        if (!dynamicWatchEntry) {
          // 组件脚本与附属资源共用物理输出路径，目录声明解析后不能沿用目录别名。
          const outputName = source.type === 'component' && !configService.weappLibConfig?.enabled
            ? removeExtension(configService.relativeOutputPath(normalized))
            : name
          logicalInput[outputName] = createLogicalEntryId(sourceId, source.type)
        }
        if (normalized) {
          if (!dynamicWatchEntry) {
            const sourceKey = normalizeSourceId(normalized)
            state.hmrRootInputIds.add(sourceKey)
            // 入口解析完成即持有原生加载权，不能等异步逻辑入口加载后才让固定源码 loader 委派。
            if (configService.isDev && !state.resolvedEntryMap.has(sourceKey)) {
              state.resolvedEntryMap.set(sourceKey, { id: sourceId } as ResolvedId)
            }
          }
          if (source.type !== 'app' && state.entriesMap) {
            const relativeBase = removeExtensionDeep(configService.relativeAbsoluteSrcRoot(normalized))
            state.entriesMap.set(relativeBase, {
              path: normalized,
              type: source.type === 'page' ? 'page' : 'component',
            } as any)
          }
        }
      })
    }
    options.input = logicalInput
  }
}
