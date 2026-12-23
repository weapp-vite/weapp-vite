import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, networkInterfaces } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { MACOS_VM_LABEL_PREFIX, MACOS_VM_MAIN_LABEL } from '../../.github/scripts/ci-platforms.mjs'
import { contextArtifact, createApi, paginatedItems, parseWorkerTitle, verifyWorker, WORKER_WORKFLOW } from '../../.github/scripts/macos-pr-ci.mjs'
import { assertMacosRunnerGroup, macosRunnerPolicy } from './macos-runner-policy.mjs'

const MAX_CONCURRENT_VMS = 2
const MAIN_WORKFLOW_PATHS = new Set(macosRunnerPolicy.mainWorkflows.map(name => `.github/workflows/${name}`))
const GROUP_ID = () => Number(process.env.CI_MACOS_RUNNER_GROUP_ID)
const command = (name, args, options = {}) => execFileSync(name, args, { encoding: 'utf8', timeout: 120_000, ...options }).trim()

/** 只接受认证过的 PR worker 或稳定主线任务，并跳过缺少冻结上下文的 worker 来源。 */
export function vmJobCandidate(job, run, defaultBranch = 'main', unavailableContextSources = new Set()) {
  if (job.status !== 'queued' || run.repository?.full_name !== macosRunnerPolicy.repository) {
    return false
  }
  if (run.path === `.github/workflows/${WORKER_WORKFLOW}`) {
    try {
      const pins = parseWorkerTitle(run.display_title)
      return ['queued', 'in_progress'].includes(run.status) && run.event === 'workflow_dispatch' && run.head_branch === defaultBranch
        && !unavailableContextSources.has(pins.sourceId)
        && job.labels?.includes(`${MACOS_VM_LABEL_PREFIX}${run.id}`)
        && pins.lane === 'self-hosted'
    }
    catch {
      return false
    }
  }
  return ['queued', 'in_progress'].includes(run.status)
    && MAIN_WORKFLOW_PATHS.has(run.path)
    && ['schedule', 'workflow_dispatch'].includes(run.event)
    && run.head_repository?.full_name === macosRunnerPolicy.repository
    && run.head_branch === defaultBranch
    && job.labels?.includes(MACOS_VM_MAIN_LABEL)
}

/** 按 run 的活跃 VM 数轮转候选，避免单个 worker 占满整个 macOS 队列。 */
export function orderVmJobCandidates(candidates, activeOwners = new Map()) {
  const queues = new Map()
  for (const candidate of candidates) {
    const runId = candidate.run.id
    const queue = queues.get(runId) ?? []
    queue.push(candidate)
    queues.set(runId, queue)
  }
  for (const queue of queues.values()) {
    queue.sort((left, right) => left.job.id - right.job.id)
  }

  const activeByRun = new Map()
  for (const owner of activeOwners.values()) {
    activeByRun.set(owner.runId, (activeByRun.get(owner.runId) ?? 0) + 1)
  }
  const lastScheduled = new Map()
  const ordered = []
  let turn = 0
  while (ordered.length < candidates.length) {
    const availableRuns = [...queues.keys()].filter(runId => queues.get(runId).length > 0)
    availableRuns.sort((left, right) => (activeByRun.get(left) ?? 0) - (activeByRun.get(right) ?? 0)
      || (lastScheduled.get(left) ?? 0) - (lastScheduled.get(right) ?? 0)
      || left - right)
    const runId = availableRuns[0]
    if (runId === undefined) {
      break
    }
    ordered.push(queues.get(runId).shift())
    activeByRun.set(runId, (activeByRun.get(runId) ?? 0) + 1)
    lastScheduled.set(runId, ++turn)
  }
  return ordered
}

/** 同一 runner label 只允许一个 JIT runner 接收任务，避免同标签 runner 互相抢 job。 */
export function vmLabelHasActiveOwner(label, activeOwners) {
  return [...activeOwners.values()].some(owner => owner.label === label)
}

