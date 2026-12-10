import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { isNativePrRun, nativeRefreshPinsFromRun } from './native-pr-refresh.mjs'

const OVERVIEW_MARKER = '<!-- ci-overview -->'
const SLOWEST_ROWS = 10
const RERUN_HINT = '失败项可用 `gh run rerun <run-id> --failed` 只重跑失败的 job；重跑沿用当前快照，仍需要 Environment 批准。'

/** 汇总一次运行上传的全部 timing-* 工件；缺失或损坏的工件直接跳过，不影响状态回写。 */
export async function collectTimings(root) {
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  }
  catch {
    return []
  }
  const rows = []
  for (const entry of entries.filter(entry => entry.isDirectory())) {
    let report
    try {
      report = JSON.parse(await readFile(path.join(root, entry.name, 'ci-timings.json'), 'utf8'))
    }
    catch {
      continue
    }
    for (const [phase, value] of Object.entries(report?.phases ?? {})) {
      if (!Number.isFinite(value?.durationMs)) {
        continue
      }
      rows.push({
        artifact: entry.name,
        phase,
        durationMs: value.durationMs,
        exitCode: Number.isInteger(value.exitCode) ? value.exitCode : 0,
      })
    }
  }
  return rows.sort((left, right) => right.durationMs - left.durationMs)
}

/** 工件与 job 名称来自 PR 运行，写入表格前压平换行并转义 Markdown，避免伪造内容或破坏表格。 */
function escapeCell(value) {
  return String(value ?? '').replace(/[\r\n\t]+/gu, ' ').replace(/[\\|[\]()<>*_#!~]/gu, character => `\\${character}`)
}

function codeCell(value) {
  return `\`${String(value ?? '').replace(/[\r\n\t`]+/gu, ' ').replace(/[|<>]/gu, character => `\\${character}`)}\``
}

/** 渲染成 PR 上唯一一条概览评论：门禁结论、耗时与重跑提示共用同一个写回者。 */
export function renderOverview({ runId, runUrl, sha, conclusion, timings = [], checks = [] }) {
  const failed = checks.filter(check => check.state !== 'success')
  const total = timings.reduce((sum, row) => sum + row.durationMs, 0)
  const lines = [
    OVERVIEW_MARKER,
    '### CI 概览',
    '',
    `- 运行：[${runId}](${runUrl})${sha ? `（\`${sha.slice(0, 7)}\`）` : ''}`,
  ]
  if (failed.length === 0) {
    lines.push(conclusion && conclusion !== 'success'
      ? `- 门禁：没有未通过的检查记录，但运行结论为 \`${conclusion}\``
      : '- 门禁：没有未通过的检查')
  }
  else {
    lines.push(`- 门禁：${failed.length} 项未通过`, '')
    lines.push('| 检查 | 状态 |', '| --- | --- |')
    for (const check of failed) {
      lines.push(`| ${escapeCell(check.context)} | ${escapeCell(check.state)} |`)
    }
  }
  lines.push('', `- 耗时：${timings.length} 个阶段，累计 ${(total / 1000).toFixed(1)} s（各作业相加，不是墙钟时间）`, '')
  if (timings.length === 0) {
    lines.push('> 本次运行没有采集到 timing 工件。')
  }
  else {
    lines.push('| 最慢阶段 | 作业 | 耗时 | 退出码 |', '| --- | --- | --- | --- |')
    for (const row of timings.slice(0, SLOWEST_ROWS)) {
      lines.push(`| ${escapeCell(row.phase)} | ${codeCell(row.artifact)} | ${(row.durationMs / 1000).toFixed(1)} s | ${row.exitCode} |`)
    }
  }
  lines.push('', RERUN_HINT, '', '<sub>仅供诊断，不影响检查结果。</sub>')
  return lines.join('\n')
}

