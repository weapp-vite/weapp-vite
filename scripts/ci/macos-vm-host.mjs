import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, networkInterfaces } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { MACOS_VM_LABEL_PREFIX } from '../../.github/scripts/ci-platforms.mjs'
import { contextArtifact, createApi, paginatedItems, parseWorkerTitle, verifyWorker, WORKER_WORKFLOW } from '../../.github/scripts/macos-pr-ci.mjs'
import { assertMacosRunnerGroup } from './macos-runner-policy.mjs'

/** 宿主仅处理已认证 worker 的专属标签，每台宿主一次只运行一个一次性 VM。 */
export function vmJobCandidate(job, run) {
  return job.status === 'queued' && run.event === 'workflow_dispatch'
    && run.path === `.github/workflows/${WORKER_WORKFLOW}`
    && job.labels?.includes(`${MACOS_VM_LABEL_PREFIX}${run.id}`)
}

/** Softnet 之外补充阻断宿主全部 IPv4 地址，禁止使用网络放行参数。 */
export function vmRunArguments(name, interfaces = networkInterfaces()) {
  assert(/^wv-ci-[a-z\d-]+$/u.test(name), 'Invalid owned VM name')
  const addresses = Object.values(interfaces).flat().filter(item => item?.family === 'IPv4').map(item => `${item.address}/32`)
  return ['run', name, '--no-graphics', '--net-softnet', `--net-softnet-block=${['0.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '224.0.0.0/4', ...addresses].join(',')}`]
}

const command = (name, args, options = {}) => execFileSync(name, args, { encoding: 'utf8', timeout: 120_000, ...options }).trim()

