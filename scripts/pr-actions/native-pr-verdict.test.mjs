import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { assertNativePrVerdict, parseDeferredJobs } from '../../.github/scripts/native-pr-verdict.mjs'

const { profiles: declared } = JSON.parse(readFileSync(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
const profiles = Object.fromEntries(Object.entries(declared).filter(([, profile]) => profile?.pr !== false))
const names = Object.keys(profiles)
// 后置任务只来自策略声明，测试与 workflow 使用同一份派生结果。
const deferred = new Set(names.filter(name => (profiles[name].tier ?? 1) > 1))
const sha = value => value.repeat(40)
const execute = promisify(execFile)
const script = fileURLToPath(new URL('../../.github/scripts/native-pr-verdict.mjs', import.meta.url))
const workflow = parse(readFileSync(new URL('../../.github/workflows/ci-pr.yml', import.meta.url), 'utf8'))

function fixture(selected = ['ci', 'ci-performance'], documentationOnly = false) {
  const context = {
    schemaVersion: 1,
    event: 'pull_request',
    repository: 'example/project',
    runId: '123',
    runAttempt: 2,
    isPr: true,
    shouldRun: true,
    prNumber: 42,
    headSha: sha('a'),
    baseSha: sha('b'),
    driverSha: sha('c'),
    checkoutSha: sha('c'),
    checkoutMode: 'merge',
    headRef: 'feature',
    baseRef: 'main',
    headRepository: 'example/fork',
    deferredJobs: [...deferred].sort(),
    selections: Object.fromEntries(names.map(name => [name, selected.includes(name)])),
    documentationOnly,
    documentationPaths: documentationOnly ? ['README.md'] : [],
    documentationChecks: [],
  }
  // 使用真实 workflow 的依赖集合，避免手写 fixture 漏掉平台门禁仍保持全绿。
  const results = { approval: 'success', plan: 'success', macos: documentationOnly ? 'skipped' : 'success', documentation: documentationOnly ? 'success' : 'skipped' }
  const needs = Object.fromEntries(workflow.jobs.verdict.needs.map(name => [name, { result: results[name] ?? (context.selections[name] ? 'success' : 'skipped') }]))
  return { context, needs }
}

function assertFixture({ context, needs }) {
  return assertNativePrVerdict(context, needs, profiles)
}

describe('native PR frozen snapshot verdict', () => {
  it('accepts a complete mix of selected successes and deliberately skipped profiles', () => {
    const state = fixture()
    expect(assertFixture(state)).toBe(state.context)
    expect(state.needs.ci.result).toBe('success')
    expect(state.needs['ci-policy'].result).toBe('skipped')
  })

  it('accepts every selected profile and the real documentation-only route', () => {
    expect(assertFixture(fixture(names))).toBeDefined()
    const documentation = fixture([], true)
    expect(assertFixture(documentation)).toBe(documentation.context)
    expect(documentation.needs.documentation.result).toBe('success')
    expect(names.every(name => documentation.needs[name].result === 'skipped')).toBe(true)
  })

  it('does not re-resolve mutable refs for ordinary or refresh snapshots', () => {
    const request = vi.fn(() => {
      throw new Error('Verdict must not read the network')
    })
    vi.stubGlobal('fetch', request)
    try {
      expect(assertFixture(fixture())).toBeDefined()
      const refresh = fixture()
      Object.assign(refresh.context, { event: 'native_refresh', driverSha: sha('d'), controlRef: 'main', headRepository: 'example/project', headRepositoryId: 1, baseRepositoryId: 1 })
      expect(assertFixture(refresh)).toBe(refresh.context)
      expect(request).not.toHaveBeenCalled()
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it.each(['approval', 'plan', 'macos', 'ci', 'ci-performance'])('requires selected job %s to succeed', (name) => {
    for (const result of ['failure', 'cancelled', 'skipped', 'neutral', 'pending', '', null, undefined, true, 1]) {
      const state = fixture()
      state.needs[name].result = result
      expect(() => assertFixture(state)).toThrow(`Native PR job ${name} must be success`)
    }
  })

  it.each([
    ['pull_request', false, 'success'],
    ['pull_request', true, 'skipped'],
    ['merge_group', false, 'skipped'],
    ['merge_group', true, 'skipped'],
  ])('enforces the macOS result for %s documentationOnly=%s', (event, documentationOnly, expected) => {
    const state = fixture(documentationOnly ? [] : ['ci'], documentationOnly)
    if (event === 'merge_group') {
      Object.assign(state.context, { event, isPr: false, checkoutMode: 'merge-group' })
    }
    state.needs.macos.result = expected
    expect(assertFixture(state)).toBe(state.context)
    for (const result of ['success', 'skipped', 'failure', 'cancelled', 'neutral', 'pending', '', null, undefined].filter(value => value !== expected)) {
      state.needs.macos.result = result
      expect(() => assertFixture(state)).toThrow(`Native PR job macos must be ${expected}`)
    }
  })

  it('accepts an explicitly skipped macOS lane for an unrelated frozen diff', () => {
    const state = fixture(['ci'])
    state.context.macosRequired = false
    state.needs.macos.result = 'skipped'
    expect(assertFixture(state)).toBe(state.context)
  })

  it('rejects a skipped selected job when no job has failed', () => {
    const state = fixture(['ci'])
    state.needs.ci.result = 'skipped'
    expect(() => assertFixture(state)).toThrow('Native PR job ci must be success')
  })

  it('rejects a skipped tier 1 job even when another job has already failed', () => {
    const state = fixture(['ci', 'ci-performance'])
    state.needs.ci.result = 'skipped'
    state.needs['ci-performance'].result = 'failure'
    // 前置任务不等待其他验证，跳过只能来自取消或未执行，不能当作已验收。
    expect(() => assertFixture(state)).toThrow('Native PR job ci must be success')
  })

  it.each(names.filter(name => !['ci', 'ci-performance'].includes(name)))('requires nonselected job %s to be exactly skipped', (name) => {
    for (const result of ['success', 'failure', 'cancelled', 'neutral', null, undefined]) {
      const state = fixture()
      state.needs[name].result = result
      expect(() => assertFixture(state)).toThrow(`Native PR job ${name} must be skipped`)
    }
  })

  it.each([false, true])('enforces the exact documentation result for documentationOnly=%s', (documentationOnly) => {
    for (const result of documentationOnly ? ['skipped', 'failure', 'cancelled', 'neutral', null] : ['success', 'failure', 'cancelled', 'neutral', null]) {
      const state = fixture(documentationOnly ? [] : ['ci'], documentationOnly)
      state.needs.documentation.result = result
      expect(() => assertFixture(state)).toThrow('Native PR job documentation must be')
    }
  })

  it('rejects all-skipped false greens and mixed documentation/product routing', () => {
    expect(() => assertFixture(fixture([]))).toThrow('must select profiles or documentation only')
    expect(() => assertFixture(fixture(['ci'], true))).toThrow('must select profiles or documentation only')
  })

  it.each(['approval', 'plan', 'macos', ...names, 'documentation'])('rejects the missing dependency %s', (name) => {
    const state = fixture()
    delete state.needs[name]
    expect(() => assertFixture(state)).toThrow('Incomplete or unknown native PR job results')
  })

  it.each(['verdict', 'unknown-profile'])('rejects extra dependency %s', (name) => {
    const state = fixture()
    state.needs[name] = { result: 'success' }
    expect(() => assertFixture(state)).toThrow('Incomplete or unknown native PR job results')
  })

  it.each([null, [], 'success', {}, { conclusion: 'success' }].map(value => [value]))('rejects an invalid job record %j', (result) => {
    const state = fixture()
    state.needs.ci = result
    expect(() => assertFixture(state)).toThrow()
  })

  it.each([null, [], 'success'].map(value => [value]))('rejects an invalid needs map %j', (needs) => {
    expect(() => assertNativePrVerdict(fixture().context, needs, profiles)).toThrow('Invalid native PR job results')
  })

  it.each(names)('requires an explicit frozen boolean selection for %s', (name) => {
    const missing = fixture()
    delete missing.context.selections[name]
    expect(() => assertFixture(missing)).toThrow('Incomplete or unknown frozen profile selections')
    for (const selected of ['true', 'false', 1, null, undefined]) {
      const state = fixture()
      state.context.selections[name] = selected
      expect(() => assertFixture(state)).toThrow('Invalid frozen profile selection')
    }
  })

  it('rejects unknown selections rather than ignoring unaccounted frozen work', () => {
    const state = fixture()
    state.context.selections.unknown = false
    expect(() => assertFixture(state)).toThrow('Incomplete or unknown frozen profile selections')
  })

  it.each([null, [], 'true'].map(value => [value]))('rejects invalid frozen selections %j', (selections) => {
    const state = fixture()
    state.context.selections = selections
    expect(() => assertFixture(state)).toThrow()
  })

  it.each([undefined, null, 'false', 0])('rejects an invalid documentation selection %j', (documentationOnly) => {
    const state = fixture()
    state.context.documentationOnly = documentationOnly
    expect(() => assertFixture(state)).toThrow('Invalid frozen documentation selection')
  })

  it.each([{ event: 'workflow_dispatch' }, { isPr: false }, { checkoutSha: sha('d') }, { baseSha: 'main' }, { runAttempt: 0 }])('uses the existing native context shape validation for %j', (change) => {
    const state = fixture()
    Object.assign(state.context, change)
    expect(() => assertFixture(state)).toThrow('Untrusted native PR context')
  })

  it.each([null, [], {}, { plan: {} }, { documentation: {} }, { verdict: {} }, { approval: {} }, { macos: {} }].map(value => [value]))('rejects invalid profile declarations %j', (value) => {
    const state = fixture()
    expect(() => assertNativePrVerdict(state.context, state.needs, value)).toThrow('Invalid native PR profile')
  })
})

describe('deferred job declaration', () => {
  it('accepts the declaration derived from the profile tiers', () => {
    expect(parseDeferredJobs([...deferred].sort(), profiles)).toEqual(deferred)
  })

  // 声明漂移会让裁决放宽错误的任务，比缺少声明更危险。
  it.each([undefined, null, '["ci-dimina"]', {}, [null], 'ci-dimina', ['unknown'], ['ci-dimina', 'ci-dimina'], ['ci']])('rejects the drifted declaration %j', (value) => {
    expect(() => parseDeferredJobs(value, profiles)).toThrow()
  })

  it.each([
    ['missing', undefined],
    ['unknown job', ['unknown']],
    ['tier 1 job', ['ci']],
  ])('fails closed when the frozen context has a %s declaration', (_, value) => {
    const state = fixture()
    if (value === undefined) {
      delete state.context.deferredJobs
    }
    else {
      state.context.deferredJobs = value
    }
    expect(() => assertFixture(state)).toThrow()
  })
})

describe('native PR verdict CLI', () => {
  it('fails stale-base snapshots with a clear revalidation message', async () => {
    const { context } = fixture()
    context.preflightStatus = 'STALE_BASE'
    const failure = await execute(process.execPath, [script], {
      env: { ...process.env, PR_FROZEN_CONTEXT: JSON.stringify(context), PR_NEEDS_JSON: '{}' },
    }).catch(error => error)
    expect(failure).toMatchObject({
      code: 1,
      stdout: '',
      stderr: expect.stringContaining(`PR snapshot requires revalidation because frozen base ${context.baseSha} is stale.`),
    })
    expect(failure.stderr).toContain('Selected checks were skipped, so this is not a test failure.')
    expect(failure.stderr).toContain('Create a fresh snapshot against current main or use the merge queue.')
  })

  it.each([false, true])('runs the real entry for documentationOnly=%s', async (documentationOnly) => {
    const { context, needs } = fixture(documentationOnly ? [] : ['ci'], documentationOnly)
    const result = await execute(process.execPath, [script], { env: { ...process.env, PR_FROZEN_CONTEXT: JSON.stringify(context), PR_NEEDS_JSON: JSON.stringify(needs) } })
    expect(result.stderr).toBe('')
    expect(result.stdout).toContain(`PR snapshot checks passed for frozen merge ${context.checkoutSha}`)
    // 摘要按层级分组，让前置失败不会藏在后置跳过之后。
    expect(result.stdout).toContain(`tier 1 前置：macos=${needs.macos.result}`)
    expect(result.stdout).toContain(`tier 2 后置：${[...deferred].map(name => `${name}=${needs[name].result}`).join(', ')}`)
  })

  it('runs the merge-group entry with its independent macOS gate skipped', async () => {
    const { context, needs } = fixture(['ci'])
    Object.assign(context, { event: 'merge_group', isPr: false, checkoutMode: 'merge-group' })
    needs.macos.result = 'skipped'
    const result = await execute(process.execPath, [script], { env: { ...process.env, PR_FROZEN_CONTEXT: JSON.stringify(context), PR_NEEDS_JSON: JSON.stringify(needs) } })
    expect(result.stderr).toBe('')
    expect(result.stdout).toContain(`PR snapshot checks passed for frozen merge ${context.checkoutSha}`)
    expect(result.stdout).toContain('macos=skipped')
  })

  it('exits nonzero without a success message for failed selected work', async () => {
    const { context, needs } = fixture()
    needs.ci.result = 'failure'
    await expect(execute(process.execPath, [script], { env: { ...process.env, PR_FROZEN_CONTEXT: JSON.stringify(context), PR_NEEDS_JSON: JSON.stringify(needs) } })).rejects.toMatchObject({ code: 1, stdout: '', stderr: expect.stringContaining('Native PR job ci must be success') })
  })

  it.each(['PR_FROZEN_CONTEXT', 'PR_NEEDS_JSON'])('fails closed for absent or malformed %s', async (name) => {
    const { context, needs } = fixture()
    for (const value of [undefined, '{']) {
      const env = { ...process.env, PR_FROZEN_CONTEXT: JSON.stringify(context), PR_NEEDS_JSON: JSON.stringify(needs), [name]: value }
      await expect(execute(process.execPath, [script], { env })).rejects.toMatchObject({ code: 1, stdout: '' })
    }
  })
})
