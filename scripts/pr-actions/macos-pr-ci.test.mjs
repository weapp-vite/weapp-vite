import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { MACOS_PROFILES, selectCiPlatforms } from '../../.github/scripts/ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain } from '../../.github/scripts/ci-toolchain.mjs'
import { createApi, paginatedItems, parseWorkerTitle, raceOutcome, raceTitle, raceWaitOutcome, sourceRunEndedBeforeMacosDispatch, verifySource, verifyWorker, workerTitle } from '../../.github/scripts/macos-pr-ci.mjs'
import { assertMacosRunnerGroup, macosRunnerPolicy, macosRunnerSettings } from '../ci/macos-runner-policy.mjs'
import { vmJobCandidate, vmRunArguments } from '../ci/macos-vm-host.mjs'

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

function fixture(author = 'sonofmagic', lane = 'self-hosted') {
  const repo = { full_name: repository, id: 1, default_branch: 'main' }
  const pull = { number: 42, state: 'open', user: { login: author }, merge_commit_sha: sha('c'), head: { sha: sha('a'), ref: 'feature', repo: { id: 2, full_name: 'contributor/project' } }, base: { sha: sha('b'), ref: 'main', repo } }
  const context = { schemaVersion: 1, event: 'pull_request', repository, runId: '123', runAttempt: 1, isPr: true, prNumber: 42, headSha: sha('a'), baseSha: sha('b'), driverSha: sha('c'), checkoutSha: sha('c'), headRef: 'feature', baseRef: 'main', headRepository: pull.head.repo.full_name, checkoutMode: 'merge', selections: { ci: true }, ciToolchain: toolchain }
  const source = { id: 123, status: 'in_progress', run_attempt: 1, event: 'pull_request', path: '.github/workflows/ci-pr.yml', repository: repo, head_repository: pull.head.repo, head_sha: sha('a'), head_branch: 'feature', pull_requests: [pull], referenced_workflows: [{ path: `${repository}/.github/workflows/validate-ci.yml@${sha('c')}`, sha: sha('c'), ref: 'refs/pull/42/merge' }] }
  const worker = { id: 456, status: 'in_progress', run_attempt: 1, event: 'workflow_dispatch', path: '.github/workflows/ci-pr-macos-worker.yml', repository: repo, head_repository: repo, head_branch: 'main', head_sha: sha('d'), display_title: workerTitle(123, 1, lane, 789) }
  const race = { id: 789, status: 'in_progress', event: 'workflow_run', path: '.github/workflows/ci-pr-macos-race.yml', repository: repo, head_branch: 'main', head_sha: sha('d'), display_title: raceTitle(123, 1) }
  const state = { repo, pull, context, source, worker, race, base: sha('b'), approved: true }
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
      return state.race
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
    expect(full.ciToolchain.matrices.miniapp.map(row => [row.platform, row['node-version'], row['build-command']])).toEqual([
      ['weapp', 'lts-1', 'pnpm build:pkgs:ci'],
      ['weapp', 'lts-1', 'pnpm build:pkgs:ci:windows'],
      ['weapp', 'lts-1', 'pnpm build:pkgs:ci:macos'],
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
    await expect(verifyWorker(context, get, env, reviewers)).resolves.toMatchObject({ allowed: true, lane: 'self-hosted' })
  })

  it('ignores an artifact author claim and keeps external PRs on hosted runners', async () => {
    const { get, context, env } = fixture('external-contributor')
    context.author = 'sonofmagic'
    await expect(verifyWorker(context, get, env, reviewers)).rejects.toThrow('PR author is not allowed')
    await expect(verifySource(context, get, { reviewers })).resolves.toMatchObject({ author: 'external-contributor', allowed: false })
  })

  it('resolves fork PR identity from the live PR when the run omits pull_requests', async () => {
    const { state, get, context } = fixture('external-contributor')
    state.source.pull_requests = []
    await expect(verifySource(context, get, { reviewers })).resolves.toMatchObject({ author: 'external-contributor', allowed: false })
  })

  it.each([
    ['non-default worker', state => state.worker.head_branch = 'feature'],
    ['wrong worker workflow', state => state.worker.path = '.github/workflows/other.yml'],
    ['wrong worker event', state => state.worker.event = 'pull_request'],
    ['wrong worker repository', state => state.worker.head_repository = { full_name: 'other/project' }],
    ['moved worker SHA', state => state.worker.head_sha = sha('e')],
    ['completed controller', state => state.race.status = 'completed'],
    ['wrong controller workflow', state => state.race.path = '.github/workflows/other.yml'],
    ['unrelated controller', state => state.race.display_title = raceTitle(999, 1)],
    ['changed source attempt', state => state.source.run_attempt = 2],
    ['completed source', state => state.source.status = 'completed'],
    ['unapproved source', state => state.approved = false],
    ['new PR revision', state => state.pull.head.sha = sha('e')],
    ['moved base', state => state.base = sha('e')],
    ['missing invocation proof', state => state.source.referenced_workflows = []],
  ])('rejects %s before VM admission', async (_, change) => {
    const { state, get, context, env } = fixture()
    change(state)
    await expect(verifyWorker(context, get, env, reviewers)).rejects.toThrow()
  })

  it('rejects malformed worker titles', () => {
    for (const title of ['', workerTitle(0, 1, 'self-hosted', 789), workerTitle(123, 1, 'unknown', 789), `${workerTitle(123, 1, 'hosted', 789)} extra`]) {
      expect(() => parseWorkerTitle(title)).toThrow()
    }
  })
})

