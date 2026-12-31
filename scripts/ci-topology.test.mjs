import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { consumerContractGroups } from './consumerArtifacts/contracts.mjs'
import { expression, readWorkflowFixture, readWorkflowGraph } from './workflowFixture.mjs'

const read = name => readWorkflowFixture(name)
const prNodeSelector = expression(`fromJSON(inputs.pr_context).isPr && 'lts' || 'lts-1'`)

describe('independent CI preparation with unchanged validation scope', () => {
  it.each([
    ['reusable-macos-admission.yml', 'admit', '60'],
    ['reusable-node-command.yml', 'run', '120'],
    ['ci-dimina.yml', 'web', '120'],
  ])('bounds stalled fetches on the checkout step in %s', (file, job, seconds) => {
    const checkout = read(file).jobs[job].steps.find(step => step.uses?.startsWith('actions/checkout@'))
    expect(checkout.env).toMatchObject({
      GIT_HTTP_LOW_SPEED_LIMIT: '1',
      GIT_HTTP_LOW_SPEED_TIME: seconds,
    })
  })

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
    const setupNode = action.runs.steps.find(step => step.uses?.startsWith('actions/setup-node@'))
    expect(action.outputs['node-version'].value).toBe(`\${{ steps.toolchain.outputs.node-version }}`)
    expect(record.id).toBe('toolchain')
    expect(record.run).toMatch(/'node-version=' \+ process\.versions\.node/)
    expect(record.run).toContain('"$GITHUB_OUTPUT"')
    expect(setupNode.with.cache).toBe(`\${{ startsWith(runner.name, 'wv-ci-') && '' || inputs.cache }}`)

    const command = read('reusable-node-command.yml')
    const setup = command.jobs.run.steps.find(step => step.uses === './.github/actions/setup-node-pnpm')
    expect(setup.id).toBe('toolchain')
    expect(command.jobs.run.outputs.node_version).toBe(`\${{ steps.toolchain.outputs.node-version }}`)
    expect(command.on.workflow_call.outputs.node_version.value).toBe(`\${{ jobs.run.outputs.node_version }}`)
    expect(command.jobs.run.outputs.node_major).toBe(`\${{ steps.toolchain.outputs.node-major }}`)
    expect(command.on.workflow_call.outputs.node_major.value).toBe(`\${{ jobs.run.outputs.node_major }}`)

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
    expect(build.strategy.matrix.include).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.quality'))
    expect(build.if).toBe(expression(`!cancelled() && !(fromJSON(inputs.pr_context).isPr && startsWith(fromJSON(inputs.pr_context).headRef, 'release/pnpm-version'))`))
    expect(build.strategy['max-parallel']).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.parallel.macos'))
    expect(quality.jobs['build-release-pr'].strategy).toBeUndefined()
    expect(quality.jobs['build-release-pr'].with).toMatchObject({
      runs_on: 'ubuntu-latest',
      node_version: 'lts',
      build_command: 'pnpm build:ci',
      lint_command: 'pnpm lint',
      run_types: false,
      run_coverage: true,
    })
    expect(build.with).toMatchObject({ run_types: expression('matrix.run_types'), run_coverage: expression('matrix.run_coverage') })
    const child = read('reusable-quality-platform.yml')
    const buildArtifact = expression('inputs.shared_build_artifact == \'\' && format(\'quality-{0}-node-{1}-build\', inputs.runs_on, inputs.node_version) || \'\'')
    const consumedBuildArtifact = expression('inputs.shared_build_artifact || format(\'quality-{0}-node-{1}-build\', inputs.runs_on, inputs.node_version)')
    expect(child.jobs.contracts.with.main_command).toContain('scripts/coverageShards scripts/testFixtures scripts/consumerArtifacts')
    expect(child.jobs.lint.if).toContain('inputs.lint_command != \'\'')
    expect(child.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['contracts', 'types', 'coverage']) {
      expect(child.jobs[name].needs).toEqual(['build'])
      expect(child.jobs[name].if).toContain('needs.build.result == \'success\'')
      expect(child.jobs[name].with.consume_build_artifact).toBe(consumedBuildArtifact)
    }
    expect(child.jobs.build.with.build_artifact_name).toBe(buildArtifact)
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
    expect(job.if).toContain(`(!fromJSON(inputs.pr_context).isPr || (github.event_name == 'workflow_dispatch' && !contains(fromJSON('["pull_request","native_refresh"]'), fromJSON(inputs.pr_context).event)) || toJSON(fromJSON(inputs.pr_context).scopes.templateCorpus) != 'false')`)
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

  it('runs the Weapi compatibility guard in the same Ubuntu build that prepares platform types', () => {
    const quality = read('validate-ci.yml')
    expect(quality.jobs['weapi-compat']).toBeUndefined()
    expect(quality.jobs.build.strategy.matrix.include).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.quality'))
    expect(quality.jobs.build.with.run_weapi_compat).toBe(expression('matrix.run_weapi_compat'))
    expect(quality.jobs['build-release-pr'].with.run_weapi_compat).toBe(true)

    const build = read('reusable-quality-platform.yml').jobs.build
    expect(build.with.timeout_minutes).toBe(expression('inputs.run_weapi_compat && 60 || 40'))
    for (const packageName of ['@weapp-core/api', '@wevu/api']) {
      expect(build.with.main_command).toContain(`pnpm --filter ${packageName} typecheck`)
      expect(build.with.main_command).toContain(`pnpm --filter ${packageName} test:types`)
    }
    expect(build.with.main_command.indexOf('report:api')).toBeLessThan(build.with.main_command.indexOf('git diff --exit-code'))

    const steps = read('reusable-node-command.yml').jobs.run.steps
    const prepare = steps.findIndex(step => step.uses === './.github/actions/refresh-workspace-deps')
    const validate = steps.findIndex(step => step.env?.CI_TIMED_COMMAND === `\${{ inputs.main_command }}`)
    expect(prepare).toBeGreaterThanOrEqual(0)
    expect(validate).toBeGreaterThan(prepare)
    expect(steps[prepare].if).toBe('inputs.build_command != \'\' && inputs.consume_build_artifact == \'\'')
    expect(steps[prepare].with['build-command']).toBe(`\${{ inputs.build_command }}`)
  })

  it('lets each OS consume its own build immediately and requires every planned miniapp shard', () => {
    const outer = read('validate-ci-e2e.yml')
    expect(outer.jobs['miniapp-platform'].strategy.matrix.include).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.miniapp'))
    expect(outer.jobs['miniapp-platform'].if).toContain(`(!fromJSON(inputs.pr_context).isPr || (github.event_name == 'workflow_dispatch' && !contains(fromJSON('["pull_request","native_refresh"]'), fromJSON(inputs.pr_context).event)) || toJSON(fromJSON(inputs.pr_context).scopes.miniappPlatform) != 'false')`)
    expect(outer.jobs['miniapp-platform'].with.mode).toBe(`\${{ fromJSON(inputs.pr_context).isPr && 'pr' || 'full' }}`)
    const child = read('reusable-miniapp-platform.yml')
    const buildArtifact = expression('inputs.shared_build_artifact == \'\' && format(\'miniapp-{0}-node-{1}-weapp-build\', inputs.runs_on, inputs.node_version) || \'\'')
    const consumedBuildArtifact = expression('inputs.shared_build_artifact || format(\'miniapp-{0}-node-{1}-weapp-build\', inputs.runs_on, inputs.node_version)')
    expect(child.jobs['vm-admission'].uses).toBe('./.github/workflows/reusable-macos-admission.yml')
    expect(child.jobs.plan.needs).toBe('vm-admission')
    expect(child.jobs.miniapp.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    for (const name of ['simulator-browser', 'ide-dom-headless', 'ide-dom-acceptance-internal', 'miniapp', 'hmr', 'bun-cli']) {
      expect(child.jobs[name].needs).toContain('build')
      expect(child.jobs[name].needs.every(dependency => ['vm-admission', 'build', 'plan'].includes(dependency))).toBe(true)
      expect(child.jobs[name].with.consume_build_artifact).toBe(consumedBuildArtifact)
    }
    expect(child.jobs.build.with.build_artifact_name).toBe(buildArtifact)
    expect(child.jobs['ide-dom-headless'].with.main_command).toContain('run-e2e-suite.ts ide-dom-headless')
    expect(child.jobs['ide-dom-headless'].with).not.toHaveProperty('checkout_ref')
    expect(child.jobs['ide-dom-headless'].with.e2e_exclude_projects).toBe(`\${{ inputs.exclude_projects }}`)
    expect(child.jobs.aggregate.needs).toEqual(['vm-admission', 'build', 'plan', 'ide-dom-headless', 'miniapp'])
    expect(child.jobs.aggregate.if).toContain('!cancelled()')
    expect(child.jobs.aggregate.steps.find(step => step.name === 'Verify frozen aggregate bundle and complete original evidence').run).toContain('run-verification-aggregate.mjs --bundle=')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.runs_on')
    expect(child.jobs.build.with.build_artifact_name).toContain('inputs.node_version')
  })

  it('packs once per OS on the selected Node line and retains every consumer host, profile and supported Node version', () => {
    const consumer = read('validate-ci-vite-host-consumer.yml')
    expect(consumer.jobs['consumer-platform'].strategy.matrix.os).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os'))
    const child = read('reusable-consumer-platform.yml')
    const buildArtifact = expression('inputs.shared_build_artifact == \'\' && format(\'consumer-{0}-build\', inputs.runs_on) || \'\'')
    const consumedBuildArtifact = expression('inputs.shared_build_artifact || format(\'consumer-{0}-build\', inputs.runs_on)')
    expect(child.jobs.prepare.with.node_version).toBe(prNodeSelector)
    expect(child.jobs.contracts.with.node_version).toBe(prNodeSelector)
    expect(child.jobs['dependency-compatibility'].with.node_version).toBe(prNodeSelector)
    expect(child.jobs.prepare.with.build_artifact_name).toBe(buildArtifact)
    expect(child.jobs.contracts.with.consume_build_artifact).toBe(consumedBuildArtifact)
    expect(child.jobs['dependency-compatibility'].with.consume_build_artifact).toBe(consumedBuildArtifact)
    expect(child.jobs['consumer-batches-v2'].with.consume_build_artifact).toBe(consumedBuildArtifact)
    expect(child.jobs.prepare.with.main_command).toBe('node scripts/consumerArtifacts/manifest.mjs pack .cache/node-support-tarballs')
    expect(child.jobs['node-support-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_26) }}`)
    expect(child.jobs['node-support-v2-node-24'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.node_support_matrix_24) }}`)
    expect(child.jobs['node-support-v2-node-24'].needs).toEqual(['vm-admission', 'prepare', 'node-support-v2'])
    expect(child.jobs['node-support-v2-node-24'].if).toContain('!fromJSON(inputs.pr_context).isPr')
    expect(child.jobs.prepare.with.include_previous_node_support).toBe(expression('!fromJSON(inputs.pr_context).isPr'))
    expect(child.jobs['node-support-aggregate-v2'].needs).toEqual(['vm-admission', 'prepare', 'node-support-v2', 'node-support-v2-node-24'])
    expect(child.jobs['dependency-compatibility'].strategy.matrix.manager).toEqual(['pnpm', 'npm'])
    expect(child.jobs['consumer-batches-v2'].strategy.matrix.include).toBe(`\${{ fromJSON(needs.prepare.outputs.consumer_batch_matrix) }}`)
    expect(child.jobs['consumer-batches-v2'].with.consumer_tarballs).toBe('.cache/node-support-tarballs')
    expect(child.jobs['consumer-batches-v2'].with.consume_aux_artifact).toBe(child.jobs.prepare.with.artifact_name)
    expect(Object.keys(consumerContractGroups)).toEqual(['react-host-paths', 'watch-validation', 'route-topology', 'host-paths', 'native-path-controls'])
    expect(Object.values(consumerContractGroups).flat()).toHaveLength(17)
    // 可复用 Linux 消费者命令固定到 Ubuntu 24.04 以满足 Playwright 系统依赖；直接调度任务支持受管的 macOS VM。
    const linuxConsumerRunner = `\${{ inputs.runs_on == 'ubuntu-latest' && 'ubuntu-24.04' || inputs.runs_on }}`
    const macosConsumerRunner = `\${{ startsWith(inputs.runs_on, 'wv-macos-vm-') && fromJSON(format('{{"group":"weapp-vite-macos-ci","labels":"{0}"}}', inputs.runs_on)) || (inputs.runs_on == 'ubuntu-latest' && 'ubuntu-24.04' || inputs.runs_on) }}`
    const consumerJobs = Object.entries(child.jobs)
    expect(consumerJobs.length).toBeGreaterThan(0)
    for (const [, job] of consumerJobs) {
      if (job['runs-on']) {
        expect([linuxConsumerRunner, macosConsumerRunner]).toContain(job['runs-on'])
      }
      if (job.with?.runs_on) {
        expect(job.with.runs_on).toBe(linuxConsumerRunner)
      }
    }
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
    // 最新支持线整波结束后才开始上一条线；两条线的作业定义必须逐字一致，只有矩阵来源与 needs 不同。
    expect(consumer.jobs['node-support-v2'].strategy['fail-fast']).toBe(false)
    expect(consumer.jobs['node-support-v2'].steps.map(step => step.uses)).toEqual([
      'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
      './.github/actions/run-consumer-node-support-v2',
    ])
    expect(consumer.jobs['node-support-v2'].env).toEqual({
      BUILD_ARTIFACT_EXPECTED_COMMIT: `\${{ (fromJSON(inputs.pr_context).checkoutSha) }}`,
      BUILD_ARTIFACT_EXPECTED_NODE_MAJOR: `\${{ needs.prepare.outputs.node_major }}`,
      BUILD_ARTIFACT_EXPECTED_SCOPE: 'packages/weapp-vite,packages-runtime/wevu',
      WEAPP_VITE_CONSUMER_TARBALLS: '.cache/node-support-tarballs',
    })
    expect(consumer.jobs['node-support-v2-node-24'].steps).toEqual(consumer.jobs['node-support-v2'].steps)
    expect(consumer.jobs['node-support-v2-node-24'].env).toEqual(consumer.jobs['node-support-v2'].env)
    expect(consumer.jobs['node-support-v2-node-24'].strategy['fail-fast']).toBe(consumer.jobs['node-support-v2'].strategy['fail-fast'])
    // 重跑沿用冻结计划；聚合按逻辑分片/版本选择当前 run 内最新 attempt 的报告，上传名保留 attempt 以区分多轮证据。
    const attemptSuffix = '$' + '{{ github.run_attempt }}'
    for (const name of ['node-support-aggregate-v2', 'consumer-aggregate-v2']) {
      const job = consumer.jobs[name]
      expect(job.if).toContain('!cancelled()')
      expect(job.steps.some(step => step.uses === './.github/actions/setup-node-pnpm' || step.run?.includes('pnpm install'))).toBe(false)
      expect(job.steps.some(step => step.uses === './.github/actions/verify-frozen-job-context')).toBe(true)
      expect(job.steps.find(step => step.name?.startsWith('Aggregate immutable')).run).toContain('/aggregate.mjs')
      const download = job.steps.find(step => step.uses?.startsWith('actions/download-artifact') && step.with?.pattern)
      expect(download.with.pattern).not.toContain(attemptSuffix)
      expect(download.with.pattern.endsWith('*')).toBe(true)
    }
    expect(consumer.jobs['node-support-aggregate-v2'].if).toContain('!fromJSON(inputs.pr_context).isPr')
    expect(consumer.jobs['consumer-batches-v2'].with.artifact_name.endsWith(attemptSuffix)).toBe(true)
    const supportUpload = support.runs.steps.find(step => step.uses?.startsWith('actions/upload-artifact'))
    expect(supportUpload.with.name.endsWith(attemptSuffix)).toBe(true)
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
    const builderLine = expression(`fromJSON(inputs.pr_context || '{}').isPr && 'latest' || 'previous'`)
    expect(steps[pack].env).toEqual({ CONSUMER_BUILDER_NODE_LINE: builderLine })
    expect(steps[verify].env).toEqual({ CONSUMER_BUILDER_NODE_LINE: builderLine })
    expect(steps.find(step => step.name === 'Run command').env.CONSUMER_BUILDER_NODE_LINE).toBe(builderLine)
    const supportAction = parse(readFileSync(new URL('../.github/actions/run-consumer-node-support-v2/action.yml', import.meta.url), 'utf8'))
    expect(supportAction.runs.steps.find(step => step.name === 'Verify immutable candidate archives').env).toEqual({
      CONSUMER_BUILDER_NODE_LINE: expression(`fromJSON(inputs.pr_context).isPr && 'latest' || 'previous'`),
    })
    expect(steps[pack]['continue-on-error']).toBeUndefined()
    expect(steps[verify]['continue-on-error']).toBeUndefined()
  })

  it('declares every reusable workflow output consumed through needs', () => {
    for (const [name, workflow] of readWorkflowGraph('ci-pr.yml')) {
      const serialized = JSON.stringify(workflow)
      for (const [jobId, job] of Object.entries(workflow.jobs)) {
        if (!job.uses?.startsWith('./.github/workflows/')) {
          continue
        }
        const child = read(job.uses.split('/').at(-1))
        const reference = new RegExp(`needs\\.${jobId}\\.outputs\\.([a-z0-9_]+)`, 'gu')
        for (const [, output] of serialized.matchAll(reference)) {
          expect(child.on.workflow_call.outputs?.[output], `${name} consumes undeclared ${jobId}.outputs.${output}`).toBeDefined()
        }
      }
    }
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

// 仓库内的工作流调用关系靠手工维护：这里静态核验 needs 目标与 workflow_call 入参，
// 覆盖 actionlint 在 CI 中最常发现的两类错误（引用不存在的 job、传入未声明或漏传必填入参）。
describe('workflow call wiring', () => {
  const directory = new URL('../.github/workflows/', import.meta.url)
  const parseWorkflow = name => parse(readFileSync(new URL(name, directory), 'utf8'))
  const files = readdirSync(directory).filter(name => /\.ya?ml$/u.test(name))

  it.each(files)('references existing jobs and declared inputs in %s', (name) => {
    const workflow = parseWorkflow(name)
    const jobs = workflow.jobs ?? {}
    for (const [jobId, job] of Object.entries(jobs)) {
      for (const need of job.needs === undefined ? [] : [job.needs].flat()) {
        expect(Object.keys(jobs), `${name}/${jobId} needs unknown job ${need}`).toContain(need)
      }
      if (!job.uses?.startsWith('./.github/workflows/')) {
        continue
      }
      const child = parseWorkflow(job.uses.slice('./.github/workflows/'.length))
      const inputs = child.on?.workflow_call?.inputs ?? {}
      const passed = Object.keys(job.with ?? {})
      expect(passed.filter(input => !(input in inputs)), `${name}/${jobId} passes undeclared inputs`).toEqual([])
      expect(Object.entries(inputs).filter(([, input]) => input.required).map(([input]) => input).filter(input => !passed.includes(input)), `${name}/${jobId} omits required inputs`).toEqual([])
    }
  })
})
