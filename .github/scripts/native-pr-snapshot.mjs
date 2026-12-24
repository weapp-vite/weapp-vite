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

function validChangedFile(file) {
  return typeof file?.filename === 'string' && file.filename.length > 0
    && (file.previous_filename === undefined || (typeof file.previous_filename === 'string' && file.previous_filename.length > 0))
}

/** 读取冻结提交间的完整文件清单，复用 PR 文件接口的分页能力。 */
export async function readNativeChangedFiles(baseSha, compareHeadSha, get, prNumber, expectedPullHeadSha = compareHeadSha) {
  const comparison = await get(`/compare/${baseSha}...${compareHeadSha}?per_page=100`)
  assert(comparison?.base_commit?.sha === baseSha && Array.isArray(comparison.files)
    && comparison.files.every(validChangedFile), 'Invalid native snapshot changed-files response')
  if (comparison.files.length < 300) {
    return { files: comparison.files, complete: true }
  }

  if (!positive(Number(prNumber))) {
    return { files: comparison.files, complete: false, reason: 'missing-pr-number' }
  }

  const matchesCurrentSnapshot = pull => pull?.state === 'open'
    && pull.base?.sha === baseSha && pull.head?.sha === expectedPullHeadSha
  const before = await get(`/pulls/${prNumber}`)
  if (!matchesCurrentSnapshot(before)) {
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
  const result = await readNativeChangedFiles(context.baseSha, context.headSha, get, context.prNumber)
  const truncated = !result.complete || result.files.some(file => !fileStatuses.has(file.status)
    || (file.status === 'renamed' && !file.previous_filename))
  return { files: result.files, truncated }
}
