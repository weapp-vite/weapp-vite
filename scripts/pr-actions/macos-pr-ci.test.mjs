import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { MACOS_VM_MAIN_LABEL, selectCiPlatforms } from '../../.github/scripts/ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain } from '../../.github/scripts/ci-toolchain.mjs'
import { contextArtifact, controllerTitle, controllerWaitOutcome, createApi, MACOS_LANE_TIMEOUT_MINUTES, paginatedItems, parseWorkerTitle, shouldDispatchMacosWorker, sourceRunEndedBeforeMacosDispatch, verifyControllerLineage, verifyDefaultRun, verifySource, verifyWorker, workerOutcome, workerTitle } from '../../.github/scripts/macos-pr-ci.mjs'
import { assertMacosRunnerGroup, macosRunnerPolicy, macosRunnerSettings } from '../ci/macos-runner-policy.mjs'
import { assignedVmRunnerJob, cancelRunAfterVmExit, mainWorkflowEvents, orderVmJobCandidates, releaseVmOwner, vmCloneArguments, vmJobCandidate, vmLabelHasActiveOwner, vmReadinessCheckCommand, vmRunArguments, vmRunnerPath } from '../ci/macos-vm-host.mjs'

const execute = promisify(execFile)
const sha = value => value.repeat(40)
const repository = 'weapp-vite/weapp-vite'
const reviewers = ['sonofmagic', 'daguanren21', 'Airkro']
const toolchain = exportCiToolchain(readCiToolchain())
const readWorkflow = async name => parse(await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8'))

it('retries only rate-limited reads once, never permission failures or dispatches', async () => {
  const calls = []
  const server = createServer((request, response) => {
    const route = request.url.split('/').pop()
    calls.push(route)
    if (route === 'runs' && calls.length === 2) {
      response.end('{"workflow_runs":[]}')
      return
    }
    if (route === 'exhausted') {
      response.writeHead(429, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 600) }).end()
      return
    }
    response.writeHead(403, route === 'denied' ? {} : { 'retry-after': '0.01' }).end()
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const api = createApi({ repository, token: 'test', apiUrl: `http://127.0.0.1:${server.address().port}`, deadline: Date.now() + 240_000 })
    await expect(api('/runs')).resolves.toEqual({ workflow_runs: [] })
    await expect(api('/denied')).rejects.toThrow('403 GET')
    await expect(api('/dispatches', 'POST')).rejects.toThrow('403 POST')
    await expect(api('/limited')).rejects.toThrow('403 GET')
    await expect(api('/exhausted')).rejects.toThrow('429 GET')
    expect(calls).toEqual(['runs', 'runs', 'denied', 'dispatches', 'limited', 'limited', 'exhausted'])
  }
  finally {
    await new Promise(resolve => server.close(resolve))
  }
})

