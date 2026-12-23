import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aggregateNodeSupportDirectory } from '../nodeSupport/aggregate.mjs'
import { createNodeSupportPlan, nodeSupportMajors } from '../nodeSupport/contracts.mjs'
import { aggregateConsumerBatchDirectory } from './aggregate.mjs'
import { createConsumerBatchPlan } from './contracts.mjs'
import { freezeConsumerIdentity } from './identity.mjs'
import { runConsumerBatch } from './run.mjs'
import { importsReceipt } from './testFixture.mjs'

const roots = []
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(roots.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'consumer-batch-contract-'))
  roots.push(directory)
  for (const [key, value] of Object.entries({ GITHUB_REPOSITORY: 'example/project', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2', BUILD_ARTIFACT_EXPECTED_COMMIT: 'a'.repeat(40) })) {
    vi.stubEnv(key, value)
  }
  const identity = freezeConsumerIdentity({ commit: 'a'.repeat(40), os: process.platform, arch: process.arch, packageManager: 'pnpm@11.0.0' })
  return { directory, identity, plan: createConsumerBatchPlan(identity) }
}

const rawConsumer = (identity, host, node = identity.builderNode) => ({ schemaVersion: 1, node: `v${node}`, platform: identity.os, arch: identity.arch, toolchain: host })
const json = value => `${JSON.stringify(value)}\n`
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function executor(identity) {
  return vi.fn(async (_command, args, options) => {
    if (options.env?.WEAPP_VITE_CONSUMER_EVIDENCE) {
      const evidence = rawConsumer(identity, args[1])
      if (args[0] === 'scripts/consumerBatches/imports.mjs') {
        evidence.imports = importsReceipt(args[1])
        const original = json(evidence.imports)
        evidence.importsSha256 = digest(original)
        await writeFile(`${options.env.WEAPP_VITE_CONSUMER_EVIDENCE}.imports.json`, original)
      }
      await writeFile(options.env.WEAPP_VITE_CONSUMER_EVIDENCE, json(evidence))
    }
    return { exitCode: 0 }
  })
}

describe('consumer completion and downloaded evidence', () => {
  it('executes every original scenario independently and rereads the exact evidence bytes', async () => {
    const { directory, identity, plan } = await fixture()
    const execute = executor(identity)
    for (const shard of [1, 2, 3, 4]) {
      await runConsumerBatch(plan, shard, path.join(directory, `shard-${shard}`), { execute })
    }
    expect(execute.mock.calls.filter(([, , options]) => options.env?.WEAPP_VITE_CONSUMER_EVIDENCE)).toHaveLength(35)
    expect(execute.mock.calls.filter(([, args]) => args[0] === 'scripts/consumerBatches/imports.mjs').map(([, args]) => args[1]).sort()).toEqual(['vite', 'vite-plus', 'wv'].sort())
    expect((await aggregateConsumerBatchDirectory(plan, directory, identity.commit)).scenarios).toHaveLength(35)
    const first = plan.tasks.find(task => task.shardIndex === 1)
    const filename = path.join(directory, 'shard-1', `${first.host}-${first.profile}.json`)
    await writeFile(filename, json({ ...rawConsumer(identity, first.host), node: 'v0.0.1' }))
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toThrow('digest')
    await rm(filename)
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('refuses missing or altered original imports evidence during downloaded aggregation', async () => {
    const { directory, identity, plan } = await fixture()
    const execute = executor(identity)
    for (const shard of [1, 2, 3, 4]) {
      await runConsumerBatch(plan, shard, path.join(directory, `shard-${shard}`), { execute })
    }
    const task = plan.tasks.find(task => task.id === 'wv/imports')
    const originalFile = path.join(directory, `shard-${task.shardIndex}`, 'wv-imports.json.imports.json')
    await writeFile(originalFile, json({ ...importsReceipt('wv'), checks: [] }))
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toThrow('Imports source evidence digest mismatch')
    await rm(originalFile)
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it.each(['failure', 'cancellation'])('keeps %s incomplete even if the early installation evidence exists', async (mode) => {
    const { directory, identity, plan } = await fixture()
    const controller = new AbortController()
    const writeEvidence = executor(identity)
    const execute = vi.fn(async (...args) => {
      await writeEvidence(...args)
      if (mode === 'cancellation') {
        controller.abort()
      }
      return { exitCode: mode === 'failure' ? 1 : 0 }
    })
    await expect(runConsumerBatch(plan, 1, directory, { execute, signal: controller.signal })).rejects.toThrow('incomplete')
    const report = JSON.parse(await readFile(path.join(directory, 'report.json'), 'utf8'))
    expect(report.status).toBe('failed')
    expect(report.results.slice(1).every(result => result.status === 'not-executed')).toBe(true)
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('reuses the frozen plan for a later attempt and aggregates the latest report per shard', async () => {
    const { directory, identity, plan } = await fixture()
    const execute = executor(identity)
    for (const shard of [2, 3, 4]) {
      await runConsumerBatch(plan, shard, path.join(directory, `attempt-2-shard-${shard}`), { execute })
    }
    vi.stubEnv('GITHUB_RUN_ATTEMPT', '3')
    await runConsumerBatch(plan, 1, path.join(directory, 'attempt-3-shard-1'), { execute })
    expect(JSON.parse(await readFile(path.join(directory, 'attempt-3-shard-1', 'report.json'), 'utf8')).runAttempt).toBe(3)
    expect((await aggregateConsumerBatchDirectory(plan, directory, identity.commit)).scenarios).toHaveLength(35)
    const duplicate = path.join(directory, 'attempt-3-shard-1-copy')
    await mkdir(duplicate)
    await writeFile(path.join(duplicate, 'report.json'), await readFile(path.join(directory, 'attempt-3-shard-1', 'report.json')))
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toThrow('Duplicate consumer batch attempt')
  })

  it('rejects a frozen plan newer than the executing attempt before running anything', async () => {
    const { directory, identity, plan } = await fixture()
    vi.stubEnv('GITHUB_RUN_ATTEMPT', '1')
    const execute = executor(identity)
    await expect(runConsumerBatch(plan, 1, directory, { execute })).rejects.toThrow('attempt')
    await expect(aggregateConsumerBatchDirectory(plan, directory, identity.commit)).rejects.toThrow('attempt')
    expect(execute).not.toHaveBeenCalled()
  })
})

it('rereads Node role evidence and refuses missing or mutated consumer and Dashboard artifacts', async () => {
  const { directory, identity } = await fixture()
  const minimums = { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' }
  const plan = createNodeSupportPlan(identity, minimums)
  for (const row of plan.matrix) {
    const output = path.join(directory, row.id)
    await mkdir(output)
    const consumer = json(rawConsumer(identity, 'wv', row.node))
    const dashboard = json({ node: `v${row.node}`, passed: true })
    await writeFile(path.join(output, 'consumer-evidence.json'), consumer)
    await writeFile(path.join(output, 'dashboard-public-types.json'), dashboard)
    await writeFile(path.join(output, 'node-support.json'), json({ schemaVersion: 1, identity, planHash: plan.planHash, node: row.node, roles: row.roles, status: 'passed', consumerHash: digest(consumer), dashboardHash: digest(dashboard) }))
  }
  expect((await aggregateNodeSupportDirectory(plan, directory, identity.commit)).logicalRoles).toHaveLength(2)
  const target = path.join(directory, plan.matrix[0].id, 'dashboard-public-types.json')
  await writeFile(target, json({ node: `v${plan.matrix[0].node}`, passed: false }))
  await expect(aggregateNodeSupportDirectory(plan, directory, identity.commit)).rejects.toThrow('digest')
  await rm(target)
  await expect(aggregateNodeSupportDirectory(plan, directory, identity.commit)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('ignores incomplete artifacts left by failed Node support attempts', async () => {
  const { directory, identity } = await fixture()
  const plan = createNodeSupportPlan(identity, { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' })
  for (const row of plan.matrix) {
    const output = path.join(directory, row.id)
    await mkdir(output)
    const consumer = json(rawConsumer(identity, 'wv', row.node))
    const dashboard = json({ node: `v${row.node}`, passed: true })
    await writeFile(path.join(output, 'consumer-evidence.json'), consumer)
    await writeFile(path.join(output, 'dashboard-public-types.json'), dashboard)
    await writeFile(path.join(output, 'node-support.json'), json({ schemaVersion: 1, identity, planHash: plan.planHash, node: row.node, runAttempt: 2, roles: row.roles, status: 'passed', consumerHash: digest(consumer), dashboardHash: digest(dashboard) }))
  }
  const incomplete = path.join(directory, 'node-support-v2-ubuntu-latest-24.22.1-1')
  await mkdir(incomplete)
  await writeFile(path.join(incomplete, 'dashboard-public-types.json'), json({ node: 'v24.22.1', passed: true }))

  expect((await aggregateNodeSupportDirectory(plan, directory, identity.commit)).logicalRoles).toHaveLength(2)
})

it('discovers flattened single-artifact Node support reports and ignores diagnostic directories', async () => {
  const { directory, identity } = await fixture()
  const minimums = { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' }
  const plan = createNodeSupportPlan(identity, minimums, [nodeSupportMajors.at(-1)])
  const row = plan.matrix[0]
  const consumer = json(rawConsumer(identity, 'wv', row.node))
  const dashboard = json({ node: `v${row.node}`, passed: true })
  await writeFile(path.join(directory, 'consumer-evidence.json'), consumer)
  await writeFile(path.join(directory, 'dashboard-public-types.json'), dashboard)
  await writeFile(path.join(directory, 'node-support.json'), json({ schemaVersion: 1, identity, planHash: plan.planHash, node: row.node, roles: row.roles, status: 'passed', consumerHash: digest(consumer), dashboardHash: digest(dashboard) }))
  const diagnostic = path.join(directory, 'web-consumer-diagnostic')
  await mkdir(diagnostic)
  await writeFile(path.join(diagnostic, 'wv.json'), json({ stages: [] }))
  expect((await aggregateNodeSupportDirectory(plan, directory, identity.commit)).logicalRoles).toHaveLength(1)
})

it('selects the latest Node support execution per version and refuses duplicate attempts', async () => {
  const { directory, identity } = await fixture()
  const minimums = { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' }
  const plan = createNodeSupportPlan(identity, minimums)
  for (const row of plan.matrix) {
    const output = path.join(directory, row.id)
    await mkdir(output)
    const consumer = json(rawConsumer(identity, 'wv', row.node))
    const dashboard = json({ node: `v${row.node}`, passed: true })
    await writeFile(path.join(output, 'consumer-evidence.json'), consumer)
    await writeFile(path.join(output, 'dashboard-public-types.json'), dashboard)
    await writeFile(path.join(output, 'node-support.json'), json({ schemaVersion: 1, identity, planHash: plan.planHash, node: row.node, runAttempt: 2, roles: row.roles, status: 'passed', consumerHash: digest(consumer), dashboardHash: digest(dashboard) }))
  }
  const retry = path.join(directory, 'retry-attempt-3')
  await mkdir(retry)
  const failed = { schemaVersion: 1, identity, planHash: plan.planHash, node: plan.matrix[0].node, runAttempt: 3, roles: plan.matrix[0].roles, status: 'failed' }
  await writeFile(path.join(retry, 'node-support.json'), json(failed))
  await expect(aggregateNodeSupportDirectory(plan, directory, identity.commit)).rejects.toThrow('failed')
  const duplicate = path.join(directory, 'retry-attempt-3-copy')
  await mkdir(duplicate)
  await writeFile(path.join(duplicate, 'node-support.json'), json(failed))
  await expect(aggregateNodeSupportDirectory(plan, directory, identity.commit)).rejects.toThrow('Duplicate Node support execution attempt')
})
