/* eslint-disable no-template-curly-in-string -- GitHub Actions 表达式必须按字面量核验。 */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { projectPrContext, resolveNativePrContext, validateNativePrContext } from '../../.github/scripts/native-pr-context.mjs'
import { NATIVE_PR_WORKLOAD_PATH, readNativePrWorkload } from '../../.github/scripts/native-pr-workload.mjs'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters } from '../../.github/scripts/pr-context.mjs'

const repository = 'example/project'
const headSha = 'a'.repeat(40)
const baseSha = 'b'.repeat(40)
const driverSha = 'c'.repeat(40)
const pull = { number: 42, state: 'open', merge_commit_sha: driverSha, head: { sha: headSha, ref: 'feature', repo: { id: 2, full_name: 'contributor/project' } }, base: { sha: baseSha, ref: 'main', repo: { id: 1, full_name: repository } } }
const profiles = {
  ci: { paths: [], baseBranches: [], checkoutMode: 'merge' },
  smoke: { paths: ['packages/**'], baseBranches: ['main'], checkoutMode: 'head' },
  excluded: { paths: [], baseBranches: ['release/**'], checkoutMode: 'merge' },
}
const workload = { schemaVersion: 1, draft: false, id: 'verification-test-v1', pullRequests: [1239, 1242], baseBranch: 'main', profiles: ['smoke'] }

function workloadBlob(value) {
  const bytes = Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))
  return { type: 'file', path: NATIVE_PR_WORKLOAD_PATH, encoding: 'base64', content: bytes.toString('base64'), sha: createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex') }
}

function fixture() {
  const run = { id: 123, run_attempt: 1, event: 'pull_request', path: '.github/workflows/ci-pr.yml', head_sha: headSha, head_branch: pull.head.ref, repository: pull.base.repo, head_repository: pull.head.repo, pull_requests: [pull] }
  run.referenced_workflows = [{ path: `${repository}/.github/workflows/validate-ci.yml@${driverSha}`, sha: driverSha, ref: 'refs/pull/42/merge' }]
  const state = structuredClone({ run, pull, files: [{ filename: 'docs/renamed.md', previous_filename: 'packages/old.ts', status: 'renamed' }], baseSha, workload })
  const get = vi.fn(async (pathname) => {
    if (pathname === '/actions/runs/123') {
      return state.run
    }
    if (pathname === '/git/ref/pull/42/merge') {
      return { ref: 'refs/pull/42/merge', object: { sha: driverSha } }
    }
    if (pathname === '/pulls/42') {
      return state.pull
    }
    if (pathname === `/git/ref/heads/${encodeURIComponent(state.pull.base.ref)}`) {
      return { object: { sha: state.baseSha } }
    }
    if (pathname === `/contents/${NATIVE_PR_WORKLOAD_PATH}?ref=${driverSha}`) {
      return workloadBlob(state.workload)
    }
    if (pathname === `/git/commits/${driverSha}`) {
      return { sha: driverSha, parents: [{ sha: baseSha }, { sha: headSha }] }
    }
    if (pathname === `/compare/${baseSha}...${headSha}?per_page=100`) {
      return { base_commit: { sha: baseSha }, files: structuredClone(state.files.slice(0, 300)) }
    }
    if (pathname.startsWith('/pulls/42/files?')) {
      const page = Number(new URLSearchParams(pathname.split('?')[1]).get('page'))
      return structuredClone(state.files.slice((page - 1) * 100, page * 100))
    }
    throw new Error(`Unexpected request: ${pathname}`)
  })
  return { state, get, run: state.run, options: { repository, runId: 123, runAttempt: 1, driverSha, event: { number: 42, pull_request: structuredClone(pull) }, profiles } }
}

