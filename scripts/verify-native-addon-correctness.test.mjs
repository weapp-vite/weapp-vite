import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { baselineManifest } from './nativeAddonCorrectness/manifest.mjs'
import { verifyNativeExports, verifyNativeReport } from './verify-native-addon-correctness.mjs'
import { frozenWorkflowText, readWorkflowFixture } from './workflowFixture.mjs'

const packageRoot = path.resolve('fixture-native-package')

async function addonJob() {
  return readWorkflowFixture('native-addon-correctness.yml').jobs['actual-addon']
}

async function gateJob() {
  return readWorkflowFixture('native-addon-correctness.yml').jobs['evidence-gate']
}

function successfulReport() {
  const counts = baselineManifest.suites.map(suite => [suite.file, suite.minimumAssertions])
  const totalTests = counts.reduce((sum, [, count]) => sum + count, 0)
  return {
    success: true,
    numTotalTestSuites: counts.length,
    numPassedTestSuites: counts.length,
    numFailedTestSuites: 0,
    numPendingTestSuites: 0,
    numTotalTests: totalTests,
    numPassedTests: totalTests,
    numFailedTests: 0,
    numPendingTests: 0,
    numTodoTests: 0,
    testResults: counts.map(([name, count]) => ({
      name: path.join(packageRoot, name),
      status: 'passed',
      assertionResults: Array.from({ length: count }, () => ({ status: 'passed', failureMessages: [] })),
    })),
  }
}

describe('actual-addon correctness evidence gate', () => {
  it('accepts complete results and emits only portable file names and counts', () => {
    const summary = verifyNativeReport(successfulReport(), packageRoot)
    const expectedTests = baselineManifest.suites.reduce((sum, suite) => sum + suite.minimumAssertions, 0)
    expect(summary.passed).toBe(expectedTests)
    expect(summary.skipped).toBe(0)
    expect(summary.suites.map(suite => suite.file)).toEqual(baselineManifest.suites.map(suite => `packages/ast-native/${suite.file}`))
    expect(JSON.stringify(summary)).not.toContain(packageRoot)
  })

  it.each(['skipped', 'todo', 'pending', 'failed', undefined])('rejects an assertion whose status is %s', (status) => {
    const report = successfulReport()
    report.testResults[0].assertionResults[0].status = status
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
  })

  it.each(['numFailedTestSuites', 'numPendingTestSuites', 'numFailedTests', 'numPendingTests', 'numTodoTests'])('rejects unexecuted aggregate counter %s', (key) => {
    const report = successfulReport()
    report[key] = 1
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
    delete report[key]
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
  })

  it.each(['numTotalTestSuites', 'numPassedTestSuites', 'numTotalTests', 'numPassedTests'])('rejects missing or inconsistent positive counter %s', (key) => {
    const report = successfulReport()
    report[key] = 0
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
    report[key] = 1.5
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
    delete report[key]
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
  })

  it.each([
    report => report.testResults.pop(),
    report => report.testResults.push(report.testResults[0]),
    report => report.testResults[0].assertionResults.pop(),
    report => report.testResults[0].assertionResults.splice(0),
    report => report.testResults[0].name = 'unexpected.test.ts',
    report => delete report.testResults[0].name,
    report => report.testResults[0].status = 'failed',
    report => report.testResults[0].assertionResults[0].failureMessages.push('hidden failure'),
    report => report.numTotalTests++,
    report => report.numPassedTestSuites--,
    report => report.numTotalTestSuites = report.numPassedTestSuites = 1,
    report => report.success = false,
  ])('rejects partial or inconsistent results %#', (mutate) => {
    const report = successfulReport()
    mutate(report)
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
  })

  it.each([undefined, null, {}, { success: true, testResults: [] }])('rejects missing, empty, or incomplete report %j', (report) => {
    expect(() => verifyNativeReport(report, packageRoot)).toThrow()
  })

  it('rejects a missing addon object or required export without skipping', () => {
    expect(() => verifyNativeExports(undefined)).toThrow('Required native export is missing')
    const names = [
      'analyzeCompilerScriptsNative',
      'analyzeNpmChunksNative',
      'analyzeScriptNative',
      'analyzeScriptsNative',
      'collectFeatureFlagsNative',
      'collectOnPageScrollDiagnosticsNative',
      'getVueSfcSignaturePayloadNative',
      'mayContainPlatformApiAccessNative',
      'mayContainStaticRequireLiteralNative',
    ]
    const binding = Object.fromEntries(names.map(name => [name, () => {}]))
    expect(verifyNativeExports(binding)).toEqual(names)
    for (const name of names) {
      expect(() => verifyNativeExports({ ...binding, [name]: undefined })).toThrow(name)
    }
  })

  it('rejects the former 88-test report that omits ambient compiler parity', () => {
    const report = successfulReport()
    report.testResults.splice(1, 1)
    report.numTotalTestSuites = report.numPassedTestSuites = baselineManifest.suites.length - 1
    const removed = baselineManifest.suites[1].minimumAssertions
    report.numTotalTests = report.numPassedTests = baselineManifest.suites.reduce((sum, suite) => sum + suite.minimumAssertions, 0) - removed
    expect(() => verifyNativeReport(report, packageRoot)).toThrow('omits suites or assertions')
  })

  it.each([0, 6])('rejects ambient compiler parity with only %s results', (count) => {
    const report = successfulReport()
    report.testResults[1].assertionResults.splice(count)
    const total = baselineManifest.suites.reduce((sum, suite) => sum + suite.minimumAssertions, 0)
    const ambient = baselineManifest.suites[1].minimumAssertions
    report.numTotalTests = report.numPassedTests = total - ambient + count
    expect(() => verifyNativeReport(report, packageRoot)).toThrow('failed, empty, or partial')
  })
})

