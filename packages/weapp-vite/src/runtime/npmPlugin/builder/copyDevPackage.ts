import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, readdir } from 'node:fs/promises'
import path from 'node:path'
import { settlePackageBuilds } from './output'

const COPY_BATCH_SIZE = 16

/** 仅处理默认开发输出的普通目录，先检查整棵树，再由 npm 构建器分批复制。 */
export async function copyDevPackage(from: string, to: string) {
  const relative = path.relative(from, to)
  if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`))) {
    return false
  }
  const directories: { name: string, mode: number }[] = []
  const files: string[] = []
  async function inspect(name: string): Promise<boolean> {
    const source = path.join(from, name)
    const info = await lstat(source)
    if (!info.isDirectory()) {
      return false
    }
    directories.push({ name, mode: info.mode })
    for (const child of await readdir(source, { withFileTypes: true })) {
      const entry = path.join(name, child.name)
      if (child.isDirectory()) {
        if (!await inspect(entry)) {
          return false
        }
      }
      else if (child.isFile()) {
        files.push(entry)
      }
      else {
        return false
      }
    }
    return true
  }

  if (!await inspect('')) {
    return false
  }
  await mkdir(path.dirname(to), { recursive: true })
  for (const directory of directories) {
    await mkdir(path.join(to, directory.name))
  }
  for (let start = 0; start < files.length; start += COPY_BATCH_SIZE) {
    await settlePackageBuilds(files.slice(start, start + COPY_BATCH_SIZE).map(async (name) => {
      const source = path.join(from, name)
      const target = path.join(to, name)
      const info = await lstat(source)
      if (!info.isFile()) {
        throw new Error(`[npm] 复制时依赖文件类型已变化：${name}`)
      }
      await copyFile(source, target, constants.COPYFILE_EXCL)
      await chmod(target, info.mode)
    }))
  }
  // 子级写完后再恢复权限，避免只读目录阻断后续批次。
  for (const directory of directories.reverse()) {
    await chmod(path.join(to, directory.name), directory.mode)
  }
  return true
}
