import type { Plugin, ResolvedConfig } from 'vite'
import type { ComponentsMap } from '../types'
import type { CompilerContext } from '@/context'
import { removeExtensionDeep } from '@weapp-core/shared'
import { fdir as Fdir } from 'fdir'
import path from 'pathe'
import { configExtensions, scriptExtensions, templateExtensions, vueExtensions } from '../constants'
import { logger, resolvedComponentName } from '../context/shared'
import { defaultExcluded } from '../defaults'
import { getAutoImportConfig } from '../runtime/autoImport/config'
import { createFileWatcher } from '../runtime/watch/fileWatcher'
import { findJsEntry, findVueEntry, toPosixPath, touch } from '../utils'
import { toKebabCaseComponentName } from '../utils/json'
import { createAutoImportSidecarPlan, resolveAutoImportWatchTargets } from './autoImport/watchTargets'

interface AutoImportState {
  ctx: CompilerContext
  resolvedConfig?: ResolvedConfig
  initialScanDone?: boolean
  lastGlobsKey?: string
}

interface WatchFileRegistrar {
  addWatchFile?: (id: string) => void
}

const AUTO_IMPORT_WATCHER_KEY = '__auto-import-vue-watcher__'
const AUTO_IMPORT_CONFIG_SUFFIXES = configExtensions.map(ext => `.${ext}`)
const AUTO_IMPORT_JS_SUFFIXES = new Set(scriptExtensions.map(ext => `.${ext}`))
const AUTO_IMPORT_TEMPLATE_SUFFIXES = new Set(templateExtensions.map(ext => `.${ext}`))
const AUTO_IMPORT_VUE_SUFFIXES = new Set(vueExtensions.map(ext => `.${ext}`))

function hasOwn(source: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(source, key)
}

function isEnabledOutputOption(option: unknown) {
  if (option === true) {
    return true
  }
  if (typeof option === 'string') {
    return option.trim().length > 0
  }
  return false
}

export function shouldBootstrapAutoImportWithoutGlobs(autoImportConfig: ReturnType<typeof getAutoImportConfig>) {
  if (!autoImportConfig) {
    return false
  }

  const resolvers = autoImportConfig.resolvers
  if (Array.isArray(resolvers) && resolvers.length > 0) {
    return true
  }

  if (autoImportConfig.output !== false) {
    return true
  }

  if (isEnabledOutputOption(autoImportConfig.typedComponents)) {
    return true
  }
  if (isEnabledOutputOption(autoImportConfig.htmlCustomData)) {
    return true
  }
  if (isEnabledOutputOption(autoImportConfig.vueComponents)) {
    return true
  }

  return false
}

export function createAutoImportGlobsKey(globs: string[] | undefined) {
  return globs?.join('\0') ?? ''
}

function normalizeChangedPath(id: string) {
  if (!id || id.startsWith('\0')) {
    return undefined
  }

  return toPosixPath(id.split('?')[0]!)
}

function getAutoImportCandidateKind(filePath: string) {
  if (AUTO_IMPORT_CONFIG_SUFFIXES.some(suffix => filePath.endsWith(suffix))) {
    return 'config'
  }
  if (AUTO_IMPORT_VUE_SUFFIXES.has(path.extname(filePath))) {
    return 'vue'
  }
  if (AUTO_IMPORT_TEMPLATE_SUFFIXES.has(path.extname(filePath))) {
    return 'template'
  }
  if (AUTO_IMPORT_JS_SUFFIXES.has(path.extname(filePath))) {
    return 'script'
  }
  return undefined
}

function getAutoImportCandidateBase(filePath: string, kind: ReturnType<typeof getAutoImportCandidateKind>) {
  if (!kind) {
    return undefined
  }
  if (kind === 'config') {
    const suffix = AUTO_IMPORT_CONFIG_SUFFIXES.find(item => filePath.endsWith(item))
    return suffix ? filePath.slice(0, -suffix.length) : undefined
  }
  return filePath.slice(0, -path.extname(filePath).length)
}

function rankAutoImportCandidate(kind: ReturnType<typeof getAutoImportCandidateKind>) {
  switch (kind) {
    case 'vue':
      return 4
    case 'template':
      return 3
    case 'script':
      return 2
    case 'config':
      return 1
    default:
      return 0
  }
}

function collectDistinctAutoImportCandidates(files: string[]) {
  const bestByBase = new Map<string, { filePath: string, rank: number }>()

  for (const filePath of files) {
    const kind = getAutoImportCandidateKind(filePath)
    const base = getAutoImportCandidateBase(filePath, kind)
    if (!kind || !base) {
      continue
    }

    const rank = rankAutoImportCandidate(kind)
    const existing = bestByBase.get(base)
    if (!existing || rank > existing.rank || (rank === existing.rank && filePath < existing.filePath)) {
      bestByBase.set(base, { filePath, rank })
    }
  }

  return Array.from(bestByBase.values(), entry => entry.filePath).sort((a, b) => a.localeCompare(b))
}

