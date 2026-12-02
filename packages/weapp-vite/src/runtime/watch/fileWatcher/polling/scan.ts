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

export function isMissing(error: unknown) {
  return (error as { code?: string } | undefined)?.code === 'ENOENT'
}

export function fileSignature(info: Stats) {
  return `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`
}

function directorySignature() {
  return 'directory'
}

/** 按目标根递归收集文件与目录签名；目标缺失时返回空结果，下次扫描重新探测。 */
export function createScanner(options: FileWatchOptions, getTargets: () => string[]) {
  const ignored = compileIgnored(options.ignored)

  const shouldIgnore = (file: string, stats?: Stats) => ignored(file, stats)

  const collectFile = async (file: string, scan: Scan, visited: Set<string>): Promise<void> => {
    const info = await stat(file)
    if (info.isDirectory()) {
      await collectDirectory(file, scan, 0, visited)
      return
    }
    if (!info.isFile()) {
      return
    }
    scan.set(file, { file, kind: 'file', signature: fileSignature(info) })
  }

  const collectDirectory = async (directory: string, scan: Scan, depth: number, visited: Set<string>): Promise<void> => {
    // 符号链接环会持续生成新逻辑路径；按真实目录去重，首个逻辑路径拥有该子树。
    const real = await realpath(directory).catch(() => directory)
    if (visited.has(real)) {
      return
    }
    visited.add(real)
    scan.set(directory, { file: directory, kind: 'directory', signature: directorySignature() })
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    }
    catch (error) {
      if (isMissing(error)) {
        return
      }
      throw error
    }
    for (const entry of entries) {
      const file = path.join(directory, entry.name)
      let isDirectory = entry.isDirectory()
      let info
      if (!isDirectory && entry.isSymbolicLink()) {
        try {
          info = await stat(file)
          isDirectory = info.isDirectory()
        }
        catch {
          continue
        }
      }
      else if (!isDirectory && !entry.isFile()) {
        continue
      }
      if (isDirectory) {
        if (shouldIgnore(file)) {
          continue
        }
        if (options.depth === undefined || depth < options.depth) {
          await collectDirectory(file, scan, depth + 1, visited)
        }
        continue
      }
      info ??= await stat(file)
      if (!info.isFile() || shouldIgnore(file, info)) {
        continue
      }
      scan.set(file, { file, kind: 'file', signature: fileSignature(info) })
    }
  }

  return async (scanTargets = getTargets()): Promise<Scan> => {
    const scan: Scan = new Map()
    for (const target of scanTargets) {
      try {
        await collectFile(target, scan, new Set())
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
