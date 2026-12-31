import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
// eslint-disable-next-line e18e/ban-dependencies -- CLI 回归需跨平台启动真实 Node 子进程。
import { execa } from 'execa'
import { expect, it } from 'vitest'
import { recordTiming } from '../.github/scripts/ci-timing.mjs'
import { nativeRefreshTitle } from '../.github/scripts/native-pr-refresh.mjs'
import { collectFailedChecks, collectTimings, OVERVIEW_MARKER, renderOverview, RERUN_HINT, resolveOverviewTarget } from '../.github/scripts/publish-ci-overview.mjs'

it('resolves the overview PR for fork PRs and native refresh runs', async () => {
  const head = 'a'.repeat(40)
  const pins = { prNumber: 42, headSha: head, baseSha: 'b'.repeat(40), checkoutSha: 'd'.repeat(40) }
  const requests = []
  const get = async (endpoint) => {
    requests.push(endpoint)
    if (endpoint === '/pulls/42') {
      return { number: 42, state: 'open', head: { sha: head } }
    }
    if (endpoint.startsWith('/pulls?')) {
      return [{ number: 42, head: { sha: head } }]
    }
    throw new Error(`unexpected ${endpoint}`)
  }
  expect(await resolveOverviewTarget({
    run: { event: 'pull_request', head_sha: head, head_branch: 'feature/x', head_repository: { full_name: 'fork/weapp-vite' }, pull_requests: [] },
    get,
  })).toEqual({ pullNumber: 42, headSha: head })
  expect(requests[0]).toBe(`/pulls?state=open&head=${encodeURIComponent('fork:feature/x')}&per_page=100`)
  expect(await resolveOverviewTarget({
    run: { event: 'workflow_dispatch', path: '.github/workflows/ci-pr.yml', head_sha: 'c'.repeat(40), display_title: nativeRefreshTitle(pins) },
    get,
  })).toEqual({ pullNumber: 42, headSha: head })
  expect(await resolveOverviewTarget({
    run: { event: 'pull_request', head_sha: 'e'.repeat(40), head_branch: 'feature', head_repository: { full_name: 'fork/weapp-vite' }, pull_requests: [] },
    get,
  })).toBeUndefined()
  expect(await resolveOverviewTarget({ run: { event: 'workflow_dispatch', path: '.github/workflows/ci-performance.yml', display_title: 'x' }, get })).toBeUndefined()
  expect(await resolveOverviewTarget({ run: { event: 'pull_request', head_sha: head, pull_requests: [{ number: 7 }] }, get })).toEqual({ pullNumber: 7, headSha: head })
})

it('escapes artifact and job fields so PR uploads cannot forge the overview', () => {
  const malicious = 'x\n| forged | row |\n[click](https://evil.test) <sub>y</sub>'
  const body = renderOverview({
    runId: '42',
    runUrl: 'https://example.test/run/42',
    checks: [{ context: malicious, state: 'failure | injected' }],
    timings: [{ artifact: 'timing-`x|y`', phase: malicious, durationMs: 1000, exitCode: 0 }],
  })
  expect(body).not.toContain('<sub>y')
  expect(body).not.toContain('](https://evil.test)')
  expect(body).not.toContain('| forged | row |')
  expect(body).not.toContain('`x|y`')
  expect(body.split('\n').filter(line => line.includes('forged'))).toHaveLength(2)
  expect(body.startsWith(`${OVERVIEW_MARKER}\n`)).toBe(true)
})

it('renders one overview comment with failing checks, timings and the rerun hint', () => {
  const timings = [
    { artifact: 'timing-coverage-shard', phase: 'coverage', durationMs: 9000, exitCode: 1 },
    { artifact: 'timing-build-ubuntu-latest', phase: 'build', durationMs: 5000, exitCode: 0 },
  ]
  const body = renderOverview({
    runId: '42',
    runUrl: 'https://example.test/run/42',
    sha: 'abcdef1234',
    timings,
    checks: [{ context: 'PR snapshot checks', state: 'failure' }, { context: 'CI Policy', state: 'success' }],
  })
  expect(body).toContain(OVERVIEW_MARKER)
  expect(body).toContain('### CI 概览')
  expect(body).toContain('| PR snapshot checks | failure |')
  expect(body).not.toContain('CI Policy | success')
  expect(body).toContain('| coverage | `timing-coverage-shard` | 9.0 s | 1 |')
  expect(body).toContain('累计 14.0 s')
  expect(body).toContain(RERUN_HINT)
  const clean = renderOverview({ runId: '42', runUrl: 'https://example.test/run/42', timings: [], checks: [] })
  expect(clean).toContain('没有未通过的检查')
  expect(clean).toContain('没有采集到 timing 工件')
  // 运行整体失败但没有已完成 job 时必须报告运行结论，不能只写"没有未通过的检查"。
  const interrupted = renderOverview({ runId: '42', runUrl: 'https://example.test/run/42', conclusion: 'startup_failure', timings: [], checks: [] })
  expect(interrupted.split('\n').find(line => line.startsWith('- 门禁：'))).toBe('- 门禁：没有未通过的检查记录，但运行结论为 `startup_failure`')
})

