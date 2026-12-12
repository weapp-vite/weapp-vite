import type { UploadPlatform } from './types'
import { access, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { getUploadProjectConfig } from './platforms'

/** 确保官方工具读取的目录正是本次构建输出，拒绝误传旧目录或同名配置。 */
export async function validateUploadProject(options: {
  platform: UploadPlatform
  projectPath: string
  outDir: string
  sourceConfigPath?: string
}) {
  const { fileName, rootKey } = getUploadProjectConfig(options.platform)
  if (options.sourceConfigPath && path.basename(options.sourceConfigPath) !== fileName) {
    throw new Error(`上传工具只读取 ${fileName}，请使用此标准文件名，避免读取其他项目配置。`)
  }
  const configPath = path.join(options.projectPath, fileName)
  const config: unknown = JSON.parse(await readFile(configPath, 'utf8'))
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError(`${fileName} 必须是 JSON 对象。`)
  }
  // 共享描述表把源码侧兼容字段排在产物根目录之后；只读取 SDK 实际使用的首字段。
  const root = (config as Record<string, unknown>)[rootKey]
  if (typeof root !== 'string' || !root.trim()) {
    throw new Error(`${fileName} 缺少代码目录 ${rootKey}。`)
  }
  const sdkRoot = path.resolve(options.projectPath, root)
  const [actualRoot, outputRoot] = await Promise.all([
    realpath(sdkRoot),
    realpath(options.outDir),
  ])
  if (actualRoot !== outputRoot) {
    throw new Error(`${fileName} 的代码目录与本次构建输出不一致，已阻止上传旧产物。请检查项目配置根目录与 build.outDir。`)
  }
  await access(path.join(outputRoot, 'app.json'))
}
