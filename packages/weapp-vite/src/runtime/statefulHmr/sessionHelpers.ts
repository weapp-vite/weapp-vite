import type { RolldownWatcher } from 'rolldown'
import type { InlineConfig, ViteDevServer } from 'vite'
import type { DevBuildWatcherController } from '../buildPlugin/devBuildWatcher'
import type { StatefulHmrOutputFile } from './outputWriter'
import type { StatefulHmrDevEngineUpdate } from './viteAdapter'
import { Buffer } from 'node:buffer'
import { WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY } from '@weapp-core/constants'
import path from 'pathe'
import { isResolvedGraphWrapper, parseSidecarModuleId, parseSidecarSourceRequest } from '../../moduleGraph/protocol'
import { isSkippableResolvedId, normalizeFsResolvedId } from '../../utils/resolvedId'
import { readMappedHmrCode, wrapHmrCode } from './mappedCode'
import { isChangedNativeComponentSidecar } from './nativeComponentSidecar'
import { isStatefulHmrSnapshotAsset } from './outputOwnership'

type StatefulHmrAssetSource = Extract<StatefulHmrOutputFile, { type: 'asset' }>['source']
interface ClosableStatefulHmrSession {
  close: () => Promise<void>
}

/** DevEngine 创建时就校验 ESM 输出；不能修改小程序宿主共享的 CJS 配置。 */
export function withStatefulHmrOutputFormat(buildOptions: InlineConfig): InlineConfig {
  const rolldownOptions = buildOptions.build?.rolldownOptions
  const configuredOutput = rolldownOptions?.output
  const output = Array.isArray(configuredOutput)
    ? configuredOutput.map(item => ({ ...item, format: 'esm' as const }))
    : { ...(configuredOutput ?? {}), format: 'esm' as const }
  return {
    ...buildOptions,
    build: {
      ...(buildOptions.build ?? {}),
      rolldownOptions: {
        ...(rolldownOptions ?? {}),
        output,
      },
    },
  }
}

/** 判断路径是否为 JS/TS/Vue 可执行源码。 */
export function isStatefulHmrExecutableSource(file: string): boolean {
  return /\.(?:[cm]?[jt]sx?|vue)$/.test(file.split('?')[0]!)
}

/** 编译 provider 触发的内容变化使用统一 reason 前缀，保留旧 Tailwind reason 兼容。 */
export function isCompilerContentDirtyReason(reason: string): boolean {
  return /^(?:compiler-content|tailwind-content):/.test(reason)
}

function isUnsafeStatefulHmrReason(reason: string, allowCompilerContent = false): boolean {
  if (allowCompilerContent && isCompilerContentDirtyReason(reason)) {
    return false
  }
  return /^(?:entry-json-only|entry-local-asset|entry-style-only|entry-mixed-config|style-sidecar|react-template|compiler-content|tailwind-content):/.test(reason)
}

function isNonJavaScriptSidecarId(id: string): boolean {
  const sidecar = parseSidecarSourceRequest(id) ?? parseSidecarModuleId(id)
  return sidecar !== undefined && sidecar.kind !== 'script' && sidecar.kind !== 'jsx'
}

function statefulHmrAssetSourcesEqual(left: StatefulHmrAssetSource, right: StatefulHmrAssetSource): boolean {
  if (left === right) {
    return true
  }
  const leftBuffer = Buffer.isBuffer(left) ? left : Buffer.from(left)
  const rightBuffer = Buffer.isBuffer(right) ? right : Buffer.from(right)
  return leftBuffer.equals(rightBuffer)
}

/** 判断变更文件是否命中配置依赖，需重启 stateful HMR 宿主服务。 */
export function shouldRestartStatefulHmrServer(
  files: Iterable<string>,
  configFileDependencies: Iterable<string> = [],
): boolean {
  const normalizedConfigDependencies = new Set(
    Array.from(configFileDependencies, dependency => normalizeFsResolvedId(dependency)),
  )
  return Array.from(files).some(file =>
    normalizedConfigDependencies.has(normalizeFsResolvedId(file)),
  )
}

