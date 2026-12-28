import type { OutputBundle } from 'rolldown'
import { Buffer } from 'node:buffer'
import { posix as path } from 'pathe'
import { resolveSubPackagePrefix } from './collector'
import { SHARED_CHUNK_VIRTUAL_PREFIX } from './constants'

export type BundleInvariantViolationCode
  = | 'missing-import-target'
    | 'dangling-virtual-shared-chunk'
    | 'cross-subpackage-leak'
    | 'independent-subpackage-leak'
    | 'missing-using-component'

export interface BundleInvariantViolation {
  code: BundleInvariantViolationCode
  owner: string
  target: string
  message: string
}

export interface BundleInvariantOptions {
  subPackageRoots?: Iterable<string>
  independentRoots?: Iterable<string>
  /** 是否校验本地相对/根路径 `usingComponents` 在产物中存在对应输出。 */
  checkUsingComponents?: boolean
}

function normalizeTargetPath(ownerFile: string, rawTarget: string): string {
  const cleaned = rawTarget.replace(/^\//, '')
  if (rawTarget.startsWith('/')) {
    return path.normalize(cleaned)
  }
  return path.normalize(path.join(path.dirname(ownerFile), rawTarget))
}

function hasComponentOutput(bundle: OutputBundle, basePath: string): boolean {
  return Boolean(
    Object.hasOwn(bundle, `${basePath}.js`)
    || Object.hasOwn(bundle, `${basePath}.json`)
    || Object.hasOwn(bundle, `${basePath}/index.js`)
    || Object.hasOwn(bundle, `${basePath}/index.json`),
  )
}

/**
 * 收集构建产物中的拓扑与归属不变量违例：
 * - chunk 静态导入目标必须在 bundle 中闭合存在
 * - 虚拟共享块前缀不得残留被消费
 * - 普通分包之间不得发生跨分包直接导入泄漏
 * - 独立分包不得引用主包或其他分包 chunk
 * - 可选校验本地 `usingComponents` 目标存在对应产物
 */
export function collectBundleInvariantViolations(
  bundle: OutputBundle,
  options: BundleInvariantOptions = {},
): BundleInvariantViolation[] {
  const subPackageRoots = Array.from(options.subPackageRoots ?? []).filter(Boolean)
  const independentRoots = Array.from(options.independentRoots ?? []).filter(Boolean)
  const independentSet = new Set(independentRoots)
  const allSubRoots = Array.from(new Set([...subPackageRoots, ...independentRoots]))
  const violations: BundleInvariantViolation[] = []

  for (const [fileName, output] of Object.entries(bundle)) {
    if (output.type === 'chunk') {
      const ownerRoot = resolveSubPackagePrefix(fileName, allSubRoots)
      const isIndependent = Boolean(ownerRoot && independentSet.has(ownerRoot))

      for (const imported of output.imports) {
        if (imported.startsWith(`${SHARED_CHUNK_VIRTUAL_PREFIX}/`)) {
          violations.push({
            code: 'dangling-virtual-shared-chunk',
            owner: fileName,
            target: imported,
            message: `${fileName} 仍引用未落地的虚拟共享块 ${imported}`,
          })
        }

        if (!Object.hasOwn(bundle, imported)) {
          violations.push({
            code: 'missing-import-target',
            owner: fileName,
            target: imported,
            message: `${fileName} 导入的 ${imported} 在最终产物中不存在`,
          })
          continue
        }

        const targetRoot = resolveSubPackagePrefix(imported, allSubRoots)
        if (isIndependent && targetRoot !== ownerRoot) {
          violations.push({
            code: 'independent-subpackage-leak',
            owner: fileName,
            target: imported,
            message: `独立分包 ${ownerRoot} 的 ${fileName} 非法引用了包外 chunk ${imported}`,
          })
        }
        else if (targetRoot && targetRoot !== ownerRoot) {
          violations.push({
            code: 'cross-subpackage-leak',
            owner: fileName,
            target: imported,
            message: `${ownerRoot ? `分包 ${ownerRoot}` : '主包'} 的 ${fileName} 跨包引用了分包 ${targetRoot} 的 ${imported}`,
          })
        }
      }
      continue
    }

    if (options.checkUsingComponents && output.type === 'asset' && fileName.endsWith('.json')) {
      const sourceText = typeof output.source === 'string'
        ? output.source
        : Buffer.from(output.source).toString('utf8')
      let parsed: Record<string, unknown> | undefined
      try {
        parsed = JSON.parse(sourceText) as Record<string, unknown>
      }
      catch {
        continue
      }
      const usingComponents = parsed?.usingComponents
      const placeholders = parsed?.componentPlaceholder as Record<string, unknown> | undefined
      if (!usingComponents || typeof usingComponents !== 'object') {
        continue
      }
      for (const [componentName, targetValue] of Object.entries(usingComponents as Record<string, unknown>)) {
        if (typeof targetValue !== 'string' || !targetValue) {
          continue
        }
        if (targetValue.startsWith('plugin://') || targetValue.startsWith('plugin-private://')) {
          continue
        }
        if (placeholders && Object.hasOwn(placeholders, componentName)) {
          continue
        }
        if (!targetValue.startsWith('.') && !targetValue.startsWith('/')) {
          continue
        }
        const resolvedBase = normalizeTargetPath(fileName, targetValue).replace(/\.(?:js|json)$/, '')
        if (!hasComponentOutput(bundle, resolvedBase)) {
          violations.push({
            code: 'missing-using-component',
            owner: fileName,
            target: targetValue,
            message: `${fileName} 声明的组件 ${componentName} (${targetValue}) 在产物中缺少对应文件`,
          })
        }
      }
    }
  }

  return violations
}

/** 断言构建产物满足全部拓扑与归属不变量；若存在违例则抛出汇总错误。 */
export function assertBundleInvariants(
  bundle: OutputBundle,
  options: BundleInvariantOptions = {},
): void {
  const violations = collectBundleInvariantViolations(bundle, options)
  if (violations.length > 0) {
    const summary = violations.map(item => `[${item.code}] ${item.message}`).join('\n')
    throw new Error(`Bundle invariant violations (${violations.length}):\n${summary}`)
  }
}
