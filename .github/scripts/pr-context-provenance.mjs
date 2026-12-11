import { Buffer } from 'node:buffer'
import { validatePrContext } from './pr-context.mjs'
import { downloadPrContext } from './resolve-performance-runs.mjs'

function reject(message) {
  throw Object.assign(new Error(message), { code: 'PR_CONTEXT_UNTRUSTED' })
}

function positive(value) {
  return /^[1-9]\d*$/u.test(String(value))
}

function trustedDriver(run, repository, defaultBranch) {
  if (!positive(run.id) || !positive(run.run_attempt ?? 1) || !/^[a-f\d]{40}$/u.test(run.head_sha)
    || run.event !== 'workflow_dispatch' || run.head_branch !== defaultBranch
    || run.head_repository?.full_name !== repository) {
    reject('Artifact provenance requires a default-branch manual driver')
  }
}

function validArtifact(artifact, run, defaultBranch) {
  return positive(artifact.id) && artifact.name === 'pr-context' && artifact.expired === false
    && /^sha256:[a-f\d]{64}$/u.test(artifact.digest ?? '')
    && String(artifact.workflow_run?.id) === String(run.id)
    && artifact.workflow_run?.head_sha === run.head_sha && artifact.workflow_run?.head_branch === defaultBranch
    && (!run.repository?.id || artifact.workflow_run.repository_id === run.repository.id)
    && (!run.head_repository?.id || artifact.workflow_run.head_repository_id === run.head_repository.id)
}

function resolverJob(job, run) {
  const patterns = [
    /^Run actions\/checkout@[a-f\d]{40}$/u,
    /^Run node \.github\/scripts\/pr-context\.mjs$/u,
    /^Run actions\/upload-artifact@[a-f\d]{40}$/u,
  ]
  const steps = patterns.map(pattern => job.steps?.filter(step => pattern.test(step.name ?? '')) ?? [])
  return job.name === 'pr-context / resolve' && positive(job.id) && positive(job.run_attempt)
    && String(job.run_id) === String(run.id) && job.head_sha === run.head_sha
    && BigInt(job.run_attempt) <= BigInt(run.run_attempt ?? 1)
    && job.status === 'completed' && job.conclusion === 'success'
    && steps.every(matches => matches.length === 1 && matches[0].status === 'completed' && matches[0].conclusion === 'success')
    && steps[0][0].number < steps[1][0].number && steps[1][0].number < steps[2][0].number
}

function normalizedLines(log) {
  if (typeof log !== 'string' || log.length > 1_048_576) {
    reject('Invalid resolver job log')
  }
  return log.split(/\r?\n/u).map(line => line.replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /u, ''))
}

function stepEnd(content, match) {
  const next = content.indexOf(`\n${match[1]}- `, match.index + match[0].length)
  return next < 0 ? content.length : next
}

