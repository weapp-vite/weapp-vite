import type { Stats } from 'node:fs'
import type { RolldownWatcher, RolldownWatcherEvent } from 'rolldown'
import type { MutableCompilerContext } from '../../context'
import type { ChangeEvent } from '../../types'
import type { HmrProfileSourceEvent } from '../../utils/hmrProfile/provenance'
import type { createBuildWatchFilter } from '../watch/buildWatch'
import type { SidecarWatcher } from '../watcher/types'
import type { InitialBuildRouteEvidence } from './initialBuildChanges'
import { removeExtensionDeep } from '@weapp-core/shared'
import path from 'pathe'
import { logger } from '../../context/shared'
import {
  configSuffixes,
  defaultIgnoredDirNames,
  isSidecarFile,
  watchedCssExts,
  watchedTemplateExts,
} from '../../plugins/utils/invalidateEntry/shared'
import { isPathInside } from '../../utils/path'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { createDevConfigDependencyFiles, createDevEnvWatchFiles } from '../watch/options'
import { closeViteWatchResult } from './viteWatch'

export type ActiveConfigService = NonNullable<MutableCompilerContext['configService']>
export type ActiveWatcherService = NonNullable<MutableCompilerContext['watcherService']>

export const SNAPSHOT_BUILD_BATCH_DELAY_MS = 8

export interface SnapshotBuildReason {
  bypassBuildWatchFilter?: boolean
  verifyInitialInput?: boolean
  verifyInitialSidecarCreation?: () => boolean
  initialSidecarSource?: string
  verifyInitialModuleOwner?: boolean
  initialRoute?: InitialBuildRouteEvidence
  routeDirectory?: boolean
  sourceEvent?: HmrProfileSourceEvent
  event?: ChangeEvent
  file?: string
  forceFullRescan?: boolean
  independentOutput?: boolean
  independentRoots?: string[]
  independentMetadata?: boolean
}

export interface SnapshotBuildBatch {
  reasons: SnapshotBuildReason[]
  startedAt: number
}

export interface DevWatcherCleanup {
  releaseSession: () => void
}

/** 同一资源可能经局部释放和整体 drain 重复返回原错，聚合时只保留一次。 */
export function containsFailure(error: unknown, failure: unknown): boolean {
  if (error === failure) {
    return true
  }
  if (failure instanceof AggregateError) {
    return failure.errors.every((item: unknown) => containsFailure(error, item))
  }
  return error instanceof AggregateError && error.errors.some((item: unknown) => containsFailure(item, failure))
}

/** 判断脏原因摘要是否全部属于纯样式热更新。 */
export function isStyleOnlyHmrUpdate(dirtyReasonSummary?: readonly string[]) {
  if (!dirtyReasonSummary?.length) {
    return false
  }
  return dirtyReasonSummary.every(reason => /^(?:style-sidecar|entry-style-only|css-importer|css-importer-fallback):/.test(reason))
}

/** 仅将已解析的逻辑入口纳入 stateful-HMR 安全边界，避免将普通依赖误升格为入口。 */
export function collectStatefulHmrEntryIds(
  initialEntryIds: Iterable<string>,
): Set<string> {
  return new Set(Array.from(initialEntryIds, id => normalizeFsResolvedId(id)))
}

/** 根据 sidecar 文件后缀与受影响入口推断快照构建的脏原因标签。 */
export function resolveSnapshotSidecarDirtySummary(
  filePath: string,
  affectedEntries?: Iterable<string>,
) {
  const normalizedFile = normalizeFsResolvedId(filePath)
  const configSuffix = configSuffixes.find(suffix => normalizedFile.endsWith(suffix))
  if (configSuffix) {
    return 'json-sidecar:1'
  }
  const ext = path.extname(normalizedFile)
  if (ext && watchedCssExts.has(ext)) {
    const styleBase = removeExtensionDeep(normalizedFile)
    const isDirectStyleSidecar = affectedEntries
      ? Array.from(affectedEntries).some((entryId) => {
          return removeExtensionDeep(normalizeFsResolvedId(entryId)) === styleBase
        })
      : true
    return isDirectStyleSidecar ? 'style-sidecar:1' : 'css-importer:1'
  }
  if (ext && watchedTemplateExts.has(ext)) {
    return 'sidecar-direct:1'
  }
  return 'importer-graph:1'
}

