import type { CompilerContext, MutableCompilerContext } from '../../context'
import type { ChangeEvent } from '../../types'
import { WEVU_AUTO_ROUTES_RESOLVED_MODULE_ID } from '@weapp-core/constants'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { invalidateGlassEaselSource } from '../../analyze/glassEasel'
import { resolveAutoRoutesWatchChangeEvent, RESOLVED_VIRTUAL_ID } from '../../plugins/autoRoutes.shared'
import { invalidateFileCache } from '../../plugins/utils/cache'
import { configSuffixes } from '../../plugins/utils/invalidateEntry/shared'
import { isTemplate } from '../../utils'
import { isPathInside } from '../../utils/path'
import { normalizeFsResolvedId } from '../../utils/resolvedId'
import { resolveScanAppBasename } from '../scanPlugin/service'
import { hasEntryTopologyChange } from './entryTopology'

function isAppConfigSource(ctx: MutableCompilerContext, file: string) {
  const appBasename = normalizeFsResolvedId(resolveScanAppBasename(ctx.configService!.absoluteSrcRoot))
  const normalizedFile = normalizeFsResolvedId(file)
  return configSuffixes.some(suffix => normalizedFile === `${appBasename}${suffix}`)
}

function removeDeletedEntries(ctx: MutableCompilerContext, deletedPath: string) {
  const hmr = ctx.runtimeState.build.hmr
  const deletedSource = normalizeFsResolvedId(deletedPath)
  for (const entryId of hmr.resolvedEntryMap.keys()) {
    const normalizedEntry = normalizeFsResolvedId(entryId)
    if (!isPathInside(deletedSource, normalizedEntry)) {
      continue
    }
    hmr.resolvedEntryMap.delete(entryId)
    hmr.loadedEntrySet.delete(entryId)
    hmr.vueEntryHasTemplate.delete(entryId)
    hmr.vueEntrySfcSignatures.delete(entryId)
    hmr.vueEntryStyleBindings.delete(entryId)
    hmr.vueEntryContentSignatures?.delete(entryId)
    hmr.vueEntryTemplateContentSignatures?.delete(entryId)
    hmr.vueEntryScriptContentSignatures?.delete(entryId)
    hmr.vueEntryTailwindContentSignatures.delete(entryId)
    hmr.vueEntryTailwindTemplateContentSignatures.delete(entryId)
    hmr.vueEntryTailwindScriptContentSignatures.delete(entryId)
  }
  for (const [entryKey, entry] of hmr.entriesMap) {
    if (entry && isPathInside(deletedSource, normalizeFsResolvedId(entry.path))) {
      hmr.entriesMap.delete(entryKey)
    }
  }
  for (const tokenId of ctx.runtimeState.wxml.tokenMap.keys()) {
    if (isPathInside(deletedSource, normalizeFsResolvedId(tokenId))) {
      ctx.runtimeState.wxml.tokenMap.delete(tokenId)
    }
  }
}

/** 一次性 snapshot 不经过 watchChange，构建前必须刷新整个批次的真实源状态。 */
export async function refreshSnapshotSources(
  ctx: MutableCompilerContext,
  changes: Iterable<{ file: string, event?: ChangeEvent }>,
  emittedRouteSignature: string | undefined,
  emittedEntryTopology?: ReadonlyMap<string, string>,
) {
  const changedFiles = new Map<string, ChangeEvent | undefined>()
  for (const change of changes) {
    changedFiles.set(normalizeFsResolvedId(change.file), change.event)
  }
  const missingSources = new Set<string>()
  for (const [file, event] of changedFiles) {
    invalidateFileCache(file)
    const exists = await fs.pathExists(file)
    if ((event === 'delete' || event === 'create') && !exists) {
      missingSources.add(file)
    }
  }
  const entryTopologyChanged = await hasEntryTopologyChange(ctx, changedFiles.keys(), emittedEntryTopology, missingSources)
  if (entryTopologyChanged) {
    // options 钩子先于 buildStart 读取页面 input，必须先撤销扫描快照。
    ctx.scanService?.markDirty()
  }
  for (const [file, event] of changedFiles) {
    // module-graph provider 直接调度 snapshot 时不会经过 lifecycle watchChange；
    // 先失效入口缓存，确保本批次重建读取最新 app.json/app.json.ts，尤其是
    // 页面拓扑和 workers 配置删除场景。
    if (isAppConfigSource(ctx, file)) {
      ctx.scanService?.markDirty()
    }
    await ctx.autoRoutesService?.handleFileChange(file, resolveAutoRoutesWatchChangeEvent(event) ?? event)
    const isDirectoryCreate = event === 'create' && path.extname(file) === ''
    if (missingSources.has(file) || isDirectoryCreate) {
      // 按当前真实文件状态退休入口；create 事件也可能在对应路径被移除后才处理。
      removeDeletedEntries(ctx, file)
      // snapshot 在构建服务完成上下文初始化后执行。
      const compilerContext = ctx as CompilerContext
      invalidateGlassEaselSource(compilerContext, file)
      continue
    }
    if (isTemplate(file)) {
      await ctx.wxmlService?.scan(file)
    }
  }
  const routeSignature = ctx.autoRoutesService?.getSignature()
  const routeTopologyChanged = emittedRouteSignature !== routeSignature
  const routeDependentEntries = new Set<string>()
  if (routeTopologyChanged) {
    // JSON/WXML 的结构事件可能先于脚本目录 watcher 抵达；options 必须读取同一份新路由。
    ctx.scanService?.markDirty()
    for (const id of [RESOLVED_VIRTUAL_ID, WEVU_AUTO_ROUTES_RESOLVED_MODULE_ID]) {
      invalidateFileCache(id)
      ctx.moduleGraphService.recordChangedFile(id, 'update')
      for (const entry of ctx.moduleGraphService.invalidate(id)) {
        routeDependentEntries.add(entry)
      }
    }
  }
  return { routeSignature, routeTopologyChanged, routeDependentEntries, entryTopologyChanged }
}
