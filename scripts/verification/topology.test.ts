import { expect, it } from 'vitest'
import { GITHUB_ISSUES_BUILD_TASK_LABELS } from '../../e2e/ci/githubIssuesBuild/groups.ts'
import { getSuiteTasks } from '../../e2e/scripts/e2e-suite-manifest.ts'
import { logicalRuntimeTaskInventory } from '../verificationBenchmark/runtimeInventory.mjs'
import { assertVerificationTopology, comparisonTopology, formalVerificationTopology, logicalTopologyCaseFile, resolveVerificationTopology, TDESIGN_AGGREGATE_LABEL, TDESIGN_SOURCE_LABELS, TOPOLOGY_ENV, TOPOLOGY_POLICY_ENV, TOPOLOGY_V2_COMPARISON_PROTOCOL, topologyEnvironment } from './topology.ts'
import { isolateTopologyTestEnvironment, useIsolatedTopologyTestEnvironment } from './topologyTestFixture.ts'

useIsolatedTopologyTestEnvironment()

it.each([
  {},
  { [TOPOLOGY_ENV]: 'optimized-v2', [TOPOLOGY_POLICY_ENV]: 'inherited-policy' },
  { [TOPOLOGY_ENV]: 'optimized-v1', [TOPOLOGY_POLICY_ENV]: '' },
])('isolates and restores only the test topology environment: %j', (inherited) => {
  const env: NodeJS.ProcessEnv = { ...inherited, UNRELATED: 'preserved' }
  const original = { ...env }
  const restore = isolateTopologyTestEnvironment(env)
  expect(env).toEqual({ UNRELATED: 'preserved' })
  env[TOPOLOGY_ENV] = 'test-owned'
  env[TOPOLOGY_POLICY_ENV] = 'test-owned-policy'
  env.UNRELATED = 'changed by test'
  restore()
  expect(env).toEqual({ ...original, UNRELATED: 'changed by test' })
  restore()
  expect(env).toEqual({ ...original, UNRELATED: 'changed by test' })
})

it('rejects unknown topology, inherited conflicts and changed policy before execution', () => {
  expect(resolveVerificationTopology(undefined, {}).id).toBe('optimized-v1')
  expect(() => resolveVerificationTopology('other', {})).toThrow('Unknown')
  expect(() => resolveVerificationTopology('optimized-v2', { [TOPOLOGY_ENV]: 'optimized-v1' })).toThrow('inherited')
  expect(() => resolveVerificationTopology('optimized-v2', { [TOPOLOGY_POLICY_ENV]: '0'.repeat(64) })).toThrow('inherited')
  expect(() => assertVerificationTopology(undefined)).toThrow('Missing')
  expect(() => assertVerificationTopology({ ...resolveVerificationTopology(), extra: 'unreviewed' })).toThrow('invalid')
  expect(() => formalVerificationTopology({ comparisonProtocol: TOPOLOGY_V2_COMPARISON_PROTOCOL, variant: 'baseline' })).toThrow('explicit')
  expect(() => formalVerificationTopology({ comparisonProtocol: TOPOLOGY_V2_COMPARISON_PROTOCOL, variant: 'baseline', topology: 'optimized-v2' })).toThrow('explicit')
  expect(formalVerificationTopology({ comparisonProtocol: TOPOLOGY_V2_COMPARISON_PROTOCOL, variant: 'baseline', topology: 'optimized-v1' }).id).toBe('optimized-v1')
  expect(formalVerificationTopology({ comparisonProtocol: TOPOLOGY_V2_COMPARISON_PROTOCOL, variant: 'candidate', topology: 'optimized-v2' }).id).toBe('optimized-v2')
})

it('keeps the entire exhaustive workload on the reviewed TD four-to-one mapping with its child resource policy', async () => {
  const labels: string[][] = []
  for (const topology of ['optimized-v1', 'optimized-v2'] as const) {
    const tasks = await getSuiteTasks('ide-full:exhaustive', { topology })
    expect(tasks.filter(task => task.label === TDESIGN_AGGREGATE_LABEL)).toHaveLength(1)
    expect(tasks.some(task => (TDESIGN_SOURCE_LABELS as readonly string[]).includes(task.label))).toBe(false)
    const environment = topologyEnvironment(resolveVerificationTopology(topology))
    expect(tasks.every(task => Object.entries(environment).every(([key, value]) => task.env?.[key] === value))).toBe(true)
    labels.push(tasks.map(task => task.label))
  }
  expect(labels[0]).toEqual(labels[1])
  expect(() => logicalRuntimeTaskInventory([{ label: TDESIGN_AGGREGATE_LABEL }, { label: TDESIGN_SOURCE_LABELS[0] }])).toThrow('duplicated')
})

it('freezes v2 separately while retaining the reviewed default and the v1 side of the comparison', () => {
  const baseline = resolveVerificationTopology('optimized-v1')
  const candidate = resolveVerificationTopology('optimized-v2')
  expect(resolveVerificationTopology(undefined, {}).id).toBe('optimized-v1')
  expect(candidate.policyDigest).not.toBe(baseline.policyDigest)
  expect(comparisonTopology(TOPOLOGY_V2_COMPARISON_PROTOCOL, 'baseline')).toBe('optimized-v1')
  expect(formalVerificationTopology({ comparisonProtocol: TOPOLOGY_V2_COMPARISON_PROTOCOL, variant: 'candidate', topology: 'optimized-v2' })).toEqual(candidate)
  expect(() => assertVerificationTopology({ ...candidate, policyDigest: baseline.policyDigest })).toThrow('invalid')
})

it('maps every real v2 build group to the original logical task and case file', async () => {
  const baseline = await getSuiteTasks('ci-full', { topology: 'optimized-v1' })
  const candidate = await getSuiteTasks('ci-full', { topology: 'optimized-v2' })
  expect(logicalRuntimeTaskInventory(candidate)).toEqual(logicalRuntimeTaskInventory(baseline))
  expect(candidate.filter(task => GITHUB_ISSUES_BUILD_TASK_LABELS.includes(task.label))).toHaveLength(25)
  for (const label of GITHUB_ISSUES_BUILD_TASK_LABELS) {
    expect(logicalTopologyCaseFile(`e2e/${label}`)).toBe('e2e/ci/github-issues.build.test.ts')
  }
  expect(logicalTopologyCaseFile('e2e/ci/unknown.test.ts')).toBe('e2e/ci/unknown.test.ts')
  expect(() => logicalRuntimeTaskInventory(candidate.filter(task => task.label !== GITHUB_ISSUES_BUILD_TASK_LABELS[0]))).toThrow('incomplete')
  expect(() => logicalRuntimeTaskInventory([...candidate, { label: 'ci/github-issues.build.test.ts' }])).toThrow('duplicated')
})
