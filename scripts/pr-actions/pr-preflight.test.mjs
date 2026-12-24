import { describe, expect, it, vi } from 'vitest'
import { classifyFreshness, evaluateChangesetPolicy, evaluatePreflight, parseChangesetPackages, readChangedFiles } from '../../.github/scripts/pr-preflight.mjs'

const base = 'a'.repeat(40)
const newer = 'b'.repeat(40)
const merge = 'c'.repeat(40)
const context = {
  event: 'pull_request',
  repository: 'example/project',
  headSha: 'd'.repeat(40),
  headRef: 'feature',
  headRepository: 'example/project',
  baseRef: 'main',
  baseSha: base,
  checkoutSha: merge,
}

describe('PR preflight', () => {
  it('parses valid changeset frontmatter and rejects malformed input', () => {
    expect(parseChangesetPackages('---\n\'weapp-vite\': patch\n\'create-weapp-vite\': patch\n---\n\nfix: sync\n')).toEqual({
      valid: true,
      packages: ['weapp-vite', 'create-weapp-vite'],
    })
    expect(parseChangesetPackages('---\nweapp-vite: patch\n')).toEqual({ valid: false, packages: [] })
  })

  it('classifies main movement as stale base instead of PR code failure', () => {
    const pull = {
      state: 'open',
      head: { sha: context.headSha, ref: context.headRef, repo: { full_name: context.headRepository } },
      base: { ref: context.baseRef, repo: { full_name: context.repository } },
    }
    expect(classifyFreshness(context, pull, newer, merge)).toEqual({
      status: 'STALE_BASE',
      baseFreshness: 'STALE',
      issues: [`PR base ${base} is behind current ${newer}`],
    })
  })

  it('uses the first comparison response when it contains more than 100 files', async () => {
    const comparisonFiles = Array.from({ length: 168 }, (_, index) => ({ filename: `packages/pkg-${index}/package.json` }))
    const get = vi.fn(async (endpoint) => {
      expect(endpoint).toBe(`/compare/${base}...${merge}?per_page=100`)
      return { base_commit: { sha: base }, files: comparisonFiles }
    })

    await expect(readChangedFiles(base, merge, get, 1546)).resolves.toEqual(comparisonFiles.map(file => file.filename))
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('uses paginated PR files when the comparison API reaches its 300-file cap', async () => {
    const pullFiles = Array.from({ length: 320 }, (_, index) => index === 5
      ? { filename: 'packages/new-name/package.json', previous_filename: 'packages/old-name/package.json' }
      : { filename: `packages/pkg-${index}/package.json` })
    const get = vi.fn(async (endpoint) => {
      if (endpoint === `/compare/${base}...${merge}?per_page=100`) {
        return { base_commit: { sha: base }, files: pullFiles.slice(0, 300) }
      }
      if (endpoint === '/pulls/1546') {
        return { state: 'open', base: { sha: base }, head: { sha: merge } }
      }
      const page = Number(new URLSearchParams(endpoint.split('?')[1]).get('page'))
      const start = (page - 1) * 100
      return pullFiles.slice(start, start + 100)
    })

    const files = await readChangedFiles(base, merge, get, 1546)
    expect(files).toHaveLength(321)
    expect(files).toContain('packages/new-name/package.json')
    expect(files).toContain('packages/old-name/package.json')
    expect(get.mock.calls.map(([endpoint]) => endpoint)).toEqual([
      `/compare/${base}...${merge}?per_page=100`,
      '/pulls/1546',
      '/pulls/1546/files?per_page=100&page=1',
      '/pulls/1546/files?per_page=100&page=2',
      '/pulls/1546/files?per_page=100&page=3',
      '/pulls/1546/files?per_page=100&page=4',
      '/pulls/1546',
    ])
  })

  it('fails closed when the comparison cap is reached without a PR file endpoint', async () => {
    const files = Array.from({ length: 300 }, (_, index) => ({ filename: `file-${index}.md` }))
    const get = vi.fn(async () => ({ base_commit: { sha: base }, files }))

    await expect(readChangedFiles(base, merge, get)).rejects.toThrow('without a PR number for paginated retrieval')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('fails closed at the PR files API limit instead of treating a truncated list as complete', async () => {
    const compareFiles = Array.from({ length: 300 }, (_, index) => ({ filename: `compare-${index}.md` }))
    const prFiles = Array.from({ length: 100 }, (_, index) => ({ filename: `page-${index}.md` }))
    const get = vi.fn(async endpoint => endpoint.startsWith('/compare/')
      ? { base_commit: { sha: base }, files: compareFiles }
      : endpoint === '/pulls/1546'
        ? { state: 'open', base: { sha: base }, head: { sha: merge } }
        : prFiles)

    await expect(readChangedFiles(base, merge, get, 1546)).rejects.toThrow('reached the 3000-file API limit')
    expect(get).toHaveBeenCalledTimes(32)
  })

  it('keeps protected refreshes strict when the pinned target moves', async () => {
    const refresh = {
      ...context,
      event: 'native_refresh',
      prNumber: 42,
    }
    const pull = {
      state: 'open',
      head: { sha: refresh.headSha, ref: refresh.headRef, repo: { full_name: refresh.headRepository } },
      base: { ref: refresh.baseRef, repo: { full_name: refresh.repository } },
    }
    const result = await evaluatePreflight({
      context: refresh,
      get: async endpoint => endpoint === '/pulls/42'
        ? pull
        : endpoint === '/git/ref/heads/main'
          ? { object: { sha: newer } }
          : { object: { sha: 'e'.repeat(40) } },
      changedFiles: [],
      readChangeset: () => '',
    })
    expect(result.preflightStatus).toBe('STALE_PR')
    expect(result.preflightIssues[0]).toContain('Native refresh target changed after freeze')
  })

  it('reports missing create-weapp-vite release linkage before expensive jobs', () => {
    const result = evaluateChangesetPolicy(
      ['packages/weapp-vite/package.json', '.changeset/fix.md'],
      file => file === '.changeset/fix.md' ? '---\n\'weapp-vite\': patch\n---\n\nfix: volar\n' : '',
    )
    expect(result.issues).toEqual(['Missing changeset for create-weapp-vite (weapp-vite release)'])
  })

  it('accepts the linked changeset and template-only release artifact', () => {
    expect(evaluateChangesetPolicy(
      ['templates/foo/src/App.vue', '.changeset/fix.md'],
      () => '---\n\'weapp-vite\': patch\n\'create-weapp-vite\': patch\n---\n\nfix: sync\n',
    ).issues).toEqual([])
  })
})
