import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

/** 静态架构不变量规则标识。 */
export type ArchitectureInvariantRule
  = | 'native-manifest-coverage'
    | 'tla-model-registration'
    | 'no-machine-specific-paths'
    | 'core-file-line-budget'

/** 静态架构不变量违例描述。 */
export interface ArchitectureInvariantViolation {
  rule: ArchitectureInvariantRule
  file: string
  message: string
}

/** 静态架构不变量检查配置。 */
export interface ArchitectureInvariantOptions {
  /** 核心包单文件默认最大行数预算（默认 1200 行，防止新增巨型单文件）。 */
  maxSourceLines?: number
  /** 历史大文件的分档行数棘轮基线（只允许下调，不允许继续上涨）。 */
  legacyFileLineBudgets?: Readonly<Record<string, number>>
  /** 需要受行数预算与机器路径守卫约束的核心源码目录。 */
  coreSourceRoots?: readonly string[]
}

const DEFAULT_MAX_SOURCE_LINES = 1_200
const DEFAULT_LEGACY_FILE_LINE_BUDGETS: Readonly<Record<string, number>> = {
  'packages/weapp-vite/src/runtime/buildPlugin/service.ts': 2_500,
  'packages/weapp-vite/src/runtime/statefulHmr/session.ts': 1_700,
}
const DEFAULT_CORE_SOURCE_ROOTS = [
  'packages/weapp-vite/src',
  'packages-runtime/wevu/src',
  'packages-runtime/wevu-compiler/src',
] as const

const IGNORED_DIRS = new Set(['node_modules', 'dist', 'target', '__tests__', '__fixtures__', '.git'])
const MACHINE_PATH_PATTERN = /\/Users\/[\w.-]+\/|\/home\/(?!pages\/)[\w.-]+\/|[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)[\w.-]+(?:\\{1,2}|\/)/

function toPosixRelative(root: string, absolutePath: string): string {
  return path.relative(root, absolutePath).split(path.sep).join('/')
}

function isEnoentError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT'
}

async function walkFiles(dir: string, predicate: (entryName: string) => boolean): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  }
  catch (error) {
    if (isEnoentError(error)) {
      return []
    }
    throw error
  }

  const results: string[] = []
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue
      }
      results.push(...await walkFiles(path.join(dir, entry.name), predicate))
    }
    else if (entry.isFile() && predicate(entry.name)) {
      results.push(path.join(dir, entry.name))
    }
  }
  return results
}

function isProductionTsFile(fileName: string): boolean {
  return fileName.endsWith('.ts')
    && !fileName.endsWith('.test.ts')
    && !fileName.endsWith('.spec.ts')
    && !fileName.endsWith('.d.ts')
}

async function checkNativeManifestCoverage(root: string): Promise<ArchitectureInvariantViolation[]> {
  const manifestRel = 'packages/ast-native/correctness.manifest.json'
  const manifestPath = path.join(root, manifestRel)
  const testDir = path.join(root, 'packages/ast-native/test')
  const diskTestFiles = await walkFiles(testDir, name => name.endsWith('.test.ts'))

  let rawManifest: string
  try {
    rawManifest = await readFile(manifestPath, 'utf8')
  }
  catch (error) {
    if (!isEnoentError(error)) {
      throw error
    }
    if (diskTestFiles.length > 0) {
      return [{
        rule: 'native-manifest-coverage',
        file: manifestRel,
        message: `检测到 ${diskTestFiles.length} 个 ast-native 测试文件，但缺少 ${manifestRel}`,
      }]
    }
    return []
  }

  const manifest = JSON.parse(rawManifest) as { suites?: Array<{ file: string }> }
  const registered = new Set((manifest.suites ?? []).map(suite => suite.file))
  const diskSuiteRefs = new Set(
    diskTestFiles.map(file => toPosixRelative(path.join(root, 'packages/ast-native'), file)),
  )

  const violations: ArchitectureInvariantViolation[] = []
  for (const suiteRef of [...diskSuiteRefs].sort()) {
    if (!registered.has(suiteRef)) {
      violations.push({
        rule: 'native-manifest-coverage',
        file: `packages/ast-native/${suiteRef}`,
        message: `Native correctness 测试未登记在 ${manifestRel} 的 suites 中`,
      })
    }
  }
  for (const suiteRef of [...registered].sort()) {
    if (!diskSuiteRefs.has(suiteRef)) {
      violations.push({
        rule: 'native-manifest-coverage',
        file: manifestRel,
        message: `${manifestRel} 登记了不存在的测试套件: ${suiteRef}`,
      })
    }
  }
  return violations
}