async function main() {
  assert(process.platform === 'darwin' && process.arch === 'arm64', 'VM host requires Apple Silicon macOS')
  const image = process.env.CI_MACOS_VM_IMAGE
  assert(typeof image === 'string' && /^ghcr\.io\/[\w/.-]+@sha256:[a-f\d]{64}$/u.test(image), 'CI_MACOS_VM_IMAGE must be a digest-pinned Tart image')
  const groupId = Number(process.env.CI_MACOS_RUNNER_GROUP_ID)
  assert(Number.isSafeInteger(groupId) && groupId > 1, 'Dedicated runner group ID is required')
  const repository = process.env.CI_MACOS_REPOSITORY ?? 'weapp-vite/weapp-vite'
  assert(repository === 'weapp-vite/weapp-vite', 'Unexpected repository')
  const token = process.env.GH_TOKEN ?? command('gh', ['auth', 'token'])
  const api = createApi({ repository, token })
  const verifyGroup = async () => {
    const repo = await api('')
    const group = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}`]))
    const repositories = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}/repositories`]))
    assertMacosRunnerGroup(group, repositories, repo.id)
  }
  await verifyGroup()
  const { reviewers } = JSON.parse(await readFile(new URL('../../.github/pr-admission.json', import.meta.url), 'utf8'))
  const state = process.env.CI_MACOS_STATE_DIR ?? path.join(homedir(), '.local/state/weapp-vite-macos-ci')
  await mkdir(state, { recursive: true, mode: 0o700 })
  const lock = path.join(state, 'host.lock')
  // 目录锁跨进程互斥。崩溃后的锁保留 VM 与 runner 身份供定向恢复。
  await mkdir(lock, { mode: 0o700 }).catch(() => {
    throw new Error(`Host lease already exists at ${lock}; inspect owner.json and recover only its recorded VM/runner`)
  })
  let owned
  let stopping = false
  let vmProcess
  let guestProcess
  const stopped = () => {
    stopping = true
    guestProcess?.kill('SIGTERM')
  }
  process.on('SIGINT', stopped)
  process.on('SIGTERM', stopped)
  const save = async () => writeFile(path.join(lock, 'owner.json'), `${JSON.stringify({ pid: process.pid, ...owned })}\n`, { mode: 0o600 })
  await save()
  async function cleanup() {
    if (!owned) {
      return
    }
    guestProcess?.kill('SIGTERM')
    const list = JSON.parse(command('tart', ['list', '--format', 'json']))
    const vm = list.find(item => item.Name === owned.vm || item.name === owned.vm)
    if (vm) {
      if (vm.Running === true || (vm.State ?? vm.state) === 'running') {
        command('tart', ['stop', owned.vm])
      }
      command('tart', ['delete', owned.vm])
    }
    if (owned.runnerId) {
      // JIT runner 正常结束后已注销，只有仍存在时才定向删除。
      const runners = JSON.parse(command('gh', ['api', `/orgs/weapp-vite/actions/runner-groups/${groupId}/runners?per_page=100`]))
      if (runners.runners.some(runner => runner.id === owned.runnerId)) {
        command('gh', ['api', '--method', 'DELETE', `/orgs/weapp-vite/actions/runners/${owned.runnerId}`])
      }
    }
    owned = undefined
    vmProcess = undefined
    guestProcess = undefined
    await save()
  }
  try {
    while (true) {
      if (stopping) {
        break
      }
      const runs = await paginatedItems(api, `/actions/workflows/${WORKER_WORKFLOW}/runs`, 'workflow_runs', '&status=in_progress&event=workflow_dispatch')
      let selected
      for (const run of runs.sort((a, b) => a.id - b.id)) {
        const pins = parseWorkerTitle(run.display_title)
        if (pins.lane !== 'self-hosted') {
          continue
        }
        const jobs = await paginatedItems(api, `/actions/runs/${run.id}/jobs`, 'jobs')
        const job = jobs.find(job => vmJobCandidate(job, run))
        if (job) {
          selected = { run, pins, job }
          break
        }
      }
      if (!selected) {
        if (process.argv.includes('--once')) {
          return
        }
        await delay(15_000)
        continue
      }
      const { run, pins, job } = selected
      await verifyGroup()
      const context = await contextArtifact(pins.sourceId, api, token)
      await verifyWorker(context, api, { GITHUB_RUN_ID: String(run.id), GITHUB_RUN_ATTEMPT: String(run.run_attempt), GITHUB_SHA: run.head_sha, GITHUB_REF: 'refs/heads/main' }, reviewers)
      owned = { vm: `wv-ci-${job.id}-${randomUUID()}`, jobId: job.id, runId: run.id }
      await save()
      try {
        command('tart', ['clone', image, owned.vm], { timeout: 20 * 60_000 })
        vmProcess = spawn('tart', vmRunArguments(owned.vm), { stdio: ['ignore', 'inherit', 'inherit'] })
        vmProcess.on('error', error => process.stderr.write(`VM process failed ${error.message}\n`))
        let ready = false
        for (let retry = 0; retry < 60; retry++) {
          if (stopping) {
            break
          }
          try {
            assert.equal(command('tart', ['exec', owned.vm, '/usr/bin/id', '-un'], { timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }), 'ci', 'Guest agent must run as ci')
            ready = true
            break
          }
          catch {
            await delay(2000)
          }
        }
        assert(ready && !stopping, 'Disposable VM did not boot as the isolated ci user')
        // 镜像准备阶段关闭 IPv6，此处拒绝含非 loopback IPv6 地址的 guest。
        command('tart', ['exec', owned.vm, '/bin/bash', '-c', 'test -z "$(/sbin/ifconfig | /usr/bin/grep "inet6 " | /usr/bin/grep -v "::1 ")" && ! /usr/bin/id -Gn | /usr/bin/grep -qw admin && ! /usr/bin/sudo -n /usr/bin/true'])
        await verifyWorker(context, api, { GITHUB_RUN_ID: String(run.id), GITHUB_RUN_ATTEMPT: String(run.run_attempt), GITHUB_SHA: run.head_sha, GITHUB_REF: 'refs/heads/main' }, reviewers)
        // JIT 配置只通过 stdin 交给 guest，不写入镜像、宿主工作区或日志。
        const config = JSON.parse(command('gh', ['api', '--method', 'POST', '/orgs/weapp-vite/actions/runners/generate-jitconfig', '--input', '-'], {
          input: JSON.stringify({ name: owned.vm, runner_group_id: groupId, labels: [`${MACOS_VM_LABEL_PREFIX}${run.id}`], work_folder: '_work' }),
        }))
        owned.runnerId = config.runner.id
        await save()
        guestProcess = spawn('tart', ['exec', '-i', owned.vm, '/bin/bash', '-c', 'IFS= read -r jit; cd /Users/ci/actions-runner; exec /usr/bin/env -i HOME=/Users/ci PATH=/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin ./run.sh --jitconfig "$jit"'], { stdio: ['pipe', 'inherit', 'inherit'] })
        const exit = new Promise((resolve, reject) => {
          guestProcess.once('error', reject)
          guestProcess.stdin.once('error', reject)
          guestProcess.once('exit', (code, signal) => resolve({ code, signal }))
        })
        guestProcess.stdin.end(`${config.encoded_jit_config}\n`)
        const deadline = Date.now() + 100 * 60_000
        let result
        while (Date.now() < deadline) {
          if (stopping) {
            break
          }
          result = await Promise.race([exit, delay(15_000).then(() => undefined)])
          if (result) {
            break
          }
          const current = await api(`/actions/runs/${run.id}`)
          if (current.status === 'completed') {
            break
          }
        }
        if (result && result.code !== 0) {
          process.stderr.write(`Guest runner exited ${result.code ?? result.signal}\n`)
        }
      }
      finally {
        await cleanup()
      }
      if (process.argv.includes('--once')) {
        break
      }
    }
  }
  finally {
    await cleanup()
    await rm(lock, { recursive: true })
    process.off('SIGINT', stopped)
    process.off('SIGTERM', stopped)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