/** JIT label 按 workflow run 共享，实际执行项以 GitHub 记录的 runner_id 为准。 */
export function assignedVmRunnerJob(jobs, runnerId) {
  return jobs.find(job => job.runner_id === runnerId)
}

/** 等 GitHub 将刚完成的 runner job 状态写入详情接口，再释放其 VM。 */
export async function waitForVmAssignedJobCompletion(api, owner, {
  attempts = 20,
  intervalMs = 3_000,
  wait = delay,
} = {}) {
  if (!owner.assignedJobId) {
    return undefined
  }

  let job
  for (let attempt = 0; attempt < attempts; attempt++) {
    job = await api(`/actions/jobs/${owner.assignedJobId}`)
    if (job.run_id !== undefined && Number(job.run_id) !== Number(owner.runId)) {
      throw new Error(`Assigned job ${owner.assignedJobId} belongs to workflow run ${job.run_id}, expected ${owner.runId}`)
    }
    if (job.status === 'completed') {
      return job
    }
    if (attempt + 1 < attempts) {
      await wait(intervalMs)
    }
  }

  throw new Error(`Refusing to stop VM ${owner.vm} while assigned job ${owner.assignedJobId} is ${job?.status ?? 'unknown'}`)
}

/** Tart 宿主意外退出后取消仍运行的 workflow，避免离线 runner 永久占住 job。 */
export async function cancelRunAfterVmExit(api, owner, job) {
  if (!owner.vmExit || job?.status === 'completed' || owner.runCancellationRequested) {
    return false
  }
  await api(`/actions/runs/${owner.runId}/force-cancel`, 'POST')
  owner.runCancellationRequested = true
  return true
}

/** 只有 VM 和 runner 收尾成功后才移除持久 owner，失败时保留以便调度循环重试。 */
export async function releaseVmOwner(owner, activeOwners, cleanup, save) {
  await cleanup(owner)
  activeOwners.delete(owner.candidateJobId ?? owner.jobId)
  await save()
}

/** Softnet 默认仅放行公网 IPv4，再显式屏蔽宿主机地址和保留网段。 */
export function vmRunArguments(name, interfaces = networkInterfaces()) {
  assert(/^wv-ci-[a-z\d-]+$/u.test(name), 'Invalid owned VM name')
  const addresses = Object.values(interfaces).flat().filter(item => item?.family === 'IPv4').map(item => `${item.address}/32`)
  return [
    'run',
    name,
    '--no-graphics',
    '--no-audio',
    '--no-usb-accessories',
    '--no-clipboard',
    '--net-softnet',
    `--net-softnet-block=${['0.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '224.0.0.0/4', ...addresses].join(',')}`,
  ]
}

/** Tart 对本地 VM 使用 APFS 写时复制，--stacked 仅适用于远端镜像。 */
export function vmCloneArguments(template, name) {
  assert(/^[a-z\d][a-z\d-]{1,62}$/u.test(template) && /^wv-ci-[a-z\d-]+$/u.test(name), 'Invalid owned VM clone')
  return ['clone', template, name]
}

/** 以隔离的 CI 账号检查私有 runner 目录和主机数据边界。 */
export function vmReadinessCheckCommand() {
  const checks = [
    'cd /Users/ci',
    'test -x /Users/ci/actions-runner/run.sh',
    '/usr/bin/id -un | /usr/bin/grep -qx ci',
    '! /usr/bin/id -Gn | /usr/bin/grep -qw admin',
    '! test -r /Users/admin',
  ]
  return `cd / && /usr/bin/sudo -n -u ci /bin/bash -c '${checks.join(' && ')}'`
}

/** runner 环境使用专用账号的 Rust 工具链和系统命令。 */
export function vmRunnerPath() {
  return '/Users/ci/.cargo/bin:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin'
}

function repoApi(repository, token) {
  return createApi({ repository, token, deadline: Date.now() + 110 * 60_000 })
}

