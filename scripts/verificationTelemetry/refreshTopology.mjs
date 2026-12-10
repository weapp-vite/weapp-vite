import fs from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import YAML from 'yaml'
import { workflowTopology } from './topology.mjs'

const root = new URL('../../', import.meta.url)
const snapshotUrl = new URL('./candidate-topology.json', import.meta.url)

async function readWorkflow(file) {
  return YAML.parse(await fs.readFile(new URL(file, root), 'utf8'))
}

/** 按快照现有键重算整份拓扑；--check 只校验，不写回。 */
export async function refreshTopology({ check = false } = {}) {
  const snapshot = JSON.parse(await fs.readFile(snapshotUrl, 'utf8'))
  const entries = []
  for (const file of Object.keys(snapshot)) {
    entries.push([file, workflowTopology(await readWorkflow(file))])
  }
  const serialized = `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`
  if (check) {
    if (await fs.readFile(snapshotUrl, 'utf8') !== serialized) {
      throw new Error('candidate-topology.json 已过期；运行 node scripts/verificationTelemetry/refreshTopology.mjs')
    }
    return Object.fromEntries(entries)
  }
  await fs.writeFile(snapshotUrl, serialized)
  return Object.fromEntries(entries)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  refreshTopology({ check: process.argv.includes('--check') }).catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
