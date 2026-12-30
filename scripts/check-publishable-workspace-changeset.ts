import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
/* eslint-disable e18e/ban-dependencies -- release guard scans workspace package manifests with fast-glob, consistent with existing repository checks. */
import fg from 'fast-glob'
import { validateReleasePreparation } from 'repoctl'
import { collectChangesetPackages } from './changeset-utils'
import { assertStableReleaseInputs } from './release/stableInputs'

const CONSTANTS_PACKAGE_NAME = '@weapp-core/constants'

export interface PublishableWorkspacePackageEntry {
  dir: string
  name: string
  localWorkspaceDependencies: string[]
}

const PACKAGE_JSON_PATTERNS = [
  'packages/**/package.json',
  'packages-runtime/**/package.json',
  '@weapp-core/**/package.json',
  'benchmarks/**/package.json',
  'mpcore/packages/**/package.json',
  'extensions/**/package.json',
]

const PACKAGE_JSON_IGNORE = [
  '**/node_modules/**',
  '**/fixtures/**',
]

const NESTED_NON_PACKAGE_SEGMENTS = new Set([
  'test',
  'tests',
  'test-d',
  'e2e',
  'coverage',
  'docs',
  'fixtures',
])

const NON_RELEASE_PREFIXES = [
  'test/',
  'tests/',
  'test-d/',
  'e2e/',
  'coverage/',
  'docs/',
  'references/',
  'scripts/',
  'vitest/',
]

const NON_RELEASE_BASENAMES = new Set([
  'readme.md',
  'changelog.md',
  'license',
  'license.md',
  'tsconfig.json',
  'vitest.config.ts',
  'vitest.config.mts',
  'vitest.config.cts',
  'vitest.config.js',
  'vitest.config.mjs',
  'vitest.config.cjs',
  'vitest.setup.ts',
])

function runGit(args: string[]) {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  if (result.status !== 0) {
    const message = result.stderr?.trim() || result.stdout?.trim() || `git ${args.join(' ')} failed`
    throw new Error(message)
  }
  return result.stdout.trim()
}

function refExists(ref: string) {
  const result = spawnSync('git', ['rev-parse', '--verify', ref], { stdio: 'ignore' })
  return result.status === 0
}

function resolveBaseRef() {
  const args = process.argv.slice(2)
  const baseIndex = args.indexOf('--base')
  if (baseIndex >= 0 && args[baseIndex + 1]) {
    return args[baseIndex + 1]
  }

  const envBase = process.env.GITHUB_BASE_REF?.trim()
  if (envBase) {
    const remoteBase = `origin/${envBase}`
    if (refExists(remoteBase)) {
      return remoteBase
    }
    if (refExists(envBase)) {
      return envBase
    }
  }

  if (refExists('origin/main')) {
    return 'origin/main'
  }
  if (refExists('main')) {
    return 'main'
  }

  return refExists('HEAD~1') ? 'HEAD~1' : 'HEAD'
}

function getDiffFiles(baseRef: string, pathSpec?: string) {
  let base = baseRef
  if (baseRef !== 'HEAD' && baseRef !== 'HEAD~1') {
    try {
      base = runGit(['merge-base', 'HEAD', baseRef])
    }
    catch {
      base = baseRef
    }
  }

  const args = ['diff', '--name-only', `${base}...HEAD`]
  if (pathSpec) {
    args.push('--', pathSpec)
  }
  const output = runGit(args)
  return output ? output.split('\n').filter(Boolean) : []
}

export function isCurrentModuleEntry(entryArg: string | undefined, moduleUrl: string) {
  if (!entryArg) {
    return false
  }

  const resolvedEntryPath = path.isAbsolute(entryArg)
    ? entryArg
    : path.resolve(entryArg)

  try {
    return moduleUrl === pathToFileURL(resolvedEntryPath).href
  }
  catch {
    return false
  }
}

function collectLocalWorkspaceDependencyNames(
  packageJson: {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    optionalDependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
  },
  workspaceNames: Set<string>,
) {
  const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const
  const names = new Set<string>()

  for (const section of sections) {
    const deps = packageJson[section]
    if (!deps) {
      continue
    }
    for (const dependencyName of Object.keys(deps)) {
      if (workspaceNames.has(dependencyName)) {
        names.add(dependencyName)
      }
    }
  }

  return [...names].sort()
}

/**
 * 判断 glob 到的 package.json 是 workspace 包清单，而不是包内测试或夹具清单。
 * 允许包目录本身叫 `test`（例如 `mpcore/packages/test`）。
 */
