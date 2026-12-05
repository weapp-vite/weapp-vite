import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { readCiToolchain } from '../.github/scripts/ci-toolchain.mjs'
import { consumerContractGroups } from './consumerArtifacts/contracts.mjs'
import { readWorkflowFixture, readWorkflowGraph } from './workflowFixture.mjs'

const ciToolchain = readCiToolchain()
const expression = value => `\${{ ${value} }}`
const systems = [ciToolchain.runners.ubuntu, ciToolchain.runners.windows, expression('fromJSON(inputs.ci_toolchain).runners.macos')]
const read = name => readWorkflowFixture(name)

describe('independent CI preparation with unchanged validation scope', () => {
  it('installs the build actual Node version in every coverage shard and merge', () => {
    const action = parse(readFileSync(new URL('../.github/actions/setup-node-pnpm/action.yml', import.meta.url), 'utf8'))
    const registryRetries = action.runs.steps.find(step => step.name === 'Configure package registry retries')
    expect(registryRetries.run).toContain('npm_config_fetch_retries=5')
    expect(registryRetries.run).toContain('npm_config_fetch_retry_maxtimeout=60000')
    expect(registryRetries.run).toContain('npm_config_fetch_timeout=120000')
    const pnpmSetup = action.runs.steps.find(step => step.uses?.startsWith('pnpm/action-setup@'))
    expect(pnpmSetup.env).toEqual({
      npm_config_fetch_retries: '5',
      npm_config_fetch_retry_factor: '2',
      npm_config_fetch_retry_mintimeout: '1000',
      npm_config_fetch_retry_maxtimeout: '60000',
      npm_config_fetch_timeout: '120000',
    })
    expect(action.runs.steps.indexOf(registryRetries)).toBeLessThan(action.runs.steps.indexOf(pnpmSetup))
    expect(action.runs.steps.indexOf(registryRetries)).toBeLessThan(action.runs.steps.findIndex(step => step.name === 'Install dependencies'))
    const record = action.runs.steps.find(step => step.name === 'Record actual Node version')
    expect(action.outputs['node-version'].value).toBe(`\${{ steps.toolchain.outputs.node-version }}`)
    expect(record.id).toBe('toolchain')
    expect(record.run).toMatch(/'node-version=' \+ process\.versions\.node/)
    expect(record.run).toContain('"$GITHUB_OUTPUT"')

    const command = read('reusable-node-command.yml')
    const setup = command.jobs.run.steps.find(step => step.uses === './.github/actions/setup-node-pnpm')
    expect(setup.id).toBe('toolchain')
    expect(command.jobs.run.outputs.node_version).toBe(`\${{ steps.toolchain.outputs.node-version }}`)
    expect(command.on.workflow_call.outputs.node_version.value).toBe(`\${{ jobs.run.outputs.node_version }}`)

    const quality = read('reusable-quality-platform.yml')
    expect(quality.jobs.build.with.node_version).toBe(`\${{ inputs.node_version }}`)
    expect(quality.jobs.coverage.with.node_version).toBe(`\${{ needs.build.outputs.node_version }}`)
    const mergeSetup = quality.jobs['coverage-merge'].steps.find(step => step.uses === './.github/actions/setup-frozen-job')
    expect(mergeSetup.with['node-version']).toBe(`\${{ needs.build.outputs.node_version }}`)
    expect(mergeSetup.with['install-dependencies']).toBe('false')
  })

  it('preserves quality matrices, lint/type coverage and all four coverage shards', () => {
    const quality = read('validate-ci.yml')
    const build = quality.jobs.build
    const rows = build.strategy.matrix.include
    expect(rows.map(row => [row.os, row['node-version']])).toEqual(systems.map(os => [os, 'lts-1']))
    expect(build.if).toBe(expression(`!cancelled() && !(fromJSON(inputs.pr_context).isPr && startsWith(fromJSON(inputs.pr_context).headRef, 'release/pnpm-version'))`))
    expect(build.strategy['max-parallel']).toBe(expression(`fromJSON(inputs.pr_context).isPr && fromJSON(inputs.ci_toolchain).parallel.macos || fromJSON(inputs.ci_toolchain).parallel.default`))
    expect(rows[0]).toMatchObject({ build_command: 'pnpm build:ci', lint_command: 'pnpm lint', run_coverage: true })
    expect(rows[0].run_types).toBe(expression('fromJSON(inputs.pr_context).isPr'))
    expect(rows[1]).toMatchObject({ build_command: 'pnpm build:ci:windows', run_types: false })
    expect(rows[1].lint_command).toBe(expression(`!fromJSON(inputs.pr_context).isPr && 'pnpm lint:ci:windows' || ''`))
    expect(rows[1].run_coverage).toBe(expression('!fromJSON(inputs.pr_context).isPr'))
    expect(rows[2]).toMatchObject({ build_command: 'pnpm build:ci:macos', run_types: false })
    expect(rows[2].lint_command).toBe(expression(`!fromJSON(inputs.pr_context).isPr && 'pnpm lint' || ''`))
    expect(rows[2].run_coverage).toBe(expression('!fromJSON(inputs.pr_context).isPr'))
    expect(quality.jobs['build-release-pr'].strategy).toBeUndefined()
    expect(quality.jobs['build-release-pr'].with).toMatchObject({
      runs_on: 'ubuntu-latest',
      node_version: 'lts-1',
      build_command: 'pnpm build:ci',
      lint_command: 'pnpm lint',
      run_types: false,
      run_coverage: true,
    })
    expect(build.with).toMatchObject({ run_types: expression('matrix.run_types'), run_coverage: expression('matrix.run_coverage') })
    const child = read('reusable-quality-platform.yml')
    expect(child.jobs.contracts.with.main_command).toContain('scripts/coverageShards scripts/testFixtures scripts/consumerArtifacts')
    expect(child.jobs.lint.if).toContain('inputs.lint_command != \'\'')
    expect(child.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['contracts', 'types', 'coverage']) {
      expect(child.jobs[name].needs).toEqual(['build'])
      expect(child.jobs[name].if).toContain('needs.build.result == \'success\'')
      expect(child.jobs[name].with.consume_build_artifact).toBe(child.jobs.build.with.build_artifact_name)
    }
    expect(child.jobs['coverage-merge'].if).toContain('!cancelled()')
    expect(child.jobs['coverage-merge'].needs).toContain('coverage')
    expect(child.jobs['coverage-merge'].steps.filter(step => step.uses?.startsWith('codecov/'))).toHaveLength(1)
    expect(child.jobs.coverage.with).not.toHaveProperty('upload_codecov')
    expect(child.jobs.types.with.main_command).toBe('node scripts/ciTypes.mjs')
    expect(child.jobs.types.with.build_artifact_scope).toContain('mpcore/packages/simulator')
  })

  it('runs frozen template acceptance offline with Chromium and the complete source denominator', () => {
    const job = read('reusable-quality-platform.yml').jobs['template-corpus']
    expect(job.needs).toEqual(['build'])
    expect(job.if).toContain('inputs.runs_on == \'ubuntu-latest\'')
    expect(job.if).not.toContain('inputs.node_version')
    expect(job.with.install_playwright).toBe(true)
    expect(job.with.build_artifact_scope).toBe('packages/wxml')
    expect(job.with.main_command.trim().split('\n')).toEqual([
      'pnpm corpus:check',
      'pnpm --filter @weapp-vite/wxml test:acceptance',
      'pnpm --filter @weapp-vite/wxml test:coverage',
    ])
    expect(job.with.main_command).not.toMatch(/corpus:(?:collect|generate|discover)/)
  })

  it('prepares platform type declarations before every standalone Weapi compatibility guard', () => {
    const quality = read('validate-ci.yml')
    const guard = quality.jobs['weapi-compat']
    expect(guard.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(guard.with.build_command).toBe('pnpm exec turbo run build --filter=@weapp-core/types...')
    expect(guard.with.consume_build_artifact ?? '').toBe('')
    for (const packageName of ['@weapp-core/api', '@wevu/api']) {
      expect(guard.with.main_command).toContain(`pnpm --filter ${packageName} typecheck`)
      expect(guard.with.main_command).toContain(`pnpm --filter ${packageName} test:types`)
    }

    const steps = read('reusable-node-command.yml').jobs.run.steps
    const prepare = steps.findIndex(step => step.uses === './.github/actions/refresh-workspace-deps')
    const validate = steps.findIndex(step => step.run?.includes(`\${{ inputs.main_command }}`))
    expect(prepare).toBeGreaterThanOrEqual(0)
    expect(validate).toBeGreaterThan(prepare)
    expect(steps[prepare].if).toBe('inputs.build_command != \'\' && inputs.consume_build_artifact == \'\'')
    expect(steps[prepare].with['build-command']).toBe(`\${{ inputs.build_command }}`)
  })

  it('lets each OS consume its own build immediately and requires every planned miniapp shard', () => {
    const outer = read('validate-ci-e2e.yml')
    expect(outer.jobs['miniapp-platform'].strategy.matrix.include.map(row => [row.os, row['node-version']])).toEqual(systems.map(os => [os, 'lts-1']))
    expect(outer.jobs['miniapp-platform'].with.mode).toBe(`\${{ fromJSON(inputs.pr_context).isPr && 'pr' || 'full' }}`)
    const child = read('reusable-miniapp-platform.yml')
    expect(child.jobs.plan.needs).toBeUndefined()
    expect(child.jobs.miniapp.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['simulator-browser', 'ide-dom-headless', 'ide-dom-acceptance-internal', 'miniapp', 'hmr', 'bun-cli']) {
      expect(child.jobs[name].needs).toContain('build')
      expect(child.jobs[name].needs.every(dependency => ['build', 'plan'].includes(dependency))).toBe(true)
      expect(child.jobs[name].with.consume_build_artifact).toBe(child.jobs.build.with.build_artifact_name)
    }
    expect(child.jobs['ide-dom-headless'].with.main_command).toContain('run-e2e-suite.ts ide-dom-headless')
    expect(child.jobs['ide-dom-headless'].with).not.toHaveProperty('checkout_ref')
    expect(child.jobs['ide-dom-headless'].with.e2e_exclude_projects).toBe(`\${{ inputs.exclude_projects }}`)
    expect(child.jobs.aggregate.needs).toEqual(['build', 'plan', 'ide-dom-headless', 'miniapp'])
    expect(child.jobs.aggregate.if).toContain('!cancelled()')
    expect(child.jobs.aggregate.steps.find(step => step.name === 'Verify frozen aggregate bundle and complete original evidence').run).toContain('run-verification-aggregate.mjs --bundle=')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.runs_on')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.node_version')
  })

  it('packs once per OS on Node LTS-1 and retains every consumer host, profile and supported Node version', () => {
    const consumer = read('validate-ci-vite-host-consumer.yml')
    expect(consumer.jobs['consumer-platform'].strategy.matrix.os).toEqual(systems)
    const child = read('reusable-consumer-platform.yml')
    expect(child.jobs.prepare.with.node_version).toBe('lts-1')
    expect(child.jobs.prepare.with.main_command).toBe('node scripts/consumerArtifacts/manifest.mjs pack .cache/node-support-tarballs')
    expect(child.jobs['node-support-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_26) }}`)
    expect(child.jobs['node-support-v2-node-24'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_24) }}`)
    expect(child.jobs['node-support-v2-node-24'].needs).toEqual(['prepare', 'node-support-v2'])
    expect(child.jobs['node-support-aggregate-v2'].needs).toEqual(['prepare', 'node-support-v2', 'node-support-v2-node-24'])
    expect(child.jobs['dependency-compatibility'].strategy.matrix.manager).toEqual(['pnpm', 'npm'])
    expect(child.jobs['consumer-batches-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.consumer_batch_matrix) }}`)
    expect(child.jobs['consumer-batches-v2'].with.consumer_tarballs).toBe('.cache/node-support-tarballs')
    expect(child.jobs['consumer-batches-v2'].with.consume_aux_artifact).toBe(child.jobs.prepare.with.artifact_name)
    expect(Object.keys(consumerContractGroups)).toEqual(['react-host-paths', 'watch-validation', 'route-topology', 'host-paths', 'native-path-controls'])
    expect(Object.values(consumerContractGroups).flat()).toHaveLength(17)
  })

  it('freezes the single consumer topology and validates actual jobs, single installs and strict aggregate evidence', () => {
    const consumer = read('reusable-consumer-platform.yml')
    expect(consumer.on.workflow_call.inputs.verification_topology).toBeUndefined()
    expect(consumer.jobs['pr-context']).toBeUndefined()
    expect(consumer.jobs.prepare.with.resolve_node_support).toBe(true)
    expect(consumer.jobs['consumer-batches-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.consumer_batch_matrix) }}`)
    expect(consumer.jobs['node-support-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_26) }}`)
    expect(consumer.jobs['node-support-v2-node-24'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_24) }}`)
    const support = parse(readFileSync(new URL('../.github/actions/run-consumer-node-support-v2/action.yml', import.meta.url), 'utf8'))
    expect(support.runs.using).toBe('composite')
    expect(support.runs.steps.find(step => step.uses === './.github/actions/verify-consumer-node-support')?.with).toEqual({ node_version: `\${{ inputs.node_version }}` })
    expect(support.runs.steps.find(step => step.name?.startsWith('Require consumer')).run).toContain('nodeSupport/index.mjs record')
    for (const [plan, frozen] of [['node-support-v2', 'node-support-v2-node-24']]) {
      expect(consumer.jobs[frozen].steps).toEqual(consumer.jobs[plan].steps)
      expect(consumer.jobs[frozen].env).toEqual(consumer.jobs[plan].env)
      expect(consumer.jobs[frozen]['max-parallel']).toBe(consumer.jobs[plan]['max-parallel'])
      expect(consumer.jobs[frozen].strategy['fail-fast']).toBe(consumer.jobs[plan].strategy['fail-fast'])
    }
    for (const name of ['node-support-aggregate-v2', 'consumer-aggregate-v2']) {
      const job = consumer.jobs[name]
      expect(job.if).toContain('!cancelled()')
      expect(job.steps.some(step => step.uses === './.github/actions/setup-node-pnpm' || step.run?.includes('pnpm install'))).toBe(false)
      expect(job.steps.some(step => step.uses === './.github/actions/verify-frozen-job-context')).toBe(true)
      expect(job.steps.find(step => step.name?.startsWith('Aggregate immutable')).run).toContain('/aggregate.mjs')
    }
    const miniapp = read('reusable-miniapp-platform.yml')
    expect(miniapp.jobs.plan.steps.find(step => step.name === 'Freeze dependency-free aggregate runners tied to each plan').run.match(/aggregateBundle\.ts/gu)).toHaveLength(2)
    const aggregateJob = miniapp.jobs.aggregate
    expect(aggregateJob.strategy.matrix.include.map(row => [row.label, row.plan, row.artifact_path])).toEqual([
      ['miniapp task', 'plan.json', '.tmp/verification-aggregate'],
      ['headless DOM case', 'ide-dom-headless.json', '.tmp/ide-dom-headless-aggregate'],
    ])
    const aggregateSteps = aggregateJob.steps
    expect(aggregateSteps.find(step => step.uses === './.github/actions/setup-frozen-job').with['install-dependencies']).toBe('false')
    const aggregate = aggregateSteps.find(step => step.name === 'Verify frozen aggregate bundle and complete original evidence')
    expect(aggregate.run).toContain('run-verification-aggregate.mjs')
    expect(aggregate.run).toContain(`--bundle=.tmp/verification-plan/\${{ matrix.bundle }}`)
    expect(aggregate.run).toContain(`--plan=.tmp/verification-plan/\${{ matrix.plan }}`)
    expect(aggregate.run).toContain('--sha="$BUILD_ARTIFACT_EXPECTED_COMMIT"')
  })

  it('verifies identical consumer provenance after either local packing or artifact restore', () => {
    const steps = read('reusable-node-command.yml').jobs.run.steps
    const pack = steps.findIndex(step => step.name === 'Pack local consumer archives with common immutable provenance')
    const verify = steps.findIndex(step => step.name === 'Verify immutable consumer archives')
    const build = steps.findIndex(step => step.uses === './.github/actions/refresh-workspace-deps')
    const restore = steps.findIndex(step => step.name === 'Download auxiliary verification artifact')
    expect(pack).toBeGreaterThan(build)
    expect(pack).toBeGreaterThan(restore)
    expect(verify).toBeGreaterThan(pack)
    expect(steps[pack].if).toBe('inputs.consumer_tarballs != \'\' && inputs.consume_aux_artifact == \'\'')
    expect(steps[verify].if).toBe('inputs.consumer_tarballs != \'\'')
    expect(steps[pack].run).toContain('scripts/consumerArtifacts/manifest.mjs pack')
    expect(steps[verify].run).toContain('scripts/consumerArtifacts/manifest.mjs verify')
    expect(steps[pack]['continue-on-error']).toBeUndefined()
    expect(steps[verify]['continue-on-error']).toBeUndefined()
  })

  it('keeps every nested candidate workflow read-only and protects cancellation evidence', () => {
    for (const workflow of readWorkflowGraph('ci-pr.yml').values()) {
      expect(Object.values(workflow.permissions ?? {}).every(permission => permission === 'read')).toBe(true)
      for (const job of Object.values(workflow.jobs)) {
        expect(Object.values(job.permissions ?? {}).every(permission => permission === 'read')).toBe(true)
        for (const step of job.steps ?? []) {
          if (step.uses?.startsWith('actions/upload-artifact@') && step.if) {
            expect(step.if).not.toContain('always()')
          }
        }
      }
    }
  })
})