describe('race results and runner boundary', () => {
  it('treats a completed source run before dispatch as a clean no-op', () => {
    expect(sourceRunEndedBeforeMacosDispatch({ status: 'completed', run_attempt: 1 }, 1)).toBe(true)
    expect(sourceRunEndedBeforeMacosDispatch({ status: 'in_progress', run_attempt: 1 }, 1)).toBe(false)
    expect(() => sourceRunEndedBeforeMacosDispatch({ status: 'completed', run_attempt: 2 }, 1)).toThrow('Source run attempt changed before macOS dispatch')
  })

  it('waits through failures and offline lanes until a complete lane succeeds', () => {
    const failed = { id: 1, status: 'completed', conclusion: 'failure' }
    const pending = { id: 2, status: 'queued' }
    expect(raceOutcome([failed, pending])).toEqual({ done: false, success: false })
    expect(raceOutcome([failed, undefined])).toEqual({ done: false, success: false })
    expect(raceOutcome([failed, { ...pending, status: 'completed', conclusion: 'success' }])).toEqual({ done: true, success: true, winner: 2 })
    expect(raceOutcome([{ ...failed, conclusion: 'success' }, pending])).toEqual({ done: true, success: true, winner: 1 })
    expect(raceOutcome([failed, { ...failed, conclusion: 'cancelled' }])).toEqual({ done: true, success: false })
  })

  it('waits while no controller for the requested run attempt is visible', () => {
    const unrelated = { id: 2, display_title: raceTitle(456, 1), status: 'in_progress', conclusion: null }
    expect(raceWaitOutcome([], 123, 1)).toEqual({ done: false, success: false })
    expect(raceWaitOutcome([unrelated], 123, 1)).toEqual({ done: false, success: false })
  })

  it('ignores a completed duplicate controller while another controller is active', () => {
    const title = raceTitle(123, 1)
    const failed = { id: 1, display_title: title, status: 'completed', conclusion: 'cancelled', html_url: 'https://example.test/failed' }
    const active = { id: 2, display_title: title, status: 'in_progress', conclusion: null }
    expect(raceWaitOutcome([failed, active], 123, 1)).toEqual({ done: false, success: false })
    expect(raceWaitOutcome([failed, { ...active, status: 'completed', conclusion: 'success' }], 123, 1)).toEqual({ done: true, success: true, winner: { ...active, status: 'completed', conclusion: 'success' } })
    expect(raceWaitOutcome([failed], 123, 1)).toEqual({ done: true, success: false, failed })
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

  it('selects only queued jobs with the exact current worker label', () => {
    const { state } = fixture()
    const job = { status: 'queued', labels: ['wv-macos-vm-456'] }
    expect(vmJobCandidate(job, state.worker)).toBe(true)
    expect(vmJobCandidate({ ...job, status: 'in_progress' }, state.worker)).toBe(false)
    expect(vmJobCandidate({ ...job, labels: ['self-hosted'] }, state.worker)).toBe(false)
    expect(vmJobCandidate(job, { ...state.worker, id: 999 })).toBe(false)
    const args = vmRunArguments('wv-ci-456-test', { en0: [{ family: 'IPv4', address: '203.0.113.5' }] })
    expect(args).toEqual(['run', 'wv-ci-456-test', '--no-graphics', '--net-softnet', '--net-softnet-block=0.0.0.0/8,127.0.0.0/8,169.254.0.0/16,100.64.0.0/10,224.0.0.0/4,203.0.113.5/32'])
    expect(() => vmRunArguments('personal-vm')).toThrow()
  })

  it('refuses broader runner group access and other repositories', () => {
    const repositories = { total_count: 1, repositories: [{ id: 1 }] }
    expect(() => assertMacosRunnerGroup(macosRunnerSettings, repositories, 1)).not.toThrow()
    for (const change of [{ restricted_to_workflows: false }, { visibility: 'all' }, { selected_workflows: [] }, { selected_workflows: [...macosRunnerSettings.selected_workflows, 'other/project/workflow@main'] }]) {
      expect(() => assertMacosRunnerGroup({ ...macosRunnerSettings, ...change }, repositories, 1)).toThrow()
    }
    expect(() => assertMacosRunnerGroup(macosRunnerSettings, repositories, 2)).toThrow()
  })

  it('covers all macOS profiles and independently gates every VM-capable leaf job', async () => {
    const worker = await readWorkflow('ci-pr-macos-worker.yml')
    expect(Object.keys(worker.jobs).filter(name => name !== 'plan')).toEqual(MACOS_PROFILES)
    expect(Object.values(worker.permissions).every(value => value === 'read')).toBe(true)
    for (const workflow of macosRunnerPolicy.workflows) {
      const definition = await readWorkflow(workflow)
      expect(definition.jobs['vm-admission'].uses).toBe('./.github/workflows/reusable-macos-admission.yml')
      const runnerJobs = Object.values(definition.jobs).filter(job => job['runs-on'])
      const macosJobs = runnerJobs.filter((job) => {
        const target = String(job['runs-on'])
        return target.includes('inputs.runs_on') || target.includes('matrix.os') || target.includes('matrix.runner') || target.includes('ciToolchain.runners.macos')
      })
      expect(macosJobs.length, workflow).toBeGreaterThan(0)
      expect(macosJobs.every(job => String(job['runs-on']).includes('weapp-vite-pr-macos-vm')), workflow).toBe(true)
      for (const job of runnerJobs) {
        expect([job.needs].flat(), workflow).toContain('vm-admission')
        if (/always\(|!cancelled\(/u.test(job.if ?? '')) {
          expect(job.if, workflow).toContain('needs.vm-admission.result == \'success\'')
        }
      }
    }
  })
})

it.each(['sonofmagic', 'external-contributor'])('dispatches the correct lanes and cancels a queued loser for %s through the real controller CLI', async (author) => {
  const { get, context } = fixture(author)
  const directory = await mkdtemp(path.join(tmpdir(), 'macos-race-test-'))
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
      if (endpoint === '/actions/runs/123/artifacts?per_page=100') {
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
        response.end(JSON.stringify({ workflow_runs: dispatched.map((lane, index) => ({ id: 500 + index, display_title: workerTitle(123, 1, lane, 789), status: lane === 'hosted' ? 'completed' : 'queued', conclusion: lane === 'hosted' ? 'success' : null, html_url: `https://example.test/${lane}` })) }))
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
    await execute(process.execPath, ['.github/scripts/macos-pr-ci.mjs', 'race'], {
      cwd: path.resolve(import.meta.dirname, '../..'),
      env: { ...process.env, GITHUB_REPOSITORY: repository, GITHUB_TOKEN: 'test', GITHUB_API_URL: baseUrl, GITHUB_RUN_ID: '789', GITHUB_EVENT_PATH: event, GITHUB_STEP_SUMMARY: path.join(directory, 'summary.md') },
      timeout: 10_000,
    })
    expect(dispatched).toEqual(author === 'sonofmagic' ? ['hosted', 'self-hosted'] : ['hosted'])
    expect(cancelled).toEqual(author === 'sonofmagic' ? ['/actions/runs/501/cancel'] : [])
    expect(await readFile(path.join(directory, 'summary.md'), 'utf8')).toContain('获胜运行 500')
  }
  finally {
    await new Promise(resolve => server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
