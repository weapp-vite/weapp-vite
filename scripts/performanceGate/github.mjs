import process from 'node:process'

import { setTimeout as delay } from 'node:timers/promises'

/** 仅读取请求可重试，避免重复写入状态或评论。 */
export async function request(endpoint, body, method) {
  const verb = method ?? (body === undefined ? 'GET' : 'POST')
  const attempts = verb === 'GET' ? 3 : 1
  for (let attempt = 1; ; attempt++) {
    let response
    try {
      response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}${endpoint}`, {
        method: verb,
        headers: { 'authorization': `Bearer ${process.env.GITHUB_TOKEN}`, 'accept': 'application/vnd.github+json', 'content-type': 'application/json', 'x-github-api-version': '2022-11-28' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) {
        throw new Error(`GitHub API ${response.status}: ${endpoint}`)
      }
      return await response.json()
    }
    catch (error) {
      const transient = response && !response.ok
        ? [500, 502, 503, 504].includes(response.status)
        : error instanceof SyntaxError || error instanceof TypeError || error?.name === 'TimeoutError'
      if (!transient || attempt >= attempts) {
        throw error
      }
      await delay(attempt * 1000)
    }
  }
}

export function pages(endpoint, get = request, field) {
  return readPages(endpoint, get, field, 100)
}

/** 大矩阵重跑时每个任务携带完整步骤，按 GitHub 默认的 30 条分批读取，避免百条响应触发网关超时。 */
export function latestRunJobs(runId, get = request) {
  return readPages(`/actions/runs/${runId}/jobs?filter=latest`, get, 'jobs', 30)
}

async function readPages(endpoint, get, field, perPage) {
  const all = []
  for (let page = 1; ; page++) {
    const response = await get(`${endpoint}${endpoint.includes('?') ? '&' : '?'}per_page=${perPage}&page=${page}`)
    const rows = field ? response[field] : response
    if (!Array.isArray(rows)) {
      throw new TypeError('Invalid GitHub paginated response')
    }
    all.push(...rows)
    if (rows.length < perPage) {
      return all
    }
  }
}