describe('native PR approval context', () => {
  it('freezes the approved fork merge while preserving downstream head projection', async () => {
    const { options, get } = fixture()
    const context = await resolveNativePrContext(options, get)
    expect(context).toMatchObject({ event: 'pull_request', headSha, baseSha, driverSha, checkoutSha: driverSha, headRepository: 'contributor/project', selections: { ci: true, smoke: true, excluded: false } })
    expect(projectPrContext(context, profiles.smoke, 'smoke')).toMatchObject({ checkoutMode: 'head', checkoutSha: headSha })
    expect(projectPrContext(context, profiles.excluded, 'excluded').shouldRun).toBe(false)
    expect(projectPrContext(context, profiles.ci, 'ci').checkoutSha).toBe(driverSha)
    expect(context.checkoutSha).toBe(driverSha)
  })

  it('treats omitted profile defaults as empty filters and merge checkout', async () => {
    const { options, get, state } = fixture()
    const bare = {}
    state.files = [{ filename: 'packages/source.ts', status: 'modified' }]
    state.workload = { ...workload, pullRequests: [42], profiles: ['bare'] }
    const context = await resolveNativePrContext({ ...options, profiles: { bare } }, get)
    expect(context.selectionSources).toEqual({ bare: 'path+workload' })
    expect(projectPrContext(context, bare, 'bare')).toMatchObject({ shouldRun: true, checkoutMode: 'merge', checkoutSha: driverSha })
  })

  it('selects filtered profiles for shared workflow changes', async () => {
    const { options, get, state } = fixture()
    options.alwaysPaths = ['.github/workflows/ci-pr.yml']
    state.files = [{ filename: '.github/workflows/ci-pr.yml', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).selections).toEqual({ ci: true, smoke: true, excluded: false })
  })

  it('requires macOS only for the frozen macOS path set', async () => {
    const { options, get, state } = fixture()
    options.macosPaths = ['packages/darwin/**', 'packages/platform/**']
    state.files = [{ filename: 'packages/source.ts', status: 'modified' }]
    const nonDarwin = await resolveNativePrContext(options, get)
    expect(nonDarwin.macosRequired).toBe(false)
    expect(nonDarwin.macosExecution).toBe('direct-smoke')
    state.files = [{ filename: 'packages/darwin/binding.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).macosRequired).toBe(true)
    state.files = [{ filename: 'docs/README.md', previous_filename: 'packages/darwin/old.ts', status: 'renamed' }]
    expect((await resolveNativePrContext(options, get)).macosRequired).toBe(true)
  })

  it('routes Darwin watcher and CI action changes through the macOS gate', async () => {
    const { options, get, state } = fixture()
    options.macosPaths = [
      'packages/weapp-vite/src/runtime/watch/**',
      '.github/actions/**',
    ]
    state.files = [{ filename: 'packages/weapp-vite/src/runtime/watch/options.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).macosRequired).toBe(true)
    state.files = [{ filename: '.github/actions/setup-node/action.yml', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).macosRequired).toBe(true)
  })

  it('selects macOS from the complete paginated diff rather than the capped comparison', async () => {
    const { options, get, state } = fixture()
    options.macosPaths = ['packages/darwin/**']
    state.files = Array.from({ length: 300 }, (_, index) => ({ filename: `docs/${index}.md`, status: 'modified' }))
    const prFiles = [...state.files, { filename: 'packages/darwin/late-binding.ts', status: 'modified' }]
    get.mockImplementation(async (pathname) => {
      if (pathname.startsWith('/pulls/42/files?')) {
        const page = Number(new URLSearchParams(pathname.split('?')[1]).get('page'))
        return prFiles.slice((page - 1) * 100, page * 100)
      }
      if (pathname === `/compare/${baseSha}...${headSha}?per_page=100`) {
        return { base_commit: { sha: baseSha }, files: state.files }
      }
      if (pathname === '/actions/runs/123') {
        return state.run
      }
      if (pathname === '/git/ref/pull/42/merge') {
        return { ref: 'refs/pull/42/merge', object: { sha: driverSha } }
      }
      if (pathname === '/pulls/42') {
        return state.pull
      }
      if (pathname === `/git/ref/heads/${encodeURIComponent(state.pull.base.ref)}`) {
        return { object: { sha: state.baseSha } }
      }
      if (pathname === `/contents/${NATIVE_PR_WORKLOAD_PATH}?ref=${driverSha}`) {
        return workloadBlob(state.workload)
      }
      if (pathname === `/git/commits/${driverSha}`) {
        return { sha: driverSha, parents: [{ sha: baseSha }, { sha: headSha }] }
      }
      throw new Error(`Unexpected request: ${pathname}`)
    })
    const context = await resolveNativePrContext(options, get)
    expect(context.macosRequired).toBe(true)
    expect(context.documentationOnly).toBe(false)
  })

  it('selects root configuration paths explicitly and falls back for unclassified inputs', async () => {
    const { options, get, state } = fixture()
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    options.profiles = policy.prProfiles
    options.alwaysPaths = policy.alwaysPaths
    state.workload = { ...workload, profiles: ['ci'] }
    state.files = [{ filename: 'stylelint.config.js', status: 'modified' }]
    const config = await resolveNativePrContext(options, get)
    expect(config.selections['ci-policy']).toBe(true)
    expect(config.selections.ci).toBe(false)
    state.files = [{ filename: '.unclassified-root-input', status: 'modified' }]
    const unknown = await resolveNativePrContext(options, get)
    expect(unknown.selections.ci).toBe(true)
    expect(unknown.selectionSources.ci).toBe('fallback')
  })

  it('routes root policy documentation to the frozen lint paths without scheduling product checks', async () => {
    const { options, get, state } = fixture()
    state.files = [{ filename: 'CONTRIBUTING.md', status: 'modified' }]
    const context = await resolveNativePrContext(options, get)
    expect(context).toMatchObject({ documentationOnly: true, documentationPaths: ['CONTRIBUTING.md'], documentationChecks: [], selections: { ci: false, smoke: false, excluded: false } })
    state.files = [{ filename: 'CONTRIBUTING.md', previous_filename: 'packages/source.ts', status: 'renamed' }]
    expect((await resolveNativePrContext(options, get)).documentationOnly).toBe(false)
    state.files = [{ filename: 'CONTRIBUTING.md', status: 'removed' }]
    expect(await resolveNativePrContext(options, get)).toMatchObject({ documentationOnly: true, documentationPaths: [] })
    state.files = [{ filename: 'AGENTS.md', status: 'removed' }]
    expect(await resolveNativePrContext(options, get)).toMatchObject({ documentationOnly: true, documentationPaths: [], documentationChecks: ['agents'] })
    state.files = [{ filename: 'CONTRIBUTING.md', previous_filename: 'AGENTS.md', status: 'renamed' }]
    expect(await resolveNativePrContext(options, get)).toMatchObject({ documentationOnly: true, documentationPaths: ['CONTRIBUTING.md'], documentationChecks: ['agents'] })
  })

  it('routes skill-only changes to lightweight checks with release note and quality gates', async () => {
    const { options, get, state } = fixture()
    const files = [
      { filename: 'mpcore/packages/test/skills/mpcore-test/SKILL.md', status: 'added' },
      { filename: 'mpcore/packages/test/package.json', status: 'modified' },
      { filename: '.changeset/common-package-skills.md', status: 'added' },
      { filename: 'maintainers/skillValidation/cases.json', status: 'modified' },
      { filename: 'website/packages/mpcore-test.md', status: 'added' },
      { filename: 'AGENTS.md', status: 'modified' },
    ]
    state.files = files
    expect(await resolveNativePrContext(options, get)).toMatchObject({
      documentationOnly: true,
      documentationPaths: ['.changeset/common-package-skills.md', 'AGENTS.md', 'maintainers/skillValidation/cases.json', 'mpcore/packages/test/package.json', 'mpcore/packages/test/skills/mpcore-test/SKILL.md', 'website/packages/mpcore-test.md'],
      documentationChecks: ['agents', 'skills', 'changeset', 'seo'],
      selections: { ci: false, smoke: false, excluded: false },
    })
    state.files = [...files, { filename: 'mpcore/packages/test/src/index.ts', status: 'modified' }]
    expect(await resolveNativePrContext(options, get)).toMatchObject({ documentationOnly: false, documentationChecks: [], selections: { ci: true } })
    state.files = [{ filename: 'mpcore/packages/test/package.json', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).documentationOnly).toBe(false)
  })

  it('applies the approved workload to its listed PR instead of treating it as documentation-only', async () => {
    const { options, get, state } = fixture()
    state.workload = { ...workload, pullRequests: [42] }
    state.files = [{ filename: 'CONTRIBUTING.md', status: 'modified' }]
    const context = await resolveNativePrContext(options, get)
    expect(context).toMatchObject({ documentationOnly: false, selections: { ci: true, smoke: true, excluded: false } })
    expect(context.benchmarkWorkload.manifest.sha256).toBe(createHash('sha256').update(JSON.stringify(state.workload)).digest('hex'))
  })

  it('refuses to retarget a waiting run after a new commit', async () => {
    const { options, get } = fixture()
    options.event = { number: 42, pull_request: { ...pull, head: { ...pull.head, sha: 'd'.repeat(40) } } }
    await expect(resolveNativePrContext(options, get)).rejects.toThrow(/waiting for approval|run identity/u)
  })

  it('keeps the approved snapshot after the base tip advances and rejects driver substitution', async () => {
    const first = fixture()
    first.state.baseSha = 'd'.repeat(40)
    await expect(resolveNativePrContext(first.options, first.get)).resolves.toMatchObject({ baseSha, checkoutSha: driverSha })
    const second = fixture()
    second.options.driverSha = 'd'.repeat(40)
    await expect(resolveNativePrContext(second.options, second.get)).rejects.toThrow('invocation proof')
  })

  it('refuses movement while listing changed files before publishing shared selections', async () => {
    const { options, get, state } = fixture()
    const moving = async (pathname) => {
      const response = await get(pathname)
      if (pathname.startsWith('/compare/')) {
        state.pull = { ...pull, head: { ...pull.head, sha: 'd'.repeat(40) } }
      }
      return response
    }
    await expect(resolveNativePrContext(options, moving)).rejects.toThrow('while selecting checks')
  })

  it('fails closed on missing profile selections and malformed native events', async () => {
    const { options, get } = fixture()
    await expect(resolveNativePrContext({ ...options, event: {} }, get)).rejects.toThrow('pull_request event')
    const context = await resolveNativePrContext(options, get)
    expect(() => projectPrContext(context, profiles.ci, 'unknown')).toThrow('Missing native PR profile')
  })

  it('uses the complete paginated diff when the comparison API reaches its cap', async () => {
    const { options, get, state } = fixture()
    state.files = Array.from({ length: 300 }, (_, index) => ({ filename: `docs/page-${index}.md`, status: 'modified' }))
    const context = await resolveNativePrContext(options, get)
    expect(context.documentationOnly).toBe(true)
    expect(context.selections).toEqual({ ci: false, smoke: false, excluded: false })
    expect(context.macosRequired).toBe(false)
  })

  it('authenticates native artifact identity separately from manual dispatch', async () => {
    const { options, get, run } = fixture()
    const context = await resolveNativePrContext(options, get)
    expect(validateNativePrContext(context, run, repository)).toBe(context)
    for (const change of [{ event: 'workflow_dispatch' }, { head_sha: driverSha }, { pull_requests: [] }]) {
      expect(() => validateNativePrContext(context, { ...run, ...change }, repository)).toThrow(/Untrusted native PR/u)
    }
  })

  it('freezes job scopes from changed files and keeps shared, fallback and truncated inputs conservative', async () => {
    const { options, get, state } = fixture()
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    options.profiles = policy.prProfiles
    options.alwaysPaths = policy.alwaysPaths
    options.jobScopes = policy.jobScopes
    state.workload = { ...workload, profiles: ['ci'] }
    const allScopes = {
      webProjectBuilds: true,
      webBrowserSmoke: true,
      webE2eBaseline: true,
      webComponentBehavior: true,
      sharedCompilerHosts: true,
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: true,
      weapiCompat: true,
    }
    state.files = [{ filename: 'packages/agent-core/src/index.ts', status: 'modified' }]
    const agentOnly = await resolveNativePrContext(options, get)
    expect(agentOnly.selections).toMatchObject({ 'ci': true, 'ci-e2e': false })
    expect(agentOnly.selectionSources['ci-e2e']).toBe('skipped')
    expect(agentOnly.scopes).toEqual({
      webProjectBuilds: false,
      webBrowserSmoke: false,
      webE2eBaseline: false,
      webComponentBehavior: false,
      sharedCompilerHosts: false,
      miniappPlatform: false,
      workspaceHmr: false,
      templateCorpus: false,
      weapiCompat: false,
    })
    // 旧策略未声明某项范围时仍保守执行，不能让单个缺失项关闭整个 profile。
    const { miniappPlatform: omitted, ...legacyScopes } = policy.jobScopes
    expect(omitted.length).toBeGreaterThan(0)
    expect((await resolveNativePrContext({ ...options, jobScopes: legacyScopes }, get)).selections['ci-e2e']).toBe(true)
    state.files = [{ filename: 'docs/moved.md', previous_filename: 'integrations/shared-hmr-tailwind/prepare.mjs', status: 'renamed' }]
    const moved = await resolveNativePrContext(options, get)
    expect(moved.selections['ci-e2e']).toBe(true)
    expect(moved.scopes).toMatchObject({ sharedCompilerHosts: true, miniappPlatform: false })
    state.files = [{ filename: 'packages/hmr/src/index.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual({
      webProjectBuilds: true,
      webBrowserSmoke: true,
      webE2eBaseline: true,
      webComponentBehavior: true,
      sharedCompilerHosts: true,
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: false,
      weapiCompat: false,
    })
    state.files = [{ filename: 'apps/weapp-vite-web-demo/src/main.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual({
      webProjectBuilds: false,
      webBrowserSmoke: true,
      webE2eBaseline: true,
      webComponentBehavior: false,
      sharedCompilerHosts: false,
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: false,
      weapiCompat: false,
    })
    for (const dependency of ['packages-runtime/i18n/src/index.ts', 'packages-runtime/wevu-compiler/src/index.ts', 'packages/devtools-runtime/src/index.ts', 'packages/qr/src/index.ts']) {
      state.files = [{ filename: dependency, status: 'modified' }]
      expect((await resolveNativePrContext(options, get)).scopes, dependency).toEqual({
        webProjectBuilds: true,
        webBrowserSmoke: true,
        webE2eBaseline: true,
        webComponentBehavior: true,
        sharedCompilerHosts: true,
        miniappPlatform: true,
        workspaceHmr: true,
        templateCorpus: false,
        weapiCompat: false,
      })
    }
    for (const dependency of ['scripts/run-scoped-turbo.ts', 'scripts/vite/nodeTestSourceTransform.ts']) {
      state.files = [{ filename: dependency, status: 'modified' }]
      expect((await resolveNativePrContext(options, get)).scopes, dependency).toEqual(allScopes)
    }
    state.files = [{ filename: 'packages/wxml/src/index.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual({
      ...allScopes,
      weapiCompat: false,
    })
    state.files = [{ filename: 'packages/devtools-runtime/src/lease/machine.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toMatchObject({
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: true,
      weapiCompat: false,
    })
    for (const changed of ['@weapp-core/api/src/index.ts', '@weapp-core/types/src/index.ts', 'packages-runtime/weapi/src/index.ts']) {
      state.files = [{ filename: changed, status: 'modified' }]
      expect((await resolveNativePrContext(options, get)).scopes, changed).toMatchObject({
        miniappPlatform: true,
        workspaceHmr: true,
        templateCorpus: false,
        weapiCompat: true,
      })
    }
    state.files = [{ filename: 'e2e/scripts/run-e2e-suite.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual({
      webProjectBuilds: false,
      webBrowserSmoke: false,
      webE2eBaseline: true,
      webComponentBehavior: true,
      sharedCompilerHosts: true,
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: false,
      weapiCompat: false,
    })
    state.files = [{ filename: 'e2e/vitest.e2e.dom.setup.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual({
      webProjectBuilds: false,
      webBrowserSmoke: false,
      webE2eBaseline: true,
      webComponentBehavior: true,
      sharedCompilerHosts: true,
      miniappPlatform: true,
      workspaceHmr: true,
      templateCorpus: false,
      weapiCompat: false,
    })
    state.files = [{ filename: '.github/workflows/validate-ci-e2e.yml', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual(allScopes)
    state.files = [{ filename: '.unclassified-root-input', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual(allScopes)
    state.files = Array.from({ length: 3000 }, (_, index) => ({ filename: `docs/page-${index}.md`, status: 'modified' }))
    expect((await resolveNativePrContext(options, get)).scopes).toEqual(allScopes)
    state.workload = { ...workload, pullRequests: [42], profiles: ['ci'] }
    state.files = [{ filename: 'packages/agent-core/src/index.ts', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).scopes).toEqual(allScopes)
  })

  it('narrows changed projects only for project-local changes and keeps shared inputs conservative', async () => {
    const { options, get, state } = fixture()
    const policy = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    options.profiles = policy.prProfiles
    options.alwaysPaths = policy.alwaysPaths
    options.jobScopes = policy.jobScopes
    state.workload = { ...workload, profiles: ['ci'] }
    state.files = [
      { filename: 'e2e-apps/base/src/app.ts', status: 'modified' },
      { filename: 'templates/demo/src/index.html', status: 'added' },
      { filename: 'docs/guide.md', status: 'modified' },
    ]
    expect((await resolveNativePrContext(options, get)).changedProjects).toEqual(['e2e-apps/base', 'templates/demo'])
    for (const file of ['packages/hmr/src/index.ts', 'e2e-apps/shared/src/index.ts', '.github/workflows/ci-pr.yml']) {
      state.files = [{ filename: file, status: 'modified' }]
      expect((await resolveNativePrContext(options, get)).changedProjects, file).toBeNull()
    }
    state.files = [{ filename: 'docs/guide.md', status: 'modified' }]
    expect((await resolveNativePrContext(options, get)).changedProjects).toBeNull()
    state.files = Array.from({ length: 3000 }, (_, index) => ({ filename: `docs/page-${index}.md`, status: 'modified' }))
    expect((await resolveNativePrContext(options, get)).changedProjects).toBeNull()
    state.files = [{ filename: 'e2e-apps/base/src/app.ts', status: 'modified' }]
    state.workload = { ...workload, pullRequests: [42], profiles: ['ci'] }
    expect((await resolveNativePrContext(options, get)).changedProjects).toBeNull()
    state.workload = { ...workload, profiles: ['ci'] }
    const groupHead = options.driverSha
    const mergeGroup = await resolveNativePrContext({
      ...options,
      eventName: 'merge_group',
      event: { ref: 'refs/heads/gh-readonly-queue/main/pr-42-1', merge_group: { base_sha: baseSha, head_sha: groupHead, base_ref: 'main', head_ref: 'queue' } },
    }, async (pathname) => {
      if (pathname === `/contents/${NATIVE_PR_WORKLOAD_PATH}?ref=${groupHead}`) {
        return workloadBlob(state.workload)
      }
      if (pathname === `/compare/${baseSha}...${groupHead}?per_page=100`) {
        return { base_commit: { sha: baseSha }, files: structuredClone(state.files) }
      }
      return get(pathname)
    })
    expect(mergeGroup.changedProjects).toBeNull()
  })

  it('keeps ordinary PR selections unchanged and adds only explicitly approved workload profiles', async () => {
    const { options, get, state } = fixture()
    state.files = [{ filename: 'docs/guide.md', status: 'modified' }]
    const ordinary = await resolveNativePrContext(options, get)
    expect(ordinary).not.toHaveProperty('benchmarkWorkload')
    expect(ordinary.pathSelections).toEqual(ordinary.selections)
    state.workload = { ...workload, pullRequests: [42] }
    const active = await resolveNativePrContext(options, get)
    expect(active.pathSelections).toEqual({ ci: true, smoke: false, excluded: false })
    expect(active.selections).toEqual({ ci: true, smoke: true, excluded: false })
    expect(active.selectionSources).toEqual({ ci: 'path', smoke: 'workload', excluded: 'skipped' })
    expect(active.benchmarkWorkload).toMatchObject({ id: workload.id, baseBranch: 'main', profiles: ['smoke'], manifest: { path: NATIVE_PR_WORKLOAD_PATH, blobSha: workloadBlob(state.workload).sha } })
    expect(active.benchmarkWorkload.manifest.sha256).toBe(createHash('sha256').update(JSON.stringify(state.workload)).digest('hex'))
  })

  it('records both selection sources and freezes manifest bytes before the final HEAD guard', async () => {
    const { options, get, state } = fixture()
    state.workload = { ...workload, pullRequests: [42] }
    const context = await resolveNativePrContext(options, get)
    expect(context.selectionSources.smoke).toBe('path+workload')
    expect(get).toHaveBeenCalledWith(`/contents/${NATIVE_PR_WORKLOAD_PATH}?ref=${driverSha}`)
    const moving = async (pathname) => {
      const result = await get(pathname)
      if (pathname.startsWith('/contents/')) {
        state.pull = { ...pull, head: { ...pull.head, sha: 'd'.repeat(40) } }
      }
      return result
    }
    await expect(resolveNativePrContext(options, moving)).rejects.toThrow('while selecting checks')
  })

  it('requires retargeting active PRs instead of silently dropping incompatible branch checks', async () => {
    const { options, get, state } = fixture()
    state.workload = { ...workload, pullRequests: [42], baseBranch: 'next' }
    await expect(resolveNativePrContext(options, get)).rejects.toThrow('requires base next; retarget')
    state.workload = { ...workload, pullRequests: [42], profiles: ['excluded'] }
    await expect(resolveNativePrContext(options, get)).rejects.toThrow('profile excluded does not apply to base main; retarget')
  })

  it.each([
    { draft: true },
    { verificationTopology: 'optimized-v2' },
    { verificationTopologyByAttempt: { 1: 'optimized-v2' } },
    { id: '' },
    { unexpected: true },
    { baseBranch: '*' },
    { pullRequests: [] },
    { pullRequests: [42, 42] },
    { pullRequests: [0] },
    { profiles: [] },
    { profiles: ['unknown'] },
    { profiles: ['smoke', 'smoke'] },
  ])('rejects malformed workload policy %j before scheduling checks', async (change) => {
    const { options, get, state } = fixture()
    state.workload = { ...workload, ...change }
    await expect(resolveNativePrContext(options, get)).rejects.toThrow('Invalid benchmark workload manifest')
  })

  it('rejects malformed JSON and mismatched immutable blob bytes', async () => {
    await expect(readNativePrWorkload(driverSha, profiles, async () => workloadBlob('{'))).rejects.toThrow()
    const blob = workloadBlob(workload)
    await expect(readNativePrWorkload(driverSha, profiles, async () => ({ ...blob, sha: 'd'.repeat(40) }))).rejects.toThrow('blob identity mismatch')
    await expect(readNativePrWorkload(driverSha, profiles, async () => ({ ...blob, content: `${blob.content}!` }))).rejects.toThrow('Invalid benchmark workload blob')
  })

  it('hashes original manifest bytes including indentation and CRLF instead of reserializing JSON', async () => {
    const source = `${JSON.stringify(workload, null, 2).replaceAll('\n', '\r\n')}\r\n`
    const receipt = await readNativePrWorkload(driverSha, profiles, async () => workloadBlob(source))
    expect(receipt.manifest.sha256).toBe(createHash('sha256').update(source).digest('hex'))
    expect(receipt.manifest.sha256).not.toBe(createHash('sha256').update(JSON.stringify(workload)).digest('hex'))
  })

  it('keeps the reviewed repository workload exact instead of automatically including future profiles', async () => {
    const actual = JSON.parse(await readFile(new URL(`../../${NATIVE_PR_WORKLOAD_PATH}`, import.meta.url), 'utf8'))
    const { profiles: configured } = JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8'))
    const prProfiles = Object.entries(configured).filter(([, profile]) => profile?.pr !== false).map(([name]) => name)
    expect(actual).toEqual({ schemaVersion: 1, draft: false, id: 'verification-speedup-v1', pullRequests: [1239, 1242], baseBranch: 'main', profiles: prProfiles })
  })
})

describe('native approval workflow graph', () => {
  const read = async name => parse(await readFile(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8'))

  it('holds every validation behind exactly one protected approval with no checkout before approval', async () => {
    const workflow = await read('ci-pr.yml')
    expect(workflow.on.pull_request).toEqual({ types: ['opened', 'synchronize', 'reopened'] })
    expect(workflow.on.pull_request_target).toBeUndefined()
    expect(workflow.on.merge_group).toEqual({ types: ['checks_requested'] })
    expect(workflow.on.workflow_dispatch.inputs).toEqual(Object.fromEntries(['pr-number', 'head-sha', 'base-sha', 'merge-sha'].map(name => [name, { required: true, type: 'string' }])))
    expect(workflow.concurrency).toEqual({ 'group': 'pr-ci-${{ github.event.pull_request.number || inputs.pr-number || github.event.merge_group.head_sha || github.run_id }}', 'cancel-in-progress': true })
    expect(workflow.permissions).toEqual({ 'contents': 'read', 'pull-requests': 'read', 'actions': 'read' })
    const { approval, plan, documentation, verdict, macos, 'website-preview': preview, ...checks } = workflow.jobs
    expect(approval.environment).toBe('${{ github.event_name == \'pull_request\' && \'pr-ci-approval\' || \'\' }}')
    expect(approval.if).toContain('github.event_name == \'merge_group\'')
    expect(approval.needs).toBeUndefined()
    expect(approval.steps).toHaveLength(1)
    expect(approval.steps[0].uses).toBeUndefined()
    const closeWorkflow = await read('ci-pr-close.yml')
    expect(closeWorkflow.on.pull_request).toEqual({ types: ['closed'] })
    expect(closeWorkflow.on).not.toHaveProperty('pull_request_target')
    expect(closeWorkflow.concurrency).toEqual({ 'group': 'pr-ci-${{ github.event.pull_request.number || github.run_id }}', 'cancel-in-progress': true })
    expect(closeWorkflow.permissions).toEqual({})
    expect(Object.keys(closeWorkflow.jobs)).toEqual(['close'])
    expect(closeWorkflow.jobs.close.steps).toEqual([{
      name: 'Release the previous PR run',
      run: 'echo "PR closed; active validation runs are cancelled by concurrency."',
    }])
    expect(plan.needs).toBe('approval')
    expect(plan.steps.find(step => step.uses?.startsWith('actions/checkout@')).with).toMatchObject({ 'ref': '${{ github.sha }}', 'persist-credentials': false })
    expect(plan.steps.filter(step => step.uses?.startsWith('actions/upload-artifact@')).map(step => step.with.name)).toEqual(['pr-context'])
    const { prProfiles: profiles, alwaysPaths } = resolvePrCheckPolicy(JSON.parse(await readFile(new URL('../../.github/pr-checks.json', import.meta.url), 'utf8')))
    expect(Object.keys(checks)).toEqual(Object.keys(profiles))
    expect(macos.needs).toBe('plan')
    expect(macos.if).toContain('github.event_name != \'merge_group\'')
    expect(macos.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(macos.with).toMatchObject({ runs_on: 'macos-15', build_command: 'pnpm build:ci:macos', timeout_minutes: 25 })
    expect(verdict.needs).toContain('macos')
    // 建议性任务复用构建产物，只提供信号，不能被裁决等待，也不能被当作独立验证入口。
    expect(preview.needs).toEqual(['plan', 'deploy-website'])
    expect(preview.if).toContain('selections[\'deploy-website\']')
    expect(preview.uses).toBe('./.github/workflows/validate-website-preview.yml')
    expect(verdict.needs).not.toContain('website-preview')
    const previewFlow = await read('validate-website-preview.yml')
    expect(previewFlow.on.workflow_call.inputs.pr_context).toEqual({ type: 'string', required: true })
    expect(Object.values(previewFlow.permissions).every(permission => permission === 'read')).toBe(true)
    expect(previewFlow.jobs.preview['continue-on-error']).toBe(true)
    for (const shared of ['.github/scripts/native-pr-workload.mjs', NATIVE_PR_WORKLOAD_PATH, '.github/actions/setup-frozen-job/action.yml']) {
      expect(alwaysPaths.some(pattern => matchesFilters([shared], [pattern])), shared).toBe(true)
    }
    expect(verdict.name).toContain('Merge Group Gate')
    expect(verdict.name).toContain('PR snapshot checks')
    // GitHub 对单个 job 的 needs 上限为 20；超出后整份工作流无法解析，裁决会静默消失。
    expect(verdict.needs.length).toBeLessThanOrEqual(20)
    expect(new Set(verdict.needs).size).toBe(verdict.needs.length)
    expect(verdict.needs.filter(name => !Object.hasOwn(workflow.jobs, name))).toEqual([])
    // 后置层级来自策略声明，边缘验证新增时无需改动本断言。
    const deferred = Object.entries(profiles).filter(([, profile]) => (profile.tier ?? 1) > 1).map(([name]) => name)
    for (const [name, check] of Object.entries(checks)) {
      if (deferred.includes(name)) {
        expect([...check.needs].sort()).toEqual(['plan', 'documentation', ...Object.keys(checks).filter(id => !deferred.includes(id))].sort())
        expect(check.if).toContain('needs.plan.result == \'success\'')
        expect(check.if).toContain('!contains(needs.*.result, \'failure\')')
        expect(check.if).toContain('!contains(needs.*.result, \'cancelled\')')
      }
      else {
        expect(check.needs).toBe('plan')
      }
      expect(check.if).toContain(`selections['${name}']`)
      expect(check.with).toEqual({ pr_context: '${{ needs.plan.outputs.pr_context }}' })
      expect(check.secrets).toBeUndefined()
      const shared = await read(`validate-${name}.yml`)
      expect(shared.on.workflow_call.inputs.pr_context).toEqual({ type: 'string', required: true })
      expect(Object.values(shared.permissions).every(permission => permission === 'read')).toBe(true)
      expect(Object.values(shared.jobs).some(job => Object.values(job.permissions ?? {}).includes('write'))).toBe(false)
      const wrapper = await read(`${name}.yml`)
      expect(wrapper.jobs.validation.uses).toBe(check.uses)
      expect(wrapper.jobs['pr-context'].with.profile).toBe(name)
    }
    expect(checks['nightly-performance']).toBeUndefined()
    expect(documentation.needs).toBe('plan')
    expect(documentation.if).toContain('preflightStatus == \'READY\'')
    const install = documentation.steps.find(step => step.uses === './.github/actions/install-workspace-deps')
    expect(install.with['ignore-scripts']).toBe('true')
    expect(documentation.steps.find(step => step.uses === './.github/actions/verify-frozen-job-context').with).toEqual({ context: '${{ needs.plan.outputs.pr_context }}', profile: 'documentation' })
    expect(documentation.steps.at(-1).run).toBe('node .github/scripts/lint-frozen-documentation.mjs')
  })

  it('keeps the single frozen topology without per-run topology selection', async () => {
    const workflowRoot = new URL('../../.github/workflows/', import.meta.url)
    for (const name of await readdir(workflowRoot)) {
      if (!name.endsWith('.yml')) {
        continue
      }
      const text = await readFile(new URL(name, workflowRoot), 'utf8')
      expect(text, name).not.toMatch(/verification[_-]topology|optimized-v1|verificationTopology/u)
    }
    const plan = (await read('ci-pr.yml')).jobs.plan
    expect(plan.outputs).toEqual({ pr_context: '${{ steps.preflight.outputs.pr_context }}' })
    expect(plan.steps.some(step => step.id === 'ci-toolchain')).toBe(false)
  })

  it('isolates native performance feedback in the trusted completion reporter', async () => {
    const report = await read('ci-pr-status.yml')
    expect(report.on.workflow_run.workflows).toContain('PR CI')
    const job = report.jobs.report
    expect(job.permissions).toEqual({ 'actions': 'read', 'contents': 'read', 'pull-requests': 'write', 'statuses': 'write' })
    expect(job.steps[0].with.ref).toBe('${{ github.event.repository.default_branch }}')
    // PR 与调度完成事件按提交聚合；手动检查共享控制提交，按来源运行隔离且不取消。
    expect(report.concurrency).toBeUndefined()
    expect(job.concurrency).toEqual({
      'group': 'manual-pr-status-${{ (github.event_name == \'workflow_run\' && github.event.workflow_run.event == \'workflow_dispatch\' && format(\'run-{0}\', github.event.workflow_run.id)) || github.event.workflow_run.head_sha || inputs.run-id || format(\'pr-{0}\', inputs.pr-number) }}',
      'cancel-in-progress': '${{ github.event_name == \'workflow_run\' }}',
    })
    expect(report.jobs.performance.concurrency).toEqual({
      'group': 'performance-report-${{ github.event.workflow_run.id }}',
      'cancel-in-progress': false,
    })
    // 概览评论只是附加诊断：下载与发布都不得让状态回写失败。
    const timing = job.steps.filter(step => /timing|overview/iu.test(step.name ?? ''))
    expect(timing.map(step => step.name)).toEqual(['Download timing evidence', 'Publish CI overview'])
    expect(timing[0].with).toMatchObject({ 'pattern': 'timing-*', 'run-id': '${{ github.event.workflow_run.id }}' })
    expect(timing[1].env.RUN_ID).toBe('${{ github.event.workflow_run.id }}')
    expect(timing.map(step => step['continue-on-error'])).toEqual([true, true])
    const downloads = job.steps.filter(step => step.uses?.startsWith('actions/download-artifact@') && step.with.path.startsWith('native-pr-artifacts/'))
    expect(downloads.map(step => step.with.path)).toEqual(['native-pr-artifacts/pr-context', 'native-pr-artifacts/performance-smoke-report', 'native-pr-artifacts/wevu-runtime-size-report'])
    const source = job.steps.find(step => step.id === 'source')
    expect(source.run).toContain('node .github/scripts/publish-native-pr-report.mjs resolve')
    expect(source.run).toContain('PR_STATUS_MODE')
    const mode = job.steps.find(step => step.id === 'mode')
    expect(mode.run).toBe('node .github/scripts/resolve-ci-pr-status-mode.mjs')
    expect(mode.if).toContain('github.event_name == \'workflow_dispatch\'')
    const manual = job.steps.find(step => step.name === 'Publish or reconcile manual PR statuses')
    expect(manual.run).toContain('.github/scripts/reconcile-pr-status.mjs')
    expect(manual.run).toContain('.github/scripts/publish-pr-status.mjs')
    expect(manual.env.PR_STATUS_MODE).toBe('${{ steps.mode.outputs.mode }}')
    // 概览评论可以在失败运行上写回，但原生性能/体积报告本身仍只消费成功运行。
    expect(String(source.if)).toContain('conclusion == \'success\'')
    expect(job.steps.indexOf(source)).toBeLessThan(job.steps.indexOf(downloads[0]))
    for (const download of downloads) {
      expect(download.if).toBe('steps.source.outputs.should_report == \'true\'')
      expect(download.with['run-id']).toBe('${{ steps.source.outputs.run_id }}')
    }
  })
})
