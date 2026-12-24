import type { ResolveSharedChunkNameOptions } from './chunkStrategy'
import { isResolvedGraphWrapper, parseSidecarSourceMetadata } from '../moduleGraph/protocol'
import { isLogicalEntrySource } from '../moduleGraph/traversal'
import { withRealpathScope } from '../utils/realpathScope'
import { resolveSharedChunkName } from './chunkStrategy'
import { resolveSubPackagePrefix } from './chunkStrategy/collector'
import { createHoistRootResolver } from './chunkStrategy/naming'
import { getTakeImporters } from './chunkStrategy/state'

export type AdvancedChunkNameResolver = (
  id: string,
  ctx: ResolveSharedChunkNameOptions['ctx'],
) => string | undefined

function testByReg2DExpList(reg2DExpList: RegExp[][]) {
  return (id: string) =>
    reg2DExpList.some(regExpList => regExpList.some((regExp) => {
      regExp.lastIndex = 0
      return regExp.test(id)
    }))
}

export interface AdvancedChunkResolverOptions {
  dynamicEntryRoots?: Map<string, string>
  relativeAbsoluteSrcRoot: ResolveSharedChunkNameOptions['relativeAbsoluteSrcRoot']
  getSubPackageRoots: () => ResolveSharedChunkNameOptions['subPackageRoots']
  strategy: ResolveSharedChunkNameOptions['strategy']
  vendorsMatchers: RegExp[][]
  resolvePreservedName?: AdvancedChunkNameResolver
  forceDuplicateTester?: ResolveSharedChunkNameOptions['forceDuplicateTester']
  sharedMode?: ResolveSharedChunkNameOptions['sharedMode']
  resolveSharedMode?: ResolveSharedChunkNameOptions['resolveSharedMode']
  resolveSharedPath?: ResolveSharedChunkNameOptions['resolveSharedPath']
}

export function createAdvancedChunkNameResolver(options: AdvancedChunkResolverOptions): AdvancedChunkNameResolver {
  const {
    relativeAbsoluteSrcRoot,
    getSubPackageRoots,
    strategy,
    vendorsMatchers,
    forceDuplicateTester,
    sharedMode,
    resolveSharedMode,
    resolveSharedPath,
  } = options

  const isVendor = testByReg2DExpList(vendorsMatchers)
  const resolveHoistRoot = strategy === 'hoist'
    ? createHoistRootResolver({ isVendor, resolveSharedMode, resolveSharedPath, resolvePreservedName: options.resolvePreservedName })
    : undefined

  return (id, ctx) => withRealpathScope(() => {
    if (parseSidecarSourceMetadata(id)) {
      return undefined
    }
    const info = ctx.getModuleInfo(id)
    // 生产 watch 复用输出配置；新增主包或静态消费者后不能沿用上一轮的目录。
    if (options.dynamicEntryRoots?.size) {
      options.dynamicEntryRoots.delete(id)
    }
    // 单一消费者的图包装模块不会独立分块，不能将虚拟 ID 当作磁盘路径探测。
    if (isResolvedGraphWrapper(id)
      && (info?.importers?.length ?? 0) <= 1 && !info?.dynamicImporters?.length && !getTakeImporters(id)?.size) {
      return undefined
    }
    if (isLogicalEntrySource(id, info?.importers)) {
      return undefined
    }
    // 只改动态入口文件的目录，不把懒加载模块合入同步 common 块。
    if (options.dynamicEntryRoots && info?.dynamicImporters?.length && !info.importers?.length && !info.isEntry) {
      const roots = [...getSubPackageRoots()]
      let owner: string | undefined
      for (const importer of info.dynamicImporters) {
        const parent = ctx.getModuleInfo(importer)
        if (!parent?.isEntry && (parent?.importers?.length !== 1 || parent.dynamicImporters?.length || !isLogicalEntrySource(importer, parent.importers))) {
          owner = undefined
          break
        }
        const root = resolveSubPackagePrefix(relativeAbsoluteSrcRoot(importer), roots)
        if (!root || (owner && owner !== root)) {
          owner = undefined
          break
        }
        owner = root
      }
      if (owner) {
        options.dynamicEntryRoots.set(id, owner)
      }
    }
    // vendor 桶与分包落位由命名层按消费者统一决策，避免依赖产物名后缀二次改名丢失消费者信息。
    return resolveSharedChunkName({
      id,
      ctx,
      relativeAbsoluteSrcRoot,
      subPackageRoots: getSubPackageRoots(),
      strategy,
      forceDuplicateTester,
      sharedMode,
      resolveSharedMode,
      resolveSharedPath,
      isVendor,
      resolveHoistRoot,
    })
  })
}
