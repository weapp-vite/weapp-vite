import { expect, it } from 'vitest'
import { selectNativeArtifacts } from '../../.github/scripts/release-native-run.mjs'
import { nativeTargets } from '../nativeAddonPublication/targets.mjs'

function releaseFixture() {
  const repository = { full_name: 'weapp-vite/weapp-vite' }
  const run = {
    id: 101,
    repository,
    head_repository: repository,
    path: '.github/workflows/release.yml',
    head_branch: 'main',
    head_sha: 'a'.repeat(40),
    event: 'workflow_dispatch',
    status: 'completed',
    conclusion: 'failure',
    run_attempt: 1,
  }
  const jobs = nativeTargets.map(({ id }) => ({
    name: `Build native addon (${id})`,
    run_id: run.id,
    head_sha: run.head_sha,
    run_attempt: run.run_attempt,
    status: 'completed',
    conclusion: 'success',
  }))
  jobs.push({
    name: 'Release',
    run_id: run.id,
    head_sha: run.head_sha,
    run_attempt: run.run_attempt,
    status: 'completed',
    conclusion: 'failure',
    steps: [
      { name: 'Release verify', conclusion: 'success' },
      { name: 'Release confirm', conclusion: 'success' },
      { name: 'Release finalize', conclusion: 'failure' },
    ],
  })
  const artifacts = nativeTargets.map(({ id }, index) => ({
    id: index + 10,
    name: `ast-native-${id}`,
    workflow_run: { id: run.id, head_sha: run.head_sha },
    expired: false,
    digest: `sha256:${'b'.repeat(64)}`,
  }))
  return { runId: '101', run, jobs, artifacts }
}

it('pins all six successful native outputs even if a later release stage failed', () => {
  const fixture = releaseFixture()
  fixture.artifacts.reverse()
  fixture.artifacts.push({ ...fixture.artifacts[0]!, name: 'npm-publish-progress-101', id: 99 })
  expect(selectNativeArtifacts(fixture)).toEqual([10, 11, 12, 13, 14, 15])
})

it.each([
  { id: 102 },
  { repository: { full_name: 'fork/weapp-vite' } },
  { head_repository: { full_name: 'fork/weapp-vite' } },
  { path: '.github/workflows/ci.yml' },
  { head_branch: 'topic' },
  { event: 'pull_request' },
  { status: 'in_progress' },
  { conclusion: 'cancelled' },
])('rejects untrusted or incomplete source runs %o', (overrides) => {
  const fixture = releaseFixture()
  Object.assign(fixture.run, overrides)
  expect(() => selectNativeArtifacts(fixture)).toThrow(/Release run/)
})

it('rejects failed, missing and mixed-attempt builds and missing or expired archives', () => {
  for (const change of [
    { conclusion: 'cancelled' },
    { name: 'unrelated' },
    { run_attempt: 2 },
    { head_sha: 'c'.repeat(40) },
  ]) {
    const fixture = releaseFixture()
    Object.assign(fixture.jobs[0]!, change)
    expect(() => selectNativeArtifacts(fixture)).toThrow(/darwin-arm64/)
  }
  for (const change of [
    { conclusion: 'skipped' },
    { run_attempt: 2 },
    { steps: [{ name: 'Release verify', conclusion: 'success' }] },
  ]) {
    const fixture = releaseFixture()
    Object.assign(fixture.jobs.at(-1)!, change)
    expect(() => selectNativeArtifacts(fixture)).toThrow(/publication confirmation/)
  }
  for (const change of [
    { expired: true },
    { name: 'unrelated' },
    { workflow_run: { id: 102 } },
    { digest: null },
  ]) {
    const fixture = releaseFixture()
    Object.assign(fixture.artifacts[0]!, change)
    expect(() => selectNativeArtifacts(fixture)).toThrow(/darwin-arm64/)
  }
})
