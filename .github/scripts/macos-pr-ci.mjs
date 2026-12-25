import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { MACOS_PROFILES, MACOS_VM_LABEL_PREFIX, MACOS_VM_MAIN_LABEL, selectCiPlatforms } from './ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain } from './ci-toolchain.mjs'
import { verifyNativePrContext } from './native-pr-identity.mjs'

export const CONTROLLER_WORKFLOW = 'ci-pr-macos-controller.yml'
export const WORKER_WORKFLOW = 'ci-pr-macos-worker.yml'
export const MACOS_LANE_TIMEOUT_MINUTES = 30
const macosRunnerPolicy = JSON.parse(readFileSync(new URL('../macos-runners.json', import.meta.url), 'utf8'))
const mainWorkflowPaths = new Set(macosRunnerPolicy.mainWorkflows.map(name => `.github/workflows/${name}`))
const positive = value => /^[1-9]\d*$/u.test(String(value)) && Number.isSafeInteger(Number(value))
const sourceKey = (id, attempt) => `source=${id} attempt=${attempt}`
export const controllerTitle = (id, attempt) => `PR macOS controller ${sourceKey(id, attempt)}`
export const workerTitle = (id, attempt, lane, controller) => `PR macOS worker ${sourceKey(id, attempt)} lane=${lane} controller=${controller}`

/** 唯一选中的 macOS lane 结束后直接决定 PR 检查结果。 */
export function workerOutcome(run) {
  if (!run || run.status !== 'completed') {
    return { done: false, success: false }
  }
  return { done: true, success: run.conclusion === 'success', worker: run }
}

/** 新版 PR CI 在同一轮运行中完成唯一的 hosted smoke，不再派发独立 worker。 */
export function shouldDispatchMacosWorker(context) {
  return context.macosExecution !== 'direct-smoke'
    && !context.documentationOnly
    && context.macosRequired !== false
    && MACOS_PROFILES.some(name => context.selections[name])
}

/** 仅在没有其他活动控制器时，才把已完成的竞速失败报告给源工作流。 */
export function controllerWaitOutcome(runs, id, attempt) {
  const matching = runs.filter(run => run?.display_title === controllerTitle(id, attempt))
  if (!matching.length) {
    return { done: false, success: false }
  }
  const winner = matching.find(run => run.status === 'completed' && run.conclusion === 'success')
  if (winner) {
    return { done: true, success: true, winner }
  }
  const active = matching.find(run => run.status !== 'completed')
  if (active) {
    return { done: false, success: false }
  }
  const failed = matching.find(run => run.status === 'completed' && !['success', 'skipped'].includes(run.conclusion))
  return { done: true, success: false, failed }
}

/** 源运行在派发 macOS 前结束时，控制器无需继续竞速，但仍要核对运行尝试。 */
export function sourceRunEndedBeforeMacosDispatch(source, attempt) {
  assert(Number.isSafeInteger(source.run_attempt) && source.run_attempt >= attempt, 'Invalid source run attempt before macOS dispatch')
  return source.run_attempt > attempt || source.status === 'completed'
}

/** API 的默认分支和运行身份决定权限，artifact 与输入都不能替代服务端事实。 */
export async function verifySource(context, get, { reviewers = [] } = {}) {
  assert(context.preflightStatus === undefined || context.preflightStatus === 'READY', 'PR preflight is not ready')
  const repo = await get('')
  const source = await get(`/actions/runs/${context.runId}`)
  assert(source.status !== 'completed' && source.run_attempt === Number(context.runAttempt), 'Source run is no longer active')
  const result = await verifyNativePrContext(context, source, repo.full_name, get, { allowUnassociatedPr: true })
  assert(result.valid, `Invalid PR snapshot ${result.reason}`)
  const author = result.pull.user?.login
  assert(typeof author === 'string' && author, 'Missing PR author')
  const sameRepository = result.pull.head.repo?.full_name === repo.full_name
  const allowed = sameRepository && reviewers.some(login => login.toLowerCase() === author.toLowerCase())
  const jobs = await paginatedItems(get, `/actions/runs/${source.id}/attempts/${source.run_attempt}/jobs`, 'jobs')
  assert(jobs.some(job => job.name === 'Approve PR checks' && job.conclusion === 'success'), 'PR approval has not completed')
  return { repo, source, author, allowed, sameRepository }
}

