import type { UploadPlatform } from './types'
import { getMiniProgramPlatformDescriptor, resolveMiniProgramPlatform } from '@weapp-core/shared'

const UPLOAD_PLATFORM_IDS: readonly UploadPlatform[] = ['weapp', 'alipay', 'tt', 'xhs', 'jd', 'swan']

export function isUploadPlatform(value: string | undefined): value is UploadPlatform {
  return value !== undefined && (UPLOAD_PLATFORM_IDS as readonly string[]).includes(value)
}

export function resolveUploadPlatform(input?: string | null): UploadPlatform | undefined {
  const platform = resolveMiniProgramPlatform(input ?? undefined)
  return isUploadPlatform(platform) ? platform : undefined
}

export interface UploadProjectConfig {
  fileName: string
  rootKey: string
}

/** 复用共享平台描述表，避免在独立上传包里复制六端配置文件名与根字段。 */
export function getUploadProjectConfig(platform: UploadPlatform): UploadProjectConfig {
  const descriptor = getMiniProgramPlatformDescriptor(platform)
  const rootKey = descriptor.projectConfigRootKeys[0]
  if (!rootKey) {
    throw new Error(`平台 ${platform} 缺少项目配置根目录字段。`)
  }
  return {
    fileName: descriptor.projectConfigFileName,
    rootKey,
  }
}