/** fork PR 与 native refresh 的运行没有 pull_requests 条目；按来源解析目标，写回前再核对 head。 */
export async function resolveOverviewTarget({ run, get }) {
  const embedded = Array.isArray(run?.pull_requests) ? run.pull_requests.find(pull => pull?.number) : undefined
  if (embedded) {
    return { pullNumber: embedded.number, headSha: run.head_sha }
  }
  if (run?.event === 'workflow_dispatch') {
    if (!isNativePrRun(run)) {
      return undefined
    }
    const pins = nativeRefreshPinsFromRun(run)
    const pull = await get(`/pulls/${pins.prNumber}`)
    return pull?.head?.sha === pins.headSha ? { pullNumber: pins.prNumber, headSha: pins.headSha } : undefined
  }
  if (run?.event === 'pull_request' && typeof run.head_branch === 'string' && run.head_branch
    && typeof run.head_repository?.full_name === 'string') {
    const owner = run.head_repository.full_name.split('/')[0]
    const pulls = await get(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${run.head_branch}`)}&per_page=100`)
    const pull = Array.isArray(pulls) ? pulls.find(candidate => candidate?.head?.sha === run.head_sha) : undefined
    return pull ? { pullNumber: pull.number, headSha: run.head_sha } : undefined
  }
  return undefined
}

async function main() {
  const token = required('GITHUB_TOKEN')
  const repository = required('GITHUB_REPOSITORY')
  const apiUrl = process.env.GITHUB_API_URL ?? 'https://api.github.com'
  const runId = required('RUN_ID')
  const run = await githubRequest(apiUrl, token, `/repos/${repository}/actions/runs/${runId}`)
  const target = await resolveOverviewTarget({
    run,
    get: endpoint => githubRequest(apiUrl, token, `/repos/${repository}${endpoint}`),
  })
  if (!target) {
    return
  }
  const timings = await collectTimings(process.env.TIMING_ARTIFACT_ROOT ?? 'timing-artifacts')
  const checks = await collectFailedChecks({ apiUrl, token, repository, runId })
  const body = renderOverview({ runId, runUrl: run.html_url, sha: target.headSha, conclusion: run.conclusion, timings, checks })
  await upsertOverview({ apiUrl, token, repository, pullNumber: target.pullNumber, headSha: target.headSha, body })
}

const PASSING_CONCLUSIONS = new Set(['success', 'skipped', 'neutral'])

/** 读取触发运行自身的 job 结论；失败运行也能列出真正未通过的门禁，读失败按"未知"处理。 */
export async function collectFailedChecks({ apiUrl, token, repository, runId, request = githubRequest }) {
  if (!runId) {
    return []
  }
  const checks = []
  try {
    for (let page = 1; ; page++) {
      const response = await request(apiUrl, token, `/repos/${repository}/actions/runs/${runId}/jobs?filter=latest&per_page=100&page=${page}`)
      const jobs = Array.isArray(response?.jobs) ? response.jobs : []
      checks.push(...jobs
        .filter(job => job.status === 'completed' && !PASSING_CONCLUSIONS.has(job.conclusion))
        .map(job => ({ context: job.name, state: job.conclusion ?? 'unknown' })))
      if (jobs.length < 100) {
        break
      }
    }
    return checks
  }
  catch {
    return []
  }
}

/** 只有评论仍指向触发时的提交才写回，避免旧运行覆盖新提交的概览。 */
async function upsertOverview({ apiUrl, token, repository, pullNumber, headSha, body }) {
  const current = async () => (await githubRequest(apiUrl, token, `/repos/${repository}/pulls/${pullNumber}`))
  const matches = pull => pull?.state === 'open' && pull?.head?.sha === headSha
  if (!matches(await current())) {
    return false
  }
  const comments = await githubRequest(apiUrl, token, `/repos/${repository}/issues/${pullNumber}/comments?per_page=100`)
  const existing = (Array.isArray(comments) ? comments : []).find(comment => comment.user?.type === 'Bot' && comment.body?.includes(OVERVIEW_MARKER))
  if (!matches(await current())) {
    return false
  }
  await githubRequest(apiUrl, token, existing ? `/repos/${repository}/issues/comments/${existing.id}` : `/repos/${repository}/issues/${pullNumber}/comments`, {
    method: existing ? 'PATCH' : 'POST',
    body: JSON.stringify({ body }),
  })
  return true
}

async function githubRequest(apiUrl, token, pathname, options = {}) {
  const response = await fetch(`${apiUrl}${pathname}`, {
    ...options,
    headers: {
      'accept': 'application/vnd.github+json',
      'authorization': `Bearer ${token}`,
      'content-type': 'application/json',
      'x-github-api-version': '2022-11-28',
      ...options.headers,
    },
  })
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status}: ${await response.text()}`)
  }
  return response.status === 204 ? undefined : response.json()
}

function required(name) {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`${name} is required.`)
  }
  return value
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}

export { OVERVIEW_MARKER, RERUN_HINT }