function resolveAbsolutePath(ctx: AutoImportState['ctx'], candidate: string) {
  const { configService } = ctx
  if (!configService) {
    return undefined
  }

  if (path.isAbsolute(candidate)) {
    return candidate
  }

  const resolvedFromSrc = path.resolve(configService.absoluteSrcRoot, candidate)
  if (resolvedFromSrc.startsWith(configService.absoluteSrcRoot)) {
    return resolvedFromSrc
  }

  return path.resolve(configService.cwd, candidate)
}

function matchesAutoImportGlobs(ctx: AutoImportState['ctx'], candidate: string) {
  const { autoImportService, configService } = ctx
  if (!autoImportService || !configService) {
    return false
  }

  const targets = new Set<string>([
    candidate,
    configService.relativeCwd(candidate),
    configService.relativeAbsoluteSrcRoot(candidate),
  ])

  targets.add(`/${configService.relativeAbsoluteSrcRoot(candidate)}`)
  targets.add(toPosixPath(candidate))

  for (const target of targets) {
    if (!target) {
      continue
    }
    if (autoImportService.filter(target)) {
      return true
    }
  }

  return false
}

export async function findAutoImportCandidates(state: AutoImportState, globs: string[]) {
  const { ctx, resolvedConfig } = state
  const { configService } = ctx

  if (!resolvedConfig) {
    return []
  }

  const ignore = [
    ...defaultExcluded,
    `${resolvedConfig.build.outDir}/**`,
  ]

  const fdir = new Fdir({
    includeDirs: false,
    pathSeparator: '/',
  })

  const files = await fdir
    .withFullPaths()
    .globWithOptions(globs.map(pattern => path.resolve(configService.absoluteSrcRoot, pattern)), {
      ignore,
    })
    .crawl(configService.absoluteSrcRoot)
    .withPromise()

  return collectDistinctAutoImportCandidates(files)
}

function registerAutoImportWatchTargets(
  state: AutoImportState,
  globs: string[] | undefined,
  registrar: WatchFileRegistrar | undefined,
  options: {
    includeSrcRoot?: boolean
  } = {},
) {
  const { configService } = state.ctx
  if (!configService) {
    return new Set<string>()
  }
  const watchTargets = resolveAutoImportWatchTargets(configService.absoluteSrcRoot, globs ?? [], options.includeSrcRoot !== false)

  if (typeof registrar?.addWatchFile !== 'function') {
    return watchTargets
  }

  for (const target of watchTargets) {
    registrar.addWatchFile(target)
  }

  return watchTargets
}

async function runAutoImportBatch<T>(
  autoImportService: CompilerContext['autoImportService'],
  task: () => T | Promise<T>,
) {
  if (typeof autoImportService?.runInBatch === 'function') {
    return await autoImportService.runInBatch(task)
  }
  return await task()
}
function findMatchingComponentName(components: ComponentsMap, componentName: string) {
  if (hasOwn(components, componentName)) {
    return componentName
  }

  const normalizedComponentName = toKebabCaseComponentName(componentName)
  for (const candidateName in components) {
    if (
      hasOwn(components, candidateName)
      && toKebabCaseComponentName(candidateName) === normalizedComponentName
    ) {
      return candidateName
    }
  }
}

async function refreshAutoImportImporters(ctx: AutoImportState['ctx'], filePath: string, isActive = () => true) {
  const { wxmlService, configService, autoImportService } = ctx
  if (!isActive() || !wxmlService || !configService) {
    return
  }

  const { componentName } = resolvedComponentName(removeExtensionDeep(filePath))
  if (!componentName) {
    return
  }

  const touchedImporters = new Set<string>()
  const entries = Array.from(wxmlService.wxmlComponentsMap.entries()) as Array<[string, ComponentsMap]>
  for (const [baseName, components] of entries) {
    if (!isActive()) {
      return
    }
    const matchingComponentName = findMatchingComponentName(components, componentName)
    if (!matchingComponentName) {
      continue
    }

    const pendingEntriesByImporter = ctx.runtimeState?.autoImport?.pendingEntriesByImporter
    const resolvedComponent = autoImportService?.resolve(matchingComponentName, baseName)
    const pendingEntry = resolvedComponent?.value.from
    if (pendingEntriesByImporter && pendingEntry) {
      const pendingEntries = pendingEntriesByImporter.get(baseName) ?? new Set<string>()
      pendingEntries.add(pendingEntry)
      pendingEntriesByImporter.set(baseName, pendingEntries)
    }

    const vueEntry = await findVueEntry(baseName)
    if (!isActive()) {
      return
    }
    if (vueEntry) {
      touchedImporters.add(vueEntry)
      continue
    }

    const scriptEntry = await findJsEntry(baseName)
    if (!isActive()) {
      return
    }
    if (scriptEntry.path) {
      touchedImporters.add(scriptEntry.path)
    }
  }

  if (touchedImporters.size === 0) {
    return
  }

  for (const importer of touchedImporters) {
    if (!isActive()) {
      return
    }
    try {
      await touch(importer)
    }
    catch {}
  }

  if (isActive()) {
    logger.info(`[auto-import:watch] 刷新组件引用方 ${Array.from(touchedImporters, importer => configService.relativeCwd(importer)).join(', ')}`)
  }
}

