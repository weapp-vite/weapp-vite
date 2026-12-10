import { expect, it } from 'vitest'
import { resolveVerificationTopology } from '../verification/topology.ts'
import { useIsolatedTopologyTestEnvironment } from '../verification/topologyTestFixture.ts'
import { compareSamples, validateSample } from './compare.mjs'

useIsolatedTopologyTestEnvironment()

function samples() {
  return ['baseline', 'candidate'].flatMap(variant => Array.from({ length: 3 }, (_, index) => ({
    schemaVersion: 1,
    id: `${variant}-${index}`,
    variant,
    revision: variant,
    sourceFingerprint: (variant === 'baseline' ? 'a' : 'b').repeat(64),
    inputDigest: 'c'.repeat(64),
    scopeDigest: 'd'.repeat(64),
    outcome: 'passed',
    complete: true,
    profile: { os: 'darwin', node: 'v24.18.0', provider: 'devtools', platform: 'weapp', runnerClass: 'local', cachePolicy: 'warm', arch: 'arm64', packageManager: 'pnpm@12.11.2', ideVersion: '2.02.2608080', baseLibraryVersion: '3.17.4' },
    metrics: { executionMs: variant === 'baseline' ? 100 : 60, approvalWaitMs: 0, schedulingWaitMs: 0, runnerMs: variant === 'baseline' ? 100 : 60 },
  })))
}

it.each(['arch', 'packageManager', 'ideVersion', 'baseLibraryVersion'])('compares actual optional %s identity and rejects missing identity in only one sample', (key) => {
  const values = samples()
  expect(compareSamples(values).meetsTarget).toBe(true)
  values[5].profile[key] = 'different'
  expect(() => compareSamples(values)).toThrow(/profile differ/)
  delete values[5].profile[key]
  expect(() => compareSamples(values)).toThrow(/profile differ/)
})

it('keeps older samples comparable only when every sample omits the same optional identity', () => {
  const values = samples().map(value => ({ ...value, profile: { os: 'linux', node: 'v24.18.0', provider: 'none', platform: 'workspace', runnerClass: 'local', cachePolicy: 'warm' } }))
  expect(compareSamples(values).meetsTarget).toBe(true)
})

it.each(['arch', 'packageManager', 'ideVersion', 'baseLibraryVersion'])('rejects an invalid provided %s rather than dropping it', (key) => {
  for (const value of ['', ' ', null, undefined, 42]) {
    const sample = samples()[0]
    sample.profile[key] = value
    expect(() => validateSample(sample)).toThrow(/optional benchmark profile/)
  }
})

it('accepts only the reviewed topology identity when a sample carries one', () => {
  expect(() => validateSample({ ...samples()[0], executionTopology: resolveVerificationTopology() })).not.toThrow()
  expect(() => validateSample({ ...samples()[0], executionTopology: { ...resolveVerificationTopology(), policyDigest: 'f'.repeat(64) } })).toThrow('invalid')
})

it('compares local cohorts at one revision per side and rejects runner-time growth despite faster completion', () => {
  const values = samples()
  expect(compareSamples(values).meetsTarget).toBe(true)
  expect(compareSamples([...values].reverse()).identityDigest).toBe(compareSamples(values).identityDigest)
  for (const sample of values.filter(sample => sample.variant === 'candidate')) {
    sample.metrics.runnerMs = 101
  }
  expect(compareSamples(values)).toMatchObject({ meetsTarget: false, reduction: 0.4 })
})

it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid successful runner time %s before calculating reduction', (runnerMs) => {
  const values = samples()
  values[0].metrics.runnerMs = runnerMs
  expect(() => compareSamples(values)).toThrow('runnerMs')
})

function ciSamples() {
  return samples().map(sample => ({
    ...sample,
    revision: 'merged-main',
    sourceFingerprint: 'a'.repeat(64),
    measurement: 'ci',
    profile: { ...sample.profile, runnerClass: 'github-hosted' },
    metrics: { ...sample.metrics, approvalToCompletionMs: sample.variant === 'baseline' ? 200 : 130 },
  }))
}

it('uses approval-to-completion medians for CI while preserving execution diagnostics', () => {
  const values = ciSamples()
  const report = compareSamples(values)
  expect(report).toMatchObject({ measurement: 'ci', reductionMetric: 'approvalToCompletionMs', meetsTarget: true })
  expect(report.reduction).toBeCloseTo(0.35)
  expect(report.cohorts.candidate.medians).toMatchObject({ approvalToCompletionMs: 130, executionMs: 60 })
  expect(compareSamples([...values].reverse()).identityDigest).toBe(report.identityDigest)
})

it('rejects the speedup target when queue delay consumes a shorter execution path', () => {
  const values = ciSamples()
  for (const sample of values.filter(sample => sample.variant === 'candidate')) {
    sample.metrics.approvalToCompletionMs = 180
    sample.metrics.executionMs = 20
  }
  expect(compareSamples(values)).toMatchObject({ meetsTarget: false })
  expect(compareSamples(values).reduction).toBeCloseTo(0.1)
})

it('requires no runner-time growth in addition to the CI wall-time reduction', () => {
  const values = ciSamples()
  for (const sample of values.filter(sample => sample.variant === 'candidate')) {
    sample.metrics.runnerMs = 101
  }
  expect(compareSamples(values).meetsTarget).toBe(false)
})

it('retains the execution metric for local comparisons', () => {
  expect(compareSamples(samples())).toMatchObject({ reduction: 0.4, meetsTarget: true })
})

it.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects missing or invalid CI wall time %s', (value) => {
  const values = ciSamples()
  values[0].metrics.approvalToCompletionMs = value
  expect(() => compareSamples(values)).toThrow('approvalToCompletionMs')
})

it('rejects mixed local and CI cohorts', () => {
  const mixed = samples()
  mixed[5].measurement = 'ci'
  mixed[5].metrics.approvalToCompletionMs = 130
  expect(() => compareSamples(mixed)).toThrow(/mix CI and local/u)
})

it.each(['revision', 'sourceFingerprint'])('rejects a CI comparison whose %s differs between cohorts', (key) => {
  const values = ciSamples()
  for (const sample of values.filter(sample => sample.variant === 'candidate')) {
    sample[key] = key === 'revision' ? 'other-main' : 'b'.repeat(64)
  }
  expect(() => compareSamples(values)).toThrow('one final revision and source')
})
