/* eslint-disable no-template-curly-in-string -- GitHub Actions 表达式是待验证的字面量，不是 JavaScript 插值。 */
import { describe, expect, it } from 'vitest'
import { readWorkflowFixture } from '../workflowFixture.mjs'

interface WorkflowStep {
  name?: string
  uses?: string
  run?: string
  if?: string
  with?: Record<string, unknown>
}

interface WorkflowJob {
  needs?: string[]
  if?: string
  env?: Record<string, string>
  strategy?: { 'fail-fast': boolean, 'max-parallel'?: string, 'matrix': { shard?: number[], include?: Record<string, unknown>[] } }
  with?: Record<string, unknown>
  steps?: WorkflowStep[]
}

const frozenCheckout = '${{ (fromJSON(inputs.pr_context).checkoutSha) }}'
const macosParallel = '${{ inputs.runs_on == fromJSON(inputs.pr_context).ciToolchain.runners.macos && fromJSON(inputs.pr_context).ciToolchain.parallel.macos || fromJSON(inputs.pr_context).ciToolchain.parallel.default }}'
const consumedBuildArtifact = '${{ inputs.shared_build_artifact || format(\'miniapp-{0}-node-{1}-weapp-build\', inputs.runs_on, inputs.node_version) }}'

function workflow() {
  return readWorkflowFixture('reusable-miniapp-platform.yml') as { jobs: Record<string, WorkflowJob> }
}