export function isPublishableWorkspaceManifestPath(file: string) {
  const normalized = file.replaceAll('\\', '/')
  const segments = normalized.split('/').filter(Boolean)
  if (segments.at(-1) !== 'package.json') {
    return false
  }

  const dirSegments = segments.slice(0, -1)
  if (dirSegments.length === 0) {
    return false
  }

  const ancestorSegments = dirSegments.slice(0, -1)
  return !ancestorSegments.some(segment => NESTED_NON_PACKAGE_SEGMENTS.has(segment))
}

export async function collectPublishableWorkspacePackages() {
  const packageJsonFiles = (await fg(PACKAGE_JSON_PATTERNS, {
    dot: false,
    onlyFiles: true,
    ignore: PACKAGE_JSON_IGNORE,
  })).filter(isPublishableWorkspaceManifestPath)

  const manifests = await Promise.all(packageJsonFiles.map(async (file) => {
    const content = await fs.readFile(file, 'utf8')
    return {
      file,
      packageJson: JSON.parse(content) as {
        name?: string
        private?: boolean
        dependencies?: Record<string, string>
        devDependencies?: Record<string, string>
        optionalDependencies?: Record<string, string>
        peerDependencies?: Record<string, string>
      },
    }
  }))

  const publishable = manifests
    .filter(({ packageJson }) => packageJson.private !== true && typeof packageJson.name === 'string')
    .map(({ file, packageJson }) => ({
      dir: path.posix.dirname(file),
      name: packageJson.name as string,
      packageJson,
    }))
    .sort((a, b) => a.dir.localeCompare(b.dir))

  const workspaceNames = new Set(publishable.map(item => item.name))

  return publishable.map(item => ({
    dir: item.dir,
    name: item.name,
    localWorkspaceDependencies: collectLocalWorkspaceDependencyNames(item.packageJson, workspaceNames),
  }))
}

export function isReleaseWorthyWorkspaceFile(file: string, packageDir: string) {
  if (!file.startsWith(`${packageDir}/`)) {
    return false
  }

  const relativePath = file.slice(packageDir.length + 1).replaceAll('\\', '/')
  if (!relativePath) {
    return false
  }

  const lowerRelativePath = relativePath.toLowerCase()
  if (/(?:^|\/)(?:dist|__tests__|__snapshots__)(?:\/|$)|\.(?:test|spec|tla)\.[cm]?[jt]sx?$/u.test(lowerRelativePath)) {
    return false
  }
  if (NON_RELEASE_PREFIXES.some(prefix => lowerRelativePath.startsWith(prefix))) {
    return false
  }
  // 仅排除包根的仓库代理指引，保留随包发布的 skills 中同名文件。
  if (lowerRelativePath === 'agents.md' || lowerRelativePath === 'claude.md') {
    return false
  }
  // 只排除包根目录的 Vitest 变体配置，避免把 src 内同名源码当作测试基础设施。
  if (/^vitest(?:\.[a-z0-9-]+)+\.config\.[cm]?[jt]s$/u.test(lowerRelativePath)) {
    return false
  }

  const lowerBaseName = path.posix.basename(lowerRelativePath)
  if (NON_RELEASE_BASENAMES.has(lowerBaseName)) {
    return false
  }

  return true
}

export function collectConstantsDependentReleaseIssues(options: {
  packages: PublishableWorkspacePackageEntry[]
  changesetPackages: Set<string>
}) {
  if (!options.changesetPackages.has(CONSTANTS_PACKAGE_NAME)) {
    return []
  }

  const missingDependents = options.packages
    .filter(pkg => pkg.localWorkspaceDependencies.includes(CONSTANTS_PACKAGE_NAME))
    .map(pkg => pkg.name)
    .filter(name => !options.changesetPackages.has(name))
    .sort()

  if (missingDependents.length === 0) {
    return []
  }

  return [
    [
      `Releasing ${CONSTANTS_PACKAGE_NAME} requires releasing all public direct dependents.`,
      `Missing in changesets: ${missingDependents.join(', ')}`,
      `Add patch changesets for these packages so their published dependency ranges advance with ${CONSTANTS_PACKAGE_NAME}.`,
    ].join('\n'),
  ]
}

