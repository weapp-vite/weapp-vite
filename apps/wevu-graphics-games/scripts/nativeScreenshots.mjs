import { lstat, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { PNG } from 'pngjs'

/** 只给真目录输出证据；接受系统临时根目录的别名，不跟随用户目录链接。 */
export async function createNativeScreenshotWriter(directory) {
  if (!directory) {
    return undefined
  }
  const requested = path.resolve(directory)
  if (!(await lstat(requested)).isDirectory()) {
    throw new Error('Native screenshots require an existing directory, not a link')
  }
  const output = await realpath(requested)
  if (requested !== output) {
    const tempRoot = path.resolve(tmpdir())
    const relative = path.relative(tempRoot, requested)
    const canonicalRelative = path.relative(await realpath(tempRoot), output)
    const inTemp = !path.isAbsolute(canonicalRelative) && canonicalRelative !== '..' && !canonicalRelative.startsWith(`..${path.sep}`)
    const macAlias = process.platform === 'darwin' && /^\/(?:tmp|var)\//.test(requested) && output === `/private${requested}`
    if (!inTemp || (relative !== canonicalRelative && !macAlias)) {
      throw new Error('Native screenshots require a real path or the system temporary directory alias')
    }
  }

  return async function saveScreenshot(name, capture) {
    const file = path.join(output, name)
    const existing = await lstat(file).catch((error) => {
      if (error.code !== 'ENOENT') {
        throw error
      }
      return undefined
    })
    if (existing && !existing.isFile()) {
      throw new Error('Refusing a linked or non-regular native screenshot')
    }
    // adb exec-out 可能成功返回空流或部分数据；先完整解码再发布。
    const bytes = await capture()
    try {
      PNG.sync.read(bytes)
    }
    catch (error) {
      throw new Error(`Could not capture a complete PNG: ${name}`, { cause: error })
    }
    const staging = await mkdtemp(path.join(output, '.screenshot-'))
    const candidate = path.join(staging, name)
    try {
      await writeFile(candidate, bytes)
      await rename(candidate, file)
    }
    finally {
      await rm(staging, { force: true, recursive: true })
    }
  }
}
