import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { assertConsumerEvidence, assertConsumerExecutionIdentity } from '../consumerBatches/identity.mjs'
import { aggregateNodeSupport } from './contracts.mjs'

/** 同一 run 的整轮重跑会为同一 Node 版本留下多份执行；按 attempt 取最新，同 attempt 重复视为篡改。 */
export function selectLatestNodeSupportExecutions(entries) {
  const latest = new Map()
  for (const entry of entries) {
    const attempt = Number.isSafeInteger(entry.report.runAttempt) && entry.report.runAttempt > 0 ? entry.report.runAttempt : 1
    const current = latest.get(entry.report.node)
    if (!current || attempt > current.attempt) {
      latest.set(entry.report.node, { ...entry, attempt })
    }
    else if (attempt === current.attempt) {
      throw new Error('Duplicate Node support execution attempt')
    }
  }
  return [...latest.values()]
}

async function findNodeSupportReports(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const reports = await Promise.all(entries.map(async (entry) => {
    const filename = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      return findNodeSupportReports(filename)
    }
    if (entry.isFile() && entry.name === 'node-support.json') {
      return [{ directory, report: JSON.parse(await readFile(filename, 'utf8')) }]
    }
    return []
  }))
  return reports.flat()
}

/** 单个 artifact 下载时报告会平铺在根目录，多个 artifact 时各自位于子目录；递归定位以兼容两种布局。 */
export async function aggregateNodeSupportDirectory(plan, reportsRoot, commit) {
  assertConsumerExecutionIdentity(plan.identity)
  const entries = selectLatestNodeSupportExecutions(await findNodeSupportReports(reportsRoot))
  const result = aggregateNodeSupport(plan, entries.map(entry => entry.report), commit)
  for (const { report, directory } of entries) {
    const consumerBytes = await readFile(path.join(directory, 'consumer-evidence.json'))
    const dashboardBytes = await readFile(path.join(directory, 'dashboard-public-types.json'))
    const digest = bytes => createHash('sha256').update(bytes).digest('hex')
    assert.equal(digest(consumerBytes), report.consumerHash, 'Node consumer evidence digest mismatch')
    assert.equal(digest(dashboardBytes), report.dashboardHash, 'Node Dashboard evidence digest mismatch')
    assertConsumerEvidence(JSON.parse(consumerBytes.toString('utf8')), plan.identity, 'wv', report.node)
    const dashboard = JSON.parse(dashboardBytes.toString('utf8'))
    assert.equal(dashboard.node.replace(/^v/u, ''), report.node, 'Dashboard Node evidence mismatch')
    assert.equal(dashboard.passed, true, 'Dashboard public types did not pass')
  }
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [planFile, reportsRoot, output, commit] = process.argv.slice(2)
  assert(planFile && reportsRoot && output && commit, 'Expected <plan> <reports directory> <output> <commit>')
  const report = await aggregateNodeSupportDirectory(JSON.parse(await readFile(planFile, 'utf8')), reportsRoot, commit)
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
}
