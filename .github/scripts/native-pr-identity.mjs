import { verifyNativeRefreshForkAdmission } from './native-pr-refresh-fork.mjs'
import { isMergeGroupContext, isNativePrContext, isNativeValidationContext, validateNativeRefreshRun } from './native-pr-refresh.mjs'
import { matchesMergeParents, samePullIdentity } from './pr-target-identity.mjs'

const positive = value => Number.isSafeInteger(value) && value > 0
const preflightStatuses = new Set(['READY', 'STALE_BASE', 'STALE_PR', 'POLICY_ERROR'])

/** 核对服务端记录的 reusable workflow 引用；该引用不能替代原始 PR 关联。 */
function validateInvocationProof(context, run, repository) {
  const prefix = `${repository}/`
  const references = run.referenced_workflows
  const owned = Array.isArray(references)
    ? run.referenced_workflows.filter(item => typeof item?.path === 'string' && item.path.toLowerCase().startsWith(prefix.toLowerCase()))
    : []
  const workflowPrefix = `${prefix}.github/workflows/`
  if (!positive(context.prNumber) || !/^[a-f\d]{40}$/u.test(context.driverSha ?? '') || !owned.length
    || references.some(item => typeof item?.path !== 'string' || !item.path)
    || owned.some(item => !item.path.startsWith(workflowPrefix)
      || !/^[a-z\d][\w.-]*\.ya?ml@[a-f\d]{40}$/iu.test(item.path.slice(workflowPrefix.length))
      || !item.path.endsWith(`@${context.driverSha}`) || item.sha !== context.driverSha
      || item.ref !== `refs/pull/${context.prNumber}/merge`)) {
    throw new Error('Untrusted native PR invocation proof')
  }
}

/** 运行与归档统一认证不可变 invocation；关联 PR 的 base 元数据不拥有冻结基线。 */
export function validateNativeRunIdentity(context, run, repository, allowUnassociated = false, defaultBranch) {
  if (isMergeGroupContext(context)) {
    if (run.event !== 'merge_group' || run.path !== '.github/workflows/ci-pr.yml'
      || String(run.id) !== String(context.runId) || !positive(run.id)
      || run.run_attempt !== Number(context.runAttempt) || !positive(run.run_attempt)
      || run.repository?.full_name !== repository || run.head_repository?.full_name !== repository
      || run.head_sha !== context.checkoutSha) {
      throw new Error('Untrusted merge group run identity')
    }
    return
  }
  if (context.event === 'native_refresh') {
    validateNativeRefreshRun(context, run, repository, defaultBranch)
    return
  }
  const pull = run.pull_requests?.find(pull => pull.number === context.prNumber)
  if (run.event !== 'pull_request' || run.path !== '.github/workflows/ci-pr.yml'
    || !['headRef', 'baseRef', 'headRepository'].every(key => typeof context[key] === 'string' && context[key])
    || !/^[a-f\d]{40}$/u.test(context.headSha ?? '')
    || String(run.id) !== String(context.runId) || !positive(run.id)
    || run.run_attempt !== Number(context.runAttempt) || !positive(run.run_attempt)
    || run.repository?.full_name !== repository || !positive(run.repository.id)
    || run.head_repository?.full_name !== context.headRepository || !positive(run.head_repository.id)
    || run.head_sha !== context.headSha || run.head_branch !== context.headRef
    || !Array.isArray(run.pull_requests) || (!allowUnassociated && !pull)
    || (run.pull_requests.length > 0 && (!pull || pull.head?.sha !== context.headSha
      || pull.head.ref !== context.headRef || pull.base?.ref !== context.baseRef
      || (pull.head.repo?.id !== undefined && pull.head.repo.id !== run.head_repository.id)
      || (pull.base.repo?.id !== undefined && pull.base.repo.id !== run.repository.id)))) {
    throw new Error('Untrusted native PR run identity')
  }
  validateInvocationProof(context, run, repository)
}

