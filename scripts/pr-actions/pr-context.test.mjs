import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'
import { createGitHubGet } from '../../.github/scripts/github-api.mjs'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters, profilePaths, resolvePrContext, validatePrContext } from '../../.github/scripts/pr-context.mjs'

const driverSha = 'a'.repeat(40)
const headSha = 'b'.repeat(40)
const baseSha = 'c'.repeat(40)
const mergeSha = 'd'.repeat(40)
const input = { repository: 'example/project', runId: '123', driverSha, refName: 'main', prNumber: '42' }
const pull = {
  number: 42,
  state: 'open',
  merge_commit_sha: mergeSha,
  head: { sha: headSha, ref: 'feature/change', repo: { full_name: 'contributor/project' } },
  base: { sha: baseSha, ref: 'main', repo: { full_name: input.repository } },
}
const merge = { sha: mergeSha, parents: [{ sha: baseSha }, { sha: headSha }] }
const respond = endpoint => endpoint.startsWith('/git/ref/') ? { object: { sha: baseSha } } : endpoint.startsWith('/git/commits/') ? merge : pull

describe('shared GitHub API client', () => {
  it('prefixes the repository and forwards the optional API version', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ id: 1 }) }))
    vi.stubGlobal('fetch', fetch)
    try {
      const get = createGitHubGet({ repository: 'example/project', token: 'secret', apiUrl: 'https://api.example', apiVersion: '2022-11-28' })
      await expect(get('/pulls/42')).resolves.toEqual({ id: 1 })
      const [url, options] = fetch.mock.calls[0]
      expect(url).toBe('https://api.example/repos/example/project/pulls/42')
      expect(options.headers).toEqual({ 'authorization': 'Bearer secret', 'accept': 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' })
      expect(options.signal).toBeInstanceOf(AbortSignal)
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('fails closed with the endpoint when the API rejects the request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    try {
      const get = createGitHubGet({ repository: 'example/project', token: 'secret' })
      await expect(get('/pulls/42')).rejects.toThrow('GitHub API 404: /pulls/42')
    }
    finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('manual PR target resolution', () => {
  it('keeps shared workflow, action and script changes inside the always-run selection', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    // 共享基础设施被任一 profile 引用；遗漏覆盖会让“改了共享工作流却不重跑相关检查”静默发生。
    for (const shared of ['.github/workflows/reusable-node-command.yml', '.github/actions/setup-node/action.yml', '.github/scripts/ci-toolchain.mjs', '.github/ci-toolchain.json', '.node-version']) {
      expect(policy.alwaysPaths.some(pattern => matchesFilters([shared], [pattern])), shared).toBe(true)
    }
  })

  it('selects the changeset guard for version PRs even after pnpm consumes the intent files', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    const files = ['.changeset/ledger.yaml', 'packages/consumer/package.json', 'packages/consumer/CHANGELOG.md']
    expect(matchesFilters(files, profilePaths('ci-policy', policy.prProfiles['ci-policy'], policy.alwaysPaths))).toBe(true)
  })

  it('declares an explicit macOS path policy separately from profile paths', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    expect(policy.macosPaths).toContain('packages/ast-native/**')
    expect(policy.macosPaths).toContain('.github/workflows/ci-pr-macos-*.yml')
    expect(policy.macosPaths).toContain('packages/weapp-vite/src/runtime/watch/**')
    expect(policy.macosPaths).toContain('.github/actions/**')
    expect(policy.macosPaths).not.toContain('.github/workflows/**')
  })

  it('keeps relocated contract tests inside their original CI task selection', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    const selected = (name, profile, file) => matchesFilters([file], profilePaths(name, profile, policy.alwaysPaths))
    const prSelected = file => Object.entries(policy.prProfiles)
      .filter(([name, profile]) => selected(name, profile, file))
      .map(([name]) => name)
    for (const file of ['scripts/refresh-deepwiki/refresh-deepwiki.test.ts', 'scripts/refresh-deepwiki/refresh-deepwiki-workflow.test.ts']) {
      expect(prSelected(file)).toContain('ci-policy')
    }
    expect(prSelected('scripts/pr-actions/playwrightCache.test.mjs')).toContain('ci-vite-host-consumer')
    // ci-dimina 是手动验证任务（pr:false），只参与受保护运行的任务选择。
    expect(selected('ci-dimina', policy.profiles['ci-dimina'], 'scripts/pr-actions/dimina-ci.test.ts')).toBe(true)
  })

  it('accepts at most one conservative fallback profile for unclassified inputs', () => {
    const document = { alwaysPaths: [], pathGroups: {}, profiles: { ci: { paths: ['packages/**'], fallback: true }, smoke: { paths: ['docs/**'] } } }
    expect(resolvePrCheckPolicy(document).prProfiles.ci.fallback).toBe(true)
    document.profiles.smoke.fallback = true
    expect(() => resolvePrCheckPolicy(document)).toThrow('fallback profile')
  })

  it('uses the invocation commit for standalone or scheduled validation without querying PRs', async () => {
    const get = vi.fn()
    expect(await resolvePrContext({ ...input, prNumber: '' }, get)).toMatchObject({
      isPr: false,
      shouldRun: true,
      prNumber: null,
      driverSha,
      headSha: driverSha,
      checkoutSha: driverSha,
      baseSha: '',
    })
    expect(get).not.toHaveBeenCalled()
  })

  it('freezes fork PR head and base independently of the main workflow commit', async () => {
    const get = vi.fn(respond)
    const context = await resolvePrContext(input, get)
    expect(context).toMatchObject({
      isPr: true,
      shouldRun: true,
      prNumber: 42,
      driverSha,
      headSha,
      baseSha,
      checkoutSha: mergeSha,
      checkoutMode: 'merge',
      headRef: pull.head.ref,
      baseRef: pull.base.ref,
      headRepository: pull.head.repo.full_name,
    })
    expect(get).toHaveBeenCalledWith('/pulls/42')
    expect(get).toHaveBeenCalledWith(`/git/commits/${mergeSha}`)
  })

  it('keeps head-only performance validation available without a merge candidate', async () => {
    const get = vi.fn(async endpoint => endpoint.startsWith('/git/ref/') ? respond(endpoint) : { ...pull, merge_commit_sha: null })
    expect(await resolvePrContext({ ...input, checkoutMode: 'head' }, get)).toMatchObject({ checkoutSha: headSha, checkoutMode: 'head' })
    expect(get).toHaveBeenCalledTimes(4)
  })

  it('rejects unavailable or stale merge candidates instead of falling back to head', async () => {
    await expect(resolvePrContext(input, async endpoint => endpoint.startsWith('/git/ref/') ? respond(endpoint) : ({ ...pull, merge_commit_sha: null }))).rejects.toThrow('no merge candidate')
    for (const parents of [[{ sha: baseSha }], [{ sha: headSha }, { sha: baseSha }], [{ sha: driverSha }, { sha: headSha }]]) {
      await expect(resolvePrContext(input, async endpoint => endpoint.startsWith('/git/commits/') ? { ...merge, parents } : respond(endpoint))).rejects.toThrow('does not match')
    }
  })

  it('preserves frozen identity and attempt when target resolution fails', async () => {
    const error = await resolvePrContext({ ...input, runAttempt: 2 }, async endpoint => endpoint.startsWith('/git/ref/') ? respond(endpoint) : ({ ...pull, merge_commit_sha: null })).catch(error => error)
    expect(error.prContext).toMatchObject({
      runId: input.runId,
      runAttempt: 2,
      isPr: true,
      headSha,
      baseSha,
      checkoutSha: headSha,
      resolutionError: expect.stringContaining('no merge candidate'),
    })
    const get = vi.fn().mockRejectedValue(new Error('API unavailable'))
    const unidentified = await resolvePrContext(input, get).catch(error => error)
    expect(unidentified.prContext).toBeUndefined()
  })

  it('rejects a merge based on an old branch tip even when REST metadata agrees with it', async () => {
    const get = vi.fn(async endpoint => endpoint.startsWith('/git/ref/') ? { object: { sha: driverSha } } : respond(endpoint))
    const error = await resolvePrContext(input, get).catch(error => error)
    expect(error.message).toContain('merge candidate does not match')
    expect(error.prContext).toMatchObject({ headSha, baseSha: driverSha, resolutionError: expect.stringContaining('does not match') })
    expect(get.mock.calls.some(([endpoint]) => endpoint.startsWith('/git/commits/'))).toBe(true)
  })

  it.each(['0', '-1', '1;echo unsafe', '1\n2', '1.5', '9007199254740992'])('rejects invalid PR input %s before querying', async (prNumber) => {
    const get = vi.fn()
    await expect(resolvePrContext({ ...input, prNumber }, get)).rejects.toThrow('positive PR number')
    expect(get).not.toHaveBeenCalled()
  })

  it.each([
    { ...pull, state: 'closed' },
    { ...pull, base: { ...pull.base, repo: { full_name: 'another/project' } } },
    { ...pull, head: { ...pull.head, repo: null } },
  ])('rejects closed, foreign-target or deleted-source PRs', async (candidate) => {
    await expect(resolvePrContext(input, async () => candidate)).rejects.toThrow('open and target this repository')
  })

  it('preserves path filters and considers both sides of a rename', async () => {
    const get = vi.fn(async endpoint => endpoint.includes('/files?')
      ? [{ filename: 'docs/moved.md', previous_filename: 'packages/feature/old.ts' }]
      : respond(endpoint))
    expect((await resolvePrContext({ ...input, paths: ['packages/**'] }, get)).shouldRun).toBe(true)
    expect((await resolvePrContext({ ...input, paths: ['extensions/**'] }, get)).shouldRun).toBe(false)
  })

  it('preserves branch restrictions without querying files for an excluded base', async () => {
    const get = vi.fn().mockResolvedValue(pull)
    expect((await resolvePrContext({ ...input, baseBranches: ['next'], paths: ['packages/**'] }, get)).shouldRun).toBe(false)
    expect(get).toHaveBeenCalledTimes(2)
    expect(get.mock.calls.some(([endpoint]) => endpoint.includes('/files?') || endpoint.startsWith('/git/commits/'))).toBe(false)
  })

  it('keeps validation when the changed-files API reaches its truncation limit', async () => {
    const get = vi.fn(async endpoint => endpoint.includes('/files?')
      ? Array.from({ length: 100 }, (_, index) => ({ filename: `docs/${index}.md` }))
      : respond(endpoint))
    expect((await resolvePrContext({ ...input, paths: ['packages/**'] }, get)).shouldRun).toBe(true)
    expect(get.mock.calls.filter(([endpoint]) => endpoint.includes('/files?'))).toHaveLength(30)
  })

  it.each(['head', 'base'])('rejects %s movement while resolving the file scope', async (changed) => {
    let reads = 0
    let baseReads = 0
    const get = async (endpoint) => {
      if (endpoint.includes('/files?')) {
        return [{ filename: 'packages/feature/index.ts' }]
      }
      if (endpoint.startsWith('/git/commits/')) {
        return merge
      }
      if (endpoint.startsWith('/git/ref/')) {
        return changed === 'base' && ++baseReads > 1 ? { object: { sha: 'd'.repeat(40) } } : respond(endpoint)
      }
      reads++
      return reads === 1 ? pull : { ...pull, [changed]: { ...pull[changed], sha: 'd'.repeat(40) } }
    }
    await expect(resolvePrContext({ ...input, paths: ['packages/**'] }, get)).rejects.toThrow('PR changed')
  })

  it('rechecks head/base even when there are no path filters', async () => {
    let reads = 0
    await expect(resolvePrContext(input, async (endpoint) => {
      if (endpoint.startsWith('/git/commits/')) {
        return merge
      }
      if (endpoint.startsWith('/git/ref/')) {
        return respond(endpoint)
      }
      return ++reads === 1 ? pull : { ...pull, head: { ...pull.head, sha: driverSha } }
    })).rejects.toThrow('PR changed')
  })

  it('supports ordered negative patterns and package wildcard matches', () => {
    expect(matchesFilters(['packages/agent-core/src/index.ts'], ['packages/agent-*/**'])).toBe(true)
    expect(matchesFilters(['packages/core/test/example.ts'], ['packages/**', '!packages/**/test/**'])).toBe(false)
    expect(matchesFilters(['packages/core/test/public.ts'], ['packages/**', '!packages/**/test/**', 'packages/**/test/public.ts'])).toBe(true)
  })

  it('applies shared trigger paths and derived entrypoints only when the profile has its own path filter', () => {
    expect(profilePaths('ci', { paths: [] }, ['.github/workflows/ci-pr.yml'])).toEqual([])
    expect(profilePaths('ci', { paths: ['packages/**'] }, ['.github/workflows/ci-pr.yml'])).toEqual([
      '.github/workflows/ci-pr.yml',
      '.github/workflows/ci.yml',
      '.github/workflows/validate-ci.yml',
      'packages/**',
    ])
  })
})