it('collects failed jobs of the triggering run as gate checks', async () => {
  const jobs = [
    ...Array.from({ length: 181 }, (_, index) => ({ name: `matrix-${index}`, status: 'completed', conclusion: 'success' })),
    { name: 'Build and Test (ubuntu-latest / Node LTS-1)', status: 'completed', conclusion: 'failure' },
    { name: 'Coverage shard 2', status: 'completed', conclusion: 'skipped' },
    { name: 'Website Preview', status: 'completed', conclusion: 'cancelled' },
    { name: 'Acceptance and Agent', status: 'in_progress', conclusion: null },
  ]
  const requests = []
  const request = async (_apiUrl, _token, pathname) => {
    requests.push(pathname)
    const params = new URL(pathname, 'https://api.test').searchParams
    const page = Number(params.get('page'))
    const size = Number(params.get('per_page'))
    if (size > 30) {
      throw new Error('GitHub API 502')
    }
    return { jobs: jobs.slice((page - 1) * size, page * size) }
  }
  const options = { apiUrl: 'https://api.test', token: 'token', repository: 'owner/repo', runId: '42' }
  await expect(collectFailedChecks({ ...options, request })).resolves.toEqual([
    { context: 'Build and Test (ubuntu-latest / Node LTS-1)', state: 'failure' },
    { context: 'Website Preview', state: 'cancelled' },
  ])
  expect(requests).toEqual(Array.from({ length: 7 }, (_, index) => `/repos/owner/repo/actions/runs/42/jobs?filter=latest&per_page=30&page=${index + 1}`))
  // 后续分页不可用时概览仍能发布，但不得把不完整列表报为全部通过。
  const checks = await collectFailedChecks({
    ...options,
    request: async (...args) => {
      if (args[2].endsWith('&page=2')) {
        throw new Error('boom')
      }
      return request(...args)
    },
  })
  const overview = renderOverview({ runId: '42', runUrl: 'https://api.test/run/42', conclusion: 'failure', checks })
  expect(overview).toContain('未能读取完整检查列表')
  expect(overview).toContain('`failure`')
  expect(overview).not.toContain('没有未通过的检查')
})

