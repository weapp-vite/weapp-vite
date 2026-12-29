import { appendFile, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { createGitHubGet } from './github-api.mjs'

async function cancellationReason(job, get) {
  const checkId = job.check_run_url?.match(/\/check-runs\/(\d+)$/u)?.[1]
  if (checkId) {
    try {
      const annotations = await get(`/check-runs/${checkId}/annotations?per_page=100`)
      const messages = annotations.map(row => row.message).filter(message => typeof message === 'string' && message)
      if (messages.length) {
        return messages.slice(0, 3).join(' / ').slice(0, 600)
      }
    }
    catch {
      // 注释不可用时仍保留作业分配和执行状态。
    }
  }
  return job.runner_id === 0 && !job.steps?.length
    ? '未记录 runner 分配或执行步骤，取消原因不可用'
    : '取消原因不可用'
}

/** 只关联本轮、当前平台和套件的执行 job，排除同名的准入检查。 */
async function shardJobs(env, get) {
  const platform = `(${env.SHARD_PLATFORM} / Node ${env.SHARD_NODE})`
  const headless = env.SHARD_BUNDLE === 'headless-runner'
  const prefix = `Miniapp ${platform} / ${headless ? 'IDE DOM Headless' : 'Miniapp suite'} shard `
  const suffix = headless ? ` ${platform} / run` : ' / run'
  const jobs = []
  for (let page = 1; ; page++) {
    const listing = await get(`/actions/runs/${env.GITHUB_RUN_ID}/attempts/${env.GITHUB_RUN_ATTEMPT}/jobs?per_page=100&page=${page}`)
    for (const job of listing.jobs) {
      if (String(job.run_id) !== env.GITHUB_RUN_ID || String(job.run_attempt) !== env.GITHUB_RUN_ATTEMPT) {
        continue
      }
      const index = job.name.split(prefix)[1]?.split(' ')[0]
      if (!/^[1-9]\d*$/u.test(index) || !job.name.endsWith(`${prefix}${index}${suffix}`)) {
        continue
      }
      jobs.push({
        shard: Number(index),
        jobId: job.id,
        status: job.status,
        conclusion: job.conclusion,
        reason: job.conclusion === 'cancelled' ? await cancellationReason(job, get) : undefined,
      })
    }
    if (!listing.jobs.length || page * 100 >= listing.total_count) {
      return jobs.sort((a, b) => a.shard - b.shard)
    }
  }
}

/** 诊断只补充已失败的报告，不参与判定，也不向历史证据目录写入额外文件。 */
export async function diagnoseVerificationShards(env, get) {
  const content = await readFile(env.SHARD_REPORT, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') {
      throw error
    }
  })
  if (!content) {
    await appendFile(env.GITHUB_STEP_SUMMARY, '聚合未生成报告，请检查冻结计划和执行包的校验日志。\n')
    return
  }
  const report = JSON.parse(content)
  if (report.kind !== 'verification-aggregate-failure' || report.acceptance !== 'failed') {
    return
  }
  const diagnostics = { attempt: Number(env.GITHUB_RUN_ATTEMPT), platform: env.SHARD_PLATFORM, node: env.SHARD_NODE, bundle: env.SHARD_BUNDLE }
  try {
    diagnostics.jobs = await shardJobs(env, get)
    if (!diagnostics.jobs.length) {
      diagnostics.warning = '本轮未找到对应分片的执行记录'
    }
  }
  catch {
    diagnostics.warning = 'GitHub Actions 作业列表不可用，无法确认分片状态'
  }
  const lines = [report.error, diagnostics.warning, ...(diagnostics.jobs ?? []).map(job =>
    `shard ${job.shard} · job ${job.jobId} · ${job.status} / ${job.conclusion}${job.reason ? ` · ${job.reason}` : ''}`)].filter(Boolean)
  await writeFile(env.SHARD_REPORT, `${JSON.stringify({ ...report, diagnostics }, null, 2)}\n`)
  const summary = lines.join('\n').slice(0, 12000).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  await appendFile(env.GITHUB_STEP_SUMMARY, `## 分片验收失败 · ${diagnostics.platform} · ${diagnostics.bundle} · attempt ${diagnostics.attempt}\n\n<pre>${summary}</pre>\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const get = createGitHubGet({ repository: process.env.GITHUB_REPOSITORY, token: process.env.GITHUB_TOKEN, apiUrl: process.env.GITHUB_API_URL })
  await diagnoseVerificationShards(process.env, get)
}
