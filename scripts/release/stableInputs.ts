import type { ReleasePlanPackage } from 'repoctl'
import { execFileSync } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
// eslint-disable-next-line e18e/ban-dependencies -- 与 repoctl 文档覆盖检查共用有序否定模式和 dot 语义。
import micromatch from 'micromatch'
import { clearWorkspaceCache, createReleasePlan, getWorkspacePackages, resolveCommandConfig, validateReleasePreparation } from 'repoctl'
import { parse } from 'yaml'

type Check = { mode: 'plan' | 'publish' } | { mode: 'prepared', head: string, packages: ReleasePlanPackage[] }

interface Catalogs {
  catalog?: Record<string, string>
  catalogs?: Record<string, Record<string, string>>
}

// 与 repoctl 稳定文档的默认输入一致。站点声明的跨目录输入优先，例如脚手架模板和 skills。
const exclusions = [
  '!**/README*',
  '!**/CHANGELOG*',
  '!**/docs/**',
  '!**/test/**',
  '!**/tests/**',
  '!**/__tests__/**',
  '!**/test-d/**',
  '!**/*.test.*',
  '!**/*.spec.*',
]

function catalogValue(config: Catalogs, name: string, spec: string) {
  const key = spec.slice('catalog:'.length) || 'default'
  const catalog = key === 'default' ? config.catalog ?? config.catalogs?.default : config.catalogs?.[key]
  const value = catalog?.[name]
  if (typeof value !== 'string' || value.startsWith('catalog:')) {
    throw new Error(`Cannot resolve ${name} (${spec}) in pnpm-workspace.yaml`)
  }
  return value
}

/** 只接受原生版本计划或重放成功的精确版本，不把候选清单、缺失的 tag 或已消费的 intent 当作升版证明。 */
async function coveredVersions(cwd: string, check: Check, head: string) {
  if (check.mode === 'plan') {
    const plan = await createReleasePlan({ cwd, branch: 'main', config: await resolveCommandConfig('release', cwd) })
    if (plan.status === 'blocked') {
      throw new Error(plan.blockers.map(item => item.detail).join('\n'))
    }
    return new Set(plan.packages.filter(pkg => pkg.publishCandidate && pkg.currentVersion !== pkg.newVersion)
      .map(pkg => `${pkg.name}@${pkg.currentVersion}`))
  }
  if (check.mode === 'prepared') {
    return new Set(check.packages.filter(pkg => pkg.publishCandidate).map(pkg => `${pkg.name}@${pkg.newVersion}`))
  }
  // 正式版 squash 合入后 changeset 已被消费。只为尚未打 tag 的新版本重放父提交的准备结果。
  const base = execFileSync('git', ['rev-parse', 'HEAD^1'], { cwd, encoding: 'utf8' }).trim()
  const report = await validateReleasePreparation({ cwd, base, head, policy: { branch: 'main' } })
  if (report.status !== 'valid') {
    throw new Error(`Cannot verify untagged versions against the merged release preparation: ${report.errors.map(item => item.detail).join('\n')}`)
  }
  return coveredVersions(cwd, { mode: 'prepared', head, packages: report.packages }, head)
}

/** 逐包核对冻结工作区与精确发布 tag，避免只检查版本 PR 或最近一次发布以来的增量。 */
export async function assertStableReleaseInputs(root: string, check: Check) {
  const cwd = await realpath(root)
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const head = git('rev-parse', 'HEAD').trim()
  if (git('rev-parse', '--is-shallow-repository').trim() !== 'false' || (check.mode === 'prepared' && check.head !== head)) {
    throw new Error('Stable input coverage requires full Git history and the frozen release checkout')
  }
  clearWorkspaceCache()
  const packages = await getWorkspacePackages(cwd)
  if (!packages.length) {
    throw new Error('No publishable workspace packages found')
  }
  const tags = new Set(git('tag', '--list').split('\n'))
  const key = ({ manifest }: typeof packages[number]) => `${manifest.name}@${manifest.version}`
  const covered = check.mode === 'publish' && packages.every(pkg => tags.has(key(pkg)))
    ? new Set<string>()
    : await coveredVersions(cwd, check, head)
  const custom = (await resolveCommandConfig('docs', cwd))?.sites?.website?.releaseInputs
  const changes = new Map<string, string[]>()
  const catalogs = new Map<string, Catalogs>()
  function catalog(sha: string) {
    if (!catalogs.has(sha)) {
      catalogs.set(sha, parse(git('show', `${sha}:pnpm-workspace.yaml`)))
    }
    return catalogs.get(sha)!
  }

  const issues: string[] = []
  for (const pkg of packages) {
    const { name, version } = pkg.manifest
    const tag = key(pkg)
    if (!name || !version) {
      throw new Error(`Missing public package identity: ${path.relative(cwd, pkg.rootDir)}`)
    }
    if (covered.has(tag) && (check.mode !== 'publish' || !tags.has(tag))) {
      continue
    }
    if (!tags.has(tag)) {
      issues.push(`Missing release tag or verified version bump for ${tag}`)
      continue
    }
    const source = git('rev-parse', `refs/tags/${tag}^{commit}`).trim()
    if (!changes.has(source)) {
      if (git('merge-base', source, head).trim() !== source) {
        throw new Error(`Published source of ${tag} is outside the release history`)
      }
      changes.set(source, git('diff', '--name-only', '--no-renames', '-z', source, head).split('\0').filter(Boolean))
    }
    const files = changes.get(source)!
    const dir = path.relative(cwd, pkg.rootDir).split(path.sep).join('/')
    if (!dir || dir.startsWith('../') || path.isAbsolute(dir)) {
      throw new Error(`Invalid workspace directory for ${tag}`)
    }
    const manifest = `${dir}/package.json`
    const selected = new Set(micromatch(files, custom?.[name] ?? [`${dir}/**`, ...exclusions], { dot: true }))
    if (files.includes(manifest)) {
      const before = JSON.parse(git('show', `${source}:${manifest}`))
      const after = JSON.parse(git('show', `${head}:${manifest}`))
      delete before.devDependencies
      delete after.devDependencies
      if (isDeepStrictEqual(before, after)) {
        selected.delete(manifest)
      }
      else {
        selected.add(manifest)
      }
    }
    if (files.includes('pnpm-workspace.yaml')) {
      for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies'] as const) {
        for (const [alias, spec] of Object.entries(pkg.manifest[field] ?? {})) {
          if (spec.startsWith('catalog:') && catalogValue(catalog(source), alias, spec) !== catalogValue(catalog(head), alias, spec)) {
            selected.add(`pnpm-workspace.yaml (${field}.${alias})`)
          }
        }
      }
    }
    if (selected.size) {
      issues.push(`Unpublished inputs for ${tag}: ${[...selected].sort().join(', ')}`)
    }
  }
  if (issues.length) {
    throw new Error([...issues, 'Check the release tags and add missing changesets on main before preparing a new release.'].join('\n'))
  }
  console.log(`Stable release inputs verified for ${packages.length} public packages at ${head}.`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  if (mode !== 'plan' && mode !== 'publish') {
    throw new Error('Expected stable input check mode: plan or publish')
  }
  await assertStableReleaseInputs(process.cwd(), { mode })
}
