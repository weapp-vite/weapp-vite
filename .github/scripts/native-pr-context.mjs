import assert from 'node:assert/strict'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { lightweightChanges, requiredLightweightContracts } from '../../scripts/verification/documentPolicy.mjs'
import { selectCiPlatforms } from './ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain } from './ci-toolchain.mjs'
import { createGitHubGet } from './github-api.mjs'
import { validateNativeContextShape, validateNativeRunIdentity } from './native-pr-identity.mjs'
import { isNativePrContext, isNativeValidationContext, resolveNativeRefreshContext } from './native-pr-refresh.mjs'
import { readNativeSnapshotFiles, resolveMergeGroupContext, resolveNativeSnapshotContext } from './native-pr-snapshot.mjs'
import { readNativePrWorkload, selectNativePrWorkload } from './native-pr-workload.mjs'
import { deferredProfiles, resolvePrCheckPolicy } from './pr-check-policy.mjs'
import { matchesFilters, profilePaths, resolveChangedProjects, resolveJobScopes } from './pr-context.mjs'
import { samePullIdentity } from './pr-target-identity.mjs'

/** 原生 PR 运行绑定触发事件中的提交，审批等待不能把旧运行改测新提交。 */
export function validateNativePrContext(context, run, repository, defaultBranch) {
  validateNativeContextShape(context)
  if (context.repository !== repository) {
    throw new Error('Untrusted native PR context')
  }
  validateNativeRunIdentity(context, run, repository, false, defaultBranch)
  return context
}

