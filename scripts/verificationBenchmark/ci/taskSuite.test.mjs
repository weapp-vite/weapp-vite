import { expect, it } from 'vitest'
import { aggregateVerificationReports } from '../../../e2e/scripts/verification/aggregate.ts'
import { useIsolatedTopologyTestEnvironment } from '../../verification/topologyTestFixture.ts'
import { freeze, shardReports } from '../../verificationE2E/fixtures.ts'
import { collectCiEvidence } from '../ci.mjs'
import { fixture } from './fixture.mjs'
import { withCiRun } from './github.mjs'
import { discoverTaskSuites } from './prepareTaskSuites.mjs'
import { readTaskSuite, taskSuiteScope } from './taskSuite.mjs'

useIsolatedTopologyTestEnvironment()

async function taskFixture(options = {}, node = '24') {
  const value = fixture()
  const plan = await freeze({ ...options, identity: { runId: 'suite', commitSha: value.context.checkoutSha, workingTreeDirty: false } })
  const reports = shardReports(plan)
  const aggregate = await aggregateVerificationReports(plan, reports)
  const names = {
    plan: `miniapp-plan-linux-node-${node}-full`,
    shard: index => `miniapp-e2e-ci-full-linux-node-${node}-shard-${index + 1}`,
    aggregate: `miniapp-aggregate-linux-node-${node}-full`,
    toolchain: `miniapp-linux-node-${node}-weapp-build`,
  }
  value.files[names.plan] = { 'plan.json': plan }
  for (const [index, report] of reports.entries()) {
    value.files[names.shard(index)] = { 'dated-suite-report/index.json': report }
  }
  value.files[names.aggregate] = { 'report.json': aggregate }
  value.files[names.toolchain] = { '.tmp/build-artifact-manifest.json': { schemaVersion: 2, commit: value.context.checkoutSha, os: 'linux', arch: 'x64', toolchain: { nodeVersion: 'v24.18.0', actualPackageManager: 'pnpm@11.0.0' } } }
  for (const name of Object.keys(value.files).filter(name => !value.artifacts.some(artifact => artifact.name === name))) {
    value.artifacts.push({ ...value.artifacts[0], id: value.artifacts.length + 100, name })
  }
  const descriptor = {
    id: 'ordinary-suite',
    kind: 'task-suite',
    scopeLevel: 'tasks',
    scope: taskSuiteScope(plan),
    plan: { artifact: names.plan, file: 'plan.json' },
    shards: reports.map((_, index) => ({ artifact: names.shard(index), filePattern: '**/*-suite-report/index.json', expectedCount: 1 })),
    aggregate: { artifact: names.aggregate, file: 'report.json' },
    toolchain: { artifact: names.toolchain, file: '.tmp/build-artifact-manifest.json' },
  }
  value.contract.evidence.push(descriptor)
  return { ...value, plan, reports, aggregate, descriptor, names }
}

it('accepts complete non-strict task execution without claiming DOM checkpoint coverage', async () => {
  const value = await taskFixture()
  const result = await collectCiEvidence(value.repository, 123, value.configuration, value.execute)
  expect(result.sample?.complete).toBe(true)
  expect(result.evidence.execution.inventories.find(entry => entry.id === 'ordinary-suite')).toEqual({ id: 'ordinary-suite', kind: 'task-suite', scope: taskSuiteScope(value.plan) })
  expect(result.sample.profile.node).toContain('v24.18.0')
})

it('accepts the official GitHub OS spelling while retaining the actual resource value', async () => {
  const value = await taskFixture()
  value.files['miniapp-linux-node-24-weapp-build']['.tmp/build-artifact-manifest.json'].os = 'Linux'
  const result = await collectCiEvidence(value.repository, 123, value.configuration, value.execute)
  expect(result.sample?.complete).toBe(true)
  expect(result.evidence.execution.resources.some(resource => resource.os === 'Linux')).toBe(true)
  expect(result.sample.profile.os).toContain('linux')
})