export function validateNativeContextShape(context) {
  const common = isNativeValidationContext(context) && context.schemaVersion === 1
    && positive(Number(context.runAttempt))
    && ['headRef', 'baseRef', 'headRepository'].every(key => typeof context[key] === 'string' && context[key])
    && ['headSha', 'baseSha', 'driverSha', 'checkoutSha'].every(key => /^[a-f\d]{40}$/u.test(context[key] ?? ''))
    && typeof context.selections === 'object' && context.selections
    && (context.macosRequired === undefined || typeof context.macosRequired === 'boolean')
    && (context.macosExecution === undefined
      || context.macosExecution === (context.event === 'merge_group' ? 'matrix' : 'direct-smoke'))
  const ordinaryPr = isNativePrContext(context) && context.isPr === true
    && positive(context.prNumber) && context.checkoutMode === 'merge'
    && (context.event === 'pull_request' ? context.checkoutSha === context.driverSha : true)
  const mergeGroup = isMergeGroupContext(context) && context.isPr === false
    && context.checkoutMode === 'merge-group'
  const preflight = context.preflightStatus === undefined || preflightStatuses.has(context.preflightStatus)
  if (!common || !preflight || (!ordinaryPr && !mergeGroup)
    || (context.event === 'native_refresh' && (typeof context.controlRef !== 'string' || !context.controlRef
      || !positive(context.headRepositoryId) || !positive(context.baseRepositoryId)
      || (context.headRepositoryId !== context.baseRepositoryId && !positive(context.forkSourceRunId))))) {
    throw new Error('Untrusted native PR context')
  }
}

/** 可信 artifact 消费者要求原始 PR 关联，再独立核验仓库、ref 与合并父节点。 */
export async function verifyNativePrContext(context, run, repository, get, { allowUnassociatedPr = false } = {}) {
  validateNativeContextShape(context)
  if (context.repository !== repository) {
    throw new Error('Untrusted native PR context repository')
  }
  if (isMergeGroupContext(context)) {
    validateNativeRunIdentity(context, run, repository)
    const merge = await get(`/git/commits/${context.checkoutSha}`)
    if (merge?.sha !== context.checkoutSha || merge.parents?.[0]?.sha !== context.baseSha) {
      return { valid: false, reason: 'stale-merge-group' }
    }
    return { valid: true }
  }
  if (context.event === 'native_refresh') {
    const repo = await get('')
    if (repo.full_name !== repository || repo.id !== context.baseRepositoryId || repo.id !== run.repository?.id) {
      throw new Error('Untrusted native refresh control repository')
    }
    validateNativeRunIdentity(context, run, repository, false, repo.default_branch)
    await verifyNativeRefreshForkAdmission(context, get)
  }
  else {
    validateNativeRunIdentity(context, run, repository, true)
  }
  if (context.event === 'pull_request' && !run.pull_requests.length && !allowUnassociatedPr) {
    return { valid: false, reason: 'unassociated-pr' }
  }
  const pull = await get(`/pulls/${context.prNumber}`)
  const identities = context.event === 'native_refresh'
    ? { baseRepositoryId: context.baseRepositoryId, headRepositoryId: context.headRepositoryId }
    : { baseRepositoryId: run.repository.id, headRepositoryId: run.head_repository.id }
  if (!samePullIdentity(pull, context, identities)) {
    return { valid: false, reason: 'stale-pr' }
  }
  let mergeRef
  if (context.event === 'native_refresh') {
    const baseRef = await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`)
    mergeRef = await get(`/git/ref/pull/${context.prNumber}/merge`)
    if (baseRef.object?.sha !== context.baseSha || mergeRef.ref !== `refs/pull/${context.prNumber}/merge` || mergeRef.object?.sha !== context.checkoutSha) {
      return { valid: false, reason: 'stale-merge' }
    }
  }
  const merge = await get(`/git/commits/${context.checkoutSha}`)
  if (!matchesMergeParents(merge, context.checkoutSha, context.baseSha, context.headSha)) {
    throw new Error('Untrusted native PR merge parent identity')
  }
  const current = await get(`/pulls/${context.prNumber}`)
  if (!samePullIdentity(current, context, identities)) {
    return { valid: false, reason: 'stale-pr' }
  }
  if (context.event === 'native_refresh') {
    const currentBase = await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`)
    const currentMerge = await get(`/git/ref/pull/${context.prNumber}/merge`)
    if (currentBase.object?.sha !== context.baseSha || currentMerge.ref !== `refs/pull/${context.prNumber}/merge` || currentMerge.object?.sha !== context.checkoutSha) {
      return { valid: false, reason: 'stale-merge' }
    }
  }
  return { valid: true, pull, snapshotFresh: context.event === 'native_refresh', currentBaseSha: context.event === 'native_refresh' ? context.baseSha : undefined }
}
