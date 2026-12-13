import type { UploadAction, UploadContext, UploadExecutionOptions, UploadPlatform, UploadResult } from './types'
import path from 'node:path'
import process from 'node:process'
import { prepareUpload } from './prepare'
import { executeUpload } from './process'
import { validateUploadProject } from './project'

export interface UploadProjectOptions extends Omit<UploadContext, 'cwd' | 'env'> {
  platform: UploadPlatform
  /** 执行目录，默认当前工作目录；相对 projectPath 与 outDir 以此为基准。 */
  cwd?: string
  env?: Record<string, string | undefined>
  /** 已构建代码目录；省略时与 projectPath 相同。 */
  outDir?: string
  sourceConfigPath?: string
}

/** 独立使用入口：产物校验、凭据准备与平台执行一次完成，不包含构建。 */
export async function uploadProject(
  project: UploadProjectOptions,
  action: UploadAction = 'upload',
  execution: UploadExecutionOptions = {},
): Promise<UploadResult> {
  const { platform, outDir, sourceConfigPath, ...rest } = project
  const cwd = rest.cwd ?? process.cwd()
  const context: UploadContext = {
    ...rest,
    cwd,
    projectPath: path.resolve(cwd, rest.projectPath),
    env: rest.env ?? process.env,
  }
  await validateUploadProject({
    platform,
    projectPath: context.projectPath,
    outDir: path.resolve(cwd, outDir ?? rest.projectPath),
    sourceConfigPath,
  })
  const upload = await prepareUpload(platform, context, action)
  return executeUpload(platform, context, upload.secrets, action, execution)
}
