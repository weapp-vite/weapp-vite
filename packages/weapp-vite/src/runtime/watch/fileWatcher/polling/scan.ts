/* eslint-disable ts/no-use-before-define -- 文件与目录扫描互为递归，保持自然阅读顺序 */
import type { Stats } from 'node:fs'
import type { FileWatchOptions } from '../types'
import { readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { compileIgnored } from '../../ignored'

export interface ScanEntry {
  file: string
  kind: 'file' | 'directory'
  signature: string
}

export type Scan = Map<string, ScanEntry>

const FS_CONCURRENCY = 32

export function isMissing(error: unknown) {
  return (error as { code?: string } | undefined)?.code === 'ENOENT'
}

export function fileSignature(info: Stats) {
  return `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`
}

function directorySignature() {
  return 'directory'
}

/** 全局有界并发：所有 readdir/stat/realpath 共用同一窗口，避免宽目录并行时句柄失控。 */
function createFsLimiter(limit: number) {
  let active = 0
  const waiting: Array<() => void> = []
  const release = () => {
    active -= 1
    waiting.shift()?.()
  }
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) {
      await new Promise<void>(resolve => waiting.push(resolve))
    }
    active += 1
    try {
      return await task()
    }
    finally {
      release()
    }
  }
}

/** 按目标根递归收集文件与目录签名；目标缺失时返回空结果，下次扫描重新探测。 */
export function createScanner(options: FileWatchOptions, getTargets: () => string[]) {
  const ignored = compileIgnored(options.ignored)

  const shouldIgnore = (file: string, stats?: Stats) => ignored(file, stats)

  const collectFile = async (
    file: string,
    scan: Scan,
    visited: Set<string>,
    limitFs: ReturnType<typeof createFsLimiter>,
  ): Promise<void> => {
    const info = await limitFs(() => stat(file))
    if (shouldIgnore(file, info)) {
      return
    }
    if (info.isDirectory()) {
      const identity = await limitFs(() => realpath(file).catch(() => file))
      await collectDirectory(file, identity, 0, scan, visited, limitFs)
      return
    }
    if (!info.isFile()) {
      return
    }
    scan.set(file, { file, kind: 'file', signature: fileSignature(info) })
  }

  const collectDirectory = async (
    directory: string,
    identity: string,
    depth: number,
    scan: Scan,
    visited: Set<string>,
    limitFs: ReturnType<typeof createFsLimiter>,
  ): Promise<void> => {
    // 符号链接环会持续生成新逻辑路径；用真实身份去重，首个逻辑路径拥有该子树。
    if (visited.has(identity)) {
      return
    }
    visited.add(identity)
    scan.set(directory, { file: directory, kind: 'directory', signature: directorySignature() })
    let entries
    try {
      entries = await limitFs(() => readdir(directory, { withFileTypes: true }))
    }
    catch (error) {
      if (isMissing(error)) {
        return
      }
      throw error
    }

    const fileTasks: Promise<void>[] = []
    const directoryTasks: Promise<void>[] = []
    const linkedDirectories: Array<{ file: string, identity: string }> = []
    const linkTasks: Promise<void>[] = []
    const canDescend = options.depth === undefined || depth < options.depth
    for (const entry of entries) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (canDescend && !shouldIgnore(file)) {
          directoryTasks.push((async () => {
            const info = await limitFs(() => stat(file)).catch(() => undefined)
            if (info?.isDirectory() && !shouldIgnore(file, info)) {
              await collectDirectory(file, path.join(identity, entry.name), depth + 1, scan, visited, limitFs)
            }
          })())
        }
        continue
      }
      if (entry.isFile()) {
        fileTasks.push((async () => {
          const info = await limitFs(() => stat(file)).catch(() => undefined)
          if (!info?.isFile() || shouldIgnore(file, info)) {
            return
          }
          scan.set(file, { file, kind: 'file', signature: fileSignature(info) })
        })())
        continue
      }
      if (!entry.isSymbolicLink()) {
        continue
      }
      // 符号链接先并发解析；目录链接在解析完成后再递归，文件链接按普通文件处理。
      linkTasks.push((async () => {
        const info = await limitFs(() => stat(file)).catch(() => undefined)
        if (!info || shouldIgnore(file, info)) {
          return
        }
        if (info.isDirectory()) {
          const linkIdentity = await limitFs(() => realpath(file).catch(() => file))
          linkedDirectories.push({ file, identity: linkIdentity })
          return
        }
        if (info.isFile()) {
          scan.set(file, { file, kind: 'file', signature: fileSignature(info) })
        }
      })())
    }
    await Promise.all(linkTasks)
    if (canDescend) {
      for (const linked of linkedDirectories) {
        if (!shouldIgnore(linked.file)) {
          directoryTasks.push(collectDirectory(linked.file, linked.identity, depth + 1, scan, visited, limitFs))
        }
      }
    }
    await Promise.all([...fileTasks, ...directoryTasks])
  }

  return async (scanTargets = getTargets()): Promise<Scan> => {
    const scan: Scan = new Map()
    const limitFs = createFsLimiter(FS_CONCURRENCY)
    for (const target of scanTargets) {
      try {
        await collectFile(target, scan, new Set(), limitFs)
      }
      catch (error) {
        // 目标尚不存在时下一次扫描会重新探测；缺失路径不会产生后代。
        if (!isMissing(error)) {
          throw error
        }
      }
    }
    return scan
  }
}
