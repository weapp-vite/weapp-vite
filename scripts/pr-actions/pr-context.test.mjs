import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { createGitHubGet } from '../../.github/scripts/github-api.mjs'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters, profilePaths, resolveChangedProjects, resolveJobScopes, resolvePrContext, validatePrContext } from '../../.github/scripts/pr-context.mjs'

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

  it('expands job scopes with shared path groups and rejects malformed scope filters', () => {
    const policy = resolvePrCheckPolicy({
      alwaysPaths: [],
      pathGroups: { shared: ['packages/**'] },
      jobScopes: { web: ['$shared', 'e2e/**'] },
      profiles: { ci: { paths: [] } },
    })
    expect(policy.jobScopes.web).toEqual(['packages/**', 'e2e/**'])
    expect(() => resolvePrCheckPolicy({ alwaysPaths: [], pathGroups: {}, jobScopes: [], profiles: {} })).toThrow('任务范围')
    expect(() => resolvePrCheckPolicy({ alwaysPaths: [], pathGroups: {}, jobScopes: { web: 'packages/**' }, profiles: {} })).toThrow('路径')
  })

  it('computes native job scopes directly and leaves manual contexts without computed scopes', async () => {
    const jobScopes = { web: ['packages/hmr/**'], docs: ['docs/**'] }
    const alwaysPaths = ['.github/workflows/ci-pr.yml']
    expect(resolveJobScopes(jobScopes, [{ filename: 'packages/hmr/src/index.ts' }], alwaysPaths)).toEqual({ web: true, docs: false })
    expect(resolveJobScopes(jobScopes, [{ filename: '.github/workflows/ci-pr.yml' }], alwaysPaths)).toEqual({ web: true, docs: true })
    expect(resolveJobScopes({ web: ['packages/**', '!.github/**'] }, [{ filename: '.github/workflows/ci-pr.yml' }], alwaysPaths)).toEqual({ web: true })
    expect(resolveJobScopes(jobScopes, [{ filename: 'docs/renamed.md', previous_filename: 'packages/hmr/src/index.ts' }], alwaysPaths)).toEqual({ web: true, docs: true })
    expect(resolveJobScopes(jobScopes, [{ filename: 'docs/renamed.md' }], alwaysPaths, true)).toEqual({ web: true, docs: true })
    expect(resolveChangedProjects([{ filename: 'e2e-apps/base/src/app.ts' }, { filename: 'templates/demo/index.html' }])).toEqual(['e2e-apps/base', 'templates/demo'])
    expect(resolveChangedProjects([{ filename: 'e2e-apps/base/src/app.ts', previous_filename: 'docs/old/page.md' }])).toEqual(['e2e-apps/base'])
    for (const file of ['packages/hmr/src/index.ts', 'e2e-apps/shared/util.ts', 'e2e-apps/tsconfig.json', '.github/workflows/ci-pr.yml']) {
      expect(resolveChangedProjects([{ filename: file }]), file).toBeNull()
    }
    expect(resolveChangedProjects([{ filename: '.changeset/ledger.yaml' }, { filename: 'docs/guide.md' }])).toBeNull()
    expect(resolveChangedProjects([{ filename: 'e2e-apps/base/src/app.ts' }], true)).toBeNull()
    for (const malformed of [null, [], 'invalid']) {
      expect(resolveJobScopes(malformed, [{ filename: 'packages/hmr/src/index.ts' }])).toEqual({})
    }
    const filesGet = vi.fn(async endpoint => endpoint.includes('/files?') ? [{ filename: 'docs/change.md' }] : respond(endpoint))
    const context = await resolvePrContext({ ...input, paths: ['docs/**'], jobScopes, alwaysPaths }, filesGet)
    expect(context.scopes).toEqual({})
    expect(filesGet.mock.calls.some(([endpoint]) => endpoint.includes('/files?'))).toBe(true)
    const scopeOnlyGet = vi.fn(respond)
    const scopeOnly = await resolvePrContext({ ...input, jobScopes, alwaysPaths }, scopeOnlyGet)
    expect(scopeOnly.scopes).toEqual({})
    expect(scopeOnlyGet.mock.calls.some(([endpoint]) => endpoint.includes('/files?'))).toBe(false)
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

  it('keeps job scopes closed over workspace runtime packages and invoked build inputs', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    const root = path.resolve(import.meta.dirname, '../..')
    // agent 工具链与独立脚手架/格式化器不参与 weapp-vite 构建产物闭包；其余 workspace 包必须触发依赖它们的任务范围。
    const independent = new Set([
      'packages/agent-cli',
      'packages/agent-core',
      'packages/agent-mini-program',
      'packages/agent-providers',
      'packages/create-weapp-vite',
      'packages/oxfmt',
      'packages/oxlint',
    ])
    const packages = []
    for (const workspace of ['packages', 'packages-runtime', '@weapp-core', 'mpcore/packages']) {
      for (const entry of await readdir(path.join(root, workspace), { withFileTypes: true })) {
        if (!entry.isDirectory()) {
          continue
        }
        const directory = `${workspace}/${entry.name}`
        if (independent.has(directory)) {
          continue
        }
        const manifest = await readFile(path.join(root, directory, 'package.json'), 'utf8').catch(() => undefined)
        if (manifest) {
          packages.push(directory)
        }
      }
    }
    expect(packages.length).toBeGreaterThan(30)
    for (const directory of packages) {
      expect(matchesFilters([`${directory}/src/index.ts`], policy.pathGroups['weapp-vite-deps']), directory).toBe(true)
    }
    const buildInputs = [
      'package.json',
      'turbo.json',
      'scripts/run-scoped-turbo.ts',
      'scripts/run-windows-build-ci.ts',
      'scripts/build-core-windows-ci.mjs',
      'scripts/print-dist-size-report.ts',
      'scripts/create-build-artifact-manifest.mjs',
      'scripts/verify-build-artifact-manifest.mjs',
      'scripts/buildArtifact/index.mjs',
      'scripts/playwrightCache.mjs',
      'scripts/e2eNativeTools/build.ts',
    ]
    for (const input of buildInputs) {
      expect(matchesFilters([input], policy.pathGroups['scope-build']), input).toBe(true)
    }
    const miniappInputs = [
      'scripts/check-e2e-ide-shared-launch.ts',
      'scripts/benchmark-templates-hmr.ts',
      'scripts/chunk-modes-ide.mjs',
      'scripts/chunk-modes-project.mjs',
      'scripts/dependencyContracts/rolldown/run.mjs',
      'scripts/editSequence/weappModeScenarios.ts',
      'scripts/performanceGate/devShutdown.ts',
      'scripts/testFixtures/configExtends.ts',
      'scripts/verificationE2E/fixtures.ts',
      'scripts/vitest.config.mjs',
      'vitest.config.mts',
      'packages/oxfmt/src/index.ts',
    ]
    for (const input of miniappInputs) {
      expect(matchesFilters([input], policy.jobScopes.miniappPlatform), input).toBe(true)
    }
  })

  it('keeps scoped workflow commands inside their declared job scopes', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    const root = path.resolve(import.meta.dirname, '../..')
    const rootScripts = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).scripts ?? {}
    const repoPath = /^(?:packages(?:-runtime)?|packages-private|@weapp-core|mpcore|apps|templates|e2e-apps|e2e|integrations|test|scripts|benchmarks)\//u
    const normalize = token => token.replace(/^['"]+/u, '').replace(/['",;)]+$/u, '')
    const collect = (command, scripts = new Set()) => {
      const tokens = String(command).split(/\s+/u).map(normalize).filter(Boolean)
      const found = []
      for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index]
        if (token.includes('$') || token.includes('*')) {
          continue
        }
        if (token.startsWith('./')) {
          found.push(token.slice(2))
          continue
        }
        if (repoPath.test(token)) {
          found.push(token)
        }
        if (token !== 'pnpm') {
          continue
        }
        const name = tokens[index + 1] === 'run' ? tokens[index + 2] : tokens[index + 1]
        if (name && !name.startsWith('-') && Object.hasOwn(rootScripts, name) && !scripts.has(name)) {
          scripts.add(name)
          found.push(...collect(rootScripts[name], scripts))
        }
      }
      return found
    }
    const workflowRoot = path.resolve(import.meta.dirname, '../../.github/workflows')
    const workflows = new Map()
    const loadWorkflow = async (name) => {
      if (!workflows.has(name)) {
        const target = path.resolve(workflowRoot, name)
        if (!target.startsWith(`${workflowRoot}${path.sep}`) || !/\.ya?ml$/u.test(name)) {
          return {}
        }
        workflows.set(name, parse(await readFile(target, 'utf8')))
      }
      return workflows.get(name)
    }
    const workflowCommands = async (config, seen = new Set()) => {
      const commands = []
      for (const job of Object.values(config?.jobs ?? {})) {
        commands.push(job?.with?.main_command, job?.with?.build_command)
        for (const step of Array.isArray(job?.steps) ? job.steps : []) {
          // 共享工作流中由调用参数控制的步骤不会在未启用该能力的任务里执行，不能误当作固定依赖。
          if (typeof step?.run === 'string' && !(typeof step.if === 'string' && step.if.includes('inputs.'))) {
            commands.push(step.run)
          }
        }
        if (typeof job?.uses === 'string' && job.uses.startsWith('./.github/workflows/')) {
          const child = path.basename(job.uses)
          if (!seen.has(child)) {
            seen.add(child)
            commands.push(...await workflowCommands(await loadWorkflow(child), seen))
          }
        }
      }
      return commands.filter(value => typeof value === 'string')
    }
    let gatedJobs = 0
    for (const name of (await readdir(workflowRoot)).filter(file => /\.ya?ml$/u.test(file))) {
      const config = await loadWorkflow(name)
      for (const [jobName, job] of Object.entries(config?.jobs ?? {})) {
        const condition = String(job?.if ?? '')
        const scopes = [...condition.matchAll(/\bscopes\??\.(\w+)/gu)].map(([, scope]) => scope)
        if (!scopes.length) {
          continue
        }
        gatedJobs++
        const allowed = [...policy.alwaysPaths, ...scopes.flatMap(scope => policy.jobScopes[scope] ?? [])]
        for (const command of await workflowCommands({ jobs: { job } }, new Set([name]))) {
          for (const file of collect(command)) {
            expect(matchesFilters([file], allowed), `${name}#${jobName}: ${file}`).toBe(true)
          }
        }
      }
    }
    expect(gatedJobs).toBeGreaterThanOrEqual(9)
  })

  it('keeps every job scope reachable from the PR profiles that run its jobs and referenced by workflows', async () => {
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    const selected = (name, file) => matchesFilters([file], profilePaths(name, policy.profiles[name], policy.alwaysPaths))
    const samples = {
      webProjectBuilds: ['ci-e2e', 'e2e-apps/base/project.config.json'],
      webBrowserSmoke: ['ci-e2e', 'apps/weapp-vite-web-demo/src/main.ts'],
      webE2eBaseline: ['ci-e2e', 'e2e/web-runtime/runtime.test.ts'],
      webComponentBehavior: ['ci-e2e', 'e2e-apps/uview-plus-compat/src/scenarios.ts'],
      sharedCompilerHosts: ['ci-e2e', 'integrations/shared-hmr-tailwind/prepare.mjs'],
      miniappPlatform: ['ci-e2e', 'apps/weapp-vite-web-demo/src/main.ts'],
      workspaceHmr: ['ci-e2e', 'apps/weapp-vite-web-demo/src/main.ts'],
      templateCorpus: ['ci', 'scripts/templateCorpus/index.ts'],
      weapiCompat: ['ci', 'packages-runtime/weapi/src/index.ts'],
    }
    expect(Object.keys(samples).sort()).toEqual(Object.keys(policy.jobScopes).sort())
    for (const [scope, [profile, file]] of Object.entries(samples)) {
      expect(selected(profile, file), `${scope} via ${profile}: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes[scope]), `${scope}: ${file}`).toBe(true)
    }
    expect(selected('ci-e2e', 'turbo.json')).toBe(true)
    for (const file of ['e2e/fixtures/page-reach-bottom/index.html', 'e2e/fixtures/page-reach-bottom/templates/page.wxml']) {
      expect(selected('ci-e2e', file), `ci-e2e: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes.webE2eBaseline), `webE2eBaseline: ${file}`).toBe(true)
    }
    for (const file of ['packages-private/sfc-playground/vite.config.ts', 'packages-private/sfc-playground/src/main.ts']) {
      expect(selected('ci-e2e', file), `ci-e2e: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes.webE2eBaseline), `webE2eBaseline: ${file}`).toBe(true)
    }
    for (const file of [
      'e2e/utils/requestClientsRealWebSocketProbe.ts',
      'e2e/utils/requestClientsRealDevPlugin.ts',
      'e2e/utils/requestClientsRealHostTraceRuntime.ts',
      'e2e/component-library/generator/index.ts',
      'scripts/e2eProjectScope.ts',
      'scripts/web-project-matrix.ts',
    ]) {
      expect(selected('ci-e2e', file), `ci-e2e: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes.webProjectBuilds), `webProjectBuilds: ${file}`).toBe(true)
    }
    for (const file of ['scripts/e2eProjectScope.ts', 'scripts/web-project-matrix.ts']) {
      expect(selected('ci-e2e', file), `ci-e2e: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes.webE2eBaseline), `webE2eBaseline: ${file}`).toBe(true)
    }
    for (const file of [
      'test/fixture-projects/weapp-vite/subPackages-shared-styles/project.config.json',
      'test/fixture-projects/wevu-test-utils-consumer/vitest.config.ts',
    ]) {
      expect(selected('ci-e2e', file), `ci-e2e: ${file}`).toBe(true)
      expect(matchesFilters([file], policy.jobScopes.miniappPlatform), `miniappPlatform: ${file}`).toBe(true)
    }
    const scopes = files => Object.fromEntries(Object.entries(policy.jobScopes).map(([name, filters]) => [name, matchesFilters(files, filters)]))
    expect(scopes(['apps/weapp-vite-web-demo/src/main.ts'])).toMatchObject({
      webBrowserSmoke: true,
      miniappPlatform: true,
      workspaceHmr: true,
    })
    expect(scopes(['e2e-apps/base/project.config.json'])).toMatchObject({
      webProjectBuilds: true,
      webE2eBaseline: true,
      webComponentBehavior: false,
    })
    expect(scopes(['e2e-apps/uview-plus-compat/src/scenarios.ts'])).toMatchObject({
      webComponentBehavior: true,
    })
    const workflowRoot = path.resolve(import.meta.dirname, '../../.github/workflows')
    const sources = [await readFile(path.resolve(import.meta.dirname, '../../.github/scripts/ci-platforms.mjs'), 'utf8')]
    for (const name of (await readdir(workflowRoot)).filter(file => /\.ya?ml$/u.test(file))) {
      sources.push(await readFile(path.join(workflowRoot, name), 'utf8'))
    }
    const e2e = await readFile(path.join(workflowRoot, 'validate-ci-e2e.yml'), 'utf8')
    const e2eScopes = new Set([...e2e.matchAll(/\bscopes\.(\w+)/gu)].map(match => match[1]))
    expect(policy.prProfiles['ci-e2e'].anyJobScopes?.toSorted()).toEqual([...e2eScopes].sort())
    const referenced = new Set()
    for (const source of sources) {
      for (const [, scope] of source.matchAll(/\bscopes\??\.(\w+)/gu)) {
        referenced.add(scope)
      }
    }
    expect([...referenced].filter(scope => !Object.hasOwn(policy.jobScopes, scope))).toEqual([])
    expect(Object.keys(policy.jobScopes).filter(scope => !referenced.has(scope))).toEqual([])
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