it('prepares counted artifact selectors from the actual ordinary-suite plan', async () => {
  const value = await taskFixture()
  const result = await withCiRun(value.repository, 123, value.execute, async ({ download }) => discoverTaskSuites(value.artifacts, download, value.context, { ...value.configuration, profile: value.contract.profile }))
  expect(result.gaps).toEqual([])
  expect(result.evidence).toHaveLength(1)
  expect(result.evidence[0]).toMatchObject({ kind: 'task-suite', scopeLevel: 'tasks', scope: taskSuiteScope(value.plan) })
  expect(result.evidence[0].shards[0]).toMatchObject({ filePattern: '**/*-suite-report/index.json', expectedCount: 1 })
})

it('discovers the same suites from workflow-frozen alias node labels', async () => {
  const value = await taskFixture({}, 'lts-1')
  const result = await withCiRun(value.repository, 123, value.execute, async ({ download }) => discoverTaskSuites(value.artifacts, download, value.context, { ...value.configuration, profile: value.contract.profile }))
  expect(result.gaps).toEqual([])
  expect(result.evidence).toHaveLength(1)
  expect(result.evidence[0]).toMatchObject({ kind: 'task-suite', scopeLevel: 'tasks', scope: taskSuiteScope(value.plan) })
  expect(result.evidence[0].toolchain.artifact).toBe(value.names.toolchain)
})

it('keeps task scope sensitive to physical definitions', () => {
  const plan = { tasks: [{ label: 'a', definitionHash: 'a'.repeat(64) }] }
  const changed = structuredClone(plan)
  changed.tasks[0].definitionHash = 'f'.repeat(64)
  expect(taskSuiteScope(changed)).not.toEqual(taskSuiteScope(plan))
})

it('rejects a task-suite plan that does not carry the frozen verification topology', async () => {
  for (const mutate of [
    plan => delete plan.executionTopology,
    plan => plan.executionTopology.policyDigest = 'f'.repeat(64),
  ]) {
    const value = await taskFixture()
    mutate(value.plan)
    await expect(readTaskSuite(value.descriptor, value.context, async () => value.plan)).rejects.toThrow(/topology|policy/iu)
  }
})

it.each([
  ['missing shard', value => value.descriptor.shards.pop()],
  ['duplicate shard', value => value.descriptor.shards[1] = value.descriptor.shards[0]],
  ['changed task definition', value => value.reports[0].tasks[0].definitionHash = 'f'.repeat(64)],
  ['missing actual task', value => value.reports[0].tasks.pop()],
  ['failed execution', value => value.reports[0].tasks[0].status = 'failed'],
  ['modified aggregate', value => value.aggregate.tasks[0].durationMs++],
  ['changed expected scope', value => value.descriptor.scope.pop()],
  ['unknown clean state', value => value.plan.workingTreeDirty = null],
  ['wrong toolchain', value => value.files['miniapp-linux-node-24-weapp-build']['.tmp/build-artifact-manifest.json'].toolchain.nodeVersion = 'v22.20.0'],
  ['wrong actual OS', value => value.files['miniapp-linux-node-24-weapp-build']['.tmp/build-artifact-manifest.json'].os = 'Windows'],
  ['unknown actual OS', value => value.files['miniapp-linux-node-24-weapp-build']['.tmp/build-artifact-manifest.json'].os = 'LINUX'],
  ['wrong actual architecture', value => value.files['miniapp-linux-node-24-weapp-build']['.tmp/build-artifact-manifest.json'].arch = 'arm64'],
  ['strict masquerading as task scope', value => value.plan.strict = true],
  ['checkpoint claim', value => value.descriptor.scopeLevel = 'checkpoints'],
  ['unknown aggregation mode', value => value.descriptor.aggregateMode = 'assumed-complete'],
])('retains only raw timing for %s', async (_, mutate) => {
  const value = await taskFixture()
  mutate(value)
  const result = await collectCiEvidence(value.repository, 123, value.configuration, value.execute)
  expect(result.sample).toBeNull()
  expect(result.incompleteReason).toBeTruthy()
})