/** 判断非入口脚本依赖变更是否需要触发全量依赖重建。 */
export function shouldRebuildStatefulDependency(
  file: string,
  entryIds: ReadonlySet<string>,
  affectedEntries: ReadonlySet<string>,
  hasTrackedModule = false,
  isEmittedDependency = false,
): boolean {
  const normalizedFile = normalizeFsResolvedId(file)
  return isStatefulHmrExecutableSource(normalizedFile)
    && !entryIds.has(normalizedFile)
    && affectedEntries.size > 0
    // 已进入 DevEngine 的模块由实际 Patch/FullReload 分类，避免 source watcher 抢先重启。
    && !hasTrackedModule
    && !isEmittedDependency
}

/** 从产出 chunk 列表收集所有已发射的可执行源码路径。 */
export function collectStatefulHmrEmittedSourceIds(output: StatefulHmrOutputFile[], root: string): Set<string> {
  const sourceIds = new Set<string>()
  for (const item of output) {
    if (item.type !== 'chunk') {
      continue
    }
    for (const moduleId of Object.keys(item.modules ?? {})) {
      const sourceId = moduleId.split('?')[0]!
      // 先识别虚拟模块，拼接 root 后会丢失协议前缀，误把包装器当成磁盘源码。
      if (isSkippableResolvedId(sourceId) || isResolvedGraphWrapper(sourceId) || !isStatefulHmrExecutableSource(sourceId)) {
        continue
      }
      sourceIds.add(normalizeFsResolvedId(path.isAbsolute(sourceId) ? sourceId : path.resolve(root, sourceId)))
    }
  }
  return sourceIds
}

/** 将静态快照资源合并进产出列表，但不覆盖已存在的 DevEngine chunk。 */
export function mergeStatefulHmrSnapshotAssets(
  output: StatefulHmrOutputFile[],
  snapshotAssets: Iterable<StatefulHmrOutputFile>,
): void {
  for (const asset of snapshotAssets) {
    if (!isStatefulHmrSnapshotAsset(asset)) {
      continue
    }
    const index = output.findIndex(item => item.fileName === asset.fileName)
    if (index >= 0) {
      // DevEngine 入口包含注册桥和 HMR 模块上下文，静态快照不得覆盖其执行契约。
      if (output[index]?.type === 'chunk') {
        continue
      }
      output[index] = asset
    }
    else {
      output.push(asset)
    }
  }
}

/** 对比前后快照资源列表，返回内容发生变化的资源集合。 */
export function getChangedStatefulHmrSnapshotAssets(
  previous: Iterable<StatefulHmrOutputFile>,
  next: Iterable<StatefulHmrOutputFile>,
): StatefulHmrOutputFile[] {
  const previousAssets = new Map(
    Array.from(previous).flatMap(item => isStatefulHmrSnapshotAsset(item) ? [[item.fileName, item.source] as const] : []),
  )
  return Array.from(next).filter((item) => {
    if (!isStatefulHmrSnapshotAsset(item)) {
      return false
    }
    const previousSource = previousAssets.get(item.fileName)
    return previousSource === undefined || !statefulHmrAssetSourcesEqual(previousSource, item.source)
  })
}

/** 将 stateful HMR 会话包装为 RolldownWatcher 兼容适配器。 */
export function createWatcherAdapter(
  server: ViteDevServer,
  session: ClosableStatefulHmrSession,
  buildEvents: DevBuildWatcherController,
  borrowed = false,
): RolldownWatcher {
  let closePromise: Promise<void> | undefined
  const watcher: RolldownWatcher = {
    ...buildEvents.watcher,
    close() {
      // 独立宿主的生命周期已负责关闭会话并聚合错误，不能重复关闭后覆盖原始失败。
      return closePromise ??= borrowed ? session.close() : server.close()
    },
    on(event, listener) {
      buildEvents.watcher.on(event, listener)
      return watcher
    },
    off(event, listener) {
      buildEvents.watcher.off(event, listener)
      return watcher
    },
  }
  return watcher
}