describe('actual-addon CI execution contract', () => {
  it('builds and validates every native target on its matching host runner', async () => {
    const job = await addonJob()
    // 平台矩阵必须先通过本机 runner 准入和共享契约门禁，且任一目标失败即停止其余目标。
    expect(job.needs).toEqual(['vm-admission', 'evidence-gate'])
    expect(job.if).toContain('needs.vm-admission.result == \'success\'')
    expect(job.strategy['fail-fast']).toBe(true)
    // eslint-disable-next-line no-template-curly-in-string -- 验证 GitHub Actions 的表达式原文。
    expect(job.strategy.matrix.include).toBe('${{ fromJSON(inputs.pr_context).ciToolchain.nativeAddon.targets }}')
    expect(job['runs-on']).toContain('startsWith(matrix.runner, \'wv-macos-vm-\')')
    expect(job['runs-on']).toContain('"group":"weapp-vite-macos-ci","labels":"{0}"')
    expect(job['runs-on']).toContain('|| matrix.runner }}')
    const node = job.steps.find(step => step.uses === './.tmp/pr-driver/.github/actions/setup-node-pnpm')
    expect(node.with).toMatchObject({
      'node-version': 'default',
      'install-dependencies': 'false',
      'freeze-toolchain': 'false',
      'package-json-file': 'package.json',
      'cache-dependency-path': 'pnpm-lock.yaml',
      'cache': '$' + '{{ startsWith(matrix.runner, \'wv-macos-vm-\') && \'\' || \'pnpm\' }}',
    })
    const driver = job.steps.find(step => step.name === 'Check out the trusted correctness driver')
    // eslint-disable-next-line no-template-curly-in-string -- 可信 setup 必须来自执行 workflow 的冻结 revision。
    expect(driver.with).toMatchObject({ 'ref': '${{ github.sha }}', 'path': '.tmp/pr-driver', 'persist-credentials': false })
    expect(driver.if).toBeUndefined()
    expect(job.steps.indexOf(driver)).toBeLessThan(job.steps.indexOf(node))
    const rust = job.steps.find(step => step.run?.startsWith('rustup '))
    expect(rust['working-directory']).toBe('packages/ast-native')
    expect(rust.run).toBe('rustup show active-toolchain')
    const install = job.steps.find(step => step.run?.startsWith('pnpm install '))
    expect(install.run).toContain('--frozen-lockfile')
    expect(install.run).toContain('--ignore-scripts')
    const build = job.steps.find(step => step.run?.includes(' exec napi build '))
    expect(build).toBeUndefined()
    expect(job.steps.find(step => step.run === 'pnpm --filter @weapp-vite/ast-native native:build')).toBeDefined()
    // eslint-disable-next-line no-template-curly-in-string -- 验证 GitHub Actions 的表达式原文。
    expect(job.steps.find(step => step.run === 'node .tmp/pr-driver/scripts/nativeAddonPublication/validate.mjs --root=. --target=${{ matrix.id }} --require-binaries --assert-runtime')).toBeDefined()
  })

  it('requires the addon before the native tests and validates complete evidence even after test failure', async () => {
    const { steps } = await addonJob()
    const preflightIndex = steps.findIndex(step => step.run?.includes('verify-native-addon-correctness.mjs binding '))
    const testsIndex = steps.findIndex(step => step.run?.includes('verify-native-addon-correctness.mjs run '))
    const gateIndex = steps.findIndex(step => step.run?.includes('verify-native-addon-correctness.mjs report '))
    expect(preflightIndex).toBeGreaterThanOrEqual(0)
    expect(testsIndex).toBeGreaterThan(preflightIndex)
    expect(gateIndex).toBeGreaterThan(testsIndex)
    const tests = steps[testsIndex]
    expect(tests.run).toBe('node .tmp/pr-driver/scripts/verify-native-addon-correctness.mjs run .tmp/native-addon-correctness')
    expect(tests.run).not.toContain('--passWithNoTests')
    expect(steps[gateIndex].if).toBe('$' + '{{ !cancelled() }}')
    // 契约门禁只在 evidence-gate 中跑一次，矩阵内不得重复挂同一道门禁。
    expect(steps.some(step => step.run?.includes('scripts/verify-native-addon-correctness.test.mjs'))).toBe(false)
    expect(steps.some(step => step.run?.includes('turbo run build'))).toBe(false)
  })

  it('runs the trusted contract once as a cheap gate before the release matrix', async () => {
    const job = await gateJob()
    expect(job['runs-on']).toBe('ubuntu-latest')
    expect(job['timeout-minutes']).toBeGreaterThan(0)
    expect(job['timeout-minutes']).toBeLessThanOrEqual(120)
    expect(job.strategy).toBeUndefined()
    expect(job.steps.find(step => step.uses === './.github/actions/verify-frozen-job-context').with).toEqual({
      context: '$' + '{{ inputs.pr_context }}',
      profile: 'native-addon-correctness',
    })
    const driver = job.steps.find(step => step.with?.path === '.tmp/pr-driver')
    // eslint-disable-next-line no-template-curly-in-string -- 可信 driver 必须来自执行 workflow 的冻结 revision。
    expect(driver.with).toMatchObject({ 'ref': '${{ github.sha }}', 'persist-credentials': false })
    const node = job.steps.find(step => step.uses === './.tmp/pr-driver/.github/actions/setup-node-pnpm')
    expect(node.with).toMatchObject({
      'node-version': 'default',
      'install-dependencies': 'false',
      'freeze-toolchain': 'false',
      'package-json-file': 'package.json',
      'cache-dependency-path': 'pnpm-lock.yaml',
    })
    expect(job.steps.indexOf(driver)).toBeLessThan(job.steps.indexOf(node))
    const install = job.steps.find(step => step.run?.startsWith('pnpm install '))
    expect(install.run).toContain('--frozen-lockfile')
    expect(install.run).toContain('--ignore-scripts')
    const selfTest = job.steps.find(step => step.run?.includes('scripts/verify-native-addon-correctness.test.mjs'))
    expect(selfTest['working-directory']).toBeUndefined()
    expect(selfTest.run).toContain('--root .tmp/pr-driver --config scripts/vitest.config.mjs')
    expect(selfTest.run).toContain('scripts/nativeAddonCorrectness')
    expect(job.steps.some(step => step.run?.includes('native:build') || step.run?.startsWith('rustup '))).toBe(false)
  })

  it('uses a trusted driver with a frozen candidate manifest instead of candidate YAML or verifier code', async () => {
    const job = await addonJob()
    const driver = job.steps.find(step => step.with?.path === '.tmp/pr-driver')
    // eslint-disable-next-line no-template-curly-in-string -- 验证 GitHub Actions 的表达式原文。
    expect(driver.with.ref).toBe('${{ github.sha }}')
    expect(driver.with['persist-credentials']).toBe(false)
    // eslint-disable-next-line no-template-curly-in-string -- 验证 GitHub Actions 的表达式原文。
    expect(job.env.NATIVE_CORRECTNESS_EXPECTED_COMMIT).toBe(frozenWorkflowText('${{ needs.pr-context.outputs.checkout_sha }}', 'native-addon-correctness'))
    // eslint-disable-next-line no-template-curly-in-string -- 验证 GitHub Actions 的表达式原文。
    expect(job.env.NATIVE_CORRECTNESS_DRIVER_COMMIT).toBe('${{ github.sha }}')
    const planIndex = job.steps.findIndex(step => step.run?.includes('verify-native-addon-correctness.mjs plan '))
    const buildIndex = job.steps.findIndex(step => step.run === 'pnpm --filter @weapp-vite/ast-native native:build')
    expect(planIndex).toBeGreaterThanOrEqual(0)
    expect(planIndex).toBeLessThan(buildIndex)
    for (const step of job.steps.filter(step => step.run?.includes('verify-native-addon-correctness.mjs '))) {
      expect(step.run).toMatch(/^node \.tmp\/pr-driver\/scripts\/verify-native-addon-correctness\.mjs (?:plan|binding|run|report) /u)
    }
  })

  it('uploads hidden evidence through a strict two-JSON allowlist that excludes raw runner paths', async () => {
    const { steps } = await addonJob()
    const uploads = steps.filter(step => step.uses?.startsWith('actions/upload-artifact@'))
    expect(uploads).toHaveLength(1)
    expect(uploads[0].if).toBe('$' + '{{ !cancelled() }}')
    expect(uploads[0].with['include-hidden-files']).toBe(true)
    expect(uploads[0].with['if-no-files-found']).toBe('error')
    expect(uploads[0].with.path.trim().split('\n')).toEqual([
      '.tmp/native-addon-correctness/binding.json',
      '.tmp/native-addon-correctness/summary.json',
    ])
  })
})