export function parseWorkerTitle(title) {
  const match = /^PR macOS worker source=([1-9]\d*) attempt=([1-9]\d*) lane=hosted controller=([1-9]\d*)$/u.exec(title ?? '')
  assert(match && [match[1], match[2], match[3]].every(positive), 'Untrusted macOS worker title')
  return { sourceId: match[1], sourceAttempt: Number(match[2]), lane: 'hosted', controllerId: match[3] }
}

/** controller 在排队期间可以被更新，只接受同一默认分支上的祖先版本。 */
export async function verifyControllerLineage(controller, worker, get) {
  if (controller.head_sha === worker.head_sha) {
    return true
  }
  const comparison = await get(`/compare/${controller.head_sha}...${worker.head_sha}`)
  return comparison?.base_commit?.sha === controller.head_sha
    && comparison?.merge_base_commit?.sha === controller.head_sha
    && comparison?.status === 'ahead'
}

/** 执行入口在 hosted runner 独立认证，防止直接调用 reusable workflow 绕过 worker。 */
export async function verifyWorker(context, get, env, reviewers) {
  const run = await get(`/actions/runs/${env.GITHUB_RUN_ID}`)
  const repo = await get('')
  const pins = parseWorkerTitle(run.display_title)
  assert(run.event === 'workflow_dispatch' && run.path === `.github/workflows/${WORKER_WORKFLOW}`
    && run.repository?.full_name === repo.full_name && run.head_repository?.full_name === repo.full_name
    && run.head_branch === repo.default_branch && env.GITHUB_REF === `refs/heads/${repo.default_branch}`
    && run.head_sha === env.GITHUB_SHA && run.run_attempt === Number(env.GITHUB_RUN_ATTEMPT)
    && String(context.runId) === pins.sourceId && Number(context.runAttempt) === pins.sourceAttempt, 'Untrusted macOS worker identity')
  const controller = await get(`/actions/runs/${pins.controllerId}`)
  assert(controller.path === `.github/workflows/${CONTROLLER_WORKFLOW}` && controller.event === 'workflow_run'
    && controller.repository?.full_name === repo.full_name && controller.head_repository?.full_name === repo.full_name
    && controller.head_branch === repo.default_branch && controller.status === 'in_progress'
    && controller.display_title === controllerTitle(pins.sourceId, pins.sourceAttempt)
    && await verifyControllerLineage(controller, run, get), 'Untrusted macOS controller')
  const source = await verifySource(context, get, { reviewers })
  return { ...source, ...pins }
}

/** 主分支的定时和手动任务只有在服务端运行身份与冻结上下文一致时才能使用本机 VM。 */
export async function verifyDefaultRun(context, get, env) {
  const repo = await get('')
  const run = await get(`/actions/runs/${env.GITHUB_RUN_ID}`)
  assert(context.repository === repo.full_name && !context.isPr
    && String(context.runId) === String(run.id)
    && Number(context.runAttempt) === Number(run.run_attempt)
    && context.driverSha === run.head_sha
    && run.status !== 'completed'
    && ['schedule', 'workflow_dispatch'].includes(run.event)
    && run.repository?.full_name === repo.full_name
    && run.head_repository?.full_name === repo.full_name
    && mainWorkflowPaths.has(run.path)
    && run.head_branch === repo.default_branch
    && env.GITHUB_REF === `refs/heads/${repo.default_branch}`, 'Untrusted default-branch macOS run')
  return { repo, run }
}

