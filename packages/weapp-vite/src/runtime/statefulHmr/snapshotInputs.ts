import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import path from 'pathe'
import { normalizeFsResolvedId } from '../../utils/resolvedId'

const largeFileBytes = 128 * 1024
const largeReadConcurrency = 4
const streamFileBytes = 12 * 1024 * 1024
const streamChunkBytes = 512 * 1024

function hashFile(file: string) {
  return readFile(file).then(content => createHash('sha256').update(content).digest('hex'))
}

export interface SnapshotInputScope {
  roots: string[]
  files: string[]
  excluded: string[]
  skipPaths?: string[]
}

export interface SnapshotInputs {
  scope: SnapshotInputScope
  versions: ReadonlyMap<string, string>
}

function excluded(file: string, scope: SnapshotInputScope) {
  return scope.excluded.some(root => file === root || file.startsWith(`${root}/`))
}

/** 新发现的外部依赖若没有构建前版本，保守地取消复用。 */
export function coversSnapshotInputs(inputs: SnapshotInputs, files: Iterable<string>) {
  return [...files].every((file) => {
    if (!path.isAbsolute(file)) {
      return true
    }
    const normalized = normalizeFsResolvedId(file)
    if (excluded(normalized, inputs.scope) || inputs.versions.has(normalized)) {
      return true
    }
    if (inputs.scope.skipPaths?.some(root => normalized === root || normalized.startsWith(`${root}/`))) {
      return false
    }
    // 目录清单本身证明未列出的后缀不存在；新入口的可选 sidecar 无需预先枚举。
    let child = normalized
    for (let parent = path.dirname(child); parent !== child; child = parent, parent = path.dirname(parent)) {
      const version = inputs.versions.get(parent)
      if (version === 'missing') {
        return true
      }
      if (version?.startsWith('directory:')) {
        const names = JSON.parse(version.slice('directory:'.length)) as string[]
        return !names.includes(path.basename(child))
      }
    }
    return false
  })
}

/** 内容版本同时覆盖目录增删；不依赖 mtime 精度，也不把输出和支持文件当作输入。 */
export async function captureSnapshotInputs(scope: SnapshotInputScope): Promise<SnapshotInputs> {
  const versions = new Map<string, string>()
  const physicalPaths = new Map<string, Promise<string>>()
  const visits = new Map<string, Promise<void>>()
  const fileVersions = new Map<string, Promise<string>>()
  let activeReads = 0
  const waiting: (() => void)[] = []
  async function hashLargeFile(file: string, size: number) {
    if (activeReads < largeReadConcurrency) {
      activeReads++
    }
    else {
      const slot = Promise.withResolvers<void>()
      waiting.push(slot.resolve)
      await slot.promise
    }
    try {
      if (size < streamFileBytes) {
        return await hashFile(file)
      }
      // 分块更新同一个摘要，避免每个并发任务都持有整份大文件。
      const hash = createHash('sha256')
      for await (const chunk of createReadStream(file, { highWaterMark: streamChunkBytes })) {
        hash.update(chunk)
      }
      return hash.digest('hex')
    }
    finally {
      // 直接将名额交给下一个等待者，避免新读取抢占刚释放的名额。
      const next = waiting.shift()
      if (next) {
        next()
      }
      else {
        activeReads--
      }
    }
  }
  const physicalPath = (file: string): Promise<string> => {
    let pending = physicalPaths.get(file)
    if (!pending) {
      pending = realpath(file).then(normalizeFsResolvedId).catch(async (error) => {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || path.dirname(file) === file) {
          throw error
        }
        return path.join(await physicalPath(path.dirname(file)), path.basename(file))
      })
      physicalPaths.set(file, pending)
    }
    return pending
  }
  const aliases = async (files: string[]) => [...new Set((await Promise.all(files.map(async file => [normalizeFsResolvedId(file), await physicalPath(file)]))).flat())]
  scope = { ...scope, excluded: await aliases(scope.excluded), skipPaths: await aliases(scope.skipPaths ?? []) }
  const record = (file: string, physical: string, version: string) => {
    versions.set(file, version)
    versions.set(physical, version)
  }
  const visit = (input: string, parents: ReadonlySet<string> = new Set()): Promise<void> => {
    const file = normalizeFsResolvedId(input)
    if (versions.has(file) || excluded(file, scope)) {
      return Promise.resolve()
    }
    let pending = visits.get(file)
    if (!pending) {
      pending = (async () => {
        const physical = await physicalPath(file)
        if (excluded(physical, scope)) {
          return
        }
        try {
          let stat = await lstat(file)
          if (stat.isDirectory() || stat.isSymbolicLink()) {
            const target = physical
            if (parents.has(target)) {
              versions.set(file, `cycle:${target}`)
              return
            }
            if (stat.isSymbolicLink()) {
              stat = await lstat(target)
            }
            if (stat.isDirectory()) {
              const names = (await readdir(file)).filter(name => !excluded(path.join(file, name), scope)
                && !scope.skipPaths?.includes(path.join(file, name))).sort()
              record(file, physical, `directory:${JSON.stringify(names)}`)
              const ancestors = new Set([...parents, target])
              await Promise.all(names.map(name => visit(path.join(file, name), ancestors)))
              return
            }
          }
          // 根目录递归和显式依赖共享本次访问；物理别名也只读取并散列同一份内容。
          let version = fileVersions.get(physical)
          if (!version) {
            // 只限制本轮大文件的读取与散列，目录递归和小文件不占用队列。
            version = stat.size >= largeFileBytes ? hashLargeFile(file, stat.size) : hashFile(file)
            fileVersions.set(physical, version)
          }
          record(file, physical, await version)
        }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw error
          }
          record(file, physical, 'missing')
        }
      })()
      visits.set(file, pending)
    }
    return pending
  }
  const roots = [...new Set(scope.roots.map(file => normalizeFsResolvedId(file)))].filter(file => !excluded(file, scope))
  const rootAliases = await aliases(roots)
  const files = [...new Set(scope.files.map(file => normalizeFsResolvedId(file)))]
  // 路径关系仅用于调度；根内依赖必须等目录内容版本确实覆盖后才能省略访问。
  const rootedFiles = files.filter(file => rootAliases.some(root => file === root || file.startsWith(`${root}/`)))
  const rooted = new Set(rootedFiles)
  await Promise.all([...roots, ...files.filter(file => !rooted.has(file))].map(file => visit(file)))
  const inputs = { scope, versions }
  // 根目录清单已经证明不存在的 sidecar，无需再次 realpath/lstat；跳过目录中的显式依赖仍单独读取。
  await Promise.all(rootedFiles.filter(file => !coversSnapshotInputs(inputs, [file])).map(file => visit(file)))
  return inputs
}

export function sameSnapshotInputs(left: SnapshotInputs, right: SnapshotInputs) {
  return left.versions.size === right.versions.size && [...left.versions].every(([file, version]) => right.versions.get(file) === version)
}

export async function validateSnapshotInputs(inputs: SnapshotInputs) {
  try {
    return sameSnapshotInputs(inputs, await captureSnapshotInputs(inputs.scope))
  }
  catch {
    // 无法确认输入版本时重新走原有编译路径，让原有诊断处理读取错误。
    return false
  }
}
