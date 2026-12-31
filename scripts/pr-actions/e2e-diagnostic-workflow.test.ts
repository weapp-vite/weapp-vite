/* eslint-disable no-template-curly-in-string -- GitHub Actions 表达式必须按字面量核验。 */
import { readdir, readFile } from 'node:fs/promises'
import { Script } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { resolveJobScopes, resolvePrContext } from '../../.github/scripts/pr-context.mjs'
import { expression, frozenJobCondition, frozenWorkflowText, readWorkflowFixture } from '../workflowFixture.mjs'

interface WorkflowJob {
  if?: string
  needs?: string | string[]
  uses?: string
  strategy?: { 'fail-fast'?: boolean, 'max-parallel'?: unknown, 'matrix': { 'os'?: string[], 'node-version'?: string[], 'shard'?: number[], 'include'?: Array<{ 'os'?: string, 'node-version': string, 'shard'?: number }> } }
  with?: Record<string, unknown>
}

interface DiagnosticScenario {
  name: string
  event: string
  contextEvent?: string
  isPr: boolean
  diagnostic?: string
  cancelled?: boolean
  buildResult?: string
  changedFiles?: string[]
  expected: string[]
}

const nodeSelector = `\${{ fromJSON(inputs.pr_context).isPr && 'lts' || 'lts-1' }}`

async function workflow() {
  return readWorkflowFixture('ci-e2e.yml') as {
    on: { workflow_dispatch: { inputs: Record<string, { default: string, options: string[] }> } }
    concurrency: { group: string }
    jobs: Record<string, WorkflowJob>
  }
}

function diagnosticCondition(diagnostic: string) {
  return frozenJobCondition(`github.event_name == 'workflow_dispatch' && inputs.hmr-diagnostic == '${diagnostic}'`, 'ci-e2e')
}

interface JobConditionOptions {
  context: { isPr: boolean, event?: string, scopes?: Record<string, boolean>, platformLane?: string, ciToolchain?: unknown }
  eventName?: string
  diagnostic?: string
  cancelled?: boolean
  buildResult?: string
}

function evaluateJobCondition(job: WorkflowJob, { context, eventName = 'workflow_dispatch', diagnostic = 'full', cancelled = false, buildResult = 'success' }: JobConditionOptions) {
  const expression = job.if!.replace(/^\$\{\{\s*|\s*\}\}$/gu, '')
    .replaceAll('inputs.hmr-diagnostic', 'inputs["hmr-diagnostic"]')
    .replaceAll('needs.e2e-workspace-build-ubuntu', 'needs["e2e-workspace-build-ubuntu"]')
    .replaceAll('needs.e2e-workspace-build-macos', 'needs["e2e-workspace-build-macos"]')
  return Boolean(new Script(expression).runInNewContext({
    github: { event_name: eventName },
    inputs: { 'pr_context': JSON.stringify(context), 'hmr-diagnostic': diagnostic },
    needs: {
      'build': { result: buildResult },
      'e2e-workspace-build-ubuntu': { result: buildResult },
      'e2e-workspace-build-macos': { result: buildResult },
    },
    cancelled: () => cancelled,
    contains: (values: unknown, value: unknown) => Array.isArray(values) && values.includes(value),
    startsWith: (value: unknown, prefix: string) => typeof value === 'string' && value.startsWith(prefix),
    fromJSON: JSON.parse,
    toJSON: JSON.stringify,
  }, { timeout: 1000 }))
}

