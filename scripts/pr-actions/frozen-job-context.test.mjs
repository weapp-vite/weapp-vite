import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { assertFrozenJobContext } from '../../.github/scripts/validate-job-pr-context.mjs'

const sha = value => value.repeat(40)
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
  selections: { ci: true, smoke: true, skipped: false },
}
const env = { GITHUB_REPOSITORY: context.repository, GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2', GITHUB_SHA: sha('c') }

describe('frozen context inside actual jobs', () => {
  it('keeps original source pins while authenticating a separate macOS worker execution', () => {
    const worker = { ...context, platformLane: 'macos', macosWorker: { runId: '456', runAttempt: 1, driverSha: sha('d') } }
    const environment = { ...env, GITHUB_RUN_ID: '456', GITHUB_RUN_ATTEMPT: '1', GITHUB_SHA: sha('d'), GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main', GITHUB_WORKFLOW_REF: 'example/project/.github/workflows/ci-pr-macos-worker.yml@refs/heads/main' }
    expect(assertFrozenJobContext(worker, { checkoutMode: 'merge' }, 'ci', sha('c'), environment).checkoutSha).toBe(sha('c'))
    for (const change of [{ GITHUB_RUN_ID: '123' }, { GITHUB_SHA: sha('c') }, { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_WORKFLOW_REF: 'example/project/.github/workflows/other.yml@refs/heads/main' }]) {
      expect(() => assertFrozenJobContext(worker, { checkoutMode: 'merge' }, 'ci', sha('c'), { ...environment, ...change })).toThrow()
    }
  })

  it('validates both the merge and explicitly projected head without network access', () => {
    expect(assertFrozenJobContext(context, { checkoutMode: 'merge' }, 'ci', sha('c'), env).checkoutSha).toBe(sha('c'))
    expect(assertFrozenJobContext(context, { checkoutMode: 'head' }, 'smoke', sha('a'), env).checkoutSha).toBe(sha('a'))
  })

  it.each([
    [{ ...env, GITHUB_REPOSITORY: 'other/project' }, sha('c')],
    [{ ...env, GITHUB_RUN_ATTEMPT: '1' }, sha('c')],
    [{ ...env, GITHUB_SHA: sha('d') }, sha('c')],
    [env, sha('d')],
  ])('rejects stale or mismatched identities', (environment, checkout) => {
    expect(() => assertFrozenJobContext(context, { checkoutMode: 'merge' }, 'ci', checkout, environment)).toThrow()
  })

  it('reuses the same frozen context when a failed job reruns in a later attempt', () => {
    expect(assertFrozenJobContext(context, { checkoutMode: 'merge' }, 'ci', sha('c'), { ...env, GITHUB_RUN_ATTEMPT: '3' }).checkoutSha).toBe(sha('c'))
  })

  it('checks documentation without treating all skipped product profiles as selected', () => {
    const docs = { ...context, documentationOnly: true }
    expect(assertFrozenJobContext(docs, undefined, 'documentation', sha('c'), env).shouldRun).toBe(true)
    expect(() => assertFrozenJobContext(context, undefined, 'documentation', sha('c'), env)).toThrow('Unselected')
  })

  it('keeps refresh control identity separate from merge, head and documentation checkouts', () => {
    const refresh = { ...context, event: 'native_refresh', driverSha: sha('d'), controlRef: 'main', headRepository: context.repository, headRepositoryId: 1, baseRepositoryId: 1, documentationOnly: true }
    const environment = { ...env, GITHUB_SHA: sha('d') }
    expect(assertFrozenJobContext(refresh, { checkoutMode: 'merge' }, 'ci', sha('c'), environment).checkoutSha).toBe(sha('c'))
    expect(assertFrozenJobContext(refresh, { checkoutMode: 'head' }, 'smoke', sha('a'), environment).checkoutSha).toBe(sha('a'))
    expect(assertFrozenJobContext(refresh, undefined, 'documentation', sha('c'), environment).shouldRun).toBe(true)
    expect(() => assertFrozenJobContext(refresh, { checkoutMode: 'merge' }, 'ci', sha('d'), environment)).toThrow('checkout mismatch')
    expect(() => assertFrozenJobContext(refresh, { checkoutMode: 'merge' }, 'ci', sha('c'), env)).toThrow('driver mismatch')
    expect(() => assertFrozenJobContext(refresh, undefined, 'documentation', sha('d'), environment)).toThrow('checkout mismatch')
    expect(() => assertFrozenJobContext({ ...refresh, selections: {} }, { checkoutMode: 'merge' }, 'ci', sha('c'), environment)).toThrow()
    expect(() => assertFrozenJobContext({ ...refresh, headRepositoryId: 0 }, { checkoutMode: 'merge' }, 'ci', sha('c'), environment)).toThrow()
    expect(() => assertFrozenJobContext({ ...refresh, headRepository: context.headRepository, headRepositoryId: 2 }, { checkoutMode: 'merge' }, 'ci', sha('c'), environment)).toThrow()
  })

  it('allows documentation-only merge groups to use the documentation slice', () => {
    const group = {
      ...context,
      event: 'merge_group',
      isPr: false,
      prNumber: null,
      headRepository: context.repository,
      checkoutMode: 'merge-group',
      documentationOnly: true,
      preflightStatus: 'READY',
    }
    expect(assertFrozenJobContext(group, undefined, 'documentation', sha('c'), env).shouldRun).toBe(true)
    expect(() => assertFrozenJobContext({ ...group, selections: {} }, { checkoutMode: 'merge' }, 'ci', sha('c'), env)).toThrow('Missing native PR profile selection')
  })

  it('refuses unselected profiles and preserves manual reference contexts', () => {
    expect(() => assertFrozenJobContext(context, { checkoutMode: 'merge' }, 'skipped', sha('c'), env)).toThrow('Unselected')
    const manual = { ...context, event: undefined, isPr: false, checkoutMode: 'ref', selections: undefined }
    expect(assertFrozenJobContext(manual, { checkoutMode: 'head' }, 'smoke', sha('c'), env).checkoutSha).toBe(sha('c'))
  })
})

it('validates an older PR head without loading the validator from that head', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'frozen-old-head-'))
  const execute = promisify(execFile)
  try {
    await execute('git', ['init', '--quiet', directory])
    await writeFile(path.join(directory, 'old-source.txt'), 'head predates the validation action\n')
    await execute('git', ['add', 'old-source.txt'], { cwd: directory })
    await execute('git', ['-c', 'user.name=Contract', '-c', 'user.email=contract@example.test', 'commit', '--quiet', '-m', 'Initial fixture'], { cwd: directory })
    const { stdout } = await execute('git', ['rev-parse', 'HEAD'], { cwd: directory })
    const headSha = stdout.trim()
    const frozen = { ...context, headSha, selections: { 'ci-performance': true } }
    const helper = fileURLToPath(new URL('../../.github/scripts/validate-job-pr-context.mjs', import.meta.url))
    const result = await execute(process.execPath, [helper], { cwd: directory, env: { ...process.env, ...env, PR_PROFILE: 'ci-performance', PR_FROZEN_CONTEXT: JSON.stringify(frozen) } })
    expect(result.stderr).toBe('')
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
})