export function collectPublishableWorkspaceChangesetIssues(options: {
  packages: PublishableWorkspacePackageEntry[]
  changedFiles: string[]
  changesetPackages: Set<string>
}) {
  const changedPackageNames = options.packages
    .filter(pkg => options.changedFiles.some(file => isReleaseWorthyWorkspaceFile(file, pkg.dir)))
    .map(pkg => pkg.name)
    .sort()

  if (changedPackageNames.length === 0) {
    const constantsDependentIssues = collectConstantsDependentReleaseIssues(options)
    return constantsDependentIssues
  }

  const changedPackageNameSet = new Set(changedPackageNames)
  const missingChangedPackages = changedPackageNames
    .filter(name => !options.changesetPackages.has(name))

  const releaseGraphViolations = options.packages
    .filter(pkg => options.changesetPackages.has(pkg.name))
    .flatMap((pkg) => {
      const missingDependencies = pkg.localWorkspaceDependencies
        .filter(depName => changedPackageNameSet.has(depName) && !options.changesetPackages.has(depName))
      return missingDependencies.map(depName => `${pkg.name} -> ${depName}`)
    })

  const issues: string[] = []
  if (missingChangedPackages.length > 0) {
    issues.push(
      [
        'Missing changeset for releasable publishable workspace packages.',
        `Changed packages: ${changedPackageNames.join(', ')}`,
        `Missing in changesets: ${missingChangedPackages.join(', ')}`,
      ].join('\n'),
    )
  }

  if (releaseGraphViolations.length > 0) {
    issues.push(
      [
        'Releasing packages depend on changed workspace packages that are not in the release set.',
        ...releaseGraphViolations.map(item => `- ${item}`),
      ].join('\n'),
    )
  }

  issues.push(...collectConstantsDependentReleaseIssues(options))

  return issues
}

/** 分支名只选择原生验证入口，只有冻结版本准备完整通过才豁免新增 changeset。 */
export async function collectPreparedReleasePackages(options: { cwd: string, base: string, head: string, headRef: string }) {
  const branch = /^(?:release\/pnpm-version(?:-(alpha|beta|rc|next))?|pnpm-release\/(main|alpha|beta|rc|next))$/u.exec(options.headRef)
  if (!branch) {
    return new Set<string>()
  }
  const target = branch[1] ?? branch[2] ?? 'main'
  const report = await validateReleasePreparation({
    cwd: options.cwd,
    base: options.base,
    head: options.head,
    policy: { branch: target },
  })
  if (report.status !== 'valid') {
    throw new Error([
      'Release PR does not match native version preparation.',
      ...report.errors.map(error => error.detail),
      ...report.files.filter(file => file.status !== 'expected' && file.status !== 'custom-verified').map(file => `${file.path}: ${file.reason}`),
    ].join('\n'))
  }
  if (target === 'main') {
    await assertStableReleaseInputs(options.cwd, { mode: 'prepared', head: options.head, packages: report.packages })
  }
  return new Set(report.packages.map(pkg => pkg.name))
}

/** 轻量 PR 的浅克隆没有比较基线，发布说明门禁只消费已审批的冻结变更清单。 */
function readFrozenChangedFiles() {
  const index = process.argv.indexOf('--changed-files')
  if (index < 0) {
    return null
  }
  const files: unknown = JSON.parse(process.argv[index + 1] ?? 'null')
  if (!Array.isArray(files) || files.some(file => typeof file !== 'string' || !file)) {
    throw new Error('--changed-files must be a JSON array of repository-relative paths')
  }
  return files as string[]
}

async function main() {
  const frozenFiles = readFrozenChangedFiles()
  const baseRef = resolveBaseRef()
  const changedWorkspaceFiles = frozenFiles ?? getDiffFiles(baseRef)
  if (changedWorkspaceFiles.length === 0) {
    return
  }

  const packages = await collectPublishableWorkspacePackages()
  const changedChangesetFiles = (frozenFiles ?? getDiffFiles(baseRef, '.changeset'))
    .filter(file => file.endsWith('.md') && path.basename(file) !== 'README.md')

  const changesetPackages = await collectChangesetPackages(changedChangesetFiles.map(file => path.resolve(file)))

  const prepared = frozenFiles
    ? new Set<string>()
    : await collectPreparedReleasePackages({
        cwd: process.cwd(),
        base: runGit(['rev-parse', `${baseRef}^{commit}`]),
        head: runGit(['rev-parse', 'HEAD']),
        headRef: process.env.GITHUB_HEAD_REF ?? '',
      })
  for (const name of prepared) {
    changesetPackages.add(name)
  }

  const issues = collectPublishableWorkspaceChangesetIssues({
    packages,
    changedFiles: changedWorkspaceFiles,
    changesetPackages,
  })

  if (issues.length > 0) {
    console.error([
      ...issues,
      'Add .changeset entries for each changed publishable workspace package that must participate in this release.',
    ].join('\n\n'))
    process.exitCode = 1
  }
}

if (isCurrentModuleEntry(process.argv[1], import.meta.url)) {
  await main()
}
