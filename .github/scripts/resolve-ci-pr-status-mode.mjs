import { appendFile, readFile } from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { isNativePrRun } from './native-pr-refresh.mjs'
import { createPrStatusClient } from './pr-status-client.mjs'
import { trustedRun } from './publish-pr-status.mjs'

/** 手动补报按输入模式与来源运行分流，避免两套发布器互相拒绝同一请求。 */
export function resolveCiPrStatusMode({ inputs, run, repository, defaultBranch }) {
  const runId = String(inputs?.['run-id'] ?? '').trim()
  const prNumber = String(inputs?.['pr-number'] ?? '').trim()
  if (Boolean(runId) === Boolean(prNumber)) {
    throw new Error('run-id 与 pr-number 必须且只能提供一个')
  }
  if (prNumber) {
    if (!/^[1-9]\d*$/u.test(prNumber)) {
      throw new Error('Invalid pull request number')
    }
    return 'reconcile'
  }
  if (!/^[1-9]\d*$/u.test(runId) || String(run?.id) !== runId || run.repository?.full_name !== repository) {
    throw new Error('Invalid manual report run identity')
  }
  if (isNativePrRun(run)) {
    return 'native'
  }
  if (trustedRun(run, repository, defaultBranch)) {
    return 'status'
  }
  throw new Error('run-id 既不是原生 PR CI 运行，也不是可信的默认分支手动检查')
}

async function main() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const repository = process.env.GITHUB_REPOSITORY
  const token = process.env.GITHUB_TOKEN
  if (!repository || !token) {
    throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are required.')
  }
  const { request } = createPrStatusClient({ apiUrl: process.env.GITHUB_API_URL ?? 'https://api.github.com', token, repository })
  const runId = String(event.inputs?.['run-id'] ?? '').trim()
  const run = /^[1-9]\d*$/u.test(runId) ? await request(`/repos/${repository}/actions/runs/${runId}`) : undefined
  const repo = run ? await request(`/repos/${repository}`) : undefined
  const mode = resolveCiPrStatusMode({ inputs: event.inputs, run, repository, defaultBranch: repo?.default_branch })
  await appendFile(process.env.GITHUB_OUTPUT, `mode=${mode}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
