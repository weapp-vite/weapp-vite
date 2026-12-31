import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { selectCiPlatforms } from './ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain } from './ci-toolchain.mjs'
import { createGitHubGet } from './github-api.mjs'
import { resolvePrCheckPolicy } from './pr-check-policy.mjs'
import { matchesMergeParents, samePullIdentity } from './pr-target-identity.mjs'

function sha(value) {
  if (typeof value !== 'string' || !/^[a-f\d]{40}$/u.test(value)) {
    throw new Error('Expected a full commit SHA')
  }
  return value
}

function patterns(value) {
  const parsed = typeof value === 'string' ? JSON.parse(value || '[]') : value ?? []
  if (!Array.isArray(parsed) || parsed.some(item => typeof item !== 'string' || !item)) {
    throw new Error('Path and branch filters must be arrays of patterns')
  }
  return parsed
}

/** 按 GitHub 的顺序匹配规则保留正向与排除路径过滤。 */
export function matchesFilters(values, filters) {
  if (!filters.length) {
    return true
  }
  return values.some((value) => {
    let matched = false
    for (const filter of filters) {
      const negative = filter.startsWith('!')
      if (path.matchesGlob(value, negative ? filter.slice(1) : filter)) {
        matched = !negative
      }
    }
    return matched
  })
}

/** 公共触发路径只对已有路径过滤的 profile 生效；包装与共享验证入口按 profile 名约定派生，空列表仍表示始终运行。 */
export function profilePaths(name, profile, alwaysPaths = []) {
  return profile.paths?.length
    ? [...alwaysPaths, `.github/workflows/${name}.yml`, `.github/workflows/validate-${name}.yml`, ...profile.paths]
    : []
}

function normalizedJobScopes(jobScopes) {
  return jobScopes && typeof jobScopes === 'object' && !Array.isArray(jobScopes) ? jobScopes : {}
}

function changedPaths(files) {
  return files.flatMap(file => [file.filename, file.previous_filename].filter(Boolean))
}

const CHANGED_PROJECT_ROOTS = new Set(['apps', 'e2e-apps', 'templates'])
const NON_RUNTIME_CHANGE_PREFIXES = ['.changeset/', 'docs/', 'website/']
const NON_RUNTIME_CHANGE_FILE = /\.mdx?$/iu

/** 只有全部有效改动都落在明确的项目目录时才能缩小测试矩阵；共享、截断或未知路径保持全选。 */
export function resolveChangedProjects(files, conservative = false) {
  if (conservative) {
    return null
  }
  const projects = new Set()
  for (const file of changedPaths(files)) {
    if (NON_RUNTIME_CHANGE_PREFIXES.some(prefix => file.startsWith(prefix)) || NON_RUNTIME_CHANGE_FILE.test(file)) {
      continue
    }
    const [root, name, ...rest] = file.split('/')
    if (!CHANGED_PROJECT_ROOTS.has(root) || !name || !rest.length || name === 'shared' || name === '__temp__' || name.startsWith('.')) {
      return null
    }
    projects.add(`${root}/${name}`)
  }
  return projects.size ? [...projects].sort() : null
}

/** 任务范围命中只依赖已冻结的变更文件；公共路径或截断结果保持保守全选。 */
export function resolveJobScopes(jobScopes, files, alwaysPaths = [], conservative = false) {
  const paths = changedPaths(files)
  const always = alwaysPaths.length > 0 && matchesFilters(paths, alwaysPaths)
  return Object.fromEntries(Object.entries(normalizedJobScopes(jobScopes)).map(([name, filters]) => [
    name,
    conservative || always || matchesFilters(paths, filters),
  ]))
}