/** 判断变更文件是否需要进入快照 sidecar 监听管线处理。 */
export function shouldHandleSnapshotSidecarFile(filePath: string, ctx: MutableCompilerContext) {
  const configService = ctx.configService!
  if (isSidecarFile(filePath, configService.platform)) {
    return true
  }
  const normalizedFile = normalizeFsResolvedId(filePath)
  const normalizedSrcRoot = normalizeFsResolvedId(configService.absoluteSrcRoot)
  if (normalizedFile === normalizedSrcRoot || normalizedFile.startsWith(`${normalizedSrcRoot}/`)) {
    return ctx.runtimeState.build.hmr.sharedChunkSourceModuleIds.has(normalizedFile)
  }
  return path.extname(filePath) !== ''
}

/** 构造快照 sidecar 监听目录与配置依赖监听列表。 */
export function createSnapshotSidecarWatchPatterns(
  configService: ActiveConfigService,
  buildWatchFilter: ReturnType<typeof createBuildWatchFilter>,
  includeConfigDependencies = true,
) {
  return [...new Set([
    // 监听器不展开 glob；目录监听才能覆盖尚未进入主依赖图的独立包 sidecar。
    configService.absoluteSrcRoot,
    ...(includeConfigDependencies ? createDevConfigDependencyFiles(configService) : []),
    ...createDevEnvWatchFiles(configService).filter(file => !isPathInside(configService.absoluteSrcRoot, file)),
    ...buildWatchFilter.targets,
  ].map(pattern => path.normalize(pattern)))]
}

/** 构造快照 sidecar 监听器的忽略路径匹配器。 */
export function createSnapshotSidecarIgnoredMatcher(
  ctx: MutableCompilerContext,
  buildWatchFilter: ReturnType<typeof createBuildWatchFilter>,
) {
  const configService = ctx.configService
  if (!configService) {
    return undefined
  }
  const ignoredRoots = new Set<string>()
  const watchRoot = normalizeFsResolvedId(configService.absoluteSrcRoot)
  for (const dirName of defaultIgnoredDirNames) {
    ignoredRoots.add(normalizeFsResolvedId(path.join(configService.absoluteSrcRoot, dirName)))
  }
  ignoredRoots.add(normalizeFsResolvedId(configService.outDir))
  if (configService.mpDistRoot) {
    ignoredRoots.add(normalizeFsResolvedId(path.resolve(configService.cwd, configService.mpDistRoot)))
  }
  return (candidate: string, stats?: Stats) => {
    const normalized = normalizeFsResolvedId(candidate)
    if (buildWatchFilter.ignored(normalized, stats)) {
      return true
    }
    if (normalized === watchRoot) {
      return false
    }
    for (const ignored of ignoredRoots) {
      if (normalized === ignored || normalized.startsWith(`${ignored}/`)) {
        return true
      }
    }
    return false
  }
}

/** 安全关闭单次 Rolldown watch 事件的结果句柄。 */
export async function closeWatcherEventResult(event: Extract<RolldownWatcherEvent, { code: 'BUNDLE_END' | 'ERROR' }>) {
  try {
    if (typeof event.result?.close === 'function') {
      await closeViteWatchResult(event.result)
    }
  }
  catch (error) {
    logger.warn('[weapp-vite] 关闭构建结果失败：', error)
  }
}

/** 将 sidecar watcher 与快照排空生命周期绑定到开发 watcher 的 close 句柄上。 */
export function attachSidecarWatcherToWatcherClose(
  watcherService: ActiveWatcherService,
  options: {
    watcher: RolldownWatcher
    registeredWatcher: RolldownWatcher
    watcherRoot: string
    sidecarRoot: string
    ownedSidecarWatcher: SidecarWatcher
    waitForPendingSnapshotBuilds: () => Promise<unknown>
    markClosed: () => void
    releaseResources?: () => Promise<void>
  },
) {
  const { watcher, watcherRoot, sidecarRoot, ownedSidecarWatcher, waitForPendingSnapshotBuilds, markClosed } = options
  const originalClose = watcher.close.bind(watcher)
  let closePromise: Promise<void> | undefined

  watcher.close = () => {
    if (!closePromise) {
      closePromise = (async () => {
        const errors: unknown[] = []
        const release = async (close: () => void | Promise<unknown>) => {
          try {
            await close()
          }
          catch (error) {
            errors.push(error)
          }
        }
        await release(markClosed)
        await release(waitForPendingSnapshotBuilds)
        if (watcherService.sidecarWatcherMap.get(sidecarRoot) === ownedSidecarWatcher) {
          watcherService.sidecarWatcherMap.delete(sidecarRoot)
        }
        await release(async () => await ownedSidecarWatcher.close())
        if (watcherService.rollupWatcherMap.get(watcherRoot) === options.registeredWatcher) {
          watcherService.rollupWatcherMap.delete(watcherRoot)
        }
        await release(originalClose)
        await release(async () => await options.releaseResources?.())
        if (errors.length) {
          throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Development watcher cleanup failed')
        }
      })()
    }
    return closePromise
  }
}