describe('bounded HMR workflow diagnosis', () => {
  it('limits mixed-platform quality and E2E matrices to the macOS queue budget', async () => {
    const toolchain = JSON.parse(await readFile(new URL('../../.github/ci-toolchain.json', import.meta.url), 'utf8')) as {
      parallel: { default: number, macos: number }
    }
    expect(toolchain.parallel.macos).toBe(2)
    const matrixParallel = expression('fromJSON(inputs.pr_context).ciToolchain.parallel.macos')
    const runnerParallel = expression('inputs.runs_on == fromJSON(inputs.pr_context).ciToolchain.runners.macos && fromJSON(inputs.pr_context).ciToolchain.parallel.macos || fromJSON(inputs.pr_context).ciToolchain.parallel.default')
    const quality = readWorkflowFixture('validate-ci.yml') as { jobs: Record<string, WorkflowJob> }
    const qualityPlatform = readWorkflowFixture('reusable-quality-platform.yml') as { jobs: Record<string, WorkflowJob> }
    const e2e = readWorkflowFixture('validate-ci-e2e.yml') as { jobs: Record<string, WorkflowJob> }
    const miniappPlatform = readWorkflowFixture('reusable-miniapp-platform.yml') as { jobs: Record<string, WorkflowJob> }

    expect(quality.jobs.build?.strategy?.['max-parallel']).toBe(matrixParallel)
    expect(qualityPlatform.jobs.coverage?.strategy?.['max-parallel']).toBe(runnerParallel)
    expect(e2e.jobs['miniapp-platform']?.strategy?.['max-parallel']).toBe(matrixParallel)
    expect(e2e.jobs['shared-compiler-hosts']?.strategy?.['max-parallel']).toBe(matrixParallel)
    expect(miniappPlatform.jobs.miniapp?.strategy?.['max-parallel']).toBe(runnerParallel)
  })

  it('traces the full Windows DOM startup through the same artifact boundary and budget', async () => {
    const config = parse(await readFile(new URL('../../.github/workflows/windows-process-identity-probe.yml', import.meta.url), 'utf8')) as { jobs: Record<string, WorkflowJob> }
    const build = config.jobs['writer-full-build']!
    const dom = config.jobs['writer-full-dom']!
    expect(build.if).toBe('inputs.scope == \'writer-full\'')
    expect(dom.if).toBe(build.if)
    expect(dom.needs).toBe('writer-full-build')
    expect(build.strategy?.matrix).toEqual({ node: ['lts-1'] })
    expect(dom.strategy?.matrix).toEqual(build.strategy?.matrix)
    expect(build.with).toMatchObject({ build_command: 'pnpm build:pkgs:ci:windows', timeout_minutes: 40 })
    expect(dom.with?.consume_build_artifact).toBe(build.with?.build_artifact_name)
    expect(dom.with).toMatchObject({
      timeout_minutes: 30,
      main_command: 'pnpm exec cross-env NODE_DEBUG=weapp-ide-journal-writer node --import tsx e2e/scripts/run-e2e-suite.ts ide-dom-headless',
    })
    for (const name of ['provider-cleanup', 'self-writer-check', 'identity-probe']) {
      expect(config.jobs[name]?.if).toContain('inputs.scope != \'writer-full\'')
    }
  })

  it('checks real Windows rows through the untraced default entry on Node LTS-1', async () => {
    const config = parse(await readFile(new URL('../../.github/workflows/windows-process-identity-probe.yml', import.meta.url), 'utf8')) as { jobs: Record<string, WorkflowJob> }
    const job = config.jobs['process-row-contract']!
    expect(job.if).toBe('inputs.scope == \'process-rows\'')
    expect(job.strategy?.matrix).toEqual({ node: ['lts-1'] })
    expect(job.with).toMatchObject({
      runs_on: 'windows-latest',
      main_command: 'node --import tsx scripts/windowsProcessIdentityProbe/checkProcessRows.ts',
      timeout_minutes: 20,
    })
  })

  it('requires an explicit manual selection and uses a separate concurrency group', async () => {
    const config = await workflow()
    expect(config.on.workflow_dispatch.inputs['hmr-diagnostic']).toMatchObject({ default: 'full', options: ['full', 'shared-layout-windows', 'lifecycle', 'runtime-publication', 'plugin-watch-readiness', 'workspace-hmr', 'windows-process-narrow', 'windows-native-runtime-cleanup', 'windows-startup-fallback', 'windows-dev-cleanup', 'native-compiler-batch', 'bun-cli'] })
    expect(config.concurrency.group).toContain('inputs.hmr-diagnostic || \'full\'')
    const job = config.jobs['shared-layout-windows-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('shared-layout-windows'))
    expect(job.strategy?.matrix).toEqual({ 'node-version': [nodeSelector] })
    expect(job.with).toMatchObject({
      runs_on: 'windows-latest',
      build_command: 'pnpm build:pkgs:ci:windows',
      main_command: 'pnpm vitest run -c e2e/vitest.e2e.ci.config.ts e2e/ci/hmr-layout-shared-template-wxs.test.ts',
      timeout_minutes: 30,
    })
    const workspaceHmr = config.jobs['workspace-hmr-nightly']!
    expect(workspaceHmr.if).toContain('inputs.hmr-diagnostic == \'workspace-hmr\'')
    expect(workspaceHmr.with).toMatchObject({
      main_command: expect.stringContaining('|| \'pnpm audit:hmr:nightly\''),
      artifact_name: 'workspace-hmr-nightly',
      timeout_minutes: 120,
    })
  })

  it('isolates the native compiler batch diagnostic to the selected Node line on every OS', async () => {
    const { jobs } = await workflow()
    const job = jobs['native-compiler-batch-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('native-compiler-batch'))
    expect(job.needs).toBeUndefined()
    expect(job.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(job.strategy?.['fail-fast']).toBe(false)
    expect(job.strategy?.matrix).toEqual({ os: expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os') })
    expect(job.with).toEqual({
      pr_context: '${{ inputs.pr_context }}',
      pr_profile: 'ci-e2e',
      runs_on: `\${{ matrix.os }}`,
      node_version: nodeSelector,
      e2e_exclude_projects: `\${{ inputs.exclude-e2e-projects }}`,
      build_command: 'pnpm exec turbo run build --filter=weapp-vite...',
      main_command: 'pnpm vitest run packages/weapp-vite/src/runtime/statefulHmr/compilerBatch.native.test.ts packages/weapp-vite/src/plugins/tailwindcss/contentInvalidation.test.ts packages/weapp-vite/src/plugins/tailwindcss/moduleDependencies.test.ts --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=.tmp/native-compiler-batch-report.json',
      artifact_name: `native-compiler-batch-\${{ matrix.os }}-node-${nodeSelector}-\${{ (fromJSON(inputs.pr_context).checkoutSha) }}`,
      artifact_path: '.tmp/native-compiler-batch-report.json',
      timeout_minutes: 20,
    })
  })

  it('keeps the process lifecycle diagnostic manual and scoped to the selected Windows Node line', async () => {
    const { jobs } = await workflow()
    const job = jobs['windows-process-narrow-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('windows-process-narrow'))
    expect(job.needs).toBeUndefined()
    expect(job.strategy?.['fail-fast']).toBe(false)
    expect(job.strategy?.matrix).toEqual({ 'node-version': [nodeSelector] })
    expect(job.with).toMatchObject({
      runs_on: 'windows-latest',
      build_command: 'pnpm exec turbo run build --filter=weapp-ide-cli...',
      main_command: 'pnpm exec cross-env NODE_DEBUG=weapp-ide-journal-writer pnpm vitest run -c e2e/vitest.e2e.internal.config.ts e2e/scripts/suiteRunner/process.test.ts --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=.tmp/windows-process-narrow-report.json',
      artifact_name: expect.stringMatching(/^windows-process-narrow-.*matrix\.node-version.*fromJSON\(inputs\.pr_context\)\.checkoutSha/u),
      artifact_path: '.tmp/windows-process-narrow-report.json',
      timeout_minutes: 15,
    })
  })

  it('isolates native runtime cleanup on Windows while preserving its real process and query budgets', async () => {
    const { jobs } = await workflow()
    const job = jobs['windows-native-runtime-cleanup-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('windows-native-runtime-cleanup'))
    expect(job.needs).toBeUndefined()
    expect(job.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(job.strategy?.['fail-fast']).toBe(false)
    expect(job.strategy?.matrix).toEqual({ 'node-version': [nodeSelector] })
    expect(job.with).toEqual({
      pr_context: '${{ inputs.pr_context }}',
      pr_profile: 'ci-e2e',
      e2e_exclude_projects: `\${{ inputs.exclude-e2e-projects }}`,
      runs_on: 'windows-latest',
      node_version: `\${{ matrix.node-version }}`,
      timeout_minutes: 15,
      build_command: 'pnpm exec turbo run build --filter=weapp-vite...',
      e2e_native_tools: true,
      main_command: 'pnpm exec cross-env WEAPP_VITE_E2E_CLEANUP_TRACE=1 WEAPP_VITE_E2E_DEV_PROCESS_TRACE=1 WEAPP_VITE_E2E_DEV_SHUTDOWN_TRACE=1 WEAPP_VITE_E2E_DEV_PROCESS_TRACE_DIR=.tmp/windows-native-runtime-cleanup/dev-process pnpm vitest run -c e2e/vitest.e2e.internal.config.ts e2e/utils/runtimeDevProcess.integration.test.ts --maxWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=.tmp/windows-native-runtime-cleanup/report.json',
      artifact_name: frozenWorkflowText(`windows-native-runtime-cleanup-node-\${{ matrix.node-version }}-\${{ needs.pr-context.outputs.checkout_sha }}`, 'ci-e2e'),
      artifact_path: '.tmp/windows-native-runtime-cleanup/**',
    })
  })

  it('retains startup fallback output and IPC resource traces in both focused and full Windows validation', async () => {
    const { jobs } = await workflow()
    const job = jobs['windows-startup-fallback-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('windows-startup-fallback'))
    // 不再套单元素矩阵：artifact 名里只能出现别名，矩阵扩到两条线时无法区分实际版本。
    expect(job.strategy).toBeUndefined()
    expect(job.with?.node_version).toBe(nodeSelector)
    expect(job.with?.artifact_name).toContain(`windows-startup-fallback-node-${nodeSelector}-`)
    expect(job.with?.main_command).toContain('WEAPP_VITE_E2E_RUNTIME_PROVIDER=headless WEAPP_VITE_E2E_DOM_ACCEPTANCE=1')
    expect(job.with?.main_command).toContain('WEAPP_VITE_E2E_DEV_SHUTDOWN_TRACE=1 WEAPP_VITE_E2E_DEV_PROCESS_TRACE_DIR=.tmp/windows-startup-fallback/dev-process')
    expect(job.with?.main_command).toContain('-c e2e/vitest.e2e.headless.config.ts e2e/ide/hmr-startup-fallback.runtime.test.ts')
    expect(job.with?.main_command).toContain('--reporter=./e2e/scripts/domAcceptanceReport/reporter.ts')
    expect(job.with?.artifact_path).toContain('.tmp/windows-startup-fallback/**')
    expect(job.with?.artifact_path).toContain('docs/reports/dom-acceptance/**')
    const child = readWorkflowFixture('reusable-miniapp-platform.yml')
    const full = child.jobs['ide-dom-headless'].with
    expect(full.main_command).toContain('WEAPP_VITE_E2E_DEV_SHUTDOWN_TRACE=1')
    expect(full.artifact_path).toContain('docs/reports/*-ide-warning-report/dev-process/**')
    expect(full.artifact_path).toContain('docs/reports/dom-acceptance/**')
  })

  it('compares complete Windows shards while retaining the original shard and query budget', async () => {
    const { jobs } = await workflow()
    const job = jobs['windows-dev-cleanup-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('windows-dev-cleanup'))
    expect(job.needs).toBeUndefined()
    expect(job.strategy?.['fail-fast']).toBe(false)
    expect(job.strategy?.matrix).toEqual({
      include: [
        { 'node-version': nodeSelector, 'shard': 3 },
        { 'node-version': nodeSelector, 'shard': 1 },
      ],
    })
    expect(job.with).toMatchObject({
      runs_on: 'windows-latest',
      node_version: `\${{ matrix.node-version }}`,
      build_command: 'pnpm build:ci:windows',
      main_command: `pnpm exec cross-env WEAPP_VITE_E2E_CLEANUP_TRACE=1 pnpm e2e:ci:full -- --shard-index=\${{ matrix.shard }} --shard-total=4`,
      e2e_platform: 'weapp',
      artifact_name: expect.stringMatching(/^windows-dev-cleanup-node-.*matrix\.node-version.*shard-.*matrix\.shard.*fromJSON\(inputs\.pr_context\)\.checkoutSha/u),
      artifact_path: 'docs/reports/*-e2e-ci-full-*-suite-report/**',
      timeout_minutes: 40,
    })
    const reusable = parse(await readFile(new URL('../../.github/workflows/reusable-node-command.yml', import.meta.url), 'utf8')) as { jobs: { run: { steps: Array<{ name?: string, if?: string }> } } }
    expect(reusable.jobs.run.steps.find(step => step.name === 'Upload artifact')?.if).toContain('!cancelled()')
  })

  it('isolates plugin watch readiness from broader regressions on every OS', async () => {
    const { jobs } = await workflow()
    const job = jobs['plugin-watch-readiness-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('plugin-watch-readiness'))
    expect(job.needs).toBeUndefined()
    expect(job.strategy?.['fail-fast']).toBe(false)
    expect(job.strategy?.matrix).toEqual({ 'os': expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os'), 'node-version': [nodeSelector] })
    expect(job.with).toMatchObject({
      build_command: 'pnpm exec turbo run build --filter=weapp-vite...',
      main_command: 'pnpm vitest run packages/weapp-vite/test/vite-plugin-project.test.ts --reporter=default --reporter=json --outputFile=.tmp/plugin-watch-readiness-report.json',
      artifact_name: expect.stringMatching(/^plugin-watch-readiness-.*matrix\.os.*matrix\.node-version.*fromJSON\(inputs\.pr_context\)\.checkoutSha/u),
      artifact_path: '.tmp/plugin-watch-readiness-report.json',
      timeout_minutes: 20,
    })
  })

  it('runs lifecycle regressions serially on each OS and retains failure diagnostics', async () => {
    const { jobs } = await workflow()
    const job = jobs['lifecycle-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('lifecycle'))
    expect(job.strategy?.matrix).toEqual({ 'os': expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os'), 'node-version': [nodeSelector] })
    const commands = String(job.with?.main_command).trim().split('\n')
    expect(commands).toHaveLength(2)
    expect(commands[0]).toContain('snapshotBuild.integration.test.ts')
    expect(commands[0]).toContain('processTree.test.ts')
    expect(commands[0]).toContain('processTree.windows.integration.test.ts')
    expect(commands[0]).toContain('scripts/utils/atomicRename.test.ts')
    expect(commands[0]).toContain('scripts/editSequence/buildSources.test.ts')
    expect(commands[0]).toContain('scripts/editSequence/frameworkSources.test.ts')
    expect(commands[1]).toContain('-c e2e/vitest.e2e.ci.config.ts e2e/ci/edit-sequence.test.ts')
    expect(commands[1]).toContain('--outputFile=.tmp/hmr-lifecycle-report.json')
    expect(job.with?.artifact_path).toBe('.tmp/hmr-lifecycle-report.json')
    expect(jobs['shared-compiler-hosts']?.if).toContain('(!inputs.hmr-diagnostic || inputs.hmr-diagnostic == \'full\')')
  })

  it('runs publication regressions only when requested across the full OS matrix', async () => {
    const { jobs } = await workflow()
    const job = jobs['runtime-publication-diagnostic']!
    expect(job.if).toBe(diagnosticCondition('runtime-publication'))
    expect(job.strategy?.matrix).toEqual({ 'os': expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os'), 'node-version': [nodeSelector] })
    const commands = String(job.with?.main_command)
    for (const file of ['scripts/utils/atomicRename.test.ts', 'scripts/editSequence/buildSources.test.ts', 'scripts/editSequence/frameworkSources.test.ts', 'devBuildCompletion.test.ts', 'hmrOutputDiagnostics.test.ts', 'statefulArtifactMeasurement.deadline.test.ts', 'auto-import-vue-sfc.test.ts', 'external-linked-vue-component.hmr.test.ts', 'issue-1134-native-topology.runtime.test.ts', 'script-setup-external-src.runtime.test.ts', 'issue-1015-css-hmr.runtime.test.ts', 'issue-1140-mode-cache.runtime.test.ts', 'issue-1058-template-tags.runtime.test.ts']) {
      expect(commands).toContain(file)
    }
    expect(commands).toContain('WEAPP_VITE_E2E_RUNTIME_PROVIDER=headless WEAPP_VITE_E2E_DOM_ACCEPTANCE=1')
    expect(commands).toContain('-c e2e/vitest.e2e.headless.config.ts')
    expect(job.with?.artifact_path).toBe('docs/reports/dom-acceptance/**')
  })

  // 旧版默认分支脚本生成的上下文缺失 scopes；条件必须用 toJSON 字符串比较区分 null 与显式 false，避免宽松相等把缺失当作 false。
  it('gates web, shared compiler and miniapp lanes by PR change scope while treating missing scopes conservatively', async () => {
    const { jobs } = await workflow()
    const scoped = {
      'shared-compiler-hosts': 'sharedCompilerHosts',
      'web-project-builds': 'webProjectBuilds',
      'web-browser-smoke': 'webBrowserSmoke',
      'e2e-workspace-build-macos': 'webE2eBaseline',
      'web-e2e-baseline-pr': 'webE2eBaseline',
      'web-component-behavior-pr': 'webComponentBehavior',
      'miniapp-platform': 'miniappPlatform',
      'workspace-hmr-pr': 'workspaceHmr',
    }
    for (const [name, scope] of Object.entries(scoped)) {
      const condition = String(jobs[name]?.if)
      expect(condition, name).toContain(`toJSON(fromJSON(inputs.pr_context).scopes.${scope}) != 'false'`)
      expect(condition, name).toContain('fromJSON(inputs.pr_context).isPr')
    }
    const shared = String(jobs['shared-compiler-hosts']?.if)
    const manualFull = '(github.event_name == \'workflow_dispatch\' && !contains(fromJSON(\'["pull_request","native_refresh"]\'), fromJSON(inputs.pr_context).event))'
    expect(shared).toContain(`(!fromJSON(inputs.pr_context).isPr || ${manualFull} || toJSON(fromJSON(inputs.pr_context).scopes.sharedCompilerHosts) != 'false')`)
    expect(String(jobs['web-project-builds']?.if)).toContain(`(!fromJSON(inputs.pr_context).isPr || ${manualFull} || toJSON(fromJSON(inputs.pr_context).scopes.webProjectBuilds) != 'false')`)
    expect(String(jobs['web-browser-smoke']?.if)).toContain(`(!fromJSON(inputs.pr_context).isPr || ${manualFull} || toJSON(fromJSON(inputs.pr_context).scopes.webBrowserSmoke) != 'false')`)
    expect(String(jobs['miniapp-platform']?.if)).toContain(`(!fromJSON(inputs.pr_context).isPr || ${manualFull} || toJSON(fromJSON(inputs.pr_context).scopes.miniappPlatform) != 'false')`)
    expect(String(jobs['miniapp-platform-build-gate']?.if)).toContain(`fromJSON(inputs.pr_context).isPr && (toJSON(fromJSON(inputs.pr_context).scopes.miniappPlatform) != 'false' || ${manualFull})`)
    expect(String(jobs['workspace-hmr-pr']?.if)).toContain(`(toJSON(fromJSON(inputs.pr_context).scopes.workspaceHmr) != 'false' || ${manualFull} || inputs.hmr-diagnostic == 'workspace-hmr')`)
    expect(String(jobs['e2e-workspace-build-macos']?.if)).toContain(`fromJSON(inputs.pr_context).isPr && (toJSON(fromJSON(inputs.pr_context).scopes.webE2eBaseline) != 'false' || ${manualFull})`)
    expect(String(jobs['web-e2e-baseline-pr']?.if)).toContain(`fromJSON(inputs.pr_context).isPr && (toJSON(fromJSON(inputs.pr_context).scopes.webE2eBaseline) != 'false' || ${manualFull})`)
    expect(String(jobs['web-component-behavior-pr']?.if)).toContain(`fromJSON(inputs.pr_context).platformLane == 'non-macos' && (toJSON(fromJSON(inputs.pr_context).scopes.webComponentBehavior) != 'false' || ${manualFull})`)
    const workspaceBuild = String(jobs['e2e-workspace-build-ubuntu']?.if)
    for (const scope of ['miniappPlatform', 'workspaceHmr', 'webProjectBuilds', 'webBrowserSmoke', 'webE2eBaseline', 'webComponentBehavior']) {
      expect(workspaceBuild, scope).toContain(`toJSON(fromJSON(inputs.pr_context).scopes.${scope}) != 'false'`)
    }
    expect(workspaceBuild).toContain(`(!fromJSON(inputs.pr_context).isPr || ${manualFull} || inputs.hmr-diagnostic == 'workspace-hmr'`)
    expect(String(jobs['workspace-hmr-nightly']?.if)).not.toContain('fromJSON(inputs.pr_context).scopes')
    expect(String(jobs['miniapp-platform-build-gate']?.if)).toContain('needs.e2e-workspace-build-ubuntu.result == \'success\'')
  })

  it('keeps every workflow scope gate conservative for missing scopes and manual full runs', async () => {
    const root = new URL('../../.github/workflows/', import.meta.url)
    const manualFull = `github.event_name == 'workflow_dispatch' && !contains(fromJSON('["pull_request","native_refresh"]'), fromJSON(inputs.pr_context).event)`
    const scopes = new Set<string>()
    let gated = 0
    for (const name of (await readdir(root)).filter(file => /\.ya?ml$/u.test(file))) {
      const config = parse(await readFile(new URL(name, root), 'utf8')) as { jobs?: Record<string, WorkflowJob> }
      for (const [jobName, job] of Object.entries(config.jobs ?? {})) {
        const condition = typeof job?.if === 'string' ? job.if : ''
        const matches = [...condition.matchAll(/\bscopes\??\.(\w+)/gu)]
        if (!matches.length) {
          continue
        }
        gated++
        expect(condition, `${name}#${jobName}`).toContain(manualFull)
        expect(condition, `${name}#${jobName}`).not.toMatch(/\bscopes\??\.\w+\)\s*==\s*'false'/u)
        for (const [, scope] of matches) {
          scopes.add(scope!)
          const occurrences = condition.match(new RegExp(`scopes\\.${scope}\\b`, 'gu')) ?? []
          const guarded = condition.match(new RegExp(`toJSON\\(fromJSON\\(inputs\\.pr_context\\)\\.scopes\\.${scope}\\) != 'false'`, 'gu')) ?? []
          expect(guarded.length, `${name}#${jobName}: ${scope}`).toBe(occurrences.length)
        }
      }
    }
    expect(gated).toBeGreaterThanOrEqual(10)
    expect([...scopes].sort()).toEqual(['miniappPlatform', 'sharedCompilerHosts', 'templateCorpus', 'webBrowserSmoke', 'webComponentBehavior', 'webE2eBaseline', 'webProjectBuilds', 'workspaceHmr'])
  })

  it.each<DiagnosticScenario>([
    { name: 'native PR skips out-of-scope lanes', event: 'pull_request', contextEvent: 'pull_request', isPr: true, expected: [] },
    { name: 'native PR runs scoped lanes', event: 'pull_request', contextEvent: 'pull_request', isPr: true, changedFiles: ['apps/demo.ts'], expected: ['web-project-builds'] },
    { name: 'native PR refresh skips out-of-scope lanes', event: 'workflow_dispatch', contextEvent: 'native_refresh', isPr: true, expected: [] },
    { name: 'nightly full', event: 'schedule', isPr: false, expected: ['shared-compiler-hosts', 'web-project-builds', 'web-browser-smoke'] },
    { name: 'standalone manual full', event: 'workflow_dispatch', isPr: false, expected: ['shared-compiler-hosts', 'web-project-builds', 'web-browser-smoke'] },
    { name: 'selected PR manual full despite false scopes', event: 'workflow_dispatch', isPr: true, expected: ['shared-compiler-hosts', 'web-project-builds', 'web-browser-smoke'] },
    { name: 'selected PR legacy full', event: 'workflow_dispatch', isPr: true, diagnostic: '', expected: ['shared-compiler-hosts', 'web-project-builds', 'web-browser-smoke'] },
    { name: 'selected PR focused diagnosis', event: 'workflow_dispatch', isPr: true, diagnostic: 'lifecycle', expected: [] },
    { name: 'standalone focused diagnosis', event: 'workflow_dispatch', isPr: false, diagnostic: 'lifecycle', expected: [] },
    ...['schedule', 'workflow_dispatch'].map(event => ({ name: `cancelled ${event}`, event, isPr: event === 'workflow_dispatch', cancelled: true, expected: [] })),
    ...['failure', 'cancelled', 'skipped'].flatMap(buildResult => ['schedule', 'workflow_dispatch'].map(event => ({ name: `${event} with ${buildResult} build`, event, isPr: event === 'workflow_dispatch', buildResult, expected: ['shared-compiler-hosts'] }))),
  ])('selects shared compiler and web checks for $name', async ({ event, contextEvent, isPr, diagnostic = 'full', cancelled = false, buildResult = 'success', changedFiles = ['docs/manual-pr-actions.md'], expected }) => {
    const { jobs } = await workflow()
    const driverSha = 'a'.repeat(40)
    const headSha = 'b'.repeat(40)
    const baseSha = 'c'.repeat(40)
    const mergeSha = 'd'.repeat(40)
    const repository = 'example/project'
    const pull = {
      number: 42,
      state: 'open',
      merge_commit_sha: mergeSha,
      head: { sha: headSha, ref: 'fix/diagnostics', repo: { full_name: repository } },
      base: { sha: baseSha, ref: 'main', repo: { full_name: repository } },
    }
    const jobScopes = {
      sharedCompilerHosts: ['packages/weapp-vite/**'],
      webProjectBuilds: ['apps/**'],
      webBrowserSmoke: ['packages-runtime/**'],
    }
    const context = await resolvePrContext({
      repository,
      runId: '123',
      driverSha,
      refName: 'main',
      prNumber: isPr ? '42' : '',
    }, async (endpoint: string) => {
      if (endpoint.startsWith('/pulls/42/files')) {
        return changedFiles.map(filename => ({ filename }))
      }
      if (endpoint.startsWith('/git/ref/')) {
        return { object: { sha: baseSha } }
      }
      if (endpoint.startsWith('/git/commits/')) {
        return { sha: mergeSha, parents: [{ sha: baseSha }, { sha: headSha }] }
      }
      return pull
    })
    if (contextEvent) {
      context.event = contextEvent
      context.scopes = resolveJobScopes(jobScopes, changedFiles.map(filename => ({ filename })))
    }
    else if (isPr) {
      context.scopes = Object.fromEntries(Object.keys(jobScopes).map(scope => [scope, false]))
    }
    expect(context.isPr).toBe(isPr)
    expect(context.checkoutSha).toBe(isPr ? mergeSha : driverSha)
    const selected = ['shared-compiler-hosts', 'web-project-builds', 'web-browser-smoke']
      .filter(name => evaluateJobCondition(jobs[name]!, { context, eventName: event, diagnostic, cancelled, buildResult }))
    expect(selected).toEqual(expected)
    expect(jobs['shared-compiler-hosts']?.needs).toBeUndefined()
    expect(jobs['web-project-builds']?.needs).toBe('e2e-workspace-build-ubuntu')
    expect(jobs['web-browser-smoke']?.needs).toBe('e2e-workspace-build-ubuntu')
  })

  it('runs Bun CLI for manual PR full diagnostics without enabling native PR refreshes', () => {
    const child = readWorkflowFixture('reusable-miniapp-platform.yml') as { jobs: Record<string, WorkflowJob> }
    const job = child.jobs['bun-cli']!
    expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', context: { isPr: true } })).toBe(true)
    expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', context: { isPr: true, event: 'native_refresh' } })).toBe(false)
    expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', context: { isPr: true, event: 'pull_request' } })).toBe(false)
    expect(evaluateJobCondition(job, { eventName: 'pull_request', context: { isPr: true, event: 'pull_request' } })).toBe(false)
    expect(evaluateJobCondition(job, { eventName: 'schedule', context: { isPr: false } })).toBe(true)
  })

  it('runs the workspace build dependency for manual full diagnostics but keeps scoped gating on native PRs', async () => {
    const { jobs } = await workflow()
    const build = jobs['e2e-workspace-build-ubuntu']!
    const noScopes = { sharedCompilerHosts: false, webProjectBuilds: false, webBrowserSmoke: false, miniappPlatform: false, workspaceHmr: false, webE2eBaseline: false, webComponentBehavior: false }
    expect(evaluateJobCondition(build, { context: { isPr: true, scopes: noScopes } })).toBe(true)
    expect(evaluateJobCondition(build, { eventName: 'pull_request', context: { isPr: true, event: 'pull_request', scopes: noScopes } })).toBe(false)
    expect(evaluateJobCondition(build, { context: { isPr: true, event: 'native_refresh', scopes: noScopes } })).toBe(false)
    expect(evaluateJobCondition(build, { eventName: 'pull_request', context: { isPr: true, event: 'pull_request', scopes: { ...noScopes, webProjectBuilds: true } } })).toBe(true)
    expect(evaluateJobCondition(build, { eventName: 'pull_request', context: { isPr: true, event: 'pull_request', scopes: { ...noScopes, webE2eBaseline: true } } })).toBe(true)
    const webComponent = jobs['web-component-behavior-pr']!
    const webComponentContext = { isPr: true, platformLane: 'non-macos', scopes: noScopes }
    expect(evaluateJobCondition(webComponent, { eventName: 'pull_request', context: { ...webComponentContext, event: 'pull_request' } })).toBe(false)
    expect(evaluateJobCondition(webComponent, { eventName: 'pull_request', context: { ...webComponentContext, event: 'pull_request', scopes: { ...noScopes, webE2eBaseline: true } } })).toBe(false)
    expect(evaluateJobCondition(webComponent, { eventName: 'pull_request', context: { ...webComponentContext, event: 'pull_request', scopes: { ...noScopes, webComponentBehavior: true } } })).toBe(true)
    expect(evaluateJobCondition(webComponent, { eventName: 'workflow_dispatch', context: webComponentContext })).toBe(true)
    expect(evaluateJobCondition(webComponent, { eventName: 'workflow_dispatch', context: { ...webComponentContext, event: 'native_refresh' } })).toBe(false)
    expect(evaluateJobCondition(webComponent, { eventName: 'workflow_dispatch', diagnostic: 'lifecycle', context: webComponentContext })).toBe(false)
    for (const name of ['e2e-workspace-build-macos', 'miniapp-platform-build-gate', 'miniapp-platform', 'web-e2e-baseline-pr', 'workspace-hmr-pr']) {
      const job = jobs[name]!
      expect(evaluateJobCondition(job, { eventName: 'pull_request', context: { isPr: true, event: 'pull_request', scopes: noScopes } }), name).toBe(false)
      expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', context: { isPr: true, scopes: noScopes } }), name).toBe(true)
      expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', context: { isPr: true, event: 'native_refresh', scopes: noScopes } }), name).toBe(false)
      expect(evaluateJobCondition(job, { eventName: 'workflow_dispatch', diagnostic: 'lifecycle', context: { isPr: true, scopes: noScopes } }), name).toBe(false)
    }
  })

  it('keeps every full OS/shard combination and excludes unrelated manual work', async () => {
    const { jobs } = await workflow()
    const child = readWorkflowFixture('reusable-miniapp-platform.yml')
    expect(child.jobs.miniapp.strategy.matrix).toEqual({ shard: [1, 2, 3, 4] })
    expect(jobs['miniapp-platform']?.strategy?.matrix.include).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.miniapp'))
    for (const [name, job] of Object.entries(jobs)) {
      if (['pr-context', 'shared-layout-windows-diagnostic', 'lifecycle-diagnostic', 'runtime-publication-diagnostic', 'plugin-watch-readiness-diagnostic', 'windows-process-narrow-diagnostic', 'windows-native-runtime-cleanup-diagnostic', 'windows-startup-fallback-diagnostic', 'windows-dev-cleanup-diagnostic', 'native-compiler-batch-diagnostic', 'bun-build-diagnostic'].includes(name)) {
        continue
      }
      expect(job.if, `${name} must stay outside a bounded diagnostic run`).toSatisfy((condition: string) =>
        condition.includes('!inputs.hmr-diagnostic || inputs.hmr-diagnostic == \'full\'')
        || condition.includes(frozenWorkflowText('needs.pr-context.outputs.is_pr == \'true\'', 'ci-e2e'))
        || condition.includes('needs.bun-build-diagnostic.result == \'success\''),
      )
    }
  })

  it('validates frozen identity only for callers that submitted an approved PR context', async () => {
    const reusable = parse(await readFile(new URL('../../.github/workflows/reusable-node-command.yml', import.meta.url), 'utf8')) as { jobs: { run: { steps: Array<{ name?: string, if?: string, uses?: string }> } } }
    const validate = reusable.jobs.run.steps.find(step => step.uses === './.github/actions/verify-frozen-job-context')
    expect(validate?.if).toBe('inputs.pr_context != \'\'')
    for (const name of ['windows-process-identity-probe.yml', 'web-watcher-throttle-diagnostic.yml', 'web-consumer-diagnostic.yml']) {
      const config = parse(await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8')) as { jobs: Record<string, { uses?: string, with?: Record<string, unknown> }> }
      const calls = Object.values(config.jobs).filter(job => job.uses === './.github/workflows/reusable-node-command.yml')
      expect(calls.length, name).toBeGreaterThan(0)
      for (const call of calls) {
        expect(call.with?.pr_context, `${name} must stay a standalone diagnostic`).toBeUndefined()
      }
    }
  })
})
