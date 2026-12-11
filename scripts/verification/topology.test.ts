import { expect, it } from 'vitest'
import { GITHUB_ISSUES_BUILD_BASELINE_LABEL, GITHUB_ISSUES_BUILD_TASK_LABELS } from '../../e2e/ci/githubIssuesBuild/groups.ts'
import { getSuiteTasks } from '../../e2e/scripts/e2e-suite-manifest.ts'
import { assertVerificationTopology, resolveVerificationTopology, TDESIGN_AGGREGATE_LABEL, TDESIGN_SOURCE_LABELS, TOPOLOGY_ENV, TOPOLOGY_POLICY_ENV, topologyEnvironment } from './topology.ts'
import { isolateTopologyTestEnvironment, useIsolatedTopologyTestEnvironment } from './topologyTestFixture.ts'

useIsolatedTopologyTestEnvironment()

it.each([
  {},
  { [TOPOLOGY_ENV]: 'optimized-v2', [TOPOLOGY_POLICY_ENV]: 'inherited-policy' },
  { [TOPOLOGY_ENV]: 'other-topology', [TOPOLOGY_POLICY_ENV]: '' },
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

it('resolves only the single reviewed topology and rejects unknown, inherited or changed identities', () => {
  expect(resolveVerificationTopology(undefined, {}).id).toBe('optimized-v2')
  expect(resolveVerificationTopology('optimized-v2', {})).toMatchObject({ id: 'optimized-v2', policy: 'verification-topology-v1' })
  expect(() => resolveVerificationTopology('optimized-v1', {})).toThrow('Unknown')
  expect(() => resolveVerificationTopology(undefined, { [TOPOLOGY_ENV]: 'optimized-v1' })).toThrow('Unknown')
  expect(() => resolveVerificationTopology('optimized-v2', { [TOPOLOGY_ENV]: 'optimized-v1' })).toThrow('inherited')
  expect(() => resolveVerificationTopology(undefined, { [TOPOLOGY_POLICY_ENV]: '0'.repeat(64) })).toThrow('inherited')
  expect(() => assertVerificationTopology(undefined)).toThrow('Missing')
  expect(() => assertVerificationTopology({ ...resolveVerificationTopology(), extra: 'unreviewed' })).toThrow('invalid')
  expect(() => assertVerificationTopology({ ...resolveVerificationTopology(), policyDigest: 'f'.repeat(64) })).toThrow('invalid')
})

it('freezes the policy digest used by the environment contract', () => {
  const topology = resolveVerificationTopology()
  expect(topology.policyDigest).toMatch(/^[a-f0-9]{64}$/u)
  expect(topologyEnvironment(topology)).toEqual({ [TOPOLOGY_ENV]: 'optimized-v2', [TOPOLOGY_POLICY_ENV]: topology.policyDigest })
})

it('keeps the entire exhaustive workload on the reviewed TD four-to-one mapping with its child resource policy', async () => {
  const tasks = await getSuiteTasks('ide-full:exhaustive')
  expect(tasks.filter(task => task.label === TDESIGN_AGGREGATE_LABEL)).toHaveLength(1)
  expect(tasks.some(task => (TDESIGN_SOURCE_LABELS as readonly string[]).includes(task.label))).toBe(false)
  const environment = topologyEnvironment(resolveVerificationTopology())
  expect(tasks.every(task => Object.entries(environment).every(([key, value]) => task.env?.[key] === value))).toBe(true)
})

it('expands the only build inventory to its real groups and keeps the retired aggregate entry out', async () => {
  const tasks = await getSuiteTasks('ci-full')
  const buildTasks = tasks.filter(task => GITHUB_ISSUES_BUILD_TASK_LABELS.includes(task.label))
  expect(buildTasks.map(task => task.label).sort()).toEqual([...GITHUB_ISSUES_BUILD_TASK_LABELS].sort())
  expect(tasks.some(task => task.label === GITHUB_ISSUES_BUILD_BASELINE_LABEL)).toBe(false)
})