it('collects downloaded timing artifacts and skips broken evidence', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ci-timing-summary-'))
  try {
    const write = async (artifact, phase, durationMs, exitCode) => {
      const directory = path.join(root, artifact)
      await mkdir(directory, { recursive: true })
      await writeFile(path.join(directory, 'ci-timings.json'), JSON.stringify({
        schemaVersion: 1,
        phases: { [phase]: { startedAt: 0, completedAt: durationMs, durationMs, exitCode } },
      }))
    }
    await write('timing-build-ubuntu-latest', 'build', 5000, 0)
    await write('timing-coverage-shard', 'coverage', 9000, 1)
    // 过期或损坏的工件不应影响汇总。
    await mkdir(path.join(root, 'timing-broken'), { recursive: true })
    await writeFile(path.join(root, 'timing-broken', 'ci-timings.json'), 'not json')
    expect(await collectTimings(path.join(root, 'absent'))).toEqual([])
    const rows = await collectTimings(root)
    expect(rows.map(row => row.phase)).toEqual(['coverage', 'build'])
    expect(renderOverview({ runId: '42', runUrl: 'https://example.test/run/42', timings: rows })).toContain('| coverage | `timing-coverage-shard` | 9.0 s | 1 |')
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('retains failed phase status and measures each phase independently', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ci-timing-'))
  try {
    await recordTiming('start', 'build', 0, root, 100)
    await recordTiming('finish', 'build', 2, root, 250)
    await recordTiming('start', 'test', 0, root, 300)
    const report = await recordTiming('finish', 'test', 0, root, 500)
    expect(report.phases.build).toMatchObject({ durationMs: 150, exitCode: 2 })
    expect(report.phases.test).toMatchObject({ durationMs: 200, exitCode: 0 })
    await expect(recordTiming('finish', 'missing', 0, root)).rejects.toThrow('Missing timing start')
    await expect(recordTiming('start', 'build', 0, root)).rejects.toThrow('Duplicate timing phase')
    await expect(recordTiming('finish', 'build', 0, root)).rejects.toThrow('Duplicate finish')
    await expect(recordTiming('start', 'invalid', 0, root, Number.NaN)).rejects.toThrow('Invalid timing')
    await expect(recordTiming('start', 'invalid', 'not-a-number', root)).rejects.toThrow('Invalid timing')
    await recordTiming('start', 'negative', 0, root, 100)
    await expect(recordTiming('finish', 'negative', 0, root, 99)).rejects.toThrow('negative timing')
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('runs the whole command script through bash and preserves its exit code', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ci-timing-run-'))
  const script = fileURLToPath(new URL('../.github/scripts/ci-timing.mjs', import.meta.url))
  const quote = value => `"${value}"`
  const node = quote(process.execPath)
  const run = (phase, command) => execa(process.execPath, [script, 'run', phase], { cwd: root, env: { CI_TIMED_COMMAND: command }, reject: false })
  try {
    const ok = path.join(root, 'ok.mjs')
    const fail = path.join(root, 'fail.mjs')
    const quoted = path.join(root, 'quoted.mjs')
    await writeFile(ok, '')
    await writeFile(fail, 'process.exit(7)\n')
    await writeFile(quoted, 'import { writeFileSync } from \'node:fs\'\nwriteFileSync(\'quoted.txt\', process.argv[2])\n')
    expect((await run('install', `${node} ${quote(ok)}`)).exitCode).toBe(0)
    expect((await run('verify', `${node} ${quote(fail)}`)).exitCode).toBe(7)
    expect((await run('quoted', `${node} ${quote(quoted)} "hello world"`)).exitCode).toBe(0)
    expect(await readFile(path.join(root, 'quoted.txt'), 'utf8')).toBe('hello world')
    const multiline = [
      `${node} -e "require('node:fs').writeFileSync('one.txt', '1')"`,
      `${node} -e "process.exit(9)"`,
      `${node} -e "require('node:fs').writeFileSync('three.txt', '3')"`,
    ].join('\n')
    expect((await run('main', multiline)).exitCode).toBe(9)
    expect(await readFile(path.join(root, 'one.txt'), 'utf8')).toBe('1')
    await expect(readFile(path.join(root, 'three.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await run('pipeline', `${node} -e "process.exit(2)" | ${node} -e ""`)).exitCode).toBe(2)
    expect((await execa(process.execPath, [script, 'run', 'empty'], { cwd: root, env: { CI_TIMED_COMMAND: ' ' }, reject: false })).exitCode).not.toBe(0)
    const report = JSON.parse(await readFile(path.join(root, '.tmp/ci-timings.json'), 'utf8'))
    expect(report.phases.install).toMatchObject({ exitCode: 0 })
    expect(report.phases.verify).toMatchObject({ exitCode: 7 })
    expect(report.phases.quoted).toMatchObject({ exitCode: 0 })
    expect(report.phases.main).toMatchObject({ exitCode: 9 })
    expect(report.phases.pipeline).toMatchObject({ exitCode: 2 })
    for (const phase of Object.values(report.phases)) {
      expect(phase.durationMs).toBeGreaterThanOrEqual(0)
    }
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('records independent checkout phases through the action owner script', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ci-timing-checkouts-'))
  const original = path.join(root, 'original')
  const script = fileURLToPath(new URL('../.github/scripts/ci-timing.mjs', import.meta.url))
  try {
    await mkdir(original)
    for (const cwd of [root, original]) {
      for (const phase of ['build', 'refresh-links']) {
        await execa(process.execPath, [script, 'start', phase], { cwd })
        await execa(process.execPath, [script, 'finish', phase, '0'], { cwd })
      }
    }
    for (const cwd of [root, original]) {
      const report = JSON.parse(await readFile(path.join(cwd, '.tmp/ci-timings.json'), 'utf8'))
      expect(Object.keys(report.phases)).toEqual(['build', 'refresh-links'])
      for (const phase of Object.values(report.phases)) {
        expect(phase).toMatchObject({ exitCode: 0 })
        expect(phase.durationMs).toBeGreaterThanOrEqual(0)
        expect(phase.completedAt).toBeGreaterThanOrEqual(phase.startedAt)
      }
    }
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})
