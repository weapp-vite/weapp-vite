import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { expression, readWorkflowFixture } from '../workflowFixture.mjs'

const workflows = [
  'ci.yml',
  'ci-policy.yml',
  'ci-e2e.yml',
  'ci-create-weapp-vite.yml',
  'ci-acceptance-http.yml',
  'ci-acceptance.yml',
  'ci-dimina.yml',
  'ci-vite-host-consumer.yml',
  'ci-vscode-extension.yml',
  'ci-tutorial-e2e.yml',
  'deploy-website.yml',
  'native-addon-correctness.yml',
  'ci-performance.yml',
  'wevu-runtime-size.yml',
]
const workflowRoot = path.resolve(import.meta.dirname, '../../.github/workflows')
const readWorkflow = async name => parse(await readFile(path.join(workflowRoot, name), 'utf8'))

describe('manual PR workflow entry points', () => {
  it('has one native validation entry and separately approved intent generation', async () => {
    for (const name of await readdir(workflowRoot)) {
      if (!name.endsWith('.yml')) {
        continue
      }
      const workflow = await readWorkflow(name)
      expect(Boolean(workflow.on.pull_request), name).toBe(['ci-pr.yml', 'ci-pr-close.yml'].includes(name))
      if (name === 'ci-pr.yml') {
        expect(workflow.on).not.toHaveProperty('pull_request_target')
        expect(workflow.on.workflow_dispatch.inputs).toEqual(Object.fromEntries(['pr-number', 'head-sha', 'base-sha', 'merge-sha'].map(input => [input, { required: true, type: 'string' }])))
      }
      else if (name === 'ci-pr-close.yml') {
        expect(workflow.on.pull_request).toEqual({ types: ['closed'] })
        expect(workflow.on).not.toHaveProperty('pull_request_target')
        expect(workflow.permissions).toEqual({})
        expect(Object.keys(workflow.jobs)).toEqual(['close'])
        expect(workflow.jobs.close.environment).toBeUndefined()
        expect(workflow.jobs.close.steps.every(step => !step.uses?.startsWith('actions/checkout@'))).toBe(true)
      }
      else if (name === 'release-intent-auto.yml') {
        expect(workflow.on).not.toHaveProperty('pull_request_target')
        expect(workflow.on.workflow_dispatch.inputs.pullRequest).toMatchObject({ required: true, type: 'number' })
        for (const [jobName, job] of Object.entries(workflow.jobs)) {
          if (jobName === 'toolchain') {
            expect(job.uses).toBe('./.github/workflows/reusable-repoctl-toolchain.yml')
            continue
          }
          expect(job.environment).toBe('pr-ci-approval')
          expect(job.steps.every(step => !step.uses?.startsWith('actions/checkout@'))).toBe(true)
        }
      }
      else {
        expect(workflow.on, name).not.toHaveProperty('pull_request_target')
      }
    }
  })

  it.each(workflows)('%s resolves an explicit PR before running its checks', async (name) => {
    const workflow = await readWorkflow(name)
    expect(workflow.on.workflow_dispatch.inputs['pr-number']).toMatchObject({ type: 'string', required: false })
    expect(workflow.permissions['pull-requests']).toBe('read')
    expect(workflow.jobs['pr-context']).toMatchObject({
      uses: './.github/workflows/reusable-pr-context.yml',
      with: { pr_number: expression('inputs.pr-number || \'\'') },
      permissions: { 'contents': 'read', 'pull-requests': 'read', 'actions': 'read', 'statuses': 'write' },
    })
    expect(workflow.concurrency.group).toContain('inputs.pr-number')
    for (const [jobName, job] of Object.entries(workflow.jobs)) {
      if (jobName === 'pr-context') {
        continue
      }
      expect(job.permissions?.statuses, `${name}/${jobName} status permission`).not.toBe('write')
      expect([job.needs].flat(), `${name}/${jobName} needs`).toContain('pr-context')
      expect(job.if, `${name}/${jobName} scope`).toContain('needs.pr-context.outputs.should_run == \'true\'')
      if (job.uses === './.github/workflows/reusable-node-command.yml') {
        expect(job.with).toMatchObject({
          checkout_ref: expression('needs.pr-context.outputs.checkout_sha'),
          base_sha: expression('needs.pr-context.outputs.base_sha'),
          head_sha: expression('needs.pr-context.outputs.head_sha'),
          pr_number: expression('needs.pr-context.outputs.pr_number'),
        })
      }
      for (const step of job.steps ?? []) {
        if (step.uses?.startsWith('actions/checkout@')) {
          if (step.with?.path === '.tmp/pr-driver') {
            expect(step.with.ref).toBe(expression('github.sha'))
            expect(step.with['persist-credentials']).toBe(false)
            continue
          }
          // 冻结检查只能检出上下文里的 checkout/head/base SHA，不能退回触发引用；内联任务直接读取冻结 JSON。
          expect(step.with?.ref, `${name}/${jobName} checkout`)
            .toMatch(/needs\.pr-context\.outputs\.(?:pr_context\)\.(?:checkoutSha|headSha|baseSha)|checkout_sha|head_sha|base_sha)/u)
          expect(step.with?.['persist-credentials']).toBe(false)
        }
      }
    }
  })

  it('isolates state writes in trusted resolver and completion reporter jobs', async () => {
    const resolver = await readWorkflow('reusable-pr-context.yml')
    const checkout = resolver.jobs.resolve.steps.find(step => step.uses?.startsWith('actions/checkout@'))
    expect(checkout.with.ref).toBe(expression('github.event.repository.default_branch'))
    expect(checkout.with['persist-credentials']).toBe(false)
    expect(resolver.jobs.resolve.steps.find(step => step.uses === './.github/actions/setup-node').with['node-version']).toBe('lts')
    expect(resolver.permissions.statuses).toBe('write')
    const pending = resolver.jobs.resolve.steps.find(step => step.name === 'Publish manual PR status')
    expect(pending.if).toContain('always()')
    expect(pending.if).toContain('context_available')
    const report = await readWorkflow('ci-pr-status.yml')
    expect(report.on.workflow_run.types).toEqual(['completed'])
    for (const name of [...workflows, 'nightly-performance.yml']) {
      expect(report.on.workflow_run.workflows).toContain((await readWorkflow(name)).name)
      expect((await readWorkflow(name)).permissions.statuses).not.toBe('write')
    }
    expect(report.permissions.statuses).toBe('write')
    expect(report.jobs.report.if).toContain('head_repository.full_name == github.repository')
    expect(report.jobs.report.steps.find(step => step.uses?.startsWith('actions/checkout@')).with.ref)
      .toBe(expression('github.event.repository.default_branch'))
    expect(report.jobs.report.steps.find(step => step.uses === './.github/actions/setup-node').with['node-version']).toBe('lts')
  })

  it('keeps manual status identities aligned with the profile registry', async () => {
    const { profiles } = JSON.parse(await readFile(path.resolve(import.meta.dirname, '../../.github/pr-checks.json'), 'utf8'))
    const identities = new Map()
    for (const [profile, entry] of Object.entries(profiles)) {
      const workflow = await readWorkflow(`${profile}.yml`)
      expect(workflow.name, profile).toBe(entry.name)
      expect(identities.has(workflow.name), workflow.name).toBe(false)
      identities.set(workflow.name, `${profile}.yml`)
    }
    expect((await readWorkflow('nightly-performance.yml')).name).toBe('Nightly Performance')
  })

  it('keeps the manual status workflow list aligned with the profile registry', async () => {
    const report = await readWorkflow('ci-pr-status.yml')
    const { profiles: declared } = JSON.parse(await readFile(path.resolve(import.meta.dirname, '../../.github/pr-checks.json'), 'utf8'))
    const prProfiles = Object.fromEntries(Object.entries(declared).filter(([, entry]) => entry?.pr !== false))
    expect(new Set(report.on.workflow_run.workflows)).toEqual(new Set([...Object.values(prProfiles).map(entry => entry.name), 'Dimina Web Experiment', 'Nightly Performance', 'CI Performance', 'PR CI']))
  })

  it('retains scheduled checks and production push triggers', async () => {
    for (const name of ['ci.yml', 'ci-policy.yml', 'ci-e2e.yml', 'ci-tutorial-e2e.yml', 'ci-create-weapp-vite.yml', 'ci-vite-host-consumer.yml', 'nightly-performance.yml']) {
      expect((await readWorkflow(name)).on.schedule, name).toHaveLength(1)
    }
    expect((await readWorkflow('ci-vite-host-consumer.yml')).jobs['pr-context'].if).toBe(expression(`github.repository == 'weapp-vite/weapp-vite' || github.event_name != 'schedule'`))
    expect((await readWorkflow('deploy-website.yml')).on).not.toHaveProperty('push')
    expect((await readWorkflow('repoctl-docs.yml')).on.push.branches).toEqual(['main'])
    expect((await readWorkflow('release.yml')).on.push.branches).toContain('main')
    expect((await readWorkflow('ci-dimina.yml')).on.schedule).toHaveLength(1)
    expect((await readWorkflow('ci-dimina.yml')).on).not.toHaveProperty('push')
  })

  it('preserves PR profiles while standalone checks keep their existing matrices', async () => {
    const ci = readWorkflowFixture('ci.yml')
    const build = ci.jobs.build
    expect(build.if).toBe(expression(`!cancelled() && !(fromJSON(inputs.pr_context).isPr && startsWith(fromJSON(inputs.pr_context).headRef, 'release/pnpm-version'))`))
    expect(build.strategy.matrix.include).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.quality'))
    expect(ci.jobs['build-release-pr'].strategy).toBeUndefined()
    expect(ci.jobs['build-release-pr'].with).toMatchObject({ run_types: false, run_coverage: true })
    expect(ci.jobs['build-pr']).toBeUndefined()
    expect(ci.jobs['build-full']).toBeUndefined()
    const tutorial = readWorkflowFixture('ci-tutorial-e2e.yml')
    expect(tutorial.jobs['tutorial-e2e'].strategy.matrix.source).toContain(`fromJSON(fromJSON(inputs.pr_context).isPr && '["workspace"]'`)
  })

  it('keeps manual and PR website validation free of deployment credentials', async () => {
    const workflow = readWorkflowFixture('deploy-website.yml')
    const steps = workflow.jobs.website.steps
    expect(steps.some(step => step.name === 'Deploy website to Cloudflare')).toBe(false)
    expect(JSON.stringify(steps)).not.toContain('secrets.CLOUDFLARE')
    const preview = await readWorkflow('validate-website-preview.yml')
    const previewSteps = preview.jobs.preview.steps
    expect(preview.jobs.preview['continue-on-error']).toBe(true)
    expect(JSON.stringify(previewSteps)).not.toContain('secrets.CLOUDFLARE')
    expect(previewSteps.find(step => step.name === 'Validate Cloudflare deployment without credentials').run)
      .toBe('pnpm --filter website-weapp-vite deploy:preview:dry-run')
    expect(steps.some(step => step.name === 'Validate Cloudflare deployment without credentials')).toBe(false)
  })

  it('resolves candidate identity from the frozen context before using it', async () => {
    const reusable = await readWorkflow('reusable-node-command.yml')
    const job = reusable.jobs.run
    expect(job.env.BUILD_ARTIFACT_EXPECTED_COMMIT).toBe(expression(`fromJSON(inputs.pr_context || '{}').checkoutSha || github.sha`))
    expect(job.env).not.toHaveProperty('GITHUB_BASE_REF')
    // PR 运行不得拿到可写远程缓存令牌，只能使用只读令牌（缺失时退化为本地缓存）。
    expect(job.env.TURBO_TOKEN).toBe(expression(`format('{0}', fromJSON(inputs.pr_context || '{}').prNumber || '') == '' && secrets.TURBO_TOKEN || secrets.TURBO_READ_ONLY_TOKEN || ''`))
    expect(job.env.PR_BASE_SHA).toBe(expression(`fromJSON(inputs.pr_context || '{}').baseSha`))
    expect(job.env.PR_HEAD_REF).toBe(expression(`fromJSON(inputs.pr_context || '{}').headRef`))
    expect(job.env.RESOLVED_PR_NUMBER).toBe(expression(`format('{0}', fromJSON(inputs.pr_context || '{}').prNumber || '')`))
    const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'))
    expect(checkout.with.ref).toBe(expression('env.BUILD_ARTIFACT_EXPECTED_COMMIT'))
    expect(checkout.with['fetch-depth']).toBe(expression('inputs.fetch_depth'))
    const base = job.steps.find(step => step.name === 'Fetch frozen PR base')
    expect(base.if).toBe(`env.PR_BASE_SHA != '' && inputs.fetch_base`)
    const validate = job.steps.find(step => step.name === 'Validate frozen identity in the executing job')
    expect(validate.if).toBe(`inputs.pr_context != ''`)
    expect(validate.with).toEqual({ context: expression('inputs.pr_context'), profile: expression('inputs.pr_profile') })
    const runStep = job.steps.find(step => step.name === 'Run command')
    const command = runStep.run
    expect(command).toContain('export GITHUB_BASE_REF="$PR_BASE_SHA"')
    expect(command.indexOf('export GITHUB_BASE_REF')).toBeLessThan(command.indexOf('node .github/scripts/ci-timing.mjs run main'))
    expect(runStep.env.CI_TIMED_COMMAND).toBe(expression('inputs.main_command'))
    expect(job.steps.find(step => step.uses?.startsWith('codecov/'))).toBeUndefined()
    const manifest = job.steps.find(step => step.name === 'Create workspace build artifact manifest')
    expect(manifest.shell).toBe('bash')
    expect(manifest.run).toContain('export GITHUB_SHA="$BUILD_ARTIFACT_EXPECTED_COMMIT"')
  })
})
