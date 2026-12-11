import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { aggregateConsumerBatches } from './contracts.mjs'
import { assertConsumerEvidence, assertConsumerExecutionIdentity, assertImportsConsumerEvidenceFile } from './identity.mjs'

async function readReports(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const reports = await Promise.all(entries.map(async (entry) => {
    const filename = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      return readReports(filename)
    }
    if (entry.isFile() && entry.name === 'report.json') {
      const value = JSON.parse(await readFile(filename, 'utf8'))
      return value.schemaVersion === 1 && value.planHash && Number.isInteger(value.shardIndex) ? [{ report: value, directory }] : []
    }
    return []
  }))
  return reports.flat()
}

/** 同一 run 的整轮重跑会为同一逻辑分片留下多份报告；按 attempt 取最新，同 attempt 重复视为篡改。 */
export function selectLatestConsumerBatches(entries) {
  const latest = new Map()
  for (const entry of entries) {
    const attempt = Number.isSafeInteger(entry.report.runAttempt) && entry.report.runAttempt > 0 ? entry.report.runAttempt : 1
    const current = latest.get(entry.report.shardIndex)
    if (!current || attempt > current.attempt) {
      latest.set(entry.report.shardIndex, { ...entry, attempt })
    }
    else if (attempt === current.attempt) {
      throw new Error('Duplicate consumer batch attempt')
    }
  }
  return [...latest.values()]
}

/** 汇总回读下载的原始字节与平台证据，缺失或篡改不能仅凭摘要字符串通过。 */
export async function aggregateConsumerBatchDirectory(plan, reportsRoot, commit) {
  assertConsumerExecutionIdentity(plan.identity)
  const entries = selectLatestConsumerBatches(await readReports(reportsRoot))
  const result = aggregateConsumerBatches(plan, entries.map(entry => entry.report), commit)
  for (const { report, directory } of entries) {
    for (const scenario of report.results) {
      const task = plan.tasks.find(task => task.id === scenario.id)
      assert(scenario.evidence === `${task.host}-${task.profile}.json`, 'Consumer evidence path mismatch')
      const bytes = await readFile(path.join(directory, scenario.evidence))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), scenario.evidenceHash, 'Consumer evidence digest mismatch')
      const value = JSON.parse(bytes.toString('utf8'))
      assertConsumerEvidence(value, plan.identity, task.host, plan.identity.builderNode, task.profile)
      if (task.profile === 'imports') {
        await assertImportsConsumerEvidenceFile(path.join(directory, scenario.evidence), value, task.host)
      }
    }
  }
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [planFile, reportsRoot, output, commit] = process.argv.slice(2)
  assert(planFile && reportsRoot && output && commit, 'Expected <plan> <reports directory> <output> <commit>')
  const report = await aggregateConsumerBatchDirectory(JSON.parse(await readFile(planFile, 'utf8')), reportsRoot, commit)
  await mkdir(path.dirname(output), { recursive: true })
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`)
}