describe('manual PR reporting identity', () => {
  it('binds PR evidence to its dispatch run, preserving the separate candidate SHA', async () => {
    const context = await resolvePrContext(input, respond)
    const run = { id: Number(input.runId), head_sha: driverSha, event: 'workflow_dispatch' }
    expect(validatePrContext(context, run, input.repository)).toBe(context)
    for (const changed of [
      { ...context, driverSha: headSha },
      { ...context, runId: '456' },
      { ...context, repository: 'another/project' },
      { ...context, checkoutSha: 'invalid' },
      { ...context, checkoutMode: 'head' },
      { ...context, baseSha: 'invalid' },
    ]) {
      expect(() => validatePrContext(changed, run, input.repository)).toThrow()
    }
    expect(() => validatePrContext(context, { ...run, event: 'push' }, input.repository)).toThrow()
  })
})

it('writes and verifies build manifests against the candidate SHA rather than the main dispatch SHA', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'pr-artifact-identity-'))
  try {
    await mkdir(path.join(directory, 'packages/example/dist'), { recursive: true })
    await writeFile(path.join(directory, 'packages/example/dist/index.js'), 'export const value = 1\n')
    const env = { ...process.env, GITHUB_SHA: driverSha, BUILD_ARTIFACT_EXPECTED_COMMIT: mergeSha }
    execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../create-build-artifact-manifest.mjs')], { cwd: directory, env })
    const manifest = JSON.parse(await readFile(path.join(directory, '.tmp/build-artifact-manifest.json'), 'utf8'))
    expect(manifest.commit).toBe(mergeSha)
    execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../verify-build-artifact-manifest.mjs')], { cwd: directory, env })
    expect(() => execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../verify-build-artifact-manifest.mjs')], {
      cwd: directory,
      env: { ...env, BUILD_ARTIFACT_EXPECTED_COMMIT: driverSha },
      stdio: 'pipe',
    })).toThrow()
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
})