/** 从运行 SHA 上的可信上报入口解析步骤，避免在认证脚本里另存一份 action 版本。 */
function resolverSteps(content) {
  if (typeof content !== 'string' || content.length > 1_048_576) {
    reject('Invalid resolver workflow content')
  }
  const single = (pattern, label) => {
    const matches = [...content.matchAll(pattern)]
    if (matches.length !== 1) {
      reject(`Resolver workflow must define exactly one ${label}`)
    }
    return matches[0]
  }
  const checkout = single(/^(\s*)- uses: (actions\/checkout@[a-f\d]{40})(?: #.*)?$/gmu, 'pinned checkout')
  const resolve = single(/^\s*run: (node \.github\/scripts\/pr-context\.mjs)$/gmu, 'resolver command')
  const upload = single(/^(\s*)- uses: (actions\/upload-artifact@[a-f\d]{40})(?: #.*)?$/gmu, 'pinned artifact upload')
  if (!(checkout.index < resolve.index && resolve.index < upload.index)) {
    reject('Resolver workflow steps are not ordered checkout, resolve, upload')
  }
  const block = content.slice(upload.index, stepEnd(content, upload))
  if (!/^\s{2,}name: pr-context$/mu.test(block) || !/^\s{2,}path: \.tmp\/pr-context\/context\.json$/mu.test(block)) {
    reject('Resolver workflow upload must publish the pr-context artifact path')
  }
  return { checkout: checkout[2], resolve: resolve[1], upload: upload[2] }
}

async function readResolverWorkflow(request, repository, sha) {
  const response = await request(`/repos/${repository}/contents/.github/workflows/reusable-pr-context.yml?ref=${sha}`)
  if (response?.encoding !== 'base64' || typeof response.content !== 'string') {
    reject('Invalid resolver workflow response')
  }
  return Buffer.from(response.content, 'base64').toString('utf8')
}

function uploadedByDriver(log, artifact, run, repository, defaultBranch, serverUrl, steps) {
  const lines = normalizedLines(log)
  const use = `Uses: ${repository}/.github/workflows/reusable-pr-context.yml@refs/heads/${defaultBranch} (${run.head_sha})`
  const checkoutStart = lines.indexOf(`##[group]Run ${steps.checkout}`)
  const resolveStart = lines.indexOf(`##[group]Run ${steps.resolve}`)
  const uploadStart = lines.indexOf(`##[group]Run ${steps.upload}`)
  if (!lines.includes(use) || checkoutStart < 0 || resolveStart <= checkoutStart || uploadStart <= resolveStart) {
    return false
  }
  const checkoutLines = lines.slice(checkoutStart, resolveStart)
  const checkedOut = checkoutLines.findIndex(line => /^\[command\].*\bgit log -1 --format=%H$/u.test(line))
  const refs = checkoutLines.filter(line => line.startsWith('  ref: ')).map(line => line.slice('  ref: '.length))
  const checkoutSha = checkoutLines[checkedOut + 1]
  if (refs.length !== 1 || ![run.head_sha, defaultBranch].includes(refs[0])
    || !checkoutLines.includes(`  repository: ${repository}`) || checkedOut < 0
    || !/^[a-f\d]{40}$/u.test(checkoutSha)
    || (refs[0] === run.head_sha && checkoutSha !== run.head_sha)) {
    return false
  }
  const remaining = lines.slice(uploadStart + 1)
  const end = remaining.findIndex(line => line === 'Post job cleanup.' || line.startsWith('##[group]Run '))
  const output = end < 0 ? remaining : remaining.slice(0, end)
  const ids = output.flatMap((line) => {
    const match = /^Artifact pr-context (?:successfully finalized\. Artifact ID |has been successfully uploaded! Final size is \d+ bytes\. Artifact ID is )([1-9]\d*)$/u.exec(line)
    return match ? [match[1]] : []
  })
  const digest = artifact.digest.slice('sha256:'.length)
  const url = `${serverUrl.replace(/\/$/u, '')}/${repository}/actions/runs/${run.id}/artifacts/${artifact.id}`
  return ids.length >= 1 && ids.every(id => id === String(artifact.id))
    && output.includes(`SHA256 digest of uploaded artifact is ${digest}`)
    && output.includes(`Artifact download URL: ${url}`)
    && output.includes('  name: pr-context') && output.includes('  path: .tmp/pr-context/context.json')
}

/** 旧运行没有状态凭据时，只接受可信解析任务日志中固定 ID 与摘要的不可变 artifact。 */
export async function authenticatePrContextArtifact({ repository, run, artifact, defaultBranch, request, readJobLog, readWorkflow, serverUrl = 'https://github.com' }) {
  trustedDriver(run, repository, defaultBranch)
  if (!validArtifact(artifact, run, defaultBranch)) {
    reject('PR context artifact does not belong to the trusted driver')
  }
  const jobs = []
  for (let page = 1; ; page++) {
    const response = await request(`/repos/${repository}/actions/runs/${run.id}/jobs?filter=all&per_page=100&page=${page}`)
    if (!Array.isArray(response.jobs)) {
      reject('Invalid workflow job listing')
    }
    jobs.push(...response.jobs)
    if (response.jobs.length < 100) {
      break
    }
  }
  const candidates = jobs.filter(job => resolverJob(job, run)).sort((a, b) => b.run_attempt - a.run_attempt)
  if (new Set(candidates.map(job => String(job.run_attempt))).size !== candidates.length) {
    reject('Ambiguous trusted resolver jobs')
  }
  if (!candidates.length) {
    reject('PR context artifact has no authenticated resolver upload')
  }
  const readLog = readJobLog ?? (pathname => request(pathname, { responseType: 'text' }))
  const workflow = resolverSteps(await (readWorkflow ?? (sha => readResolverWorkflow(request, repository, sha)))(run.head_sha))
  for (const job of candidates) {
    const log = await readLog(`/repos/${repository}/actions/jobs/${job.id}/logs`)
    if (uploadedByDriver(log, artifact, run, repository, defaultBranch, serverUrl, workflow)) {
      return { artifact, runAttempt: Number(job.run_attempt), jobId: job.id }
    }
  }
  reject('PR context artifact has no authenticated resolver upload')
}

/** 按上传来源读取历史上下文，避免同名 artifact 被候选提交替换后用于补写成功状态。 */
export async function readVerifiedPrContext({ apiUrl, token, repository, run, defaultBranch, request, readJobLog, readWorkflow, download = downloadPrContext, serverUrl = 'https://github.com' }) {
  trustedDriver(run, repository, defaultBranch)
  const response = await request(`/repos/${repository}/actions/runs/${run.id}/artifacts?name=pr-context&per_page=100`)
  if (!Array.isArray(response.artifacts) || response.total_count > 100) {
    reject('Invalid or truncated PR context artifact listing')
  }
  const artifacts = response.artifacts.filter(artifact => artifact.name === 'pr-context' && !artifact.expired)
  if (!artifacts.length) {
    throw Object.assign(new Error('Manual PR context artifact is not available'), { code: 'PR_CONTEXT_MISSING' })
  }
  if (artifacts.length !== 1) {
    reject('Ambiguous PR context artifacts')
  }
  const provenance = await authenticatePrContextArtifact({ repository, run, artifact: artifacts[0], defaultBranch, request, readJobLog, readWorkflow, serverUrl })
  const context = await download({ apiUrl, token, repository, run, artifact: provenance.artifact, request: (_url, _token, pathname) => request(pathname) })
  try {
    validatePrContext(context, run, repository)
  }
  catch {
    reject('Authenticated artifact contains invalid PR context identity')
  }
  if (Number(context.runAttempt ?? 1) !== provenance.runAttempt) {
    reject('Context attempt does not match its authenticated resolver upload')
  }
  return context
}
