import { isDeepStrictEqual } from 'node:util'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { z } from 'zod'
import { formatIdeConfig, parseIdeConfig, readIdeConfig } from './document'
import { isClassicLeaseProcessAlive, writeClassicIdeConfig } from './journal'
import { ideAssetWatchLeasePath } from './leases'
import { withClassicIdeConfigLock } from './lock'

export interface IdeAssetWatchConfig {
  ignore?: string[]
  [key: string]: unknown
}

interface AssetPrivateConfig {
  watchOptions?: IdeAssetWatchConfig
  [key: string]: unknown
}

export interface IdeAssetWatchLease {
  schemaVersion: 1
  pid: number
  configFile: string
  owner: string
  original: string | null
  installed: AssetPrivateConfig
  added: string[]
}

const watchOptionsSchema = z.looseObject({ ignore: z.array(z.string()) })
const assetJournalSchema = z.object({
  schemaVersion: z.literal(1),
  pid: z.number().int().positive(),
  configFile: z.string().min(1).default('project.private.config.json'),
  owner: z.string().min(1),
  original: z.string().nullable(),
  installed: z.looseObject({ watchOptions: watchOptionsSchema }),
  added: z.array(z.string()),
})
const requestedSchema = z.looseObject({ watchOptions: watchOptionsSchema.partial().optional() })

async function readAssetJournal(configPath: string): Promise<IdeAssetWatchLease | undefined> {
  try {
    const saved = assetJournalSchema.parse(await fs.readJSON(ideAssetWatchLeasePath(configPath)))
    if (saved.configFile !== path.basename(configPath)) {
      throw Object.assign(new Error('[weapp-vite] 资产租约绑定了不同的 IDE 配置路径，请使用原配置路径恢复。'), { code: 'EEXIST' })
    }
    const original = requestedSchema.parse(parseIdeConfig(saved.original))
    if (!saved.added.every(rule => saved.installed.watchOptions.ignore.includes(rule) && !original.watchOptions?.ignore?.includes(rule))) {
      throw new Error('新增监听规则与租约配置不一致')
    }
    return saved
  }
  catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code
    if (code === 'ENOENT') {
      return undefined
    }
    if (code) {
      throw cause
    }
    throw Object.assign(new Error('[weapp-vite] IDE 资产配置租约缺少可信进程身份或已损坏。请确认开发命令已退出，备份 ide-asset-watch.json 和项目私有配置，按 original 撤销 added 中的临时规则后再移除租约。', { cause }), { code: 'EEXIST' })
  }
}

/** 仅接受仍由调用者持有的资产租约，不恢复已被其他命令接管的配置。 */
export async function readIdeAssetWatchLease(configPath: string, owner?: string): Promise<IdeAssetWatchLease> {
  const saved = await readAssetJournal(configPath)
  if (!owner || !saved || saved.owner !== owner) {
    throw new Error('[weapp-vite] IDE 资产配置租约身份不匹配，拒绝恢复未知 owner 的配置。')
  }
  return saved
}

/** 从最新请求文本中移除本租约临时增加的 ignore，保留用户新增字段及格式。 */
export function restoreRequestedAssetWatch(source: string | null, saved: IdeAssetWatchLease): string | null {
  if (source === null) {
    return null
  }
  const current = parseIdeConfig(source) as AssetPrivateConfig
  if (isDeepStrictEqual(current, saved.installed)) {
    return saved.original
  }
  if (saved.original !== null && isDeepStrictEqual(current, parseIdeConfig(saved.original))) {
    return source
  }
  if (!current.watchOptions) {
    return source
  }
  const original = parseIdeConfig(saved.original) as AssetPrivateConfig
  const remaining = (current.watchOptions.ignore ?? []).filter(rule => !saved.added.includes(rule))
  current.watchOptions.ignore = remaining
  if (!remaining.length && !original.watchOptions?.ignore) {
    delete current.watchOptions.ignore
  }
  if (!Object.keys(current.watchOptions).length && !original.watchOptions) {
    delete current.watchOptions
  }
  return formatIdeConfig(current, source)
}

/** 删除前再次核验 token；失败保留租约以便准确报告恢复责任。 */
export async function releaseIdeAssetWatchLease(configPath: string, owner: string): Promise<void> {
  await readIdeAssetWatchLease(configPath, owner)
  await fs.remove(ideAssetWatchLeasePath(configPath))
}

/** 终止尚未发布的交接时只恢复本资产租约，不启用 classic 或重建产物。 */
export async function restoreLockedIdeAssetWatch(configPath: string, saved: IdeAssetWatchLease): Promise<void> {
  const current = await readIdeConfig(configPath)
  const restored = restoreRequestedAssetWatch(current, saved)
  const verified = await readIdeAssetWatchLease(configPath, saved.owner)
  if (verified.pid !== saved.pid) {
    throw new Error('[weapp-vite] IDE 资产配置租约进程身份已改变，拒绝恢复。')
  }
  if (restored !== current) {
    if (restored === null) {
      await fs.remove(configPath)
    }
    else {
      await writeClassicIdeConfig(configPath, restored)
    }
  }
  await releaseIdeAssetWatchLease(configPath, saved.owner)
}

/** 调用方持有路径短锁；只有可以证实进程已退出的完整租约可自动恢复。 */
export async function recoverStaleIdeAssetWatchLease(configPath: string) {
  const saved = await readAssetJournal(configPath)
  if (!saved) {
    return
  }
  if (isClassicLeaseProcessAlive(saved.pid)) {
    throw Object.assign(new Error('[weapp-vite] IDE 资产配置已由其他 owner 持有，请先关闭该开发命令后重试，不要删除活跃租约。'), { code: 'EEXIST' })
  }
  await restoreLockedIdeAssetWatch(configPath, saved)
}

export async function restoreOwnedIdeAssetWatch(configPath: string, owner?: string) {
  await withClassicIdeConfigLock(configPath, async () => {
    const saved = await readAssetJournal(configPath)
    if (saved) {
      if (!owner || saved.owner !== owner) {
        throw new Error('[weapp-vite] IDE 资产配置租约身份不匹配，拒绝恢复未知 owner 的配置。')
      }
      await restoreLockedIdeAssetWatch(configPath, saved)
    }
  })
}

/** classic 可以接收同一 owner 的资产租约；拒绝接管其他存活进程。 */
export async function assertIdeAssetHandoff(configPath: string, owner?: string) {
  if (owner) {
    await readIdeAssetWatchLease(configPath, owner)
  }
  else {
    await recoverStaleIdeAssetWatchLease(configPath)
  }
}
