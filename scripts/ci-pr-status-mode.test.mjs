import { expect, it } from 'vitest'
import { nativeRefreshTitle } from '../.github/scripts/native-pr-refresh.mjs'
import { resolveCiPrStatusMode } from '../.github/scripts/resolve-ci-pr-status-mode.mjs'

const repository = 'example/project'
const defaultBranch = 'main'
const pins = { prNumber: 42, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40), checkoutSha: 'c'.repeat(40) }
const trusted = {
  id: 7,
  name: 'Performance Smoke',
  path: '.github/workflows/ci-performance.yml',
  event: 'workflow_dispatch',
  head_branch: defaultBranch,
  head_repository: { full_name: repository },
  repository: { full_name: repository },
}
const native = {
  ...trusted,
  id: 8,
  name: 'PR CI refresh #42',
  path: '.github/workflows/ci-pr.yml',
  display_title: nativeRefreshTitle(pins),
}

it('routes each manual input to exactly one publisher', () => {
  expect(resolveCiPrStatusMode({ inputs: { 'pr-number': '42' }, repository, defaultBranch })).toBe('reconcile')
  expect(resolveCiPrStatusMode({ inputs: { 'run-id': '8' }, run: native, repository, defaultBranch })).toBe('native')
  expect(resolveCiPrStatusMode({ inputs: { 'run-id': '7' }, run: trusted, repository, defaultBranch })).toBe('status')
})

it.each([
  [{}, undefined],
  [{ 'run-id': '7', 'pr-number': '42' }, trusted],
  [{ 'pr-number': 'not-a-number' }, undefined],
  [{ 'run-id': '7' }, { ...trusted, id: 9 }],
  [{ 'run-id': '7' }, { ...trusted, repository: { full_name: 'other/project' } }],
  [{ 'run-id': '7' }, { ...trusted, event: 'schedule' }],
  [{ 'run-id': '7' }, { ...trusted, path: '.github/workflows/ci-performance.yml', name: 'Unknown' }],
])('rejects ambiguous or untrusted manual report inputs', (inputs, run) => {
  expect(() => resolveCiPrStatusMode({ inputs, run, repository, defaultBranch })).toThrow()
})
