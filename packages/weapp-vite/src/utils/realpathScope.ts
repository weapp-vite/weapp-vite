import { realpathSync } from 'node:fs'

let activePaths: Map<string, string> | undefined
let buildPaths: Map<string, string> | undefined
let buildScopeCount = 0

/**
 * 在单次构建生命周期内启用真实路径解析缓存，返回幂等释放函数。
 * 嵌套调用共享同一份构建级缓存，直至所有作用域释放后清空。
 */
export function beginBuildRealpathCache(): () => void {
  buildScopeCount += 1
  buildPaths ??= new Map()
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    buildScopeCount = Math.max(0, buildScopeCount - 1)
    if (buildScopeCount === 0) {
      buildPaths = undefined
    }
  }
}

/**
 * 清理构建级真实路径缓存；不传文件时清空整份缓存，确保 watch 变更或软链改指立即可见。
 */
export function invalidateBuildRealpath(file?: string): void {
  if (!buildPaths) {
    return
  }
  if (!file) {
    buildPaths.clear()
    return
  }
  buildPaths.delete(file)
}

/** 仅在同步图遍历中复用成功的真实路径解析；若存在构建级作用域则复用构建级缓存。 */
export function withRealpathScope<T>(read: () => T): T {
  const previous = activePaths
  activePaths ??= buildPaths ?? new Map()
  try {
    return read()
  }
  finally {
    activePaths = previous
  }
}

/** 失败保持原始异常语义，避免缺失文件在随后创建后仍命中失败缓存。 */
export function resolveRealpath(file: string): string {
  const cached = activePaths?.get(file) ?? buildPaths?.get(file)
  if (cached !== undefined) {
    return cached
  }
  const resolved = realpathSync.native(file)
  if (activePaths) {
    activePaths.set(file, resolved)
  }
  if (buildPaths && buildPaths !== activePaths) {
    buildPaths.set(file, resolved)
  }
  return resolved
}
