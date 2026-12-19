import type { ResolveSharedChunkNameOptions } from './chunkStrategy'
import { isResolvedGraphWrapper, parseSidecarSourceMetadata } from '../moduleGraph/protocol'
import { isLogicalEntrySource } from '../moduleGraph/traversal'
import { withRealpathScope } from '../utils/realpathScope'
import { resolveSharedChunkName } from './chunkStrategy'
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
    // 单一消费者的图包装模块不会独立分块，不能将虚拟 ID 当作磁盘路径探测。
    if (isResolvedGraphWrapper(id)
      && (info?.importers?.length ?? 0) <= 1 && !info?.dynamicImporters?.length && !getTakeImporters(id)?.size) {
      return undefined
    }
    if (isLogicalEntrySource(id, info?.importers)) {
      return undefined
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