function fixture(author = 'sonofmagic', lane = 'hosted', sameRepository = reviewers.some(login => login.toLowerCase() === author.toLowerCase())) {
  const repo = { full_name: repository, id: 1, default_branch: 'main' }
  const pull = { number: 42, state: 'open', user: { login: author }, merge_commit_sha: sha('c'), head: { sha: sha('a'), ref: 'feature', repo: { id: sameRepository ? 1 : 2, full_name: sameRepository ? repository : 'contributor/project' } }, base: { sha: sha('b'), ref: 'main', repo } }
  const context = { schemaVersion: 1, event: 'pull_request', repository, runId: '123', runAttempt: 1, isPr: true, prNumber: 42, headSha: sha('a'), baseSha: sha('b'), driverSha: sha('c'), checkoutSha: sha('c'), headRef: 'feature', baseRef: 'main', headRepository: pull.head.repo.full_name, checkoutMode: 'merge', selections: { ci: true }, preflightStatus: 'READY', ciToolchain: toolchain }
  const source = { id: 123, status: 'in_progress', run_attempt: 1, event: 'pull_request', path: '.github/workflows/ci-pr.yml', repository: repo, head_repository: pull.head.repo, head_sha: sha('a'), head_branch: 'feature', pull_requests: [pull], referenced_workflows: [{ path: `${repository}/.github/workflows/validate-ci.yml@${sha('c')}`, sha: sha('c'), ref: 'refs/pull/42/merge' }] }
  const worker = { id: 456, status: 'in_progress', run_attempt: 1, event: 'workflow_dispatch', path: '.github/workflows/ci-pr-macos-worker.yml', repository: repo, head_repository: repo, head_branch: 'main', head_sha: sha('d'), display_title: workerTitle(123, 1, lane, 789) }
  const controller = { id: 789, status: 'in_progress', event: 'workflow_run', path: '.github/workflows/ci-pr-macos-controller.yml', repository: repo, head_repository: repo, head_branch: 'main', head_sha: sha('d'), display_title: controllerTitle(123, 1) }
  const state = { repo, pull, context, source, worker, controller, base: sha('b'), approved: true }
  const get = async (endpoint) => {
    if (endpoint === '') {
      return state.repo
    }
    if (endpoint === '/actions/runs/123') {
      return state.source
    }
    if (endpoint === '/actions/runs/456') {
      return state.worker
    }
    if (endpoint === '/actions/runs/789') {
      return state.controller
    }
    if (endpoint === '/pulls/42') {
      return state.pull
    }
    if (endpoint === '/git/ref/heads/main') {
      return { object: { sha: state.base } }
    }
    if (endpoint === '/git/ref/pull/42/merge') {
      return { ref: 'refs/pull/42/merge', object: { sha: sha('c') } }
    }
    if (endpoint === `/git/commits/${sha('c')}`) {
      return { sha: sha('c'), parents: [{ sha: sha('b') }, { sha: sha('a') }] }
    }
    if (endpoint.startsWith('/actions/runs/123/attempts/1/jobs?')) {
      return { jobs: [{ name: 'Approve PR checks', conclusion: state.approved ? 'success' : null }] }
    }
    throw new Error(`Unexpected API endpoint ${endpoint}`)
  }
  const env = { GITHUB_RUN_ID: '456', GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: sha('d'), GITHUB_REF: 'refs/heads/main' }
  return { state, get, context, env }
}

describe('macOS platform partition', () => {
  it.each([true, false])('preserves every OS and command exactly once for isPr=%s', (isPr) => {
    const original = { isPr, ciToolchain: toolchain }
    const full = selectCiPlatforms(original)
    const shared = selectCiPlatforms(original, 'non-macos')
    const macos = selectCiPlatforms(original, 'macos')
    for (const key of ['os', 'quality', 'miniapp']) {
      expect([...shared.ciToolchain.matrices[key], ...macos.ciToolchain.matrices[key]]).toEqual(full.ciToolchain.matrices[key])
    }
    expect(full.ciToolchain.matrices.os).toEqual(['ubuntu-latest', 'windows-latest', 'macos-15'])
    expect(full.ciToolchain.matrices.quality.map(row => [row.build_command, row.lint_command, row.run_types, row.run_coverage, row.run_weapi_compat])).toEqual([
      ['pnpm build:ci', 'pnpm lint', isPr, true, true],
      ['pnpm build:ci:windows', isPr ? '' : 'pnpm lint:ci:windows', false, !isPr, false],
      ['pnpm build:ci:macos', isPr ? '' : 'pnpm lint', false, !isPr, false],
    ])
    const expectedNodeVersion = isPr ? 'lts' : 'lts-1'
    expect(full.ciToolchain.matrices.miniapp.map(row => [row.platform, row['node-version'], row['build-command']])).toEqual([
      ['weapp', expectedNodeVersion, 'pnpm build:pkgs:ci'],
      ['weapp', expectedNodeVersion, 'pnpm build:pkgs:ci:windows'],
      ['weapp', expectedNodeVersion, 'pnpm build:pkgs:ci:macos'],
    ])
    const targets = [...shared.ciToolchain.nativeAddon.targets, ...macos.ciToolchain.nativeAddon.targets]
    expect(targets.map(target => target.id).sort()).toEqual(full.ciToolchain.nativeAddon.targets.map(target => target.id).sort())
    expect(shared.ciToolchain.nativeAddon.targets.find(target => target.id === 'darwin-x64').runner).toBe('macos-15-intel')
    expect(macos.ciToolchain.nativeAddon.targets.map(target => target.id)).toEqual(['darwin-arm64'])
    expect(original.ciToolchain).toEqual(toolchain)
  })

  it('substitutes only ARM macOS runner targets with a worker-specific label', () => {
    const context = selectCiPlatforms({ isPr: true, ciToolchain: toolchain }, 'macos', 'wv-macos-vm-456')
    expect(context.ciToolchain.matrices.os).toEqual(['wv-macos-vm-456'])
    expect(context.ciToolchain.matrices.quality[0].build_command).toBe('pnpm build:ci:macos')
    expect(context.ciToolchain.nativeAddon.targets[0].runner).toBe('wv-macos-vm-456')
    expect(toolchain.runners.macos).toBe('macos-15')
  })

  it('defaults PR and standalone validation to hosted macOS while allowing an explicit VM runner', () => {
    const standalone = selectCiPlatforms({ isPr: false, ciToolchain: toolchain })
    expect(standalone.ciToolchain.runners.macos).toBe('macos-15')
    expect(standalone.ciToolchain.nativeAddon.targets.find(target => target.id === 'darwin-arm64').runner).toBe('macos-15')
    const explicitVm = selectCiPlatforms({ isPr: false, ciToolchain: toolchain }, 'all', MACOS_VM_MAIN_LABEL)
    expect(explicitVm.ciToolchain.runners.macos).toBe(MACOS_VM_MAIN_LABEL)
    const pr = selectCiPlatforms({ isPr: true, ciToolchain: toolchain })
    expect(pr.ciToolchain.runners.macos).toBe('macos-15')
    expect(pr.ciToolchain.nativeAddon.targets.find(target => target.id === 'darwin-arm64').runner).toBe('macos-15')
    expect(pr.ciToolchain.nativeAddon.targets.find(target => target.id === 'darwin-x64').runner).toBe('macos-15-intel')
  })
})

