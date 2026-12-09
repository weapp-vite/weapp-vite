import type { MutableCompilerContext } from '../../context'
import { cp, mkdir, readdir, realpath, rm, stat } from 'node:fs/promises'
import nativePath from 'node:path'
import path from 'pathe'
import { debug, logger } from '../../context/shared'
import { getPreservedNpmDirNames } from '../../platform'

function resolvePreservedNpmDirNames(configService: NonNullable<MutableCompilerContext['configService']>) {
  return new Set(getPreservedNpmDirNames(configService.platform, {
    alipayNpmMode: configService.weappViteConfig?.npm?.alipayNpmMode,
  }))
}

export function isOutputRootInsideOutDir(outDir: string, pluginOutputRoot: string) {
  const relativeToOutDir = path.relative(outDir, pluginOutputRoot)
  return relativeToOutDir === '' || (!relativeToOutDir.startsWith('..') && !path.isAbsolute(relativeToOutDir))
}

function containsPhysicalDirectory(parent: string, directory: string) {
  const relative = nativePath.relative(parent, directory)
  return relative !== '..' && !relative.startsWith(`..${nativePath.sep}`) && !nativePath.isAbsolute(relative)
}

interface CleanupDirectory {
  root: string
  entries: string[]
}

async function readCleanupDirectory(projectRoot: string, requestedRoot: string): Promise<CleanupDirectory | undefined> {
  try {
    const root = await realpath(requestedRoot)
    if (containsPhysicalDirectory(root, projectRoot)) {
      throw new Error(`[weapp-vite] 拒绝清空 ${requestedRoot}：输出目录不能与项目根目录相同或包含项目根目录。`)
    }
    return { root, entries: await readdir(root) }
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

async function removeDirectoryEntries(
  directory: CleanupDirectory | undefined,
  preserveDirNames?: Set<string>,
) {
  if (!directory) {
    return []
  }
  const deletedPaths: string[] = []

  await Promise.all(directory.entries.map(async (name) => {
    if (preserveDirNames?.has(name)) {
      return
    }

    const absolutePath = nativePath.join(directory.root, name)
    await rm(absolutePath, {
      recursive: true,
      force: true,
    })
    deletedPaths.push(absolutePath)
  }))

  return deletedPaths.sort()
}

export function resetEmittedOutputCaches(
  runtimeState: MutableCompilerContext['runtimeState'],
) {
  runtimeState.json.emittedSource.clear()
  runtimeState.asset.emittedBuffer.clear()
  runtimeState.asset.scopedSlotGenerics.clear()
  runtimeState.build?.output?.emittedSource.clear()
  runtimeState.css.emittedSource.clear()
  runtimeState.css.transformedSidecarSource.clear()
  runtimeState.wxml.emittedCode.clear()
}

export function shouldCleanOutputs(
  configService: NonNullable<MutableCompilerContext['configService']>,
  phase: 'startup' | 'rebuild',
) {
  if (configService.inlineConfig.build?.emptyOutDir === false) {
    return false
  }
  // Vite 在 renderStart 清空目录，晚于此阶段的模板转换失败会丢失上一轮产物。
  // 开发重建由 output-publication 在原生 write 成功后按已提交清单裁剪旧文件。
  if (phase === 'rebuild' && configService.isDev) {
    return false
  }
  // 嵌套插件输出由子目标拥有；主应用增量只按自身输出清单裁剪，不能清空子目标。
  if (phase === 'rebuild' && !configService.pluginOnly && configService.absolutePluginOutputRoot
    && isOutputRootInsideOutDir(configService.outDir, configService.absolutePluginOutputRoot)) {
    return false
  }
  return phase === 'rebuild' || !configService.isDev || configService.weappViteConfig.cleanOutputsInDev !== false
}

export async function cleanOutputs(
  configService: NonNullable<MutableCompilerContext['configService']>,
) {
  const { mpDistRoot, outDir, absolutePluginOutputRoot: pluginOutputRoot } = configService
  const externalPluginRoot = pluginOutputRoot && !isOutputRootInsideOutDir(outDir, pluginOutputRoot) ? pluginOutputRoot : undefined
  if (!mpDistRoot && !externalPluginRoot) {
    return
  }

  // 在删除任一条目之前，先检查两个目标实际指向的目录。
  const projectRoot = await realpath(configService.cwd)
  const [main, plugin] = await Promise.all([
    mpDistRoot ? readCleanupDirectory(projectRoot, outDir) : undefined,
    externalPluginRoot ? readCleanupDirectory(projectRoot, externalPluginRoot) : undefined,
  ])
  if (mpDistRoot) {
    const preservedNpmDirNames = !configService.isDev && !configService.pluginOnly && !configService.weappLibConfig?.enabled
      ? undefined
      : resolvePreservedNpmDirNames(configService)
    const deletedFilePaths = await removeDirectoryEntries(main, preservedNpmDirNames)
    debug?.('deletedFilePaths', deletedFilePaths)
    logger.success(`已清空 ${configService.relativeCwd(outDir)} 目录`)
  }
  if (externalPluginRoot && !(main && plugin && containsPhysicalDirectory(main.root, plugin.root))) {
    const deletedPluginFiles = await removeDirectoryEntries(plugin)
    debug?.('deletedPluginOutput', deletedPluginFiles)
    logger.success(`已清空 ${configService.relativeCwd(externalPluginRoot)} 目录`)
  }
}

export async function syncExternalPluginOutputs(
  configService: NonNullable<MutableCompilerContext['configService']>,
) {
  const pluginOutputRoot = configService.absolutePluginOutputRoot
  const pluginRoot = configService.absolutePluginRoot
  if (!pluginOutputRoot || !pluginRoot) {
    return
  }

  if (isOutputRootInsideOutDir(configService.outDir, pluginOutputRoot)) {
    return
  }

  const pluginBundleRoot = path.resolve(pluginOutputRoot, path.basename(pluginRoot))
  try {
    await stat(pluginBundleRoot)
  }
  catch {
    return
  }

  await mkdir(pluginOutputRoot, { recursive: true })
  const entries = await readdir(pluginBundleRoot)
  await Promise.all(entries.map(async (entry) => {
    await cp(path.resolve(pluginBundleRoot, entry), path.resolve(pluginOutputRoot, entry), {
      recursive: true,
      force: true,
    })
  }))
  await rm(pluginBundleRoot, {
    recursive: true,
    force: true,
  })
  logger.success(`已整理插件产物到 ${configService.relativeCwd(pluginOutputRoot)} 目录`)
}