function createAutoImportPlugin(state: AutoImportState): Plugin {
  const { ctx } = state
  const { configService, autoImportService } = ctx
  let fileWatcherStarted = false

  async function startAutoImportFileWatcher(globs: string[] | undefined) {
    if (fileWatcherStarted || !configService?.isDev || !globs?.length) {
      return
    }

    const sidecarWatcherMap = ctx.runtimeState?.watcher?.sidecarWatcherMap
    if (!sidecarWatcherMap) {
      return
    }
    const nativeWatch = ctx.runtimeState?.watcher?.nativeWatch

    const watchTargets = registerAutoImportWatchTargets(state, globs, undefined, {
      includeSrcRoot: false,
    })
    if (!watchTargets?.size) {
      return
    }

    const sidecarPlan = createAutoImportSidecarPlan(watchTargets)
    // 先声明由侧车接管，避免等待旧 watcher 时又向 bundler 登记整目录。
    fileWatcherStarted = true
    // 重启会创建新插件实例；替换会话登记前必须等待旧 watcher 退出。
    try {
      await sidecarWatcherMap.get(AUTO_IMPORT_WATCHER_KEY)?.close()
    }
    catch (error) {
      fileWatcherStarted = false
      throw error
    }
    let closed = false
    let closing: Promise<void> | undefined
    const pending = new Set<Promise<void>>()
    const failures = new Set<unknown>()
    const reportError = (error: unknown) => {
      failures.add(error)
      logger.error(error)
    }
    const observe = (task: Promise<void>) => {
      pending.add(task)
      void task.then(() => pending.delete(task), (error) => {
        pending.delete(task)
        reportError(error)
      })
    }
    const watcher = nativeWatch
      ? undefined
      : createFileWatcher(configService, sidecarPlan.roots, {
          ignoreInitial: true,
          ignored: sidecarPlan.ignored,
          persistent: true,
          stability: {
            threshold: 80,
            interval: 20,
          },
        })
    watcher?.onError(reportError)

    const registerAndRefreshComponent = (rawFilePath: string, action: '新增' | '变更') => {
      const filePath = toPosixPath(rawFilePath)
      if (closed || !getAutoImportCandidateKind(filePath)) {
        return
      }
      if (!matchesAutoImportGlobs(ctx, filePath)) {
        return
      }
      logger.info(`[auto-import:watch] ${action}组件文件 ${configService.relativeCwd(filePath)}`)
      observe((async () => {
        await autoImportService.registerPotentialComponent(filePath)
        // 已入图源码的内容更新由原生 watcher 负责；关闭后不再触碰引用方。
        if (!closed && (action === '新增' || getAutoImportCandidateKind(filePath) === 'config' || !ctx.moduleGraphService?.hasModule(filePath))) {
          await refreshAutoImportImporters(ctx, filePath, () => !closed)
        }
      })())
    }

    const applyChange = (change: { event: 'create' | 'update' | 'delete', file: string }) => {
      if (closed) {
        return
      }
      if (change.event !== 'delete') {
        registerAndRefreshComponent(change.file, change.event === 'create' ? '新增' : '变更')
        return
      }
      const filePath = toPosixPath(change.file)
      if (!getAutoImportCandidateKind(filePath) || !matchesAutoImportGlobs(ctx, filePath)) {
        return
      }
      logger.info(`[auto-import:watch] 删除组件文件 ${configService.relativeCwd(filePath)}`)
      autoImportService.removePotentialComponent(filePath)
      observe(refreshAutoImportImporters(ctx, filePath, () => !closed))
    }

    if (nativeWatch) {
      // 宿主 watcher 已递归观察项目根；这里只补充计划根并消费原生事件。
      if (sidecarPlan.roots.length) {
        nativeWatch.addTargets(sidecarPlan.roots)
      }
      const unsubscribe = nativeWatch.subscribe((change) => {
        if (closed || sidecarPlan.ignored(toPosixPath(change.file))) {
          return
        }
        applyChange(change)
      })
      sidecarWatcherMap.set(AUTO_IMPORT_WATCHER_KEY, {
        close() {
          if (!closing) {
            closed = true
            closing = (async () => {
              unsubscribe()
              const results = await Promise.allSettled([...pending])
              for (const result of results) {
                if (result.status === 'rejected') {
                  failures.add(result.reason)
                }
              }
              if (failures.size) {
                const errors = [...failures]
                throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Auto-import watcher cleanup failed', { cause: errors[0] })
              }
            })()
          }
          return closing
        },
      })
      return
    }

    watcher!.onChange((changes) => {
      for (const change of changes) {
        if (change.kind === 'file') {
          applyChange(change)
        }
      }
    })

    sidecarWatcherMap.set(AUTO_IMPORT_WATCHER_KEY, {
      close() {
        if (!closing) {
          closed = true
          closing = (async () => {
            const results = await Promise.allSettled([
              watcher!.close(),
              ...pending,
            ])
            for (const result of results) {
              if (result.status === 'rejected') {
                failures.add(result.reason)
              }
            }
            if (failures.size) {
              const errors = [...failures]
              throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Auto-import watcher cleanup failed', { cause: errors[0] })
            }
          })()
        }
        return closing
      },
    })
    await watcher!.ready
  }

  return {
    name: 'weapp-vite:auto-import',
    enforce: 'pre',

    configResolved(config) {
      state.resolvedConfig = config
    },

    async buildStart() {
      if (!state.resolvedConfig) {
        return
      }

      const autoImportConfig = getAutoImportConfig(configService)
      const globs = autoImportConfig?.globs
      const sidecarWatcherReady = startAutoImportFileWatcher(globs)
      // 活动开发会话由过滤后的侧车负责组件发现；整目录 addWatchFile 会把临时文件送入原生 HMR。
      // 非开发构建或没有托管侧车的宿主仍保留原有原生监听入口。
      if (globs?.length && !fileWatcherStarted) {
        registerAutoImportWatchTargets(state, globs, this as unknown as WatchFileRegistrar)
      }
      const globsKey = createAutoImportGlobsKey(globs)
      if (globsKey !== state.lastGlobsKey) {
        state.initialScanDone = false
        state.lastGlobsKey = globsKey
      }

      if (configService?.isDev && !state.initialScanDone && ctx.runtimeState?.autoImport?.preparedGlobsKey === globsKey) {
        state.initialScanDone = true
      }

      if (!globs?.length) {
        if (!state.initialScanDone && shouldBootstrapAutoImportWithoutGlobs(autoImportConfig)) {
          await runAutoImportBatch(autoImportService, () => {
            autoImportService.reset()
          })
          state.initialScanDone = true
        }
        await sidecarWatcherReady
        return
      }

      if (state.initialScanDone) {
        await sidecarWatcherReady
        return
      }

      await runAutoImportBatch(autoImportService, async () => {
        autoImportService.reset()
        const files = await findAutoImportCandidates(state, globs)
        await Promise.all(files.map(file => autoImportService.registerPotentialComponent(file)))
      })

      await sidecarWatcherReady
      state.initialScanDone = true
    },

    async closeBundle() {
      await autoImportService.awaitManifestWrites()
    },

    async watchChange(id, change) {
      // 托管侧车独占组件发现和元数据登记，避免同一文件再由原生 watchChange 重复处理。
      if (fileWatcherStarted || !state.initialScanDone || !state.resolvedConfig) {
        return
      }

      const filePath = normalizeChangedPath(id)
      if (!filePath) {
        return
      }

      const absolutePath = resolveAbsolutePath(ctx, filePath)
      if (!absolutePath) {
        return
      }

      if (!matchesAutoImportGlobs(ctx, absolutePath)) {
        return
      }
      if (!getAutoImportCandidateKind(absolutePath)) {
        return
      }

      if (change.event === 'delete') {
        autoImportService.removePotentialComponent(absolutePath)
        await refreshAutoImportImporters(ctx, absolutePath)
        return
      }

      await autoImportService.registerPotentialComponent(absolutePath)
      if (change.event === 'create' || getAutoImportCandidateKind(absolutePath) === 'config' || !ctx.moduleGraphService?.hasModule(absolutePath)) {
        await refreshAutoImportImporters(ctx, absolutePath)
      }
    },
  }
}

export function autoImport(ctx: CompilerContext): Plugin[] {
  const state: AutoImportState = { ctx }
  return [createAutoImportPlugin(state)]
}