describe('server-side macOS admission', () => {
  it.each(['ubuntu-latest', 'ubuntu-24.04', 'ubuntu-24.04-arm', 'windows-latest', 'windows-11-arm', 'macos-15', 'macos-15-intel'])('keeps legacy hosted %s jobs working without a frozen PR context', async (runner) => {
    await expect(execute(process.execPath, ['.github/scripts/macos-pr-ci.mjs', 'admit'], {
      cwd: path.resolve(import.meta.dirname, '../..'),
      env: { ...process.env, PR_FROZEN_CONTEXT: '', RUNNER_TARGET: runner },
    })).resolves.toMatchObject({ stderr: '' })
  })

  it.each(['wv-macos-vm-456', 'self-hosted'])('requires server-side authentication for %s even without a context', async (runner) => {
    let requests = 0
    const server = createServer((_, response) => {
      requests++
      response.writeHead(403).end('{}')
    })
    try {
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
      await expect(execute(process.execPath, ['.github/scripts/macos-pr-ci.mjs', 'admit'], {
        cwd: path.resolve(import.meta.dirname, '../..'),
        env: { ...process.env, PR_FROZEN_CONTEXT: '', RUNNER_TARGET: runner, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: '456', GITHUB_API_URL: `http://127.0.0.1:${server.address().port}` },
      })).rejects.toThrow('GitHub API 403')
      expect(requests).toBe(1)
    }
    finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it.each(reviewers)('admits the actual approved PR author %s', async (author) => {
    const { get, context, env } = fixture(author.toUpperCase())
    await expect(verifyWorker(context, get, env, reviewers)).resolves.toMatchObject({ allowed: true, lane: 'hosted' })
  })

  it('ignores an artifact author claim and keeps external PRs on hosted runners', async () => {
    const { get, context, env } = fixture('external-contributor')
    context.author = 'sonofmagic'
    await expect(verifyWorker(context, get, env, reviewers)).resolves.toMatchObject({ allowed: false, author: 'external-contributor', lane: 'hosted' })
    await expect(verifySource(context, get, { reviewers })).resolves.toMatchObject({ author: 'external-contributor', allowed: false })
  })

  it('resolves fork PR identity from the live PR when the run omits pull_requests', async () => {
    const { state, get, context } = fixture('external-contributor')
    state.source.pull_requests = []
    await expect(verifySource(context, get, { reviewers })).resolves.toMatchObject({ author: 'external-contributor', allowed: false })
  })

  it('keeps a maintainer fork on GitHub-hosted macOS', async () => {
    const { get, context } = fixture('sonofmagic', 'hosted', false)
    await expect(verifySource(context, get, { reviewers })).resolves.toMatchObject({ author: 'sonofmagic', allowed: false, sameRepository: false })
  })

  it.each([
    ['non-default worker', state => state.worker.head_branch = 'feature'],
    ['wrong worker workflow', state => state.worker.path = '.github/workflows/other.yml'],
    ['wrong worker event', state => state.worker.event = 'pull_request'],
    ['wrong worker repository', state => state.worker.head_repository = { full_name: 'other/project' }],
    ['moved worker SHA', state => state.worker.head_sha = sha('e')],
    ['completed controller', state => state.controller.status = 'completed'],
    ['wrong controller workflow', state => state.controller.path = '.github/workflows/other.yml'],
    ['unrelated controller', state => state.controller.display_title = controllerTitle(999, 1)],
    ['changed source attempt', state => state.source.run_attempt = 2],
    ['completed source', state => state.source.status = 'completed'],
    ['unapproved source', state => state.approved = false],
    ['new PR revision', state => state.pull.head.sha = sha('e')],
    ['missing invocation proof', state => state.source.referenced_workflows = []],
  ])('rejects %s before VM admission', async (_, change) => {
    const { state, get, context, env } = fixture()
    change(state)
    await expect(verifyWorker(context, get, env, reviewers)).rejects.toThrow()
  })

  it('rejects a source whose preflight already classified stale base', async () => {
    const { context, get, env } = fixture()
    context.preflightStatus = 'STALE_BASE'
    await expect(verifyWorker(context, get, env, reviewers)).rejects.toThrow('PR preflight is not ready')
  })

  it('rejects malformed worker titles', () => {
    for (const title of ['', workerTitle(0, 1, 'self-hosted', 789), workerTitle(123, 1, 'unknown', 789), `${workerTitle(123, 1, 'hosted', 789)} extra`]) {
      expect(() => parseWorkerTitle(title)).toThrow()
    }
  })
})

describe('macOS routing and runner boundary', () => {
  it('accepts a controller SHA that is an ancestor of the worker SHA', async () => {
    const controllerSha = sha('d')
    const workerSha = sha('e')
    const get = vi.fn(async endpoint => endpoint === `/compare/${controllerSha}...${workerSha}`
      ? { status: 'ahead', base_commit: { sha: controllerSha }, merge_base_commit: { sha: controllerSha } }
      : undefined)
    await expect(verifyControllerLineage({ head_sha: controllerSha }, { head_sha: workerSha }, get)).resolves.toBe(true)
  })

  it('rejects a controller SHA from a diverged branch', async () => {
    const controllerSha = sha('d')
    const workerSha = sha('e')
    const get = vi.fn(async endpoint => endpoint === `/compare/${controllerSha}...${workerSha}`
      ? { status: 'ahead', base_commit: { sha: controllerSha }, merge_base_commit: { sha: sha('f') } }
      : undefined)
    await expect(verifyControllerLineage({ head_sha: controllerSha }, { head_sha: workerSha }, get)).resolves.toBe(false)
  })

  it('treats a completed source run before dispatch as a clean no-op', () => {
    expect(sourceRunEndedBeforeMacosDispatch({ status: 'completed', run_attempt: 1 }, 1)).toBe(true)
    expect(sourceRunEndedBeforeMacosDispatch({ status: 'in_progress', run_attempt: 1 }, 1)).toBe(false)
    expect(sourceRunEndedBeforeMacosDispatch({ status: 'in_progress', run_attempt: 2 }, 1)).toBe(true)
    expect(() => sourceRunEndedBeforeMacosDispatch({ status: 'completed', run_attempt: 1 }, 2)).toThrow('Invalid source run attempt')
    expect(() => sourceRunEndedBeforeMacosDispatch({ status: 'completed' }, 1)).toThrow('Invalid source run attempt')
  })

  it('requires the single selected lane to complete successfully', () => {
    const failed = { id: 1, status: 'completed', conclusion: 'failure' }
    expect(workerOutcome(undefined)).toEqual({ done: false, success: false })
    expect(workerOutcome({ ...failed, status: 'queued' })).toEqual({ done: false, success: false })
    expect(workerOutcome({ ...failed, conclusion: 'success' })).toMatchObject({ done: true, success: true, worker: { id: 1 } })
    expect(workerOutcome(failed)).toMatchObject({ done: true, success: false, worker: { id: 1 } })
  })

  it('bounds the required PR macOS lane to 30 minutes', () => {
    expect(MACOS_LANE_TIMEOUT_MINUTES).toBe(30)
  })

  it('does not dispatch a duplicate worker when the PR runs its smoke inline', () => {
    const { context } = fixture()
    expect(shouldDispatchMacosWorker(context)).toBe(true)
    expect(shouldDispatchMacosWorker({ ...context, macosExecution: 'direct-smoke' })).toBe(false)
  })

  it('waits while no controller for the requested run attempt is visible', () => {
    const unrelated = { id: 2, display_title: controllerTitle(456, 1), status: 'in_progress', conclusion: null }
    expect(controllerWaitOutcome([], 123, 1)).toEqual({ done: false, success: false })
    expect(controllerWaitOutcome([unrelated], 123, 1)).toEqual({ done: false, success: false })
  })

  it('ignores a completed duplicate controller while another controller is active', () => {
    const title = controllerTitle(123, 1)
    const failed = { id: 1, display_title: title, status: 'completed', conclusion: 'cancelled', html_url: 'https://example.test/failed' }
    const active = { id: 2, display_title: title, status: 'in_progress', conclusion: null }
    expect(controllerWaitOutcome([failed, active], 123, 1)).toEqual({ done: false, success: false })
    expect(controllerWaitOutcome([failed, { ...active, status: 'completed', conclusion: 'success' }], 123, 1)).toEqual({ done: true, success: true, winner: { ...active, status: 'completed', conclusion: 'success' } })
    expect(controllerWaitOutcome([failed], 123, 1)).toEqual({ done: true, success: false, failed })
  })

  it('admits only server-verified default-branch schedule and manual runs', async () => {
    const context = { repository, runId: '123', runAttempt: 1, driverSha: sha('a'), isPr: false }
    const run = { id: 123, run_attempt: 1, head_sha: sha('a'), status: 'in_progress', event: 'workflow_dispatch', path: '.github/workflows/ci.yml', repository: { full_name: repository }, head_repository: { full_name: repository }, head_branch: 'main' }
    const get = async endpoint => endpoint === '' ? { full_name: repository, default_branch: 'main' } : endpoint === '/actions/runs/123' ? run : undefined
    await expect(verifyDefaultRun(context, get, { GITHUB_RUN_ID: '123', GITHUB_REF: 'refs/heads/main' })).resolves.toMatchObject({ run })
    for (const change of [
      () => { run.event = 'pull_request' },
      () => { run.head_branch = 'feature' },
      () => { run.path = '.github/workflows/release.yml' },
      () => { context.isPr = true },
      () => { context.driverSha = sha('b') },
      () => { run.status = 'completed' },
    ]) {
      run.event = 'workflow_dispatch'
      run.path = '.github/workflows/ci.yml'
      run.head_branch = 'main'
      run.status = 'in_progress'
      context.isPr = false
      context.driverSha = sha('a')
      change()
      await expect(verifyDefaultRun(context, get, { GITHUB_RUN_ID: '123', GITHUB_REF: 'refs/heads/main' })).rejects.toThrow('Untrusted default-branch')
    }
  })

  it('discovers jobs after the first page', async () => {
    const calls = []
    const result = await paginatedItems(async (endpoint) => {
      calls.push(endpoint)
      return { jobs: endpoint.includes('page=1&') ? Array.from({ length: 100 }, (_, id) => ({ id })) : [{ id: 101 }] }
    }, '/actions/runs/456/jobs', 'jobs', '&filter=latest')
    expect(result).toHaveLength(101)
    expect(calls).toEqual(['/actions/runs/456/jobs?per_page=100&page=1&filter=latest', '/actions/runs/456/jobs?per_page=100&page=2&filter=latest'])
  })

  it('finds frozen PR context after the first artifact page', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'macos-context-artifact-test-'))
    const context = fixture().context
    let archive
    let baseUrl
    let authorization
    const server = createServer((request, response) => {
      if (request.url === '/archive') {
        authorization = request.headers.authorization
        response.end(archive)
        return
      }
      if (request.url === '/repos/weapp-vite/weapp-vite/actions/runs/123/artifacts?per_page=100&page=1') {
        response.end(JSON.stringify({ artifacts: Array.from({ length: 100 }, (_, id) => ({ id, name: `artifact-${id}`, expired: false })) }))
        return
      }
      if (request.url === '/repos/weapp-vite/weapp-vite/actions/runs/123/artifacts?per_page=100&page=2') {
        response.end(JSON.stringify({ artifacts: [{ id: 101, name: 'pr-context', expired: false, size_in_bytes: archive.length, archive_download_url: `${baseUrl}/archive` }] }))
        return
      }
      response.writeHead(404).end()
    })
    try {
      await writeFile(path.join(directory, 'context.json'), JSON.stringify(context))
      await execute('zip', ['-q', 'context.zip', 'context.json'], { cwd: directory })
      archive = await readFile(path.join(directory, 'context.zip'))
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
      baseUrl = `http://127.0.0.1:${server.address().port}`
      const api = createApi({ repository, token: 'test', apiUrl: baseUrl, deadline: Date.now() + 60_000 })
      await expect(contextArtifact(123, api, 'test')).resolves.toEqual(context)
      expect(authorization).toBe('Bearer test')
    }
    finally {
      await new Promise(resolve => server.close(resolve))
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('keeps PR worker jobs off the self-hosted VM and selects only explicit default-branch runs', () => {
    const { state } = fixture()
    const job = { status: 'queued', labels: ['wv-macos-vm-456'] }
    expect(vmJobCandidate(job, state.worker)).toBe(false)
    expect(vmJobCandidate(job, { ...state.worker, status: 'queued' })).toBe(false)
    expect(vmJobCandidate(job, { ...state.worker, status: 'completed' })).toBe(false)
    expect(vmJobCandidate({ ...job, status: 'in_progress' }, state.worker)).toBe(false)
    expect(vmJobCandidate({ ...job, labels: ['self-hosted'] }, state.worker)).toBe(false)
    expect(vmJobCandidate(job, { ...state.worker, id: 999 })).toBe(false)
    const main = { ...state.worker, path: '.github/workflows/ci.yml', event: 'workflow_dispatch', head_branch: 'main' }
    const mainJob = { status: 'queued', labels: [MACOS_VM_MAIN_LABEL] }
    expect(vmJobCandidate(mainJob, main)).toBe(true)
    expect(vmJobCandidate(mainJob, { ...main, status: 'queued' })).toBe(true)
    expect(vmJobCandidate(mainJob, { ...main, status: 'completed' })).toBe(false)
    expect(vmJobCandidate(mainJob, { ...main, event: 'pull_request' })).toBe(false)
    expect(vmJobCandidate(mainJob, { ...main, head_branch: 'feature' })).toBe(false)
    expect(vmJobCandidate(mainJob, { ...main, path: '.github/workflows/release.yml' })).toBe(false)
    const releasePush = { ...main, path: '.github/workflows/release.yml', event: 'push' }
    expect(macosRunnerPolicy.pushWorkflows).toEqual(['release.yml'])
    expect(mainWorkflowEvents()).toEqual(['workflow_dispatch', 'schedule', 'push'])
    expect(mainWorkflowEvents({ pushWorkflows: [] })).toEqual(['workflow_dispatch', 'schedule'])
    expect(macosRunnerPolicy.workflows).toContain('ci-pr-macos-worker.yml')
    expect(macosRunnerSettings.selected_workflows).toContain(`${repository}/.github/workflows/release.yml@refs/heads/main`)
    expect(vmJobCandidate(mainJob, releasePush)).toBe(true)
    expect(vmJobCandidate(mainJob, { ...releasePush, head_branch: 'alpha' })).toBe(false)
    expect(vmJobCandidate(mainJob, { ...releasePush, event: 'workflow_dispatch' })).toBe(false)
    expect(vmJobCandidate(mainJob, { ...releasePush, path: '.github/workflows/ci.yml' })).toBe(false)
    const args = vmRunArguments('wv-ci-456-test', { en0: [{ family: 'IPv4', address: '203.0.113.5' }] })
    expect(args).toEqual(['run', 'wv-ci-456-test', '--no-graphics', '--no-audio', '--no-usb-accessories', '--no-clipboard', '--net-softnet', '--net-softnet-block=0.0.0.0/8,127.0.0.0/8,169.254.0.0/16,100.64.0.0/10,224.0.0.0/4,203.0.113.5/32'])
    expect(() => vmRunArguments('personal-vm')).toThrow()
    expect(vmCloneArguments('weapp-vite-macos', 'wv-ci-456-test')).toEqual(['clone', 'weapp-vite-macos', 'wv-ci-456-test'])
    expect(() => vmCloneArguments('../personal-vm', 'wv-ci-456-test')).toThrow()
    const readinessCheck = vmReadinessCheckCommand()
    expect(readinessCheck).toContain('cd / &&')
    expect(readinessCheck).toContain('/usr/bin/sudo -n -u ci /bin/bash -c')
    expect(readinessCheck).toContain('cd /Users/ci &&')
    expect(readinessCheck).toContain('test -x /Users/ci/actions-runner/run.sh')
    expect(readinessCheck).toContain('! test -r /Users/admin')
    expect(vmRunnerPath().split(':')).toContain('/Users/ci/.cargo/bin')
  })

  it('round-robins candidate VMs across runs and prefers the less-loaded run', () => {
    const candidate = (runId, jobId) => ({ run: { id: runId }, job: { id: jobId } })
    const candidates = [candidate(100, 1), candidate(100, 2), candidate(200, 3), candidate(200, 4)]
    const runIds = ordered => ordered.map(item => item.run.id)
    expect(runIds(orderVmJobCandidates(candidates).slice(0, 2))).toEqual([100, 200])
    expect(runIds(orderVmJobCandidates(candidates, new Map([[1, { runId: 100 }]])).slice(0, 2))).toEqual([200, 100])
  })

  it('serializes JIT runners by shared label and tracks the job assigned to each runner', () => {
    const owners = new Map([[1, { runId: 100, jobId: 1, runnerId: 501, label: 'shared-main' }], [2, { runId: 200, jobId: 2, runnerId: 502, label: 'worker-200' }]])
    expect(vmLabelHasActiveOwner('shared-main', owners)).toBe(true)
    expect(vmLabelHasActiveOwner('worker-100', owners)).toBe(false)
    const jobs = [{ id: 1, runner_id: 777, status: 'queued' }, { id: 2, runner_id: 501, status: 'in_progress' }]
    expect(assignedVmRunnerJob(jobs, 501)).toEqual(jobs[1])
    expect(assignedVmRunnerJob(jobs, 502)).toBeUndefined()
  })

  it('force-cancels the owning workflow when its Tart VM exits during an assigned job', async () => {
    const calls = []
    const api = async (...args) => {
      calls.push(args)
    }
    const owner = { runId: 456, vmExit: { code: 1, signal: null } }
    await expect(cancelRunAfterVmExit(api, owner, { status: 'in_progress' })).resolves.toBe(true)
    expect(calls).toEqual([['/actions/runs/456/force-cancel', 'POST']])
    expect(owner.runCancellationRequested).toBe(true)
    await expect(cancelRunAfterVmExit(api, owner, { status: 'in_progress' })).resolves.toBe(false)
    await expect(cancelRunAfterVmExit(api, { runId: 456 }, { status: 'in_progress' })).resolves.toBe(false)
    await expect(cancelRunAfterVmExit(api, { runId: 456, vmExit: { code: 0 } }, { status: 'completed' })).resolves.toBe(false)
    expect(calls).toHaveLength(1)
  })

  it('retains an owner when cleanup is incomplete and releases it after retry succeeds', async () => {
    const owner = { jobId: 789, candidateJobId: 456 }
    const active = new Map([[456, owner]])
    const cleanup = vi.fn().mockRejectedValueOnce(new Error('job status is still in_progress')).mockResolvedValueOnce(undefined)
    const save = vi.fn(async () => {})
    await expect(releaseVmOwner(owner, active, cleanup, save)).rejects.toThrow('still in_progress')
    expect(active.get(456)).toBe(owner)
    await expect(releaseVmOwner(owner, active, cleanup, save)).resolves.toBeUndefined()
    expect(active.has(456)).toBe(false)
    expect(cleanup).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('refuses broader runner group access and other repositories', () => {
    const repositories = { total_count: 1, repositories: [{ id: 1 }] }
    expect(() => assertMacosRunnerGroup(macosRunnerSettings, repositories, 1)).not.toThrow()
    for (const change of [{ restricted_to_workflows: false }, { visibility: 'all' }, { selected_workflows: [] }, { selected_workflows: [...macosRunnerSettings.selected_workflows, 'other/project/workflow@main'] }]) {
      expect(() => assertMacosRunnerGroup({ ...macosRunnerSettings, ...change }, repositories, 1)).toThrow()
    }
    expect(() => assertMacosRunnerGroup(macosRunnerSettings, repositories, 2)).toThrow()
  })

  it('keeps one hosted worker smoke and gates each explicit VM-capable reusable workflow', async () => {
    const worker = await readWorkflow('ci-pr-macos-worker.yml')
    expect(Object.keys(worker.jobs).sort()).toEqual(['macos-build-smoke', 'plan'])
    expect(worker.jobs['macos-build-smoke'].with.runs_on).toBe('macos-15')
    expect(worker.jobs['macos-build-smoke'].with.build_command).toBe('pnpm build:ci:macos')
    expect(Object.values(worker.permissions).every(value => value === 'read')).toBe(true)
    for (const workflow of macosRunnerPolicy.vmWorkflows) {
      const definition = await readWorkflow(workflow)
      expect(definition.jobs['vm-admission'].uses).toBe('./.github/workflows/reusable-macos-admission.yml')
      const runnerJobs = Object.values(definition.jobs).filter(job => job['runs-on'])
      const macosJobs = runnerJobs.filter((job) => {
        const target = String(job['runs-on'])
        return target.includes('inputs.runs_on') || target.includes('matrix.os') || target.includes('matrix.runner') || target.includes('ciToolchain.runners.macos')
      })
      expect(macosJobs.length, workflow).toBeGreaterThan(0)
      expect(macosJobs.every(job => String(job['runs-on']).includes('weapp-vite-macos-ci')), workflow).toBe(true)
      for (const job of runnerJobs) {
        expect([job.needs].flat(), workflow).toContain('vm-admission')
        if (/always\(|!cancelled\(/u.test(job.if ?? '')) {
          expect(job.if, workflow).toContain('needs.vm-admission.result == \'success\'')
        }
      }
    }
  })
})

it.each([
  ['sonofmagic', false],
  ['external-contributor', false],
  ['sonofmagic', true],
])('dispatches only required workers through the controller CLI for %s (direct smoke: %s)', async (author, inline) => {
  const { get, context, state } = fixture(author)
  if (inline) {
    context.macosExecution = 'direct-smoke'
    state.source.pull_requests = [{ ...state.pull, head: { ...state.pull.head, sha: sha('f') } }]
  }
  const directory = await mkdtemp(path.join(tmpdir(), 'macos-controller-test-'))
  const dispatched = []
  const cancelled = []
  let archive
  let baseUrl
  const server = createServer(async (request, response) => {
    try {
      const endpoint = request.url.replace(`/repos/${repository}`, '')
      if (endpoint === '/archive') {
        response.end(archive)
        return
      }
      if (endpoint.startsWith('/actions/runs/123/artifacts?')) {
        response.end(JSON.stringify({ artifacts: [{ id: 1, name: 'pr-context', expired: false, size_in_bytes: archive.length, archive_download_url: `${baseUrl}/archive` }] }))
        return
      }
      if (endpoint.endsWith('/dispatches')) {
        let content = ''
        for await (const bytes of request) {
          content += bytes
        }
        dispatched.push(JSON.parse(content).inputs.lane)
        response.writeHead(204).end()
        return
      }
      if (endpoint.includes('/ci-pr-macos-worker.yml/runs?')) {
        response.end(JSON.stringify({ workflow_runs: dispatched.map((lane, index) => ({ id: 500 + index, display_title: workerTitle(123, 1, lane, 789), status: 'completed', conclusion: 'success', html_url: `https://example.test/${lane}` })) }))
        return
      }
      if (endpoint.endsWith('/cancel')) {
        cancelled.push(endpoint)
        // GitHub 接受取消时可能返回无 content-length 的空 202 响应。
        response.writeHead(202, { 'transfer-encoding': 'chunked' }).end()
        return
      }
      response.end(JSON.stringify(await get(endpoint)))
    }
    catch (error) {
      response.writeHead(500).end(error.message)
    }
  })
  try {
    await writeFile(path.join(directory, 'context.json'), JSON.stringify(context))
    await execute('zip', ['-q', 'context.zip', 'context.json'], { cwd: directory })
    archive = await readFile(path.join(directory, 'context.zip'))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
    const event = path.join(directory, 'event.json')
    await writeFile(event, JSON.stringify({ action: 'in_progress', workflow_run: { id: 123, run_attempt: 1, path: '.github/workflows/ci-pr.yml' } }))
    const api = createApi({ repository, token: 'test', apiUrl: baseUrl })
    expect(await api('/actions/runs/999/cancel', 'POST')).toBeUndefined()
    cancelled.length = 0
    await execute(process.execPath, ['.github/scripts/macos-pr-ci.mjs', 'controller'], {
      cwd: path.resolve(import.meta.dirname, '../..'),
      env: { ...process.env, GITHUB_REPOSITORY: repository, GITHUB_TOKEN: 'test', GITHUB_API_URL: baseUrl, GITHUB_RUN_ID: '789', GITHUB_EVENT_PATH: event, GITHUB_STEP_SUMMARY: path.join(directory, 'summary.md') },
      timeout: 10_000,
    })
    expect(dispatched).toEqual(inline ? [] : ['hosted'])
    expect(cancelled).toEqual([])
    if (!inline) {
      expect(await readFile(path.join(directory, 'summary.md'), 'utf8')).toContain('[hosted]')
    }
  }
  finally {
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