/** 路径和分支过滤只在统一入口计算一次，所有子流程共享同一轮冻结身份。 */
export async function resolveNativePrContext({ repository, runId, runAttempt = 1, driverSha, event, profiles, alwaysPaths = [], macosPaths = [], jobScopes = {}, eventName = 'pull_request', refName }, get) {
  let context
  let identities
  if (eventName === 'workflow_dispatch') {
    context = await resolveNativeRefreshContext({ repository, runId, runAttempt, driverSha, refName, event }, get)
    identities = { baseRepositoryId: context.baseRepositoryId, headRepositoryId: context.headRepositoryId }
  }
  else if (eventName === 'merge_group') {
    context = resolveMergeGroupContext({ repository, runId, runAttempt, driverSha, event })
    identities = {}
  }
  else {
    assert.equal(eventName, 'pull_request', 'Expected a pull_request event for this repository')
    const snapshot = await resolveNativeSnapshotContext({ repository, runId, runAttempt, driverSha, event }, get)
    context = snapshot.context
    identities = snapshot.identities
  }
  const workload = await readNativePrWorkload(context.checkoutSha, profiles, get)
  const { files, truncated } = await readNativeSnapshotFiles(context, get)
  const paths = files.flatMap(file => [file.filename, file.previous_filename].filter(Boolean))
  // 根政策文档与 skill 专属改动共用轻量任务；截断或基准 PR 保留完整选择。
  const approvedWorkload = workload.value.pullRequests.includes(context.prNumber)
  const documentationPaths = truncated || approvedWorkload ? null : lightweightChanges(files)
  const documentationOnly = documentationPaths !== null
  // macOS 只服务于明确需要 Darwin 或平台矩阵的冻结改动；无法完整判断 diff 时保守启用。
  const macosRequired = truncated || (!documentationOnly && matchesFilters(paths, macosPaths))
  const scopes = resolveJobScopes(jobScopes, files, alwaysPaths, truncated || approvedWorkload)
  // 只有全部子任务明确排除时才跳过整个工作流，避免选中空工作流后与快照裁决冲突。
  const pathSelections = Object.fromEntries(Object.entries(profiles).map(([name, profile]) => [name, matchesFilters([context.baseRef], profile.baseBranches ?? [])
    && !documentationOnly && (truncated || matchesFilters(paths, profilePaths(name, profile, alwaysPaths)))
    && (!context.isPr || !profile.anyJobScopes?.length || profile.anyJobScopes.some(scope => scopes[scope] !== false))]))
  // 未命中任何 profile 的根级或未知输入必须回退到声明的保守 profile；否则裁决无法通过。
  let fallbackProfile
  if (!documentationOnly && !Object.values(pathSelections).some(Boolean)) {
    fallbackProfile = Object.keys(profiles).find(name => profiles[name]?.fallback === true
      && matchesFilters([context.baseRef], profiles[name].baseBranches ?? []))
    assert(fallbackProfile, `No validation profile or fallback applies to base ${context.baseRef}; update .github/pr-checks.json`)
    pathSelections[fallbackProfile] = true
    for (const scope of Object.keys(scopes)) {
      scopes[scope] = true
    }
  }
  const selection = selectNativePrWorkload(context, profiles, pathSelections, workload)
  if (fallbackProfile && selection.selectionSources[fallbackProfile] === 'path') {
    selection.selectionSources[fallbackProfile] = 'fallback'
  }
  // 合并队列沿用完整兼容性检查，只有普通 PR 或显式 PR 刷新才按项目缩小 Web 矩阵。
  const changedProjects = context.isPr
    ? resolveChangedProjects(files, truncated || Boolean(fallbackProfile) || approvedWorkload)
    : null
  let current
  if (isNativePrContext(context)) {
    current = await get(`/pulls/${context.prNumber}`)
    if (!samePullIdentity(current, context, identities)) {
      throw new Error('PR changed while selecting checks; approve the new run')
    }
  }
  if (context.event === 'native_refresh') {
    const base = await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`)
    const mergeRef = await get(`/git/ref/pull/${context.prNumber}/merge`)
    assert(base.object?.sha === context.baseSha && mergeRef.ref === `refs/pull/${context.prNumber}/merge`
      && mergeRef.object?.sha === context.checkoutSha, 'PR changed while selecting checks; approve the new run')
  }
  const author = current?.user?.login
  return {
    ...context,
    author,
    ...selection,
    scopes,
    changedProjects,
    deferredJobs: deferredProfiles(profiles),
    macosRequired,
    macosExecution: context.event === 'merge_group' ? 'matrix' : 'direct-smoke',
    documentationOnly,
    documentationPaths: documentationPaths ?? [],
    documentationChecks: documentationOnly ? requiredLightweightContracts(paths) : [],
  }
}

/** 子流程只投影固定上下文，不重新请求 PR，也不重复发布 artifact 或提交状态。 */
export function projectPrContext(context, profile, name) {
  if (context.schemaVersion !== 1 || typeof context.isPr !== 'boolean' || typeof context.shouldRun !== 'boolean'
    || !/^[a-f\d]{40}$/u.test(context.checkoutSha) || !profile) {
    throw new Error('Invalid frozen PR context')
  }
  if (isNativeValidationContext(context) && typeof context.selections?.[name] !== 'boolean') {
    throw new Error('Missing native PR profile selection')
  }
  return {
    ...context,
    shouldRun: context.selections?.[name] ?? context.shouldRun,
    ...(context.isPr && profile.checkoutMode === 'head' ? { checkoutMode: 'head', checkoutSha: context.headSha } : {}),
  }
}

async function outputs(context) {
  const values = {
    pr_context: JSON.stringify(context),
  }
  if (Object.values(values).some(value => typeof value !== 'string' || /[\r\n]/u.test(value))) {
    throw new Error('Invalid frozen context output')
  }
  await appendFile(process.env.GITHUB_OUTPUT, `${Object.entries(values).map(([name, value]) => `${name}=${value}`).join('\n')}\n`)
}

async function main() {
  const { alwaysPaths, macosPaths, jobScopes, prProfiles: profiles } = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../pr-checks.json', import.meta.url), 'utf8')))
  if (!['pull_request', 'workflow_dispatch', 'merge_group'].includes(process.env.GITHUB_EVENT_NAME)) {
    throw new Error('Native PR planning requires pull_request, merge_group or protected refresh')
  }
  const repository = process.env.GITHUB_REPOSITORY
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const get = createGitHubGet({ repository, token: process.env.GITHUB_TOKEN, apiUrl: process.env.GITHUB_API_URL })
  const resolved = await resolveNativePrContext({ repository, runId: process.env.GITHUB_RUN_ID, runAttempt: process.env.GITHUB_RUN_ATTEMPT, driverSha: process.env.GITHUB_SHA, event, profiles, alwaysPaths, macosPaths, jobScopes, eventName: process.env.GITHUB_EVENT_NAME, refName: process.env.GITHUB_REF }, get)
  // 工具链路随冻结上下文下发，验证任务不再单独接收参数。
  const context = selectCiPlatforms(
    { ...resolved, ciToolchain: exportCiToolchain(readCiToolchain()) },
    resolved.event === 'merge_group' && resolved.macosRequired ? 'all' : 'non-macos',
  )
  await mkdir('.tmp/pr-context', { recursive: true })
  await writeFile('.tmp/pr-context/context.json', `${JSON.stringify(context, null, 2)}\n`)
  await outputs(context)
  const skipped = context.documentationOnly ? 'Skipped: root documentation or skill-only change' : 'Skipped by path/branch filters'
  const rows = Object.entries(profiles).map(([name, profile]) => `| ${profile.name} | ${context.selections[name] ? 'Selected' : skipped} | ${context.selectionSources[name]} |`)
  const benchmark = context.benchmarkWorkload
  const receipt = benchmark ? `\n\nBenchmark workload: \`${benchmark.id}\`\n\nManifest SHA-256: \`${benchmark.manifest.sha256}\`` : ''
  const title = context.event === 'merge_group' ? 'Merge Group' : `Approved PR #${context.prNumber}`
  const scope = context.event === 'pull_request'
    ? 'This run validates only the approved immutable snapshot. A strict required status check must enforce up-to-date branches before merge.'
    : context.event === 'merge_group'
      ? 'This run validates the immutable GitHub merge group built from the current target branch and queued pull requests.'
      : 'This run validates its independently approved pinned refresh target.'
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\n${scope}\n\nHEAD: \`${context.headSha}\`\n\nBASE: \`${context.baseSha}\`\n\nMERGE: \`${context.checkoutSha}\`${receipt}\n\n| Check | Selection | Source |\n| --- | --- | --- |\n${rows.join('\n')}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