/** 手动 PR 验证只读解析一次目标，后续任务消费固定的提交信息；任务范围仅由原生 PR 上下文计算。 */
export async function resolvePrContext({ repository, runId, runAttempt = 1, driverSha, refName, prNumber = '', paths = [], baseBranches = [], checkoutMode = 'merge' }, get) {
  if (!['head', 'merge'].includes(checkoutMode)) {
    throw new Error('PR checkout mode must be head or merge')
  }
  const context = {
    schemaVersion: 1,
    repository,
    runId: String(runId),
    runAttempt: Number(runAttempt),
    driverSha: sha(driverSha),
    isPr: false,
    shouldRun: true,
    prNumber: null,
    headSha: sha(driverSha),
    baseSha: '',
    headRef: refName,
    baseRef: '',
    headRepository: repository,
    checkoutSha: sha(driverSha),
    checkoutMode: 'ref',
    scopes: {},
  }
  const input = String(prNumber).trim()
  if (!input) {
    return context
  }
  if (!/^[1-9]\d*$/u.test(input) || !Number.isSafeInteger(Number(input))) {
    throw new Error('pr-number must be a positive PR number')
  }
  const number = Number(input)
  const pull = await get(`/pulls/${number}`)
  if (pull.state !== 'open' || pull.base?.repo?.full_name !== repository || !pull.head?.repo?.full_name) {
    throw new Error('PR must be open and target this repository')
  }
  Object.assign(context, {
    isPr: true,
    prNumber: number,
    headSha: sha(pull.head.sha),
    baseSha: sha(pull.base.sha),
    headRef: pull.head.ref,
    baseRef: pull.base.ref,
    headRepository: pull.head.repo.full_name,
    checkoutSha: sha(pull.head.sha),
    checkoutMode,
  })
  try {
    context.shouldRun = matchesFilters([context.baseRef], patterns(baseBranches))
    const freezeBase = context.shouldRun
    if (freezeBase) {
      const base = await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`)
      context.baseSha = sha(base.object?.sha)
    }
    const pathFilters = patterns(paths)
    if (context.shouldRun && pathFilters.length) {
      const files = []
      for (let page = 1; ; page++) {
        const rows = await get(`/pulls/${number}/files?per_page=100&page=${page}`)
        if (!Array.isArray(rows)) {
          throw new TypeError('Invalid PR changed-files response')
        }
        files.push(...rows)
        if (rows.length < 100 || files.length >= 3000) {
          break
        }
      }
      // API 超过三千条时可能截断；宁可保留验证，不把未知变更当作无关路径。
      const truncated = files.length >= 3000
      context.shouldRun = truncated || matchesFilters(files.flatMap(file => [file.filename, file.previous_filename].filter(Boolean)), pathFilters)
    }
    if (context.shouldRun && checkoutMode === 'merge') {
      if (!pull.merge_commit_sha) {
        throw new Error('PR has no merge candidate; resolve conflicts or wait for GitHub to calculate it, then dispatch again')
      }
      const mergeSha = sha(pull.merge_commit_sha)
      const merge = await get(`/git/commits/${mergeSha}`)
      if (!matchesMergeParents(merge, mergeSha, context.baseSha, context.headSha)) {
        throw new Error('PR merge candidate does not match the frozen head/base; dispatch again')
      }
      context.checkoutSha = mergeSha
    }
    const current = await get(`/pulls/${number}`)
    const base = freezeBase ? await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`) : undefined
    if (!samePullIdentity(current, context, { baseRepositoryId: pull.base.repo.id, headRepositoryId: pull.head.repo.id })
      || (freezeBase && base.object?.sha !== context.baseSha)
      || (context.shouldRun && checkoutMode === 'merge' && current.merge_commit_sha !== context.checkoutSha)) {
      throw new Error('PR changed while resolving its validation target; dispatch again')
    }
    return context
  }
  catch (error) {
    // 即使合并候选或路径解析失败，也保留已冻结身份供可信状态任务收尾。
    error.prContext = { ...context, resolutionError: error.message }
    throw error
  }
}

