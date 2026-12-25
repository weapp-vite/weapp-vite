import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { createBenchmarkRunnerPreparationCommand } from '../benchmark-checkout-preparation'
import { expression, frozenWorkflowText, readWorkflowFixture } from '../workflowFixture.mjs'

const root = path.resolve(import.meta.dirname, '../..')

describe('performance reporting workflows', () => {
  it('keeps PR feedback on one read-only Ubuntu smoke with a hard deadline', async () => {
    const workflow = readWorkflowFixture('ci-performance.yml')
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
    expect(workflow.on.workflow_dispatch.inputs['pr-number']).toMatchObject({ type: 'string', required: false })
    expect(Object.keys(workflow.jobs)).toEqual(['smoke', 'pr-context'])
    expect(workflow.jobs.smoke.needs).toBeUndefined()
    expect(workflow.jobs.smoke.if).toContain(frozenWorkflowText('needs.pr-context.outputs.is_pr == \'true\'', 'ci-performance'))
    expect(workflow.jobs.smoke.steps[0].with.ref).toContain('fromJSON(inputs.pr_context).headSha')
    expect(workflow.jobs.smoke.steps[0].with.repository).toContain('fromJSON(inputs.pr_context).headRepository')
    const driver = workflow.jobs.smoke.steps.find((step: { name?: string }) => step.name === 'Check out trusted scope driver')
    expect(driver.with.path).toBe('.tmp/pr-driver')
    expect(driver.with.ref).toContain('github.sha')
    expect(driver.with['persist-credentials']).toBe(false)
    expect(driver.with['sparse-checkout']).toContain('.github')
    const validate = workflow.jobs.smoke.steps.find((step: { name?: string }) => step.name === 'Validate frozen head using the approved merge driver')
    expect(validate.uses).toBe('./.tmp/pr-driver/.github/actions/verify-frozen-job-context')
    expect(validate.with.profile).toBe('ci-performance')
    expect(workflow.jobs.smoke.steps.indexOf(validate)).toBeGreaterThan(workflow.jobs.smoke.steps.indexOf(driver))
    const scope = workflow.jobs.smoke.steps.find((step: { id?: string }) => step.id === 'scope')
    expect(scope.run).toBe('node .tmp/pr-driver/scripts/performanceGate/smokeScope.mjs')
    expect(scope.env.PERFORMANCE_PR_CONTEXT).toContain('inputs.pr_context')
    expect(workflow.jobs.smoke['runs-on']).toBe('ubuntu-latest')
    expect(workflow.jobs.smoke['timeout-minutes']).toBe(15)
    expect(workflow.permissions).toEqual({ 'contents': 'read', 'pull-requests': 'read' })
    expect(workflow.jobs.smoke.steps.some((step: { run?: string }) => step.run?.includes('full.ts'))).toBe(false)
    expect(workflow.jobs.smoke.steps.find((step: { name?: string }) => step.name === 'Run correctness smoke').if).toContain('steps.scope.outputs.needed')
    expect(workflow.jobs.smoke.steps.find((step: { name?: string }) => step.name === 'Check collector contracts').run).toContain('--config scripts/vitest.config.mjs')
  })

  it('builds published workspace dependencies before collector contracts on a clean checkout', () => {
    const workflow = readWorkflowFixture('ci-performance.yml')
    const steps = workflow.jobs.smoke.steps as Array<{ name?: string, if?: string, run?: string }>
    const installIndex = steps.findIndex(step => step.name === 'Install dependencies')
    const buildIndex = steps.findIndex(step => step.name === 'Build collector contract dependencies')
    const contractsIndex = steps.findIndex(step => step.name === 'Check collector contracts')
    expect(installIndex).toBeGreaterThanOrEqual(0)
    expect(buildIndex).toBeGreaterThan(installIndex)
    expect(contractsIndex).toBeGreaterThan(buildIndex)
    expect(steps[buildIndex]?.run).toBe('pnpm exec turbo run build --filter=weapp-ide-cli...')
    for (const index of [installIndex, buildIndex, contractsIndex]) {
      expect(steps[index]?.if).toBe('steps.scope.outputs.needed == \'true\'')
    }
  })

  it('isolates scheduled full collection, bounds concurrency and always retains failed evidence', async () => {
    const workflow = parse(await readFile(path.join(root, '.github/workflows/nightly-performance.yml'), 'utf8'))
    expect(Object.keys(workflow.on).sort()).toEqual(['schedule', 'workflow_dispatch'])
    expect(workflow.on.schedule[0].cron).toBe('35 19 * * *')
    expect(workflow.on.workflow_dispatch.inputs['main-only']).toMatchObject({ type: 'boolean', default: false })
    expect(workflow.jobs.plan.steps.find((step: { id?: string }) => step.id === 'plan').env.MAIN_ONLY).toContain('inputs.main-only')
    expect(workflow.on.workflow_dispatch.inputs['pr-number'].description).toContain('main only')
    expect(workflow.jobs.plan.needs).toBe('pr-context')
    expect(workflow.jobs.plan.steps.find((step: { id?: string }) => step.id === 'plan').env.PR_CONTEXT_PATH).toBe('.tmp/pr-context/context.json')
    expect(workflow.jobs.plan.if).toContain('github.event.repository.default_branch')
    expect(workflow.jobs.collect.strategy).toMatchObject({ 'fail-fast': false, 'max-parallel': 27 })
    expect(workflow.jobs.collect['timeout-minutes']).toBe(180)
    expect(workflow.jobs.collect.permissions).toEqual({ contents: 'read' })
    const steps = workflow.jobs.collect.steps
    expect(steps.filter((s: { uses?: string }) => s.uses?.startsWith('actions/checkout')).every((s: { with: Record<string, unknown> }) => s.with['persist-credentials'] === false)).toBe(true)
    expect(steps.at(-1).if).toBe('always()')
    expect(steps.at(-1).with['if-no-files-found']).toBe('error')
    expect(workflow.jobs.summary.if).toContain('always()')
  })

  it('resolves pnpm from the checked-out packageManager instead of a second version pin', async () => {
    for (const [file, job, manifest, action] of [
      ['ci-performance.yml', 'smoke', 'package.json', './.tmp/pr-driver/.github/actions/setup-node-pnpm'],
      ['nightly-performance.yml', 'collect', 'driver/package.json', './driver/.github/actions/setup-node-pnpm'],
      ['candidate-performance.yml', 'collect', 'driver/package.json', './driver/.github/actions/setup-node-pnpm'],
      ['wevu-runtime-size.yml', 'measure', 'head/package.json', './.tmp/pr-validation-driver/.github/actions/setup-node-pnpm'],
    ]) {
      const workflow = readWorkflowFixture(file!)
      const setup = workflow.jobs[job!].steps.find((step: { uses?: string }) => step.uses === action)
      expect(setup.with?.version).toBeUndefined()
      expect(setup.with?.['package-json-file'] ?? 'package.json').toBe(manifest)
      expect(setup.with).toMatchObject({ 'install-dependencies': 'false', 'freeze-toolchain': 'false' })
    }
  })

  it.each(['nightly-performance.yml', 'candidate-performance.yml'])('builds the trusted Windows cleanup tool before any collector in %s', async (file) => {
    const workflow = readWorkflowFixture(file)
    const steps = workflow.jobs.collect.steps as Array<{ 'name'?: string, 'if'?: string, 'run'?: string, 'working-directory'?: string }>
    const installIndex = steps.findIndex(step => step.name === 'Install trusted driver dependencies')
    const buildIndex = steps.findIndex(step => step.name === 'Build trusted Windows E2E cleanup tool')
    const collectIndex = steps.findIndex(step => step.name === 'Collect paired shard')
    expect(installIndex).toBeGreaterThanOrEqual(0)
    const prepareIndex = steps.findIndex(step => step.name === 'Prepare trusted Windows driver dependencies')
    const { command, args } = createBenchmarkRunnerPreparationCommand()
    expect(prepareIndex).toBeGreaterThan(installIndex)
    expect(steps[prepareIndex]).toMatchObject({
      'if': 'runner.os == \'Windows\'',
      'working-directory': 'driver',
      'run': [command, ...args.slice(0, -1), 'run', 'build', '--no-dts'].join(' '),
    })
    expect(buildIndex).toBeGreaterThan(prepareIndex)
    expect(buildIndex).toBeLessThan(collectIndex)
    expect(steps[buildIndex]).toEqual({
      'name': 'Build trusted Windows E2E cleanup tool',
      'if': 'runner.os == \'Windows\'',
      'working-directory': 'driver',
      'run': 'pnpm e2e:build-tools',
    })
    expect(steps[collectIndex]?.run).toBe('pnpm exec tsx scripts/performanceGate/full.ts')
    expect(steps[collectIndex]?.['working-directory']).toBe('driver')
  })

  it('collects an explicitly selected candidate once and keeps tokens outside measured jobs', async () => {
    const workflow = parse(await readFile(path.join(root, '.github/workflows/candidate-performance.yml'), 'utf8'))
    const nightly = parse(await readFile(path.join(root, '.github/workflows/nightly-performance.yml'), 'utf8'))
    expect(workflow.name).toBe('Candidate Performance')
    expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch'])
    expect(workflow.on.push.tags).toEqual(['codex/performance-candidate/*'])
    expect(workflow.on.workflow_dispatch.inputs['candidate-sha']).toMatchObject({ type: 'string', required: true })
    expect(workflow.concurrency).toEqual(nightly.concurrency)
    expect(workflow.concurrency['cancel-in-progress']).toBe(false)
    expect(workflow.permissions).toEqual({ contents: 'read' })
    const plan = workflow.jobs.plan
    expect(plan.permissions).toEqual({ contents: 'read', statuses: 'write' })
    const freeze = plan.steps.find((step: { id?: string }) => step.id === 'plan')
    expect(freeze.env.CANDIDATE_SHA).toContain('inputs.candidate-sha || github.sha')
    expect(freeze.run).toBe('node scripts/performanceGate/candidate.mjs plan')
    const collect = workflow.jobs.collect
    expect(collect.if).toContain('github.run_attempt == 1')
    expect(collect.strategy).toMatchObject({ 'fail-fast': false, 'max-parallel': 27 })
    expect(collect.permissions).toEqual({ contents: 'read' })
    expect(collect.steps.some((step: { env?: Record<string, unknown> }) => Object.keys(step.env ?? {}).some(key => /TOKEN|SECRET/.test(key)))).toBe(false)
    for (const job of Object.values(workflow.jobs) as Array<{ steps: Array<{ uses?: string, with?: Record<string, unknown> }> }>) {
      const checkouts = job.steps.filter(step => step.uses?.startsWith('actions/checkout@'))
      expect(checkouts.every(step => step.with?.['persist-credentials'] === false)).toBe(true)
      expect(checkouts.every(step => /^\$\{\{ (?:github\.sha|matrix\.(?:headSha|baselineSha)) \}\}$/.test(String(step.with?.ref)))).toBe(true)
    }
    expect(collect.steps.at(-1)).toMatchObject({ if: 'always()', with: { 'if-no-files-found': 'error', 'retention-days': 90 } })
    const summary = workflow.jobs.summary
    expect(summary.if).toBe('always() && needs.plan.result == \'success\'')
    expect(summary.permissions).toEqual({ actions: 'read', contents: 'read', statuses: 'write' })
    expect(summary.steps.find((step: { run?: string }) => step.run?.endsWith('aggregate.mjs'))).toBeDefined()
    const restore = summary.steps.find((step: { name?: string }) => step.name === 'Restore original evidence for a reused success')
    expect(restore.if).toBe('needs.plan.outputs.previous_run_id != \'\'')
    expect(restore.with).toMatchObject({ pattern: 'performance-*', path: 'performance-artifacts/previous' })
    expect(restore.with['run-id']).toContain('needs.plan.outputs.previous_run_id')
    expect(restore.with['github-token']).toContain('secrets.GITHUB_TOKEN')
    expect(restore.with['merge-multiple'] ?? false).toBe(false)
    expect(summary.steps.find((step: { run?: string }) => step.run?.endsWith('candidate.mjs publish')).if).toBe('always()')
    expect(summary.steps.at(-1)).toMatchObject({ if: 'always()', with: { 'if-no-files-found': 'error', 'retention-days': 90 } })
  })

  it('uses trusted workflow_run permissions and both source workflows', async () => {
    const workflow = parse(await readFile(path.join(root, '.github/workflows/ci-pr-status.yml'), 'utf8'))
    expect(workflow.on.workflow_run.workflows).toEqual(['CI', 'CI Policy', 'CI E2E', 'Create Weapp Vite Smoke', 'Acceptance HTTP', 'Acceptance and Agent', 'Dimina Web Experiment', 'Vite Host Consumer', 'VSCode Extension CI', 'Tutorial E2E', 'Deploy Website', 'Native Addon Correctness', 'Performance Smoke', 'Wevu Runtime Size', 'Nightly Performance', 'CI Performance', 'PR CI'])
    expect(workflow.permissions).toMatchObject({ 'actions': 'read', 'contents': 'read', 'pull-requests': 'read', 'statuses': 'write' })
    expect(Object.keys(workflow.jobs)).toEqual(['report', 'performance'])
    expect((workflow.jobs.performance.steps as Array<{ name?: string }>).some(step => step.name === 'Check out trusted reporting scripts')).toBe(true)
    const checkout = workflow.jobs.performance.steps.find((step: { name?: string }) => step.name === 'Check out trusted reporting scripts')
    expect(checkout.with.ref).toContain('github.event.repository.default_branch')
  })

  it('downloads optional smoke evidence into its own stable directory', async () => {
    const workflow = parse(await readFile(path.join(root, '.github/workflows/ci-pr-status.yml'), 'utf8'))
    const gateRunId = `\${{ github.event.workflow_run.id }}`
    const downloads = workflow.jobs.performance.steps.filter((step: { uses?: string, with: Record<string, string> }) => step.uses?.startsWith('actions/download-artifact@') && step.with['run-id'] === gateRunId)
    expect(downloads).toHaveLength(3)
    expect(downloads.find((step: { with: { name?: string } }) => step.with.name === 'pr-context').with.path).toBe('performance-artifacts/pr-context')
    const smoke = downloads.find((step: { with: { pattern: string } }) => step.with.pattern === 'performance-smoke-report')
    expect(smoke.if).toBe('github.event.workflow_run.name == \'Performance Smoke\'')
    expect(smoke.with).toMatchObject({
      path: 'performance-artifacts/performance-smoke-report',
    })
    expect(smoke.with['run-id']).toContain('github.event.workflow_run.id')
    // name 会在缺失 artifact 时失败，无法报告无需冒烟和采集失败的运行。
    expect(smoke.with.name).toBeUndefined()
    const nightly = downloads.find((step: { with: { pattern: string } }) => step.with.pattern === 'performance-*')
    expect(nightly.if).toBe('github.event.workflow_run.name == \'Nightly Performance\'')
    expect(nightly.with.path).toBe('performance-artifacts')
    expect(nightly.with['merge-multiple'] ?? false).toBe(false)
  })

  it('publishes the complete matrix and a compatibility artifact from the same measurement', async () => {
    const workflow = readWorkflowFixture('wevu-runtime-size.yml')
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch'])
    expect(workflow.jobs.measure.needs).toBeUndefined()
    // 冻结计划已选中的发布 PR 也必须实际测量，否则最终裁决会因 skipped 失败。
    expect(workflow.jobs.measure.if).toBe(expression('!cancelled() && fromJSON(inputs.pr_context).isPr'))
    expect(workflow.jobs.measure.steps[0].with.ref).toContain('fromJSON(inputs.pr_context).headSha')
    expect(workflow.jobs.measure.steps[1].with.ref).toContain('fromJSON(inputs.pr_context).baseSha')
    const driver = workflow.jobs.measure.steps.find((step: { name?: string }) => step.name === 'Check out frozen validation driver independently of the PR head')
    expect(driver.with.ref).toContain('github.sha')
    expect(driver.with['persist-credentials']).toBe(false)
    const validate = workflow.jobs.measure.steps.find((step: { name?: string }) => step.name === 'Validate frozen head using the approved merge driver')
    expect(validate.uses).toBe('./.tmp/pr-validation-driver/.github/actions/verify-frozen-job-context')
    expect(validate.with).toMatchObject({ 'profile': 'wevu-runtime-size', 'working-directory': 'head' })
    expect(workflow.jobs.measure.steps.indexOf(validate)).toBeGreaterThan(workflow.jobs.measure.steps.indexOf(driver))
    const measure = workflow.jobs.measure.steps.find((step: { name?: string }) => step.name === 'Measure head and baseline')
    expect(measure.run).toContain('--root=../baseline')
    expect(measure.run).toContain('--artifact-json=../runtime-size-artifact/report-full.json')
    expect(measure.run).toContain('--legacy-artifact-json=../runtime-size-artifact/report.json')
    expect(measure.run).toContain('--github-summary')
    expect(measure.run).toContain('--check')
  })
})
