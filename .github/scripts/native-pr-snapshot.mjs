import assert from 'node:assert/strict'
import { validateNativeRunIdentity } from './native-pr-identity.mjs'
import { matchesMergeParents, samePullIdentity } from './pr-target-identity.mjs'

const fullSha = value => typeof value === 'string' && /^[a-f\d]{40}$/u.test(value)
const positive = value => Number.isSafeInteger(value) && value > 0
const fileStatuses = new Set(['added', 'modified', 'removed', 'renamed', 'copied', 'changed', 'unchanged'])

/** 从 GitHub merge_group 事件冻结队列整体的 base、head 和 checkout。 */
export function resolveMergeGroupContext({ repository, runId, runAttempt = 1, driverSha, event }) {
  const group = event?.merge_group
  assert(group && typeof group === 'object', 'Expected a merge_group event')
  const baseSha = group.base_sha
  const headSha = group.head_sha ?? driverSha
  const baseRef = group.base_ref
  const headRef = group.head_ref
  const queueRef = event?.ref
  assert(positive(Number(runId)) && positive(Number(runAttempt))
    && /^[a-f\d]{40}$/u.test(baseSha ?? '') && /^[a-f\d]{40}$/u.test(headSha ?? '')
    && headSha === driverSha && typeof baseRef === 'string' && baseRef
    && typeof headRef === 'string' && headRef && typeof queueRef === 'string' && queueRef, 'Invalid merge_group identity')
  return {
    schemaVersion: 1,
    repository,
    runId: String(runId),
    runAttempt: Number(runAttempt),
    driverSha,
    event: 'merge_group',
    isPr: false,
    shouldRun: true,
    prNumber: null,
    headSha,
    baseSha,
    headRef,
    baseRef,
    headRepository: repository,
    checkoutSha: headSha,
    checkoutMode: 'merge-group',
    queueRef,
  }
}

/** 普通 PR 只验证本轮已批准的 merge，不用审批后的可变主线重新分配目标。 */
export async function resolveNativeSnapshotContext({ repository, runId, runAttempt = 1, driverSha, event }, get) {
  const pull = event?.pull_request
  assert(pull && pull.base?.repo?.full_name === repository && pull.head?.repo?.full_name
    && positive(event.number) && event.number === pull.number
    && positive(pull.head.repo.id) && positive(pull.base.repo.id), 'Expected a pull_request event for this repository')
  const context = {
    schemaVersion: 1,
    repository,
    runId: String(runId),
    runAttempt: Number(runAttempt),
    driverSha,
    event: 'pull_request',
    isPr: true,
    shouldRun: true,
    prNumber: event.number,
    headSha: pull.head.sha,
    headRef: pull.head.ref,
    baseRef: pull.base.ref,
    headRepository: pull.head.repo.full_name,
    checkoutSha: driverSha,
    checkoutMode: 'merge',
  }
  const run = await get(`/actions/runs/${runId}`)
  validateNativeRunIdentity(context, run, repository, true)
  const identities = { baseRepositoryId: run.repository.id, headRepositoryId: run.head_repository.id }
  assert(pull.base.repo.id === identities.baseRepositoryId && pull.head.repo.id === identities.headRepositoryId, 'Untrusted native PR event repository identity')
  const merge = await get(`/git/commits/${driverSha}`)
  const baseSha = merge?.parents?.[0]?.sha
  assert(fullSha(baseSha) && matchesMergeParents(merge, driverSha, baseSha, context.headSha), 'Untrusted native PR snapshot merge parent identity')
  context.baseSha = baseSha
  const current = await get(`/pulls/${context.prNumber}`)
  assert(samePullIdentity(current, context, identities), 'PR changed while waiting for approval; approve the new run')
  return { context, identities }
}