/** 判断 DevEngine 更新是否满足纯 JS 热补丁安全条件。 */
export function isSafeJavaScriptPatch(
  files: string[],
  output: StatefulHmrDevEngineUpdate,
  dirtyReasonSummary: string[] = [],
  options: { allowCompilerContent?: boolean, allowTailwindContent?: boolean, root?: string, srcRoot?: string, entryIds?: Iterable<string> } = {},
): output is Extract<StatefulHmrDevEngineUpdate, { type: 'Patch' }> {
  return output.type === 'Patch'
    && files.every(file => /\.(?:[cm]?[jt]sx?|vue)$/.test(file))
    && !output.changedIds?.some(id => isNonJavaScriptSidecarId(id) && !isChangedNativeComponentSidecar(id, files, options))
    && !dirtyReasonSummary.some(reason => isUnsafeStatefulHmrReason(
      reason,
      options.allowCompilerContent === true || options.allowTailwindContent === true,
    ))
}

/** 判断文件变更是否必须触发快照构建。 */
export function requiresStatefulHmrSnapshot(file: string, dirtyReasonSummary: string[] = []): boolean {
  return /\.(?:jsx|tsx)$/.test(file)
    || !/\.(?:[cm]?[jt]sx?|vue)$/.test(file)
    || dirtyReasonSummary.some(reason => reason.startsWith('entry-mixed-asset:') || isUnsafeStatefulHmrReason(reason))
}

/** 判断路径是否属于非可执行静态资源文件。 */
export function isStatefulHmrAssetFile(file: string): boolean {
  return !/\.(?:[cm]?[jt]sx?|vue)$/.test(file)
}

/** 判断前后两批视觉/编译内容脏原因是否可以合并为同一事务。 */
export function shouldMergeStatefulHmrDirtyReasons(previous: readonly string[], next: readonly string[]): boolean {
  const isVisualTransactionReason = (reason: string) => reason.startsWith('entry-mixed-asset:') || isCompilerContentDirtyReason(reason)
  return previous.some(isVisualTransactionReason) && next.some(isVisualTransactionReason)
}

/** 判断脏原因摘要是否可仅通过快照更新完成而无需 JS 重建。 */
export function shouldUseStatefulHmrSnapshotOnly(dirtyReasonSummary: string[]): boolean {
  const hasAssetOnlyEntry = dirtyReasonSummary.some(reason =>
    /^(?:entry-json-only|entry-local-asset|entry-style-only|style-sidecar):/.test(reason),
  )
  return hasAssetOnlyEntry && dirtyReasonSummary.every(reason =>
    /^(?:entry-json-only|entry-local-asset|entry-style-only|style-sidecar|compiler-content|tailwind-content):/.test(reason),
  )
}

/** 写入或替换产出列表中的文本资源项。 */
export function setAsset(output: StatefulHmrOutputFile[], fileName: string, source: string): void {
  const index = output.findIndex(item => item.fileName === fileName)
  const asset: StatefulHmrOutputFile = { type: 'asset', fileName, source }
  if (index >= 0) {
    output[index] = asset
  }
  else {
    output.push(asset)
  }
}

/** 为全量构建产出的每个 JS chunk 注入 buildId 送达确认桩。 */
export function stampStatefulHmrFullBuild(output: StatefulHmrOutputFile[], buildId: string): void {
  for (const item of output) {
    if (item.type === 'chunk' && item.fileName.endsWith('.js')) {
      item.code = wrapHmrCode(
        readMappedHmrCode(item.code, item.fileName),
        `// weapp-vite-stateful-build:${buildId}\n`,
        `\nglobalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}] && globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}].payloadDelivered(${JSON.stringify(item.fileName)}, ${JSON.stringify(buildId)});\n`,
      )
    }
  }
}

/** 统一格式化 stateful HMR 错误对象为可读字符串。 */
export function formatStatefulHmrError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack || error.message
  }
  return String(error)
}