export function createApi({ repository, token, apiUrl = 'https://api.github.com', deadline = Date.now() + MACOS_LANE_TIMEOUT_MINUTES * 60_000 }) {
  return async function request(endpoint, method = 'GET', body, retry = true) {
    assert(endpoint.startsWith('/') || endpoint === '', 'Invalid API endpoint')
    const response = await fetch(`${apiUrl}/repos/${repository}${endpoint}`, {
      method,
      headers: { 'authorization': `Bearer ${token}`, 'accept': 'application/vnd.github+json', 'content-type': 'application/json', 'x-github-api-version': '2022-11-28' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    })
    if (retry && method === 'GET' && [403, 429].includes(response.status)) {
      const after = response.headers.get('retry-after')
      const reset = response.headers.get('x-ratelimit-reset')
      const exhausted = response.headers.get('x-ratelimit-remaining') === '0'
      const waitMs = Math.max(
        after === null ? 0 : Number(after) * 1000,
        exhausted && reset !== null ? Number(reset) * 1000 - Date.now() + 1000 : 0,
      )
      if (waitMs > 0 && Date.now() + waitMs + 30_000 < deadline) {
        await response.body?.cancel()
        console.warn(`GitHub API ${response.status} GET ${endpoint}: rate limited, retrying in ${waitMs}ms`)
        await delay(waitMs)
        return request(endpoint, method, body, false)
      }
    }
    assert(response.ok, `GitHub API ${response.status} ${method} ${endpoint}`)
    const content = await response.text()
    return content.trim() ? JSON.parse(content) : undefined
  }
}

export async function contextArtifact(id, api, token) {
  const artifacts = await paginatedItems(api, `/actions/runs/${id}/artifacts`, 'artifacts')
  const artifact = artifacts.filter(item => item.name === 'pr-context' && !item.expired).sort((a, b) => b.id - a.id)[0]
  if (!artifact) {
    return undefined
  }
  assert(artifact.size_in_bytes < 1024 * 1024, 'PR context artifact is too large')
  const response = await fetch(artifact.archive_download_url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
  assert(response.ok, 'Unable to download PR context')
  const bytes = Buffer.from(await response.arrayBuffer())
  assert(bytes.length < 1024 * 1024, 'PR context archive is too large')
  const directory = await mkdtemp(path.join(tmpdir(), 'macos-pr-context-'))
  try {
    const filename = path.join(directory, 'context.zip')
    await writeFile(filename, bytes)
    // 只读取单个 JSON，不把不可信压缩包解压到文件系统。
    return JSON.parse(execFileSync('unzip', ['-p', filename, 'context.json'], { encoding: 'utf8', maxBuffer: 1024 * 1024 }))
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** 任务发现必须完整分页，不能让后半段矩阵永远留在队列中。 */
export async function paginatedItems(api, endpoint, key, options = '') {
  const result = []
  for (let page = 1; page <= 10; page++) {
    const value = await api(`${endpoint}?per_page=100&page=${page}${options}`)
    result.push(...value[key])
    if (value[key].length < 100) {
      return result
    }
  }
  throw new Error('GitHub discovery exceeded pagination limit')
}

const workflowRuns = (api, workflow, options = '') => paginatedItems(api, `/actions/workflows/${workflow}/runs`, 'workflow_runs', options)

async function cancel(api, runs) {
  for (const run of runs.filter(run => run && run.status !== 'completed')) {
    try {
      await api(`/actions/runs/${run.id}/cancel`, 'POST')
    }
    catch (error) {
      // API 可能在读取后已经完成，但其他取消错误必须保留。
      const current = await api(`/actions/runs/${run.id}`)
      if (current.status !== 'completed') {
        throw error
      }
    }
  }
}

async function workers(api, id, attempt) {
  return (await workflowRuns(api, WORKER_WORKFLOW, '&event=workflow_dispatch')).filter(run => run.display_title?.startsWith(`PR macOS worker ${sourceKey(id, attempt)} `))
}

async function main() {
  const env = process.env
  const mode = process.argv[2]
  const deadline = Date.now() + (['wait', 'controller'].includes(mode) ? MACOS_LANE_TIMEOUT_MINUTES : 4) * 60_000
  const api = createApi({ repository: env.GITHUB_REPOSITORY, token: env.GITHUB_TOKEN, apiUrl: env.GITHUB_API_URL, deadline })
  const { reviewers } = JSON.parse(await readFile(new URL('../pr-admission.json', import.meta.url), 'utf8'))
  if (mode === 'admit') {
    const context = JSON.parse(env.PR_FROZEN_CONTEXT || '{}')
    const hosted = new Set(['ubuntu-latest', 'ubuntu-24.04', 'ubuntu-24.04-arm', 'windows-latest', 'windows-11-arm', 'macos-15', 'macos-15-intel'])
    const targets = [env.RUNNER_TARGET, ...Object.values(context.ciToolchain?.runners ?? {}), ...(context.ciToolchain?.nativeAddon?.targets ?? []).map(target => target.runner)].filter(Boolean)
    assert(env.RUNNER_TARGET, 'Missing runner target')
    if (targets.some(target => !hosted.has(target))) {
      if (targets.includes(MACOS_VM_MAIN_LABEL)) {
        assert(targets.every(target => hosted.has(target) || target === MACOS_VM_MAIN_LABEL), 'Invalid default-branch VM runner target')
        await verifyDefaultRun(context, api, env)
        return
      }
      const verified = await verifyWorker(context, api, env, reviewers)
      assert(verified.lane === 'self-hosted' && targets.every(target => hosted.has(target) || target === `${MACOS_VM_LABEL_PREFIX}${env.GITHUB_RUN_ID}`), 'Invalid VM runner target')
    }
    return
  }
  if (mode === 'worker') {
    const current = await api(`/actions/runs/${env.GITHUB_RUN_ID}`)
    const pins = parseWorkerTitle(current.display_title)
    const original = await contextArtifact(pins.sourceId, api, env.GITHUB_TOKEN)
    assert(original, 'Missing frozen PR context')
    await verifyWorker(original, api, env, reviewers)
    const context = selectCiPlatforms({ ...original, ciToolchain: exportCiToolchain(readCiToolchain()), macosWorker: { runId: env.GITHUB_RUN_ID, runAttempt: Number(env.GITHUB_RUN_ATTEMPT), driverSha: env.GITHUB_SHA } }, 'macos', 'macos-15')
    await appendFile(env.GITHUB_OUTPUT, `pr_context=${JSON.stringify(context)}\n`)
    return
  }
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'))
  const id = mode === 'wait' ? env.SOURCE_RUN_ID : String(event.workflow_run.id)
  const attempt = Number(mode === 'wait' ? env.SOURCE_RUN_ATTEMPT : event.workflow_run.run_attempt)
  assert(positive(id) && positive(attempt), 'Invalid source identity')
  if (mode === 'cleanup' || (mode === 'controller' && event.action === 'completed')) {
    await cancel(api, await workers(api, id, attempt))
    return
  }
  if (mode === 'wait') {
    while (Date.now() < deadline) {
      const runs = await workflowRuns(api, CONTROLLER_WORKFLOW, '&event=workflow_run')
      const outcome = controllerWaitOutcome(runs, id, attempt)
      if (outcome.success) {
        return
      }
      if (outcome.done) {
        assert(false, `Required macOS lane failed ${outcome.failed?.html_url ?? ''}`)
      }
      await delay(60_000)
    }
    throw new Error('Timed out waiting for the required macOS lane')
  }
  assert(mode === 'controller' && event.workflow_run.path === '.github/workflows/ci-pr.yml', 'Untrusted macOS controller trigger')
  let context
  while (Date.now() < deadline) {
    const source = await api(`/actions/runs/${id}`)
    if (sourceRunEndedBeforeMacosDispatch(source, attempt)) {
      await cancel(api, await workers(api, id, attempt))
      return
    }
    context = await contextArtifact(id, api, env.GITHUB_TOKEN)
    if (context && Number(context.runAttempt) === attempt) {
      break
    }
    await delay(15_000)
  }
  assert(context && Number(context.runAttempt) === attempt, 'Missing approved PR context')
  assert(String(context.runId) === id, 'PR context source mismatch')
  // 内联 smoke 由源工作流负责。无需派发时不追查可能已被新提交替换的 PR 关联。
  if (!shouldDispatchMacosWorker(context)) {
    return
  }
  const verified = await verifySource(context, api, { reviewers })
  const lane = 'hosted'
  try {
    await api(`/actions/workflows/${WORKER_WORKFLOW}/dispatches`, 'POST', { ref: verified.repo.default_branch, inputs: { 'source-run-id': id, 'source-run-attempt': String(attempt), lane, 'controller-run-id': env.GITHUB_RUN_ID } })
    while (Date.now() < deadline) {
      await verifySource(context, api, { reviewers })
      const runs = (await workers(api, id, attempt)).filter(run => run.display_title.endsWith(` controller=${env.GITHUB_RUN_ID}`))
      const expected = runs.find(run => run.display_title === workerTitle(id, attempt, lane, env.GITHUB_RUN_ID))
      const outcome = workerOutcome(expected)
      if (outcome.done) {
        await appendFile(env.GITHUB_STEP_SUMMARY, `## macOS PR #${context.prNumber}\n\n- [${lane}](${expected.html_url}) — ${expected.conclusion}\n`)
        assert(outcome.success, `Required ${lane} macOS lane failed ${expected.html_url}`)
        return
      }
      // 每轮都要重新核对 PR、审批和所有 worker；避免并行 PR 耗尽仓库共享配额。
      await delay(15_000)
    }
    throw new Error('Required GitHub-hosted macOS ARM64 lane exceeded 30 minutes')
  }
  finally {
    await cancel(api, (await workers(api, id, attempt)).filter(run => run.display_title.endsWith(` controller=${env.GITHUB_RUN_ID}`)))
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