/** 堆叠 PR 的第一父节点可能是上游 PR 的实时合并提交，而不是上游分支头。 */
export async function matchesStackedBase(context, pull, branchSha, get) {
  if (context.event !== 'pull_request' || !samePullIdentity(pull, context)
    || !fullSha(branchSha) || context.baseRef === pull.base.repo.default_branch
    || pull.base.sha !== branchSha || pull.merge_commit_sha !== context.checkoutSha) {
    return false
  }
  const { repository } = context
  const [owner] = repository.split('/')
  const seen = new Set([context.prNumber])
  let ref = context.baseRef
  let parent = context.baseSha
  let tip = branchSha
  // 每一层都必须能回溯到当前分支头；过期、循环或无法确认身份时不放行。
  while (parent !== tip) {
    if (!fullSha(parent) || !fullSha(tip) || seen.size > 16) {
      return false
    }
    const candidates = await get(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${ref}`)}&per_page=100`)
    const upstream = candidates.filter(item => item.state === 'open' && item.merge_commit_sha === parent
      && item.head?.repo?.full_name === repository && item.head.ref === ref && item.head.sha === tip
      && item.base?.repo?.full_name === repository)
    const [pr] = upstream
    if (upstream.length !== 1 || !positive(pr.number) || seen.has(pr.number) || !pr.base.ref) {
      return false
    }
    seen.add(pr.number)
    const [mergeRef, merge, baseRef] = await Promise.all([
      get(`/git/ref/pull/${pr.number}/merge`),
      get(`/git/commits/${parent}`),
      get(`/git/ref/heads/${encodeURIComponent(pr.base.ref)}`),
    ])
    const next = merge?.parents?.[0]?.sha
    if (mergeRef.ref !== `refs/pull/${pr.number}/merge` || mergeRef.object?.sha !== parent
      || !fullSha(next) || !matchesMergeParents(merge, parent, next, tip)
      || baseRef.object?.sha !== pr.base.sha) {
      return false
    }
    parent = next
    ref = pr.base.ref
    tip = pr.base.sha
  }
  // 递归验证期间目标也可能更新，不能用旧的合并引用为新分支头背书。
  const [base, merge] = await Promise.all([
    get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`),
    get(`/git/ref/pull/${context.prNumber}/merge`),
  ])
  return base.object?.sha === branchSha && merge.ref === `refs/pull/${context.prNumber}/merge`
    && merge.object?.sha === context.checkoutSha
}

function validChangedFile(file) {
  return typeof file?.filename === 'string' && file.filename.length > 0
    && (file.previous_filename === undefined || (typeof file.previous_filename === 'string' && file.previous_filename.length > 0))
}

/** 读取冻结提交间的完整文件清单，复用 PR 文件接口的分页能力。 */
export async function readNativeChangedFiles(baseSha, compareHeadSha, get, prNumber, expectedPullHeadSha = compareHeadSha, context) {
  const comparison = await get(`/compare/${baseSha}...${compareHeadSha}?per_page=100`)
  assert(comparison?.base_commit?.sha === baseSha && Array.isArray(comparison.files)
    && comparison.files.every(validChangedFile), 'Invalid native snapshot changed-files response')
  if (comparison.files.length < 300) {
    return { files: comparison.files, complete: true }
  }

  if (!positive(Number(prNumber))) {
    return { files: comparison.files, complete: false, reason: 'missing-pr-number' }
  }

  const before = await get(`/pulls/${prNumber}`)
  const matchesCurrentSnapshot = pull => pull?.state === 'open'
    && pull.head?.sha === expectedPullHeadSha && pull.base?.sha === before.base?.sha
    && (pull.base?.sha === baseSha || (context?.event === 'pull_request'
      && samePullIdentity(pull, context) && pull.merge_commit_sha === context.checkoutSha))
  if (!matchesCurrentSnapshot(before) || (before.base.sha !== baseSha
    && !(await matchesStackedBase(context, before, before.base.sha, get)))) {
    return { files: comparison.files, complete: false, reason: 'pr-target-moved' }
  }

  const files = []
  for (let page = 1; page <= 30; page++) {
    const rows = await get(`/pulls/${prNumber}/files?per_page=100&page=${page}`)
    assert(Array.isArray(rows) && rows.every(validChangedFile), 'Invalid native PR changed-files response')
    files.push(...rows)
    if (files.length >= 3000) {
      return { files, complete: false, reason: 'api-limit' }
    }
    if (rows.length < 100) {
      const after = await get(`/pulls/${prNumber}`)
      return matchesCurrentSnapshot(after)
        ? { files, complete: true }
        : { files, complete: false, reason: 'pr-target-moved' }
    }
  }
  return { files, complete: false, reason: 'pagination-limit' }
}

/** 文件选择同样来自冻结的两个提交；清单不完整时保留全部适用检查。 */
export async function readNativeSnapshotFiles(context, get) {
  const result = await readNativeChangedFiles(context.baseSha, context.headSha, get, context.prNumber, context.headSha, context)
  const truncated = !result.complete || result.files.some(file => !fileStatuses.has(file.status)
    || (file.status === 'renamed' && !file.previous_filename))
  return { files: result.files, truncated }
}
