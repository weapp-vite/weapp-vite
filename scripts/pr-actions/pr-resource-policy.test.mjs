import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters } from '../../.github/scripts/pr-context.mjs'
import { lightweightChanges } from '../verification/documentPolicy.mjs'
import { readWorkflowGraph } from '../workflowFixture.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))

// 准入证据必须显式声明缺失策略：必需证据缺文件即失败，可选证据允许缺失但要写清理由。
const OPTIONAL_EVIDENCE = new Map([
  ['validate-ci-create-weapp-vite.yml', '分片证据可按跳过路径缺失，合并后的汇总工件才是必需证据'],
  ['validate-ci-performance.yml', '冒烟按路径跳过时允许没有基准证据'],
  ['validate-ci-tutorial-e2e.yml', '分片证据可按跳过路径缺失'],
])

/** 取目录下第一个文件，用来判断该目录是否已被轻量文档分类覆盖。 */
async function firstFile(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      const nested = await firstFile(filename)
      if (nested) {
        return nested
      }
      continue
    }
    return filename
  }
  return undefined
}

const read = async name => parse(await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8'))

// 这些准入条件仅使用与 JS 同义的比较和布尔运算，直接执行仓库 YAML 中的条件。
function condition(expression, github, extra = {}) {
  return new Script(expression.replace(/^\$\{\{\s*|\s*\}\}$/gu, '')).runInNewContext({
    github,
    fromJSON: JSON.parse,
    contains: (values, value) => values.includes(value),
    ...extra,
  }, { timeout: 1000 })
}

describe('PR resource admission before allocating runners', () => {
  it.each(['failure', 'cancelled', 'timed_out', 'action_required', 'skipped', 'neutral', 'stale', 'startup_failure'])('keeps the overview reporter as the only job for a native PR CI %s event', async (conclusion) => {
    const workflow = await read('ci-pr-status.yml')
    const github = { event_name: 'workflow_run', ref_name: 'main', ref_type: 'branch', event: { repository: { default_branch: 'main' }, workflow_run: { name: 'feat: refine consumer skills', path: '.github/workflows/ci-pr.yml', event: 'pull_request', conclusion } } }
    const jobs = Object.entries(workflow.jobs).filter(([, job]) => condition(job.if, github)).map(([name]) => name)
    expect(jobs).toEqual(['report'])
  })

  it('runs one automatic report for success and allows explicit default-branch recovery', async () => {
    const workflow = await read('ci-pr-status.yml')
    expect(workflow.on.workflow_dispatch.inputs['run-id']).toMatchObject({ required: false, type: 'string' })
    const event = { repository: { default_branch: 'main' }, workflow_run: { name: 'feat: refine consumer skills', path: '.github/workflows/ci-pr.yml', event: 'pull_request', conclusion: 'success' } }
    const jobs = github => Object.entries(workflow.jobs).filter(([, job]) => condition(job.if, github)).map(([name]) => name)
    expect(jobs({ event_name: 'workflow_run', ref_name: 'main', ref_type: 'branch', event })).toEqual(['report'])
    expect(jobs({ event_name: 'workflow_run', event: { ...event, workflow_run: { ...event.workflow_run, name: 'PR CI refresh #42', event: 'workflow_dispatch' } } })).toEqual(['report'])
    expect(jobs({ event_name: 'workflow_run', event: { ...event, workflow_run: { ...event.workflow_run, path: '.github/workflows/ci-performance.yml' } } })).toEqual([])
    expect(jobs({ event_name: 'workflow_dispatch', ref_name: 'main', ref_type: 'branch', event: { ...event, workflow_run: {} } })).toEqual(['report'])
    expect(jobs({ event_name: 'workflow_dispatch', ref_name: 'feature', ref_type: 'branch', event: { ...event, workflow_run: {} } })).toEqual([])
    expect(jobs({ event_name: 'workflow_dispatch', ref_name: 'main', ref_type: 'tag', event: { ...event, workflow_run: {} } })).toEqual(['report'])
  })

  it('keeps PR CI refresh completions out of manual status publication', async () => {
    const workflow = await read('ci-pr-status.yml')
    const step = workflow.jobs.report.steps.find(step => /manual PR statuses/iu.test(step.name ?? ''))
    const completion = (path, event, headBranch = 'main') => ({
      event_name: 'workflow_run',
      repository: 'weapp-vite/weapp-vite',
      event: {
        repository: { default_branch: 'main' },
        workflow_run: { name: 'PR CI refresh #42', path, event, head_branch: headBranch, head_repository: { full_name: 'weapp-vite/weapp-vite' }, conclusion: 'success' },
      },
    })
    expect(condition(step.if, completion('.github/workflows/ci-pr.yml', 'workflow_dispatch'))).toBe(false)
    expect(condition(step.if, completion('.github/workflows/ci-pr.yml', 'workflow_dispatch', 'feature'))).toBe(false)
    expect(condition(step.if, completion('.github/workflows/ci-pr.yml', 'pull_request'))).toBe(false)
    expect(condition(step.if, completion('.github/workflows/ci-performance.yml', 'workflow_dispatch'))).toBe(true)
  })

  it.each(['Performance Smoke', 'Nightly Performance'].flatMap(name => ['cancelled', 'failure', 'success'].map(conclusion => ({ name, conclusion }))))('does not route native title $name ($conclusion) to a sibling reporter', async ({ name, conclusion }) => {
    const workflow = await read('ci-pr-status.yml')
    const github = { event_name: 'workflow_run', event: { workflow_run: { name, path: '.github/workflows/ci-pr.yml', event: 'pull_request', conclusion } } }
    const jobs = Object.entries(workflow.jobs).filter(([, job]) => condition(job.if, github)).map(([name]) => name)
    expect(jobs).toEqual(['report'])
  })

  it.each([
    ['ci-performance.yml', 'workflow_dispatch', true],
    ['nightly-performance.yml', 'workflow_dispatch', true],
    ['nightly-performance.yml', 'schedule', true],
    ['ci-performance.yml', 'schedule', false],
    ['nightly-performance.yml', 'pull_request', false],
  ])('routes the performance reporter only for %s / %s', async (file, event, admitted) => {
    const workflow = await read('ci-pr-status.yml')
    const github = { event_name: 'workflow_run', repository: 'weapp-vite/weapp-vite', event: { workflow_run: { name: 'Custom display title', path: `.github/workflows/${file}`, event, conclusion: 'failure' } } }
    expect(condition(workflow.jobs.performance.if, github)).toBe(admitted)
  })

  it('runs only the minimal cancellation job when a PR closes', async () => {
    const workflow = await read('ci-pr.yml')
    expect(workflow.on.pull_request_target).toEqual({ types: ['closed'] })
    const github = { event_name: 'pull_request_target', event: { action: 'closed' } }
    expect(condition(workflow.jobs.close.if, github)).toBe(true)
    expect(workflow.jobs.close.needs).toBeUndefined()
    expect(workflow.jobs.close.permissions).toEqual({})
    expect(workflow.jobs.close.steps).toEqual([{
      name: 'Release the previous PR run',
      run: 'echo "PR closed; active validation runs are cancelled by concurrency."',
    }])
    expect(condition(workflow.jobs.approval.if, github)).toBe(false)
    expect(workflow.jobs.plan.needs).toBe('approval')
    for (const [name, job] of Object.entries(workflow.jobs)) {
      if (name === 'close') {
        continue
      }
      if (name === 'verdict') {
        expect(condition(job.if, github, { always: () => true, cancelled: () => false, needs: { plan: { result: 'skipped' } } })).toBe(false)
        continue
      }
      if (name !== 'approval' && name !== 'plan') {
        const needs = Array.isArray(job.needs) ? job.needs : [job.needs]
        expect(needs).toContain('plan')
        if (name !== 'website-preview') {
          expect(job.needs).toBe('plan')
        }
      }
      expect(job.if ?? '').not.toMatch(/always\(|cancelled\(|failure\(/u)
    }
    const report = await read('ci-pr-status.yml')
    const closingRun = { event_name: 'workflow_run', event: { workflow_run: { name: 'feat: refine consumer skills', path: '.github/workflows/ci-pr.yml', event: 'pull_request_target', conclusion: 'success' } } }
    expect(condition(report.jobs.report.if, closingRun)).toBe(false)
  })

  it.each([
    ['approved slice', 'success', 'success', false],
    ['rejected approval', 'failure', 'skipped', false],
    ['failed planning', 'success', 'failure', false],
    ['cancelled approval', 'cancelled', 'skipped', true],
    ['cancelled after planning', 'success', 'success', true],
  ])('keeps the required terminal result runnable for %s without running candidate steps on rejected paths', async (_scenario, approval, plan, cancelled) => {
    const workflow = await read('ci-pr.yml')
    const needs = { approval: { result: approval }, plan: { result: plan }, ci: { result: 'failure' } }
    const github = { event_name: 'pull_request' }
    const status = { needs, always: () => true, success: () => true, cancelled: () => cancelled }
    expect(condition(workflow.jobs.verdict.if, github, status)).toBe(true)
    const candidateAllowed = approval === 'success' && plan === 'success' && !cancelled
    for (const step of workflow.jobs.verdict.steps.filter(step => step.uses || step.id === 'snapshot')) {
      expect(condition(step.if ?? 'true', github, status)).toBe(candidateAllowed)
      expect(condition(step.if ?? 'true', github, { ...status, success: () => false })).toBe(false)
    }
  })
})

describe('cancelled routine checks release runners without extra reports', () => {
  it('skips evidence uploads after cancellation while retaining ordinary failure evidence', async () => {
    const { profiles } = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    // Dimina 入口已内联到 ci-dimina.yml，其余 profile 仍由独立的 validate-*.yml 承载。
    const names = [...Object.keys(profiles).map(name => (name === 'ci-dimina' ? 'ci-dimina.yml' : `validate-${name}.yml`)), 'reusable-node-command.yml']
    const inputs = { artifact_name: 'report', artifact_path: 'report.json' }
    const steps = { scope: { outputs: { needed: 'true' } } }
    let checked = 0
    for (const name of names) {
      const workflow = await read(name)
      for (const job of Object.values(workflow.jobs)) {
        for (const step of job.steps ?? []) {
          if (!step.uses?.startsWith('actions/upload-artifact@') || !step.if) {
            continue
          }
          expect(condition(step.if, {}, { cancelled: () => true, success: () => false, inputs, steps })).toBe(false)
          if (step.if.includes('success()')) {
            continue
          }
          expect(step.if).toContain('!cancelled()')
          expect(condition(step.if, {}, { cancelled: () => false, inputs, steps })).toBe(true)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(5)
    expect((await read('validate-ci-create-weapp-vite.yml')).jobs.report.if).toContain('!cancelled()')
    expect((await read('nightly-performance.yml')).jobs.collect.steps.at(-1).if).toBe('always()')
  })
})

describe('admission routing and evidence coverage', () => {
  it('declares trigger paths for every profile instead of running on every revision', async () => {
    const { profiles } = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    // 缺少 paths 会被解析成"永远选中"，等于每个 PR 都要跑；常驻检查必须显式写通配符。
    for (const [name, profile] of Object.entries(profiles)) {
      expect(Array.isArray(profile.paths) && profile.paths.length > 0, `${name} 缺少 paths`).toBe(true)
    }
  })

  it('routes every top-level directory through a profile or the lightweight documentation policy', async () => {
    const policy = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    const { alwaysPaths, prProfiles } = resolvePrCheckPolicy(policy)
    const patterns = [...alwaysPaths, ...Object.values(prProfiles).flatMap(profile => profile.paths ?? [])]
    // 构建产物不是源码；点号目录是工具元数据，`.github` 由 alwaysPaths 覆盖。
    const ignored = new Set(['node_modules', 'coverage', 'dist', 'playwright-report', 'test-results'])
    const uncovered = []
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || ignored.has(entry.name) || (entry.name.startsWith('.') && entry.name !== '.github')) {
        continue
      }
      if (patterns.some(pattern => pattern === entry.name || pattern === `${entry.name}/**` || pattern.startsWith(`${entry.name}/`))) {
        continue
      }
      const sample = await firstFile(path.join(root, entry.name))
      const relative = sample ? path.relative(root, sample).split(path.sep).join('/') : ''
      if (relative && lightweightChanges([{ filename: relative, status: 'modified' }])) {
        continue
      }
      uncovered.push(entry.name)
    }
    expect(uncovered).toEqual([])
  })

  it('routes root configuration files to explicit profiles and keeps one conservative fallback', async () => {
    const policy = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    const { alwaysPaths, prProfiles } = resolvePrCheckPolicy(policy)
    const patterns = [...alwaysPaths, ...Object.values(prProfiles).flatMap(profile => profile.paths ?? [])]
    for (const file of ['stylelint.config.js', 'repoctl.config.ts', 'commitlint.config.ts', 'renovate.json', '.editorconfig', 'netlify.toml']) {
      expect(patterns.some(pattern => matchesFilters([file], [pattern])), file).toBe(true)
    }
    expect(Object.values(prProfiles).filter(profile => profile.fallback === true)).toHaveLength(1)
  })

  it('declares an explicit missing-evidence policy for every uploaded artifact', async () => {
    const { profiles } = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    const required = Object.entries(profiles)
      .filter(([, profile]) => profile.pr !== false && !profile.baseBranches)
      .map(([name]) => `validate-${name}.yml`)
    const names = (await readdir(new URL('../../.github/workflows', import.meta.url))).filter(name => /\.ya?ml$/u.test(name))
    let checked = 0
    for (const name of names) {
      const workflow = await read(name)
      for (const [judge, job] of Object.entries(workflow.jobs ?? {})) {
        for (const step of job.steps ?? []) {
          if (!step.uses?.startsWith('actions/upload-artifact@')) {
            continue
          }
          const policy = step.with?.['if-no-files-found']
          expect(policy, `${name}/${judge} 上传未声明 if-no-files-found`).toBeDefined()
          if (!required.includes(name) || OPTIONAL_EVIDENCE.has(name)) {
            continue
          }
          expect(policy, `${name}/${judge} 的必需证据缺失时必须失败`).toBe('error')
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(3)
  })
})

describe('candidate workflow permissions and timeouts', () => {
  // 写状态只允许出现在这些角色化的作业上；新增写状态的地方必须是想清楚的角色。
  const STATUS_WRITERS = new Set(['pr-context', 'report', 'performance', 'plan', 'summary'])

  it('keeps release-level write scopes out of the PR candidate graph', async () => {
    const names = [...readWorkflowGraph('ci-pr.yml').keys()]
    expect(names.length).toBeGreaterThan(10)
    for (const name of names) {
      const workflow = await read(name)
      const base = typeof workflow.permissions === 'object' ? workflow.permissions : {}
      for (const [judge, job] of Object.entries(workflow.jobs ?? {})) {
        const permissions = { ...base, ...(typeof job.permissions === 'object' ? job.permissions : {}) }
        for (const scope of ['contents', 'actions', 'id-token', 'checks']) {
          expect(permissions[scope], `${name}#${judge} 不该给 ${scope}: write`).not.toBe('write')
        }
        if (permissions.statuses === 'write') {
          expect(STATUS_WRITERS.has(judge), `${name}#${judge} 不是状态写入角色`).toBe(true)
        }
      }
    }
  })

  it('bounds the timeout of every candidate job instead of relying on the default', async () => {
    for (const name of [...readWorkflowGraph('ci-pr.yml').keys()]) {
      const workflow = await read(name)
      for (const [judge, job] of Object.entries(workflow.jobs ?? {})) {
        if (job.uses) {
          continue
        }
        const minutes = job['timeout-minutes']
        expect(minutes, `${name}#${judge} 缺少 timeout-minutes`).toBeDefined()
        if (typeof minutes === 'number') {
          expect(minutes, `${name}#${judge} 超时过长`).toBeLessThanOrEqual(120)
        }
        else {
          // 复用工作流只能从调用方输入取值，避免用无界表达式绕过上限。
          expect(String(minutes), `${name}#${judge} 的超时来源不受约束`).toContain('inputs.timeout_minutes')
        }
      }
    }
  })
})