describe('complete headless DOM workflow sharding', () => {
  it('freezes an independent headless plan for the same checkout, platform and exclusions', () => {
    const { jobs } = workflow()
    const plan = jobs.plan!
    expect(plan.env).toEqual({
      BUILD_ARTIFACT_EXPECTED_COMMIT: frozenCheckout,
      WEAPP_VITE_E2E_EXCLUDE_PROJECTS: '${{ inputs.exclude_projects }}',
    })
    const profiles = plan.steps!.find(step => step.name === 'Create runner profiles')!.run!
    expect(profiles).toContain('provider: \'none\'')
    expect(profiles).toContain('platform: \'weapp\'')
    expect(profiles).toContain('fs.writeFileSync(\'.tmp/verification-plan/headless-profile.json\', JSON.stringify({ ...profile, provider: \'headless\' }))')
    const commands = plan.steps!.find(step => step.name === 'Freeze complete task inventory and shard assignment')!.run!
    expect(commands).toContain('plan --suite=ci-${{ inputs.mode }}:classic --shards=4 --profile=.tmp/verification-plan/profile.json')
    expect(commands).toContain('history --input=.tmp/verification-history --profile=.tmp/verification-plan/headless-profile.json')
    expect(commands).toContain('plan --suite=ide-dom-headless:classic --shards=2 --profile=.tmp/verification-plan/headless-profile.json --history=.tmp/verification-plan/headless-history.json --output=.tmp/verification-plan/ide-dom-headless.json')
    expect(jobs.miniapp!.with!.main_command).toBe('node --import tsx e2e/scripts/run-e2e-suite.ts ci-${{ inputs.mode }}:classic --plan=.tmp/verification-plan/plan.json --shard-index=${{ matrix.shard }}')
  })

  it('keeps the original job budget and Windows cleanup checks while consuming every frozen shard', () => {
    const { jobs } = workflow()
    const job = jobs['ide-dom-headless']!
    expect(job.needs).toEqual(['vm-admission', 'build', 'plan'])
    expect(job.strategy).toEqual({ 'fail-fast': false, 'max-parallel': macosParallel, 'matrix': { shard: [1, 2] } })
    expect(job.with).toMatchObject({
      timeout_minutes: 30,
      e2e_exclude_projects: '${{ inputs.exclude_projects }}',
      consume_build_artifact: consumedBuildArtifact,
      consume_aux_artifact: 'miniapp-plan-${{ inputs.runs_on }}-node-${{ inputs.node_version }}-${{ inputs.mode }}',
      aux_artifact_path: '.tmp/verification-plan',
      artifact_name: 'ide-dom-headless-${{ inputs.runs_on }}-node-${{ inputs.node_version }}-shard-${{ matrix.shard }}',
      timing_artifact_name: 'timing-ide-dom-headless-${{ inputs.runs_on }}-${{ inputs.node_version }}-${{ inputs.mode }}-${{ matrix.shard }}',
    })
    const commands = String(job.with!.main_command).trim().split('\n')
    const cleanupCommand = commands.find(command => command.includes('pnpm vitest run'))!
    const runtimeCommand = commands.find(command => command.includes('e2e/scripts/run-e2e-suite.ts'))!
    expect(commands.filter(command => command.includes('pnpm vitest run'))).toHaveLength(1)
    expect(commands.filter(command => command.includes('e2e/scripts/run-e2e-suite.ts'))).toHaveLength(1)
    const preparationIndex = commands.findIndex(command => command.includes('mkdir -p .tmp/ide-dom-headless-preflight'))
    expect(preparationIndex).toBeGreaterThanOrEqual(0)
    expect(preparationIndex).toBeLessThan(commands.indexOf(cleanupCommand))
    expect(commands.indexOf(cleanupCommand)).toBeLessThan(commands.indexOf(runtimeCommand))
    for (const name of ['windowsKernelQuery', 'processes', 'crash', 'windowsGenerationCapture', 'windowsGenerationReporting', 'windowsProcessTree', 'windowsProcessRows', 'windowsQueryTrace']) {
      expect(cleanupCommand).toContain(`e2e/utils/devProcessCleanup/${name}.test.ts`)
    }
    expect(cleanupCommand).toContain('WEAPP_VITE_E2E_CLEANUP_TRACE=1')
    expect(cleanupCommand).toContain('e2e/utils/dev-process.cleanup.test.ts')
    expect(cleanupCommand).toContain('e2e/utils/dev-process.crash.test.ts')
    expect(cleanupCommand).toContain('2>&1 | tee .tmp/ide-dom-headless-preflight/cleanup.log')
    expect(runtimeCommand).toContain('node --import tsx e2e/scripts/run-e2e-suite.ts ide-dom-headless:classic --plan=.tmp/verification-plan/ide-dom-headless.json --shard-index=${{ matrix.shard }}')
    for (const setting of ['WEAPP_VITE_E2E_CLEANUP_TRACE=1', 'WEAPP_VITE_E2E_DEV_PROCESS_TRACE=1', 'WEAPP_VITE_E2E_DEV_SHUTDOWN_TRACE=1', 'WEAPP_VITE_E2E_DOM_SCOPE_TRACE_CHECKPOINTS=home-ready']) {
      expect(runtimeCommand).toContain(setting)
    }
    expect(String(job.with!.artifact_path).trim().split('\n')).toEqual([
      'docs/reports/dom-acceptance/**',
      '.tmp/ide-dom-headless-preflight/**',
      'docs/reports/*-ide-warning-report/dev-process/**',
      'docs/reports/*-e2e-ide-dom-headless-*-suite-report/**',
    ])
  })

  it('requires strict aggregation of the frozen bundle after ordinary failures', () => {
    const { jobs } = workflow()
    const job = jobs.aggregate!
    expect(job.needs).toEqual(['vm-admission', 'build', 'plan', 'ide-dom-headless', 'miniapp'])
    expect(job.if).toBe('${{ needs.vm-admission.result == \'success\' && !cancelled() && (inputs.shared_build_artifact != \'\' || needs.build.result == \'success\') && needs.plan.result == \'success\' }}')
    expect(job.env).toEqual({ BUILD_ARTIFACT_EXPECTED_COMMIT: frozenCheckout })
    expect(job.strategy!.matrix.include!.find(row => row.plan === 'ide-dom-headless.json')).toMatchObject({
      bundle: 'headless-runner',
      reports: 'ide-dom-headless-${{ inputs.runs_on }}-node-${{ inputs.node_version }}-shard-*',
      reports_path: '.tmp/ide-dom-headless-reports',
      output: '.tmp/ide-dom-headless-aggregate/report.json',
      artifact_path: '.tmp/ide-dom-headless-aggregate',
    })
    const downloads = job.steps!.filter(step => step.uses?.startsWith('actions/download-artifact@'))
    expect(downloads.map(step => step.with)).toEqual([
      { name: jobs['ide-dom-headless']!.with!.consume_aux_artifact, path: '.tmp/verification-plan' },
      { pattern: '${{ matrix.reports }}', path: '${{ matrix.reports_path }}' },
    ])
    const bundled = job.steps!.find(step => step.name === 'Verify frozen aggregate bundle and complete original evidence')!
    expect(bundled.if).toBeUndefined()
    expect(bundled.run).toBe('node .github/scripts/run-verification-aggregate.mjs --bundle=.tmp/verification-plan/${{ matrix.bundle }} --plan=.tmp/verification-plan/${{ matrix.plan }} --reports=${{ matrix.reports_path }} --output=${{ matrix.output }} --sha="$BUILD_ARTIFACT_EXPECTED_COMMIT"')
    expect(job.steps!.find(step => step.uses === './.github/actions/setup-frozen-job')!.with!['install-dependencies']).toBe('false')
    const upload = job.steps!.find(step => step.name === 'Upload complete ${{ matrix.verdict }} verdict')!
    expect(upload.if).toBe('${{ !cancelled() }}')
    expect(upload.with).toMatchObject({ 'path': '${{ matrix.artifact_path }}', 'if-no-files-found': 'error' })
  })
})
