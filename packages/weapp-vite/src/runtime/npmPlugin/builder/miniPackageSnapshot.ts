import type { NpmPackageFilesConfig } from '../../../types'
import { Buffer } from 'node:buffer'
import { lstat, readdir, readFile } from 'node:fs/promises'
import path from 'pathe'
import { transformJsModuleToCjs } from './jsModule'
import { createNpmPackageFileMatcher } from './packageFiles'

const READ_BATCH_SIZE = 16

/** 仅收集普通文件。先核实整棵树，遇到链接或特殊文件交由原有复制逻辑处理。 */
export async function readMiniPackageSnapshot(root: string, config?: NpmPackageFilesConfig) {
  if (!(await lstat(root)).isDirectory()) {
    return
  }
  const matches = createNpmPackageFileMatcher(config)
  const names: string[] = []
  async function visit(directory: string): Promise<boolean> {
    const entries = await readdir(path.join(root, directory), { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.includes('\\')) {
        return false
      }
      const name = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!await visit(name)) {
          return false
        }
      }
      else if (!entry.isFile()) {
        return false
      }
      else if (matches(name)) {
        names.push(name)
      }
    }
    return true
  }

  if (!await visit('')) {
    return
  }
  const contents = new Map<string, Buffer>()
  for (let offset = 0; offset < names.length; offset += READ_BATCH_SIZE) {
    const batch = names.slice(offset, offset + READ_BATCH_SIZE)
    const results = await Promise.allSettled(batch.map(name => readFile(path.join(root, name))))
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        throw result.reason
      }
      const name = batch[index]!
      let bytes = result.value
      if (path.extname(name) === '.js') {
        const source = bytes.toString('utf8')
        const code = await transformJsModuleToCjs(source, { markEsModule: true })
        if (code !== source) {
          bytes = Buffer.from(code)
        }
      }
      contents.set(name, bytes)
    }
  }
  return contents
}
