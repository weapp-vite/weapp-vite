import { appendFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { needsSmoke, policy, statusContext } from '../../scripts/performanceGate/contract.mjs'
import { request as githubRequest, pages } from '../../scripts/performanceGate/github.mjs'
import { publishComment } from '../../scripts/performanceGate/publish.mjs'
import { verifySmoke } from '../../scripts/performanceGate/smokeReport.mjs'
import { validateNativeContextShape, validateNativeRunIdentity, verifyNativePrContext } from './native-pr-identity.mjs'
import { isNativePrRun, nativeRefreshPinsFromRun, validateNativeRefreshRun } from './native-pr-refresh.mjs'
import { renderFailureComment, renderSuccessComment, upsertComment, validateArtifact } from './upsert-runtime-size-comment.mjs'

/** 汇总运行中只读取对应子 job 的结论，不能让其他矩阵失败冒充性能检查失败。 */
export function nativeReportJobs(jobs) {
  return {
    smoke: jobs.find(job => job.name.startsWith('Performance Smoke /') && job.steps?.some(step => step.name === 'Run correctness smoke')),
    runtime: jobs.find(job => job.name.startsWith('Wevu Runtime Size /') && job.name.endsWith('Runtime Size (Ubuntu / Node lts)')),
  }
}

/** 自动报告只消费成功运行，手动报告必须从默认分支显式指定运行。 */
export function nativeReportRunId(eventName, event, ref) {
  let runId
  if (eventName === 'workflow_dispatch' && ref === `refs/heads/${event.repository?.default_branch}`) {
    runId = event.inputs?.['run-id']
  }
  else if (eventName === 'workflow_run' && isNativePrRun(event.workflow_run)
    && event.workflow_run.conclusion === 'success') {
    runId = event.workflow_run.id
  }
  else {
    throw new Error('Native reporting requires a successful workflow_run or default-branch manual invocation')
  }
  if (!/^[1-9]\d*$/u.test(String(runId))) {
    throw new Error('Invalid native PR report run ID')
  }
  return String(runId)
}

function validateNativeReportRun(run, repository) {
  if (!isNativePrRun(run)
    || run.status !== 'completed' || run.repository?.full_name !== repository) {
    throw new Error('Native reporting requires a completed PR CI run in this repository')
  }
}

function hasApprovedContext(jobs) {
  return ['Approve PR checks', 'Freeze approved PR target'].every(name => jobs.some(job => job.name === name && job.conclusion === 'success'))
}

/** 下载产物前核对真实运行和审批结果，拒绝把未批准运行作为手动报告来源。 */
export async function resolveNativeReportSource(repository, runId, request = githubRequest) {
  const run = await request(`/actions/runs/${runId}`)
  validateNativeReportRun(run, repository)
  if (String(run.id) !== String(runId)) {
    throw new Error('Native PR report run ID mismatch')
  }
  if (run.event === 'workflow_dispatch') {
    const metadata = await request('')
    validateNativeRefreshRun({ ...nativeRefreshPinsFromRun(run), runId: run.id, runAttempt: run.run_attempt, driverSha: run.head_sha, controlRef: metadata.default_branch }, run, repository, metadata.default_branch)
  }
  // 大矩阵重跑时每个 job 携带完整步骤，按 GitHub 默认的 30 条分批读取，避免百条响应触发网关超时。
  const jobs = await pages(`/actions/runs/${run.id}/jobs?filter=latest`, request, 'jobs', 30)
  return { run, jobs, shouldReport: hasApprovedContext(jobs) }
}

/** 独立可信报告器验证原生 PR 身份及真实子任务后才发布评论。 */
export async function publishNativePrReport({ repository, run, context, jobs, request, readArtifact }) {
  validateNativeReportRun(run, repository)
  if (!hasApprovedContext(jobs)) {
    return { published: false, reason: 'unapproved-run' }
  }
  // 仅重跑失败任务时，成功的冻结任务仍保留前一次的产物。不能跨轮拼接报告。
  if (context?.event === 'pull_request' && context.repository === repository && Number(context.runAttempt) < run.run_attempt) {
    validateNativeContextShape(context)
    const original = await request(`/actions/runs/${run.id}/attempts/${Number(context.runAttempt)}`)
    validateNativeRunIdentity(context, original, repository, true)
    if (original.head_sha !== run.head_sha || original.head_branch !== run.head_branch || original.head_repository?.id !== run.head_repository?.id) {
      throw new Error('Untrusted native PR rerun identity')
    }
    return { published: false, reason: 'stale-attempt' }
  }
  const identity = await verifyNativePrContext(context, run, repository, request)
  if (!identity.valid) {
    return { published: false, reason: identity.reason }
  }
  const recent = await pages('/actions/workflows/ci-pr.yml/runs', request, 'workflow_runs')
  if (recent.some(candidate => isNativePrRun(candidate)
    && (candidate.event === 'workflow_dispatch' ? nativeRefreshPinsFromRun(candidate).headSha : candidate.head_sha) === context.headSha
    && BigInt(candidate.id) > BigInt(run.id))) {
    return { published: false, reason: 'newer-run' }
  }
  const { smoke, runtime } = nativeReportJobs(jobs)
  const target = { prNumber: context.prNumber, headSha: context.headSha, baseSha: context.baseSha, baselineSha: policy.baselineSha }
  if (context.selections['ci-performance'] && smoke && smoke.conclusion !== 'skipped') {
    const step = smoke.steps.find(step => step.name === 'Run correctness smoke')
    let description = `🔴 ${smoke.conclusion || '未完成'}`
    if (smoke.conclusion === 'success' && step.conclusion === 'skipped') {
      const files = await pages(`/pulls/${context.prNumber}/files`, request)
      if (files.length >= 3000 || needsSmoke(files.flatMap(file => [file.filename, file.previous_filename].filter(Boolean)))) {
        throw new Error('Relevant PR paths cannot skip smoke')
      }
      description = '无需冒烟（无关路径变更）'
    }
    else if (smoke.conclusion === 'success') {
      const report = await readArtifact('performance-smoke-report/smoke.json')
      verifySmoke(report, context.headSha)
      if (report.prNumber !== context.prNumber || step.conclusion !== 'success') {
        throw new Error('Smoke target or execution mismatch')
      }
      description = '✅ 正确性冒烟通过'
    }
    const statuses = await pages(`/commits/${context.headSha}/statuses`, request)
    const full = statuses.find(status => status.context === statusContext(target) && status.creator?.type === 'Bot')
    const complete = full ? `[已有完整验收记录](${full.target_url})（${full.state}）` : '未运行，需手动启动 Nightly Performance'
    let current
    const published = await publishComment(target, `## 性能检查\n\nHEAD: \`${context.headSha}\`\n\nPR 正确性冒烟：${description}。\n\n完整性能：${complete}。冒烟不代表完整性能验收通过。\n\n[冒烟任务](${smoke.html_url})`, request, description, {
      verifyTarget: async () => {
        current = await verifyNativePrContext(context, run, repository, request)
        return current.valid
      },
    })
    if (!published) {
      return { published: false, reason: current?.reason ?? 'stale-pr' }
    }
  }
  if (context.selections['wevu-runtime-size'] && runtime && runtime.conclusion !== 'skipped') {
    const artifact = runtime.conclusion === 'success'
      ? validateArtifact(await readArtifact('wevu-runtime-size-report/report-full.json'), { repository, prNumber: context.prNumber, headSha: context.headSha, baseSha: context.baseSha })
      : null
    const body = artifact ? renderSuccessComment(artifact) : renderFailureComment(runtime.html_url, `任务状态为 \`${runtime.conclusion || '未完成'}\`。`)
    let current = await verifyNativePrContext(context, run, repository, request)
    if (!current.valid) {
      return { published: false, reason: current.reason }
    }
    const published = await upsertComment({
      repository,
      prNumber: context.prNumber,
      body,
      request: (_api, _token, pathname, options = {}) => request(pathname.replace(`/repos/${repository}`, ''), options.body ? JSON.parse(options.body) : undefined, options.method),
      verifyTarget: async () => {
        current = await verifyNativePrContext(context, run, repository, request)
        return current.valid
      },
    })
    if (!published) {
      return { published: false, reason: current.reason }
    }
  }
  return { published: true }
}

async function main() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const runId = nativeReportRunId(process.env.GITHUB_EVENT_NAME, event, process.env.GITHUB_REF)
  const repository = process.env.GITHUB_REPOSITORY
  const { run, jobs, shouldReport } = await resolveNativeReportSource(repository, runId)
  if (process.argv[2] === 'resolve') {
    await appendFile(process.env.GITHUB_OUTPUT, `run_id=${runId}\nshould_report=${shouldReport}\n`)
    return
  }
  if (!shouldReport) {
    process.stdout.write(`${JSON.stringify({ published: false, reason: 'unapproved-run' })}\n`)
    return
  }
  const root = process.env.NATIVE_PR_ARTIFACTS || 'native-pr-artifacts'
  const readArtifact = async name => JSON.parse(await readFile(path.join(root, name), 'utf8'))
  const result = await publishNativePrReport({ repository, run, context: await readArtifact('pr-context/context.json'), jobs, request: githubRequest, readArtifact })
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
