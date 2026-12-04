import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { readCiToolchain } from '../.github/scripts/ci-toolchain.mjs'
import { consumerContractGroups } from './consumerArtifacts/contracts.mjs'
import { readVerificationTopologyVariant, readWorkflowFixture, readWorkflowGraph } from './workflowFixture.mjs'

const ciToolchain = readCiToolchain()
const expression = value => `\${{ ${value} }}`
const systems = [ciToolchain.runners.ubuntu, ciToolchain.runners.windows, expression('fromJSON(inputs.ci_toolchain).runners.macos')]
const ciNode = expression('fromJSON(inputs.ci_toolchain).node.ci')
const supportMajors = ciToolchain.node.supportMajors.map((_, index) => expression(`fromJSON(inputs.ci_toolchain).node.supportMajors[${index}]`))
const minimumNodes = ciToolchain.node.supportMajors.map(major => expression(`fromJSON(inputs.ci_toolchain).node.minimum['${major}']`))
const nodeSupportMatrix = [...minimumNodes, ...supportMajors]
const read = name => readWorkflowFixture(name)
const baseline = readVerificationTopologyVariant() === 'baseline'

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
    const mergeSetup = quality.jobs['coverage-merge'].steps.find(step => step.uses === './.github/actions/setup-node-pnpm')
    expect(mergeSetup.with['node-version']).toBe(`\${{ needs.build.outputs.node_version }}`)
  })

  it('preserves quality matrices, lint/type coverage and all four coverage shards', () => {
    const quality = read('validate-ci.yml')
    if (baseline) {
      const rows = quality.jobs['build-pr'].strategy.matrix.include
      expect(rows.map(row => [row.os, row['node-version']])).toEqual([
        ['ubuntu-latest', 22],
        ['ubuntu-latest', 24],
        ['windows-latest', 22],
        [systems[2], supportMajors[0]],
      ])
      expect(rows.map(row => row.main_command.trim().split('\n').slice(0, 2))).toEqual([
        ['pnpm lint', 'pnpm build:ci'],
        ['pnpm build:pkgs:ci', 'pnpm test:types'],
        ['pnpm build:ci:windows', 'pnpm test:dependency-contracts'],
        ['pnpm build:ci:macos', 'pnpm test:dependency-contracts'],
      ])
      expect(rows.every(row => row.main_command.includes('pnpm test:dependency-contracts'))).toBe(true)
      expect(rows[0].main_command).toContain('pnpm test:coverage')
      expect(rows[1].main_command).toContain('scripts/coverageShards scripts/consumerArtifacts')
      for (const name of ['build-pr', 'build-release-pr', 'build-full']) {
        expect(quality.jobs[name].uses).toBe('./.github/workflows/reusable-node-command.yml')
        expect(quality.jobs[name].with.verification_telemetry).toBe(true)
      }
      expect(quality.jobs['build-release-pr'].strategy.matrix.include).toHaveLength(2)
      expect(quality.jobs['build-full'].strategy.matrix.include).toHaveLength(6)
    }
    else {
      expect(quality.jobs['build-pr'].strategy.matrix.include.map(row => [row.os, row['node-version'], row.run_types, row.run_coverage])).toEqual([
        ['ubuntu-latest', 24, false, true],
        ['ubuntu-latest', 24, true, false],
        ['windows-latest', 24, false, false],
        [systems[2], supportMajors[0], false, false],
      ])
      expect(quality.jobs['build-pr'].strategy.matrix.include[1].build_command).toBe('pnpm build:pkgs:ci')
      expect(quality.jobs['build-release-pr'].strategy.matrix.include).toHaveLength(1)
      expect(quality.jobs['build-full'].strategy.matrix.include).toHaveLength(3)
      for (const name of ['build-release-pr', 'build-full']) {
        expect(quality.jobs[name].strategy.matrix.include.every(row => row.run_coverage && row.lint_command)).toBe(true)
      }
    }
    const child = read('reusable-quality-platform.yml')
    if (!baseline) {
      expect(child.jobs.contracts.with.main_command).toContain('scripts/coverageShards scripts/testFixtures scripts/consumerArtifacts')
    }
    expect(child.jobs.lint.needs).toBe('pr-context')
    expect(child.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['contracts', 'types', 'coverage']) {
      expect(child.jobs[name].needs).toEqual(['pr-context', 'build'])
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
    expect(job.needs).toEqual(['pr-context', 'build'])
    expect(job.if).toContain('inputs.runs_on == \'ubuntu-latest\'')
    expect(job.if).toContain('inputs.node_version == \'24\'')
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
    for (const name of ['weapi-compat-pr', 'weapi-compat-full']) {
      const guard = quality.jobs[name]
      expect(guard.uses).toBe('./.github/workflows/reusable-node-command.yml')
      expect(guard.with.build_command).toBe('pnpm exec turbo run build --filter=@weapp-core/types...')
      expect(guard.with.consume_build_artifact ?? '').toBe('')
      for (const packageName of ['@weapp-core/api', '@wevu/api']) {
        expect(guard.with.main_command).toContain(`pnpm --filter ${packageName} typecheck`)
        expect(guard.with.main_command).toContain(`pnpm --filter ${packageName} test:types`)
      }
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
    if (baseline) {
      expect(outer.jobs['miniapp-e2e-build-pr'].strategy.matrix.include.map(row => row.os)).toEqual(systems)
      expect(outer.jobs['miniapp-e2e-ci-pr'].strategy.matrix.include.map(row => row.os)).toEqual(systems)
      expect(outer.jobs['miniapp-e2e-ci-pr'].with.main_command).toContain('pnpm e2e:ci:pr')
      expect(outer.jobs['miniapp-e2e-build-full'].strategy.matrix.include).toHaveLength(6)
      expect(outer.jobs['miniapp-e2e-ci-full'].strategy.matrix).toEqual({ 'os': systems, 'node-version': [22, 24], 'shard': [1, 2, 3, 4] })
      for (const name of ['simulator-browser', 'ide-dom-headless', 'ide-dom-acceptance-internal', 'bun-cli']) {
        expect(outer.jobs[name].needs).toContain('miniapp-e2e-build-pr')
        expect(outer.jobs[name].needs).toContain('miniapp-e2e-build-full')
        expect(outer.jobs[name].with.consume_build_artifact).toContain('miniapp-')
      }
      expect(outer.jobs['miniapp-hmr-ci-pr'].strategy.matrix.include.map(row => row.os)).toEqual(['ubuntu-latest'])
      expect(outer.jobs['miniapp-hmr-ci-full'].strategy.matrix.include).toHaveLength(6)
    }
    else {
      expect(outer.jobs['miniapp-platform-pr'].strategy.matrix.include.map(row => [row.os, row['node-version']])).toEqual(systems.map(os => [os, 24]))
      expect(outer.jobs['miniapp-platform-full'].strategy.matrix.include.map(row => [row.os, row['node-version']])).toEqual(systems.map(os => [os, 24]))
    }
    const child = read('reusable-miniapp-platform.yml')
    expect(child.jobs.plan.needs).toBe('pr-context')
    expect(child.jobs.miniapp.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['simulator-browser', 'ide-dom-headless', 'ide-dom-acceptance-internal', 'miniapp', 'hmr', 'bun-cli']) {
      expect(child.jobs[name].needs).toContain('build')
      expect(child.jobs[name].needs.every(dependency => ['pr-context', 'build', 'plan'].includes(dependency))).toBe(true)
      expect(child.jobs[name].with.consume_build_artifact).toBe(child.jobs.build.with.build_artifact_name)
    }
    expect(child.jobs['ide-dom-headless'].with.main_command).toContain('run-e2e-suite.ts ide-dom-headless')
    expect(child.jobs['ide-dom-headless'].with.checkout_ref).toContain('inputs.verification_topology == \'optimized-v2\' && fromJSON(inputs.pr_context).checkoutSha')
    expect(child.jobs['ide-dom-headless'].with.checkout_ref).toContain('needs.pr-context.outputs.checkout_sha')
    expect(child.jobs['ide-dom-headless'].with.e2e_exclude_projects).toBe(`\${{ inputs.exclude_projects }}`)
    expect(child.jobs.aggregate.needs).toEqual(['pr-context', 'build', 'plan', 'miniapp'])
    expect(child.jobs.aggregate.if).toContain('!cancelled()')
    expect(child.jobs.aggregate.steps.find(step => step.name === 'Validate complete suite inventory').run).toContain('cli.ts aggregate --plan=')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.runs_on')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.node_version')
  })

  it('packs once per OS on Node24 and retains every consumer host, profile and supported Node version', () => {
    const consumer = read('validate-ci-vite-host-consumer.yml')
    if (baseline) {
      expect(consumer.jobs['node-support'].strategy.matrix).toEqual({ os: systems, node: nodeSupportMatrix })
      expect(consumer.jobs['dependency-compatibility'].strategy.matrix).toEqual({ os: systems, manager: ['pnpm', 'npm'] })
      for (const [name, files] of Object.entries(consumerContractGroups)) {
        const job = consumer.jobs[name]
        expect(job.strategy.matrix.os).toEqual(systems)
        for (const file of files) {
          expect(job.with.main_command).toContain(file.replace('packages/weapp-vite/', ''))
        }
      }
      expect(consumer.jobs['node-support'].steps.find(step => step.name === 'Pack candidates before switching to the consumer runtime').run).toBe('node scripts/consumerArtifacts/manifest.mjs pack .cache/node-support-tarballs')
      for (const name of ['consumer', 'dependency-compatibility', ...['stateful', 'classic', 'react', 'independent', 'worker', 'plugin', 'lib', 'platform', 'web'].map(profile => `${profile}-runtime`)]) {
        expect(consumer.jobs[name].with.consumer_tarballs).toBe('.cache/node-support-tarballs')
      }
    }
    else {
      expect(consumer.jobs['consumer-platform'].strategy.matrix.os).toEqual(systems)
    }
    const child = read('reusable-consumer-platform.yml')
    expect(child.jobs.prepare.with.node_version).toBe(ciNode)
    expect(child.jobs.prepare.with.main_command).toBe('node scripts/consumerArtifacts/manifest.mjs pack .cache/node-support-tarballs')
    expect(child.jobs['node-support'].strategy.matrix.node).toEqual([expression('fromJSON(inputs.ci_toolchain).node.minimum[\'26\']'), supportMajors[1]])
    expect(child.jobs['node-support-node-24'].strategy.matrix.node).toEqual([...minimumNodes.slice(0, 1), supportMajors[0]])
    expect(child.jobs['node-support-node-24'].needs).toEqual(['pr-context', 'prepare', 'node-support'])
    expect(child.jobs['node-support-v2-node-24'].needs).toEqual(['pr-context', 'prepare', 'node-support-v2'])
    expect(child.jobs['node-support-aggregate-v2'].needs).toEqual(['pr-context', 'prepare', 'node-support-v2', 'node-support-v2-node-24'])
    expect(child.jobs['dependency-compatibility'].strategy.matrix.manager).toEqual(['pnpm', 'npm'])
    expect(child.jobs.consumer.strategy.matrix.toolchain).toEqual(['wv', 'vite', 'vite-plus'])
    for (const profile of ['stateful', 'classic', 'react', 'independent', 'worker', 'plugin', 'lib', 'platform', 'web']) {
      const job = child.jobs[`${profile}-runtime`]
      expect(job.strategy.matrix.host).toEqual(['wv', 'vite', 'vite-plus'])
      expect(job.if).toContain('inputs.runs_on == \'ubuntu-latest\'')
      expect(job.if).toContain('inputs.verification_topology != \'optimized-v2\'')
      expect(job.with.consume_build_artifact).toBe(child.jobs.prepare.with.build_artifact_name)
      expect(job.with.consumer_tarballs).toBe('.cache/node-support-tarballs')
    }
    expect(child.jobs['classic-runtime'].strategy.matrix.profile).toEqual(['classic', 'classic-watch'])
    expect(child.jobs['classic-runtime'].strategy.matrix.exclude).toEqual([{ host: 'wv', profile: 'classic-watch' }])
    expect(Object.keys(consumerContractGroups)).toEqual(['react-host-paths', 'watch-validation', 'route-topology', 'host-paths', 'native-path-controls'])
    expect(Object.values(consumerContractGroups).flat()).toHaveLength(17)
  })

  it('runs all package imports hosts from the prepared candidate in the legacy Ubuntu lane', () => {
    const child = read('reusable-consumer-platform.yml')
    const imports = child.jobs['imports-runtime']
    expect(imports.if).toBe(`\${{ inputs.verification_topology != 'optimized-v2' && !cancelled() && (inputs.verification_topology == 'optimized-v2' || needs.pr-context.result == 'success') && needs.prepare.result == 'success' && (inputs.runs_on == 'ubuntu-latest') }}`)
    expect(imports.needs).toEqual(['pr-context', 'prepare'])
    expect(imports.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(imports.strategy).toEqual({ 'fail-fast': false, 'matrix': { host: ['wv', 'vite', 'vite-plus'] } })
    expect(imports['continue-on-error']).toBeUndefined()
    expect(imports.with).toMatchObject({
      pr_context: `\${{ inputs.pr_context }}`,
      pr_profile: 'ci-vite-host-consumer',
      verification_topology: `\${{ inputs.verification_topology }}`,
      runs_on: `\${{ inputs.runs_on }}`,
      node_version: ciNode,
      timeout_minutes: 30,
      build_command: '',
      main_command: `node scripts/consumerBatches/imports.mjs \${{ matrix.host }}`,
      artifact_name: `imports-consumer-\${{ matrix.host }}`,
      artifact_path: `.cache/imports-consumer-\${{ matrix.host }}.json*\ndocs/reports/dom-acceptance/**`,
      consume_build_artifact: child.jobs.prepare.with.build_artifact_name,
      build_artifact_node_major: '24',
      build_artifact_scope: 'packages/weapp-vite,packages-runtime/wevu,mpcore/packages/simulator',
      consume_aux_artifact: child.jobs.prepare.with.artifact_name,
      aux_artifact_path: '.cache/node-support-tarballs',
      consumer_tarballs: '.cache/node-support-tarballs',
      timing_artifact_name: `timing-consumer-imports-runtime-\${{ inputs.runs_on }}-\${{ matrix.host }}`,
    })
    for (const input of ['checkout_ref', 'base_sha', 'head_sha', 'pr_number', 'head_ref', 'base_ref']) {
      expect(imports.with[input]).toBe(child.jobs.prepare.with[input])
    }
  })

  it('keeps v2 opt in and validates actual jobs, single installs and strict aggregate evidence', () => {
    const consumer = read('reusable-consumer-platform.yml')
    expect(consumer.on.workflow_call.inputs.verification_topology.default).toBe('optimized-v1')
    expect(consumer.jobs['pr-context'].if).toBe('inputs.verification_topology != \'optimized-v2\'')
    expect(consumer.jobs.prepare.with.resolve_node_support).toBe(`\${{ inputs.verification_topology == 'optimized-v2' }}`)
    expect(consumer.jobs['consumer-batches-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.consumer_batch_matrix) }}`)
    expect(consumer.jobs['node-support-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_26) }}`)
    expect(consumer.jobs['node-support-v2-node-24'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_24) }}`)
    const supportActions = ['run-consumer-node-support', 'run-consumer-node-support-v2'].map(name => parse(readFileSync(new URL(`../.github/actions/${name}/action.yml`, import.meta.url), 'utf8')))
    for (const action of supportActions) {
      expect(action.runs.using).toBe('composite')
      expect(action.runs.steps.find(step => step.uses === './.github/actions/verify-consumer-node-support')?.with).toEqual({ node_version: `\${{ inputs.node_version }}` })
    }
    expect(supportActions[1].runs.steps.find(step => step.name?.startsWith('Require consumer')).run).toContain('nodeSupport/index.mjs record')
    for (const [legacy, frozen] of [['node-support', 'node-support-node-24'], ['node-support-v2', 'node-support-v2-node-24']]) {
      expect(consumer.jobs[frozen].steps).toEqual(consumer.jobs[legacy].steps)
      expect(consumer.jobs[frozen].env).toEqual(consumer.jobs[legacy].env)
      expect(consumer.jobs[frozen]['max-parallel']).toBe(consumer.jobs[legacy]['max-parallel'])
      expect(consumer.jobs[frozen].strategy['fail-fast']).toBe(consumer.jobs[legacy].strategy['fail-fast'])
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
    for (const name of ['aggregate', 'ide-dom-headless-aggregate']) {
      const steps = miniapp.jobs[name].steps
      expect(steps.find(step => step.uses === './.github/actions/setup-node-pnpm').with['install-dependencies']).toBe(`\${{ inputs.verification_topology != 'optimized-v2' }}`)
      const aggregate = steps.find(step => step.name === 'Verify frozen aggregate bundle and complete original evidence')
      expect(aggregate.if).toBe('inputs.verification_topology == \'optimized-v2\'')
      expect(aggregate.run).toContain('run-verification-aggregate.mjs')
      expect(aggregate.run).toContain('--sha="$BUILD_ARTIFACT_EXPECTED_COMMIT"')
    }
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
