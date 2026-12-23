import { describe, expect, it } from 'vitest'
import { classifyFreshness, evaluateChangesetPolicy, evaluatePreflight, parseChangesetPackages } from '../../.github/scripts/pr-preflight.mjs'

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
