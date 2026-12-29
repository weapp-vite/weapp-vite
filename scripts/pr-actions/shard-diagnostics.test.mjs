import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { diagnoseVerificationShards } from '../../.github/scripts/diagnose-verification-shards.mjs'

const roots = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

const failure = { kind: 'verification-aggregate-failure', coverage: 'partial', acceptance: 'failed', error: 'Missing shard indexes: 1' }
async function diagnose(bundle, get) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'shard-diagnostics-'))
  roots.push(root)
  const report = path.join(root, 'report.json')
  const summary = path.join(root, 'summary.md')
  await writeFile(report, JSON.stringify(failure))
  await diagnoseVerificationShards({
    SHARD_PLATFORM: 'macos-15',
    SHARD_NODE: 'lts-1',
    SHARD_BUNDLE: bundle,
    SHARD_REPORT: report,
    GITHUB_STEP_SUMMARY: summary,
    GITHUB_RUN_ID: '42',
    GITHUB_RUN_ATTEMPT: '2',
  }, get)
  return { report: JSON.parse(await readFile(report, 'utf8')), summary: await readFile(summary, 'utf8') }
}

it.each(['miniapp-runner', 'headless-runner'])('correlates %s cancellations across pages without mixing platforms, suites or attempts', async (bundle) => {
  const platform = '(macos-15 / Node lts-1)'
  const miniapp = 'Miniapp suite shard 1'
  const headless = `IDE DOM Headless shard 1 ${platform}`
  const rows = [miniapp, headless].map((label, index) => ({
    id: 20 + index,
    name: `validation / Miniapp ${platform} / ${label} / run`,
    run_id: 42,
    run_attempt: 2,
    status: 'completed',
    conclusion: 'cancelled',
    check_run_url: `https://api.github.com/repos/example/repo/check-runs/${20 + index}`,
  }))
  const job = rows[bundle === 'miniapp-runner' ? 0 : 1]
  const reason = 'The job was not acquired by Runner of type hosted even after multiple attempts'
  const { report, summary } = await diagnose(bundle, async (url) => {
    if (url === '/actions/runs/42/attempts/2/jobs?per_page=100&page=1') {
      return { total_count: 102, jobs: [
        ...Array.from({ length: 96 }, () => ({ ...job, run_attempt: 1 })),
        { ...job, name: job.name.replaceAll('macos-15', 'windows-latest') },
        { ...job, name: job.name.replaceAll('lts-1', 'lts') },
        { ...job, name: job.name.replace('/ run', '/ vm-admission / admit') },
        { ...job, run_id: 41 },
      ] }
    }
    if (url === '/actions/runs/42/attempts/2/jobs?per_page=100&page=2') {
      return { total_count: 102, jobs: rows }
    }
    if (url === `/check-runs/${job.id}/annotations?per_page=100`) {
      return [{ message: reason }]
    }
    throw new Error(url)
  })
  expect(report).toMatchObject({ ...failure, diagnostics: { attempt: 2, jobs: [{ jobId: job.id, shard: 1, conclusion: 'cancelled', reason }] } })
  expect(summary).toContain(failure.error)
  expect(summary).toContain(reason)
})

it('keeps the original failure when the GitHub API is unavailable', async () => {
  const { report, summary } = await diagnose('miniapp-runner', async () => {
    throw new Error('403')
  })
  expect(report).toMatchObject(failure)
  expect(summary).toContain('GitHub Actions 作业列表不可用')
  expect(summary).toContain(failure.error)
})
