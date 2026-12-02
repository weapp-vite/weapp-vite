import type { MpPlatform } from '../../types'
import { randomUUID } from 'node:crypto'
import { copyFile, rename } from 'node:fs/promises'
import { supportsMiniProgramAutoTouchAppStyle } from '@weapp-core/shared'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'

export type TouchAppWxssOption = boolean | 'auto' | undefined

function isCompilerContentDirtyReason(reason: string) {
  return /^(?:compiler-content|tailwind-content):/.test(reason)
}

function isAppShellTopologyDirtyReason(reason: string) {
  return reason.startsWith('app-shell-dependent:')
}

export function resolveTouchAppWxssEnabled(options: {
  option?: TouchAppWxssOption
  platform: MpPlatform
  dirtyReasonSummary?: readonly string[]
  managedCompiler?: boolean
  managedTailwindcss?: boolean
}): boolean {
  const resolvedOption = options.option ?? 'auto'
  if (resolvedOption === true) {
    return true
  }
  if (resolvedOption === false) {
    return false
  }
  if (options.dirtyReasonSummary?.some(isAppShellTopologyDirtyReason)) {
    return supportsMiniProgramAutoTouchAppStyle(options.platform)
  }
  // 内置 compiler 已通过原生 emit 更新样式，不再追加可能让 AppService 丢失状态的全局重载。
  return supportsMiniProgramAutoTouchAppStyle(options.platform)
    && !options.managedCompiler
    && !options.managedTailwindcss
    && options.dirtyReasonSummary?.some(isCompilerContentDirtyReason) === true
}

/** 仅刷新元数据，不生成缺失产物；宿主占用文件时作为原子替换的回退路径。 */
async function touchExistingFileTimestamp(filename: string) {
  const time = new Date()
  try {
    await fs.utimes(filename, time, time)
    return true
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false
    }
    throw error
  }
}

/** 通过同目录原子重命名重新发出宿主文件事件，同时保留 bundler 已写入的内容。 */
async function republishExistingFile(filename: string) {
  const temporary = `${filename}.weapp-vite-output-${randomUUID()}.tmp`
  try {
    // 先复制完整字节，再用单次原子替换发布目标，避免目标路径在两次 rename
    // 之间短暂消失，宿主或诊断读取方不会观察到 ENOENT。
    await copyFile(filename, temporary)
    try {
      await rename(temporary, filename)
    }
    catch (error) {
      // Windows 宿主可能在读取输出文件时保持目标文件句柄。此时替换目标会返回
      // EPERM/EBUSY，但原生构建器已经写出完整内容；保留目标文件并刷新元数据，
      // 避免把宿主的读锁误报为构建失败。
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') {
        return await touchExistingFileTimestamp(filename)
      }
      throw error
    }
    return await touchExistingFileTimestamp(filename)
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false
    }
    throw error
  }
  finally {
    await fs.rm(temporary, { force: true }).catch(() => {})
  }
}

/** 通过原子替换通知 DevTools 重新读取已发布资产，保留原生构建器写出的字节。 */
export async function republishExistingAppAsset(filename: string) {
  return await republishExistingFile(filename)
}

export async function touchExistingAppStyle(filename: string) {
  return await republishExistingAppAsset(filename)
}

/**
 * 让微信开发者工具重新读取本轮原生构建发布的样式资产。
 *
 * 原生 bundler 已经负责写入内容；这里仅重新发布已存在文件，避免直接写回
 * 构建产物，同时覆盖页面和分包样式（而不是只刷新 app.wxss）。
 */
export async function touchExistingOutputStyles(
  outDir: string,
  fileNames: Iterable<string>,
  styleExtension: string,
) {
  const suffix = `.${styleExtension.replace(/^\./, '')}`
  const resolvedOutDir = path.resolve(outDir)
  const files = new Set<string>()
  for (const fileName of fileNames) {
    const normalized = fileName.replaceAll('\\', '/')
    // app.wxss 的刷新仍由现有 touchAppWxss 策略单独决定，避免页面样式补丁
    // 意外触发 AppService 全局重载。
    if (normalized.endsWith(suffix) && normalized !== `app${suffix}`) {
      const target = path.resolve(resolvedOutDir, normalized)
      const relative = path.relative(resolvedOutDir, target)
      if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        continue
      }
      files.add(target)
    }
  }
  await Promise.all(Array.from(files, fileName => republishExistingFile(fileName)))
  return files
}

/** 重新发布本轮已写出的脚本产物，让 DevTools 的 classic watcher 观察到页面更新。 */
export async function republishExistingOutputScripts(outDir: string, fileNames: Iterable<string>) {
  const resolvedOutDir = path.resolve(outDir)
  const files = new Set<string>()
  for (const fileName of fileNames) {
    const normalized = fileName.replaceAll('\\', '/')
    if (!normalized.endsWith('.js')) {
      continue
    }
    const target = path.resolve(resolvedOutDir, normalized)
    const relative = path.relative(resolvedOutDir, target)
    if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      continue
    }
    files.add(target)
  }
  const orderedFiles = [...files].sort((left, right) => {
    const leftIsAppEntry = path.relative(resolvedOutDir, left) === 'app.js'
    const rightIsAppEntry = path.relative(resolvedOutDir, right) === 'app.js'
    return Number(leftIsAppEntry) - Number(rightIsAppEntry)
  })
  for (const fileName of orderedFiles) {
    await republishExistingFile(fileName)
  }
  return files
}