async function checkTlaModelRegistration(root: string): Promise<ArchitectureInvariantViolation[]> {
  const reviewedRel = 'scripts/tla/reviewed.json'
  const semanticsRel = 'scripts/tla/semantics.json'
  const modelFiles = (await Promise.all([
    walkFiles(path.join(root, 'packages'), name => name.endsWith('.tla.ts')),
    walkFiles(path.join(root, 'packages-runtime'), name => name.endsWith('.tla.ts')),
  ])).flat()

  async function readOptionalRegistry(relPath: string): Promise<string | null> {
    try {
      return await readFile(path.join(root, relPath), 'utf8')
    }
    catch (error) {
      if (isEnoentError(error)) {
        return null
      }
      throw error
    }
  }

  const [reviewedRaw, semanticsRaw] = await Promise.all([
    readOptionalRegistry(reviewedRel),
    readOptionalRegistry(semanticsRel),
  ])

  if (reviewedRaw === null || semanticsRaw === null) {
    if (modelFiles.length > 0 || reviewedRaw !== null || semanticsRaw !== null) {
      const missing: ArchitectureInvariantViolation[] = []
      if (reviewedRaw === null) {
        missing.push({
          rule: 'tla-model-registration',
          file: reviewedRel,
          message: `缺少 TLA 审查清单 ${reviewedRel}`,
        })
      }
      if (semanticsRaw === null) {
        missing.push({
          rule: 'tla-model-registration',
          file: semanticsRel,
          message: `缺少 TLA 语义基线 ${semanticsRel}`,
        })
      }
      return missing
    }
    return []
  }

  const reviewed = JSON.parse(reviewedRaw) as Record<string, unknown>
  const semantics = JSON.parse(semanticsRaw) as Record<string, unknown>
  const diskModelSet = new Set(modelFiles.map(absPath => toPosixRelative(root, absPath)))

  const violations: ArchitectureInvariantViolation[] = []
  for (const relPath of [...diskModelSet].sort()) {
    if (!(relPath in reviewed)) {
      violations.push({
        rule: 'tla-model-registration',
        file: relPath,
        message: `TLA 模型未登记在 ${reviewedRel} 中，请执行 pnpm run tla:review`,
      })
    }
    if (!(relPath in semantics)) {
      violations.push({
        rule: 'tla-model-registration',
        file: relPath,
        message: `TLA 模型未登记在 ${semanticsRel} 中，请执行 pnpm run tla:review:semantic`,
      })
    }
  }
  for (const registeredPath of Object.keys(reviewed).sort()) {
    if (!diskModelSet.has(registeredPath)) {
      violations.push({
        rule: 'tla-model-registration',
        file: reviewedRel,
        message: `${reviewedRel} 登记了不存在的 TLA 模型: ${registeredPath}`,
      })
    }
  }
  for (const registeredPath of Object.keys(semantics).sort()) {
    if (!diskModelSet.has(registeredPath)) {
      violations.push({
        rule: 'tla-model-registration',
        file: semanticsRel,
        message: `${semanticsRel} 登记了不存在的 TLA 模型: ${registeredPath}`,
      })
    }
  }
  return violations
}

async function checkCoreSourceHygiene(
  root: string,
  coreSourceRoots: readonly string[],
  maxSourceLines: number,
  legacyFileLineBudgets: Readonly<Record<string, number>>,
): Promise<ArchitectureInvariantViolation[]> {
  const files = (await Promise.all(
    coreSourceRoots.map(relDir => walkFiles(path.join(root, relDir), isProductionTsFile)),
  )).flat()

  const violations: ArchitectureInvariantViolation[] = []
  await Promise.all(files.sort().map(async (absPath) => {
    const content = await readFile(absPath, 'utf8')
    const relPath = toPosixRelative(root, absPath)
    const lines = content.split('\n')
    const lineCount = content.endsWith('\n') ? lines.length - 1 : lines.length
    const lineBudget = legacyFileLineBudgets[relPath] ?? maxSourceLines

    if (lineCount > lineBudget) {
      violations.push({
        rule: 'core-file-line-budget',
        file: relPath,
        message: `核心源码文件共 ${lineCount} 行，超过 ${lineBudget} 行模块化预算，请先拆分纯辅助模块`,
      })
    }

    for (let index = 0; index < lines.length; index++) {
      if (MACHINE_PATH_PATTERN.test(lines[index]!)) {
        violations.push({
          rule: 'no-machine-specific-paths',
          file: relPath,
          message: `第 ${index + 1} 行包含本机绝对路径，违反 AGENTS.md 公共产物脱敏约束`,
        })
        break
      }
    }
  }))

  return violations.sort((a, b) => a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule))
}

/** 收集仓库级静态架构不变量违例（供本地与 CI 门禁复用）。 */
export async function collectArchitectureInvariantViolations(
  root: string,
  options: ArchitectureInvariantOptions = {},
): Promise<ArchitectureInvariantViolation[]> {
  const maxSourceLines = options.maxSourceLines ?? DEFAULT_MAX_SOURCE_LINES
  const legacyFileLineBudgets = options.legacyFileLineBudgets ?? DEFAULT_LEGACY_FILE_LINE_BUDGETS
  const coreSourceRoots = options.coreSourceRoots ?? DEFAULT_CORE_SOURCE_ROOTS

  const [nativeViolations, tlaViolations, hygieneViolations] = await Promise.all([
    checkNativeManifestCoverage(root),
    checkTlaModelRegistration(root),
    checkCoreSourceHygiene(root, coreSourceRoots, maxSourceLines, legacyFileLineBudgets),
  ])

  return [
    ...nativeViolations,
    ...tlaViolations,
    ...hygieneViolations,
  ]
}

/** 断言仓库满足所有静态架构不变量；存在违例时抛出带明细的错误。 */
export async function assertArchitectureInvariants(
  root: string,
  options: ArchitectureInvariantOptions = {},
): Promise<void> {
  const violations = await collectArchitectureInvariantViolations(root, options)
  if (violations.length > 0) {
    const details = violations
      .map(v => `- [${v.rule}] ${v.file}: ${v.message}`)
      .join('\n')
    throw new Error(`静态架构不变量检查失败 (${violations.length} 项):\n${details}`)
  }
}