/** 可信报告器核对手动运行身份，不能把调度主线 SHA 当作被测 PR SHA。 */
export function validatePrContext(context, run, repository) {
  if (context?.schemaVersion !== 1 || context.repository !== repository || String(context.runId) !== String(run.id)
    || context.driverSha !== run.head_sha || run.event !== 'workflow_dispatch' || context.isPr !== true
    || typeof context.shouldRun !== 'boolean' || !Number.isSafeInteger(context.prNumber) || context.prNumber <= 0
    || typeof context.headRef !== 'string' || !context.headRef || typeof context.baseRef !== 'string' || !context.baseRef
    || typeof context.headRepository !== 'string' || !context.headRepository
    || !['head', 'merge'].includes(context.checkoutMode)
    || (context.checkoutMode === 'head' && context.checkoutSha !== context.headSha)) {
    throw new Error('Untrusted manual PR context')
  }
  sha(context.driverSha)
  sha(context.headSha)
  sha(context.baseSha)
  sha(context.checkoutSha)
  return context
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY
  const get = createGitHubGet({ repository, token: process.env.GITHUB_TOKEN, apiUrl: process.env.GITHUB_API_URL, apiVersion: '2022-11-28' })
  let context
  try {
    const { profiles, alwaysPaths } = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../pr-checks.json', import.meta.url), 'utf8')))
    const profile = process.env.PR_PROFILE ? profiles[process.env.PR_PROFILE] : undefined
    if (process.env.PR_PROFILE && !profile) {
      throw new Error('Unknown PR validation profile')
    }
    context = await resolvePrContext({
      repository,
      runId: process.env.GITHUB_RUN_ID,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT || 1,
      driverSha: process.env.GITHUB_SHA,
      refName: process.env.GITHUB_REF_NAME,
      prNumber: process.env.PR_NUMBER,
      paths: profile ? profilePaths(process.env.PR_PROFILE, profile, alwaysPaths) : [],
      baseBranches: profile ? (profile.baseBranches ?? []) : [],
      checkoutMode: profile ? (profile.checkoutMode ?? 'merge') : process.env.PR_CHECKOUT_MODE ?? 'merge',
    }, get)
  }
  catch (error) {
    if (error.prContext) {
      await mkdir('.tmp/pr-context', { recursive: true })
      await writeFile('.tmp/pr-context/context.json', `${JSON.stringify(error.prContext, null, 2)}\n`)
      await appendFile(process.env.GITHUB_OUTPUT, 'context_available=true\n')
    }
    throw error
  }
  // 工具链路随冻结上下文下发，验证任务不再单独接收参数。
  context = selectCiPlatforms({ ...context, ciToolchain: exportCiToolchain(readCiToolchain()) })
  const outputs = {
    context_available: 'true',
    should_run: String(context.shouldRun),
    pr_number: context.prNumber === null ? '' : String(context.prNumber),
    pr_context: JSON.stringify(context),
  }
  if (Object.values(outputs).some(value => typeof value !== 'string' || /[\r\n]/u.test(value))) {
    throw new Error('Invalid PR context output')
  }
  await mkdir('.tmp/pr-context', { recursive: true })
  await writeFile('.tmp/pr-context/context.json', `${JSON.stringify(context, null, 2)}\n`)
  await appendFile(process.env.GITHUB_OUTPUT, `${Object.entries(outputs).map(([key, value]) => `${key}=${value}`).join('\n')}\n`)
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `## Validation target\n\n${context.isPr ? `PR #${context.prNumber}` : 'Standalone validation'}\n\nDRIVER: \`${context.driverSha}\`\n\nHEAD: \`${context.headSha}\`\n\nBASE: \`${context.baseSha || 'not applicable'}\`\n\nCHECKOUT (${context.checkoutMode}): \`${context.checkoutSha}\`\n\n${context.shouldRun ? 'Selected for validation.' : 'Not applicable under the existing PR path/branch filters.'}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