async function main() {
  assert(process.platform === 'darwin' && process.arch === 'arm64', 'VM host requires Apple Silicon macOS')
  const templates = (process.env.CI_MACOS_VM_TEMPLATES ?? '').split(',').map(value => value.trim()).filter(Boolean)
  assert(templates.length > 0 && templates.length <= MAX_CONCURRENT_VMS
    && templates.every(template => /^[a-z\d][a-z\d-]{1,62}$/u.test(template)), 'CI_MACOS_VM_TEMPLATES must list one or two stopped, prepared Tart templates')
  const groupId = GROUP_ID()
  assert(Number.isSafeInteger(groupId) && groupId > 1, 'Dedicated runner group ID is required')
  const repository = process.env.CI_MACOS_REPOSITORY ?? macosRunnerPolicy.repository
  assert(repository === macosRunnerPolicy.repository, 'Unexpected repository')
  const token = process.env.GH_TOKEN ?? command('gh', ['auth', 'token'])
  const api = repoApi(repository, token)
  const verifyGroup = async () => {
    const repo = await api('')
    const group = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}`]))
    const repositories = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}/repositories`]))
    assertMacosRunnerGroup(group, repositories, repo.id)
  }
  await verifyGroup()
  const inventory = JSON.parse(command('tart', ['list', '--format', 'json']))
  for (const template of templates) {
    const source = inventory.find(item => (item.Name ?? item.name) === template)
    assert(source && (source.State ?? source.state) !== 'running' && source.Running !== true, `VM template ${template} must exist and remain stopped while disposable runner clones are active`)
  }

  const { reviewers } = JSON.parse(await readFile(new URL('../../.github/pr-admission.json', import.meta.url), 'utf8'))
  const state = process.env.CI_MACOS_STATE_DIR ?? path.join(homedir(), '.local/state/weapp-vite-macos-ci')
  await mkdir(state, { recursive: true, mode: 0o700 })
  const lock = path.join(state, 'host.lock')
  await mkdir(lock, { mode: 0o700 }).catch(() => {
    throw new Error(`Host lease already exists at ${lock}; inspect owner.json and recover only its recorded VMs/runners`)
  })
  const active = new Map()
  const unavailableContextSources = new Set()
  let stopping = false
  const isStopping = () => stopping
  let saveChain = Promise.resolve()
  const save = () => {
    const owners = [...active.values()].map(({ vm, template, label, jobId, candidateJobId, runId, runnerId, assignedJobId }) => ({
      vm,
      template,
      label,
      jobId,
      ...(candidateJobId ? { candidateJobId } : {}),
      runId,
      ...(runnerId ? { runnerId } : {}),
      ...(assignedJobId ? { assignedJobId } : {}),
    }))
    const filename = path.join(lock, 'owner.json')
    const temporary = `${filename}.${process.pid}.tmp`
    saveChain = saveChain.then(async () => {
      await writeFile(temporary, `${JSON.stringify({ pid: process.pid, templates, owners })}\n`, { mode: 0o600 })
      await rename(temporary, filename)
    })
    return saveChain
  }
  const stopOwned = () => {
    stopping = true
    for (const owner of active.values()) {
      owner.guestProcess?.kill('SIGTERM')
      owner.vmProcess?.kill('SIGTERM')
    }
  }
  process.on('SIGINT', stopOwned)
  process.on('SIGTERM', stopOwned)

  async function cleanup(owner) {
    if (owner.vmExit && owner.assignedJobId) {
      const job = await api(`/actions/jobs/${owner.assignedJobId}`)
      await cancelRunAfterVmExit(api, owner, job)
    }
    await waitForVmAssignedJobCompletion(api, owner)
    owner.guestProcess?.kill('SIGTERM')
    if (owner.runnerId) {
      let removed = false
      for (let attempt = 0; attempt < 20; attempt++) {
        const runners = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}/runners?per_page=100`]))
        if (!runners.runners.some(runner => runner.id === owner.runnerId)) {
          removed = true
          break
        }
        const runner = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runners/${owner.runnerId}`]))
        if (!runner.busy) {
          try {
            command('gh', ['api', '--method', 'DELETE', `/orgs/weapp-vite/actions/runners/${owner.runnerId}`])
            removed = true
            break
          }
          catch (error) {
            if (!String(error.stderr ?? error.message).includes('currently running a job')) {
              throw error
            }
          }
        }
        await delay(3_000)
      }
      assert(removed, `Runner ${owner.runnerId} remained busy for VM ${owner.vm}`)
    }
    const list = JSON.parse(command('tart', ['list', '--format', 'json']))
    const vm = list.find(item => (item.Name ?? item.name) === owner.vm)
    if (vm) {
      if (vm.Running === true || (vm.State ?? vm.state) === 'running') {
        command('tart', ['stop', owner.vm])
      }
      command('tart', ['delete', owner.vm])
    }
  }

  async function discover() {
    const runs = []
    for (const event of ['workflow_dispatch', 'schedule']) {
      for (const status of ['queued', 'in_progress']) {
        runs.push(...await paginatedItems(api, '/actions/runs', 'workflow_runs', `&status=${status}&event=${event}`))
      }
    }
    const candidates = []
    for (const run of runs.sort((a, b) => a.id - b.id)) {
      if (!MAIN_WORKFLOW_PATHS.has(run.path) || run.head_branch !== macosRunnerPolicy.branch
        || run.repository?.full_name !== repository || run.head_repository?.full_name !== repository) {
        continue
      }
      const jobs = await paginatedItems(api, `/actions/runs/${run.id}/jobs`, 'jobs')
      for (const job of jobs) {
        if (vmJobCandidate(job, run, macosRunnerPolicy.branch)) {
          candidates.push({ kind: 'main', run, job, label: MACOS_VM_MAIN_LABEL })
        }
      }
    }

    const workers = []
    for (const status of ['queued', 'in_progress']) {
      workers.push(...await paginatedItems(api, `/actions/workflows/${WORKER_WORKFLOW}/runs`, 'workflow_runs', `&status=${status}&event=workflow_dispatch`))
    }
    for (const run of workers.sort((a, b) => a.id - b.id)) {
      let pins
      try {
        pins = parseWorkerTitle(run.display_title)
      }
      catch {
        continue
      }
      if (pins.lane !== 'self-hosted' || run.repository?.full_name !== repository || run.head_branch !== macosRunnerPolicy.branch) {
        continue
      }
      const jobs = await paginatedItems(api, `/actions/runs/${run.id}/jobs`, 'jobs')
      for (const job of jobs) {
        if (vmJobCandidate(job, run, macosRunnerPolicy.branch, unavailableContextSources)) {
          candidates.push({ kind: 'worker', run, job, pins, label: `${MACOS_VM_LABEL_PREFIX}${run.id}` })
        }
      }
    }
    return orderVmJobCandidates(candidates, active)
  }

  async function validate(candidate) {
    await verifyGroup()
    const current = await api(`/actions/runs/${candidate.run.id}`)
    assert(['queued', 'in_progress'].includes(current.status) && current.run_attempt === candidate.run.run_attempt
      && current.head_sha === candidate.run.head_sha && current.head_branch === candidate.run.head_branch, 'Candidate workflow changed before runner provisioning')
    if (candidate.kind === 'main') {
      assert(MAIN_WORKFLOW_PATHS.has(current.path), 'Workflow is not approved for the main VM lane')
      assert(['schedule', 'workflow_dispatch'].includes(current.event) && current.head_branch === macosRunnerPolicy.branch, 'Only default-branch schedule and manual runs may use the main VM lane')
      assert(current.head_repository?.full_name === repository, 'Main run repository identity changed')
      return
    }
    const context = await contextArtifact(candidate.pins.sourceId, api, token)
    if (!context) {
      // Worker 创建前必须已有冻结 context，缺失时避免轮询同一无效来源占住队列。
      unavailableContextSources.add(candidate.pins.sourceId)
      throw new Error('Missing frozen PR context')
    }
    await verifyWorker(context, api, {
      GITHUB_RUN_ID: String(candidate.run.id),
      GITHUB_RUN_ATTEMPT: String(candidate.run.run_attempt),
      GITHUB_SHA: candidate.run.head_sha,
      GITHUB_REF: `refs/heads/${macosRunnerPolicy.branch}`,
    }, reviewers)
    candidate.context = context
  }

  async function runCandidate(candidate) {
    const template = [...templates].sort((left, right) => {
      const leftActive = [...active.values()].filter(owner => owner.template === left).length
      const rightActive = [...active.values()].filter(owner => owner.template === right).length
      return leftActive - rightActive
    })[0]
    const owner = {
      vm: `wv-ci-${candidate.run.id}-${candidate.job.id}-${randomUUID().slice(0, 8)}`,
      template,
      label: candidate.label,
      runId: candidate.run.id,
      jobId: candidate.job.id,
      candidateJobId: candidate.job.id,
    }
    active.set(candidate.job.id, owner)
    await save()
    let vmProcess
    let guestProcess
    try {
      await validate(candidate)
      command('tart', vmCloneArguments(owner.template, owner.vm), { timeout: 20 * 60_000 })
      command('tart', ['set', owner.vm, '--cpu', '4', '--memory', '8192'])
      vmProcess = spawn('tart', vmRunArguments(owner.vm), { stdio: ['ignore', 'inherit', 'inherit'] })
      owner.vmProcess = vmProcess
      const vmExit = new Promise((resolve) => {
        vmProcess.once('error', error => resolve({ error: error.message }))
        vmProcess.once('exit', (code, signal) => resolve({ code, signal }))
      })
      vmProcess.on('error', error => process.stderr.write(`VM ${owner.vm} failed to start: ${error.message}\n`))
      let ready = false
      for (let retry = 0; retry < 90 && !isStopping(); retry++) {
        try {
          command('tart', ['exec', owner.vm, '/bin/bash', '-c', vmReadinessCheckCommand()], { timeout: 5_000, stdio: ['ignore', 'pipe', 'ignore'] })
          ready = true
          break
        }
        catch {
          await delay(2_000)
        }
      }
      assert(ready && !stopping, 'Disposable VM did not boot with a restricted ci account')
      await validate(candidate)
      const config = JSON.parse(command('gh', ['api', '--method', 'POST', '/orgs/weapp-vite/actions/runners/generate-jitconfig', '--input', '-'], {
        input: JSON.stringify({ name: owner.vm, runner_group_id: groupId, labels: [candidate.label], work_folder: '_work' }),
      }))
      owner.runnerId = config.runner.id
      await save()
      const guestCommand = `IFS= read -r jit
exec /usr/bin/sudo -n -u ci /usr/bin/env -i HOME=/Users/ci PATH=${vmRunnerPath()} JIT="$jit" /bin/bash -c 'cd /Users/ci/actions-runner && exec ./run.sh --jitconfig "$JIT"'`
      guestProcess = spawn('tart', ['exec', '-i', owner.vm, '/bin/bash', '-c', guestCommand], { stdio: ['pipe', 'inherit', 'inherit'] })
      owner.guestProcess = guestProcess
      const exit = new Promise((resolve, reject) => {
        guestProcess.once('error', reject)
        guestProcess.stdin.once('error', reject)
        guestProcess.once('exit', (code, signal) => resolve({ code, signal }))
      })
      guestProcess.stdin.end(`${config.encoded_jit_config}\n`)
      const deadline = Date.now() + 100 * 60_000
      let result
      let assignedJob
      let jobCompleted = false
      while (Date.now() < deadline && !isStopping()) {
        if (!result) {
          result = await Promise.race([exit, delay(15_000).then(() => undefined)])
        }
        else {
          await delay(5_000)
        }
        const jobs = await paginatedItems(api, `/actions/runs/${candidate.run.id}/jobs`, 'jobs')
        assignedJob = assignedVmRunnerJob(jobs, owner.runnerId)
        if (assignedJob) {
          if (owner.assignedJobId !== assignedJob.id) {
            owner.assignedJobId = assignedJob.id
            owner.jobId = assignedJob.id
            await save()
          }
          if (assignedJob.status === 'completed') {
            jobCompleted = true
            break
          }
        }
        if (result) {
          if (result.code !== 0 && !assignedJob) {
            throw new Error(`Runner ${owner.runnerId} exited before receiving job ${candidate.job.id}`)
          }
          if (!assignedJob && (await api(`/actions/runs/${candidate.run.id}`)).status === 'completed') {
            jobCompleted = true
            break
          }
        }
        if (!owner.vmExit) {
          owner.vmExit = await Promise.race([vmExit, delay(0).then(() => undefined)])
          if (owner.vmExit) {
            await save()
            if (assignedJob?.status !== 'completed') {
              throw new Error(`Tart VM ${owner.vm} exited while runner job ${assignedJob?.id ?? candidate.job.id} was not complete`)
            }
            jobCompleted = true
            break
          }
        }
      }
      if (!jobCompleted && !isStopping()) {
        throw new Error(`Runner did not finish before timeout for job ${candidate.job.id}`)
      }
      if (result && result.code !== 0) {
        process.stderr.write(`Guest runner ${owner.vm} exited ${result.code ?? result.signal}\n`)
      }
    }
    finally {
      if (guestProcess) {
        owner.guestProcess = guestProcess
      }
      if (vmProcess) {
        owner.vmProcess = vmProcess
      }
      try {
        await releaseVmOwner(owner, active, cleanup, save)
      }
      catch (error) {
        owner.cleanupPending = true
        owner.cleanupError = error.message
        await save()
        process.stderr.write(`macOS VM job ${owner.jobId} cleanup deferred: ${error.message}\n`)
      }
    }
  }

  const tasks = new Set()
  try {
    while (!isStopping()) {
      for (const owner of [...active.values()]) {
        if (!owner.cleanupPending) {
          continue
        }
        try {
          await releaseVmOwner(owner, active, cleanup, save)
        }
        catch (error) {
          owner.cleanupError = error.message
          await save()
          process.stderr.write(`macOS VM job ${owner.jobId} cleanup deferred: ${error.message}\n`)
        }
      }
      let candidates = []
      if (active.size < MAX_CONCURRENT_VMS) {
        candidates = await discover()
      }
      for (const candidate of candidates) {
        if (active.size >= MAX_CONCURRENT_VMS || active.has(candidate.job.id) || vmLabelHasActiveOwner(candidate.label, active)) {
          continue
        }
        const task = runCandidate(candidate).catch((error) => {
          process.stderr.write(`macOS VM job ${candidate.job.id} failed: ${error.message}\n`)
        })
        tasks.add(task)
        void task.finally(() => tasks.delete(task))
        if (process.argv.includes('--once')) {
          break
        }
      }
      if (process.argv.includes('--once') && active.size === 0) {
        return
      }
      if (!active.size) {
        if (process.argv.includes('--once')) {
          return
        }
        await delay(15_000)
      }
      else {
        await Promise.race([delay(15_000), ...tasks])
      }
    }
    await Promise.allSettled(tasks)
  }
  finally {
    for (const owner of active.values()) {
      owner.guestProcess?.kill('SIGTERM')
      owner.vmProcess?.kill('SIGTERM')
    }
    await Promise.allSettled(tasks)
    for (const owner of [...active.values()]) {
      try {
        await releaseVmOwner(owner, active, cleanup, save)
      }
      catch (error) {
        owner.cleanupPending = true
        owner.cleanupError = error.message
        process.stderr.write(`macOS VM job ${owner.jobId} cleanup retained owner: ${error.message}\n`)
      }
    }
    await save()
    if (active.size === 0) {
      await rm(lock, { recursive: true })
    }
    else {
      process.stderr.write(`Host lease retained at ${lock} because owned VM cleanup is incomplete\n`)
    }
    process.off('SIGINT', stopOwned)
    process.off('SIGTERM', stopOwned)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
