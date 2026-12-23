import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { createGitHubGet } from './github-api.mjs'

const fullSha = value => typeof value === 'string' && /^[a-f\d]{40}$/u.test(value)

/** 读取 changeset frontmatter 中声明的 workspace package。 */
export function parseChangesetPackages(content) {
  if (typeof content !== 'string' || !content.startsWith('---\n')) {
    return { valid: false, packages: [] }
  }
  const end = content.indexOf('\n---\n', 4)
  if (end < 0) {
    return { valid: false, packages: [] }
  }
  const packages = []
  for (const line of content.slice(4, end).split('\n')) {
    const match = /^\s*(?:'([^']+)'|"([^"]+)"|([^:\s]+))\s*:/u.exec(line)
    const name = match?.[1] ?? match?.[2] ?? match?.[3]
    if (name) {
      packages.push(name)
    }
  }
  return { valid: true, packages: [...new Set(packages)] }
}

/** 只按已冻结提交判断 changeset 联动，避免依赖运行时 main 分支。 */
export function evaluateChangesetPolicy(changedFiles, readChangeset) {
  const files = changedFiles.map(file => file.replaceAll('\\', '/'))
  const changesetFiles = files.filter(file => file.startsWith('.changeset/') && file.endsWith('.md') && !file.endsWith('/README.md'))
  const packages = new Set()
  const issues = []
  for (const file of changesetFiles) {
    const content = readChangeset(file)
    if (content === null || content === undefined) {
      continue
    }
    const parsed = parseChangesetPackages(content)
    if (!parsed.valid) {
      issues.push(`${file}: invalid changeset frontmatter`)
      continue
    }
    for (const name of parsed.packages) {
      packages.add(name)
    }
  }
  const templatesChanged = files.some((file) => {
    if (!file.startsWith('templates/')) {
      return false
    }
    const name = file.split('/').at(-1)
    return name !== 'package.json' && name !== 'CHANGELOG.md'
  })
  const releasingWeappVite = packages.has('weapp-vite')
  const releasingWevu = packages.has('wevu')
  const hasCreateWeappVite = packages.has('create-weapp-vite')
    || files.includes('packages/create-weapp-vite/package.json')
    || files.includes('packages/create-weapp-vite/CHANGELOG.md')
  const reasons = []
  if (templatesChanged) {
    reasons.push('templates changed')
  }
  if (releasingWeappVite) {
    reasons.push('weapp-vite release')
  }
  if (releasingWevu) {
    reasons.push('wevu release')
  }
  if (reasons.length && !hasCreateWeappVite) {
    issues.push(`Missing changeset for create-weapp-vite (${reasons.join(', ')})`)
  }
  return { issues, changesetPackages: [...packages].sort() }
}

/** 只把 PR 身份变化归为 PR 变更，把 main 推进归为可重验的新鲜度状态。 */
export function classifyFreshness(context, currentPull, currentBaseSha, currentMergeSha) {
  if (context.event === 'merge_group') {
    return { status: 'READY', baseFreshness: 'CURRENT', issues: [] }
  }
  const sameHead = currentPull?.state === 'open'
    && currentPull.head?.sha === context.headSha
    && currentPull.head?.ref === context.headRef
    && currentPull.head?.repo?.full_name === context.headRepository
    && currentPull.base?.ref === context.baseRef
    && currentPull.base?.repo?.full_name === context.repository
  if (!sameHead) {
    return { status: 'STALE_PR', baseFreshness: 'UNKNOWN', issues: ['PR head, branch, repository or target changed'] }
  }
  const baseChanged = currentBaseSha !== context.baseSha
  const mergeChanged = currentMergeSha !== context.checkoutSha
  if (baseChanged || mergeChanged) {
    const issues = []
    if (baseChanged) {
      issues.push(`PR base ${context.baseSha} is behind current ${currentBaseSha}`)
    }
    if (mergeChanged) {
      issues.push(`PR merge candidate changed from ${context.checkoutSha} to ${currentMergeSha ?? 'missing'}`)
    }
    return { status: 'STALE_BASE', baseFreshness: 'STALE', issues }
  }
  return { status: 'READY', baseFreshness: 'CURRENT', issues: [] }
}

/** 统一计算 preflight 状态，供 workflow 与测试复用。 */
export async function evaluatePreflight({ context, get, changedFiles, readChangeset }) {
  assert(context && fullSha(context.baseSha) && fullSha(context.checkoutSha), 'Invalid preflight context')
  let resolvedFreshness
  if (context.event === 'merge_group') {
    resolvedFreshness = classifyFreshness(context, null, context.baseSha, context.checkoutSha)
  }
  else {
    const currentPull = await get(`/pulls/${context.prNumber}`)
    const currentBase = await get(`/git/ref/heads/${encodeURIComponent(context.baseRef)}`)
    const currentMerge = await get(`/git/ref/pull/${context.prNumber}/merge`)
    resolvedFreshness = classifyFreshness(
      context,
      currentPull,
      currentBase.object?.sha,
      currentMerge.object?.sha,
    )
    if (context.event === 'native_refresh' && resolvedFreshness.status === 'STALE_BASE') {
      resolvedFreshness = {
        ...resolvedFreshness,
        status: 'STALE_PR',
        issues: [`Native refresh target changed after freeze: ${resolvedFreshness.issues.join('; ')}`],
      }
    }
  }
  const policy = evaluateChangesetPolicy(changedFiles, readChangeset)
  const issues = [...resolvedFreshness.issues, ...policy.issues]
  let status = resolvedFreshness.status
  if (policy.issues.length) {
    status = 'POLICY_ERROR'
  }
  return {
    ...context,
    preflightStatus: status,
    baseFreshness: resolvedFreshness.baseFreshness,
    preflightIssues: issues,
    preflightChangesetPackages: policy.changesetPackages,
  }
}

function changedFilePaths(files, message) {
  assert(Array.isArray(files), message)
  const paths = []
  for (const file of files) {
    assert(typeof file?.filename === 'string' && file.filename.length > 0
      && (file.previous_filename === undefined || (typeof file.previous_filename === 'string' && file.previous_filename.length > 0)), message)
    paths.push(file.filename)
    if (file.previous_filename) {
      paths.push(file.previous_filename)
    }
  }
  return paths
}

/** 读取冻结比较中的文件；达到 Compare API 上限时改用 PR 文件分页接口。 */
export async function readChangedFiles(baseSha, checkoutSha, get, prNumber) {
  const comparison = await get(`/compare/${baseSha}...${checkoutSha}?per_page=100`)
  assert(comparison?.base_commit?.sha === baseSha && Array.isArray(comparison.files), 'Invalid preflight changed-files response')
  const comparisonPaths = changedFilePaths(comparison.files, 'Invalid preflight changed-files response')
  if (comparison.files.length < 300) {
    return [...new Set(comparisonPaths)]
  }

  assert(Number.isSafeInteger(prNumber) && prNumber > 0, 'Preflight comparison reached the 300-file limit without a PR number for paginated retrieval')
  const files = []
  let fileCount = 0
  for (let page = 1; page <= 30; page++) {
    const rows = await get(`/pulls/${prNumber}/files?per_page=100&page=${page}`)
    const paths = changedFilePaths(rows, 'Invalid preflight PR changed-files response')
    files.push(...paths)
    fileCount += rows.length
    if (fileCount >= 3000) {
      throw new Error('Preflight PR changed-files response reached the 3000-file API limit')
    }
    if (rows.length < 100) {
      return [...new Set(files)]
    }
  }
  throw new Error('Preflight PR changed-files response exceeded the supported pagination limit')
}

async function main() {
  const context = JSON.parse(process.env.PR_FROZEN_CONTEXT ?? '{}')
  const repository = process.env.GITHUB_REPOSITORY
  const get = createGitHubGet({ repository, token: process.env.GITHUB_TOKEN, apiUrl: process.env.GITHUB_API_URL })
  const files = await readChangedFiles(context.baseSha, context.checkoutSha, get, context.prNumber)
  const result = await evaluatePreflight({
    context,
    get,
    changedFiles: files,
    readChangeset: (file) => {
      try {
        return execFileSync('git', ['show', `${context.checkoutSha}:${file}`], { encoding: 'utf8' })
      }
      catch (error) {
        if (error?.status === 128) {
          return null
        }
        throw error
      }
    },
  })
  await import('node:fs/promises').then(({ writeFile }) => writeFile('.tmp/pr-context/context.json', `${JSON.stringify(result, null, 2)}\n`))
  const output = JSON.stringify(result)
  process.stdout.write(`preflight=${result.preflightStatus}\n`)
  process.stdout.write(`preflight_status=${result.preflightStatus}\n`)
  process.stdout.write(`preflight_issues=${JSON.stringify(result.preflightIssues)}\n`)
  process.stdout.write(`pr_context=${output}\n`)
  process.stdout.write(`PR preflight: ${result.preflightStatus}\n`)
  for (const issue of result.preflightIssues) {
    process.stdout.write(`- ${issue}\n`)
  }
  const outputValues = {
    preflight_status: result.preflightStatus,
    preflight_issues: JSON.stringify(result.preflightIssues),
    pr_context: output,
  }
  assert(Object.values(outputValues).every(value => typeof value === 'string' && !/[\r\n]/u.test(value)), 'Invalid preflight output')
  if (process.env.GITHUB_OUTPUT) {
    const { appendFile } = await import('node:fs/promises')
    await appendFile(process.env.GITHUB_OUTPUT, `${Object.entries(outputValues).map(([name, value]) => `${name}=${value}`).join('\n')}\n`)
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import('node:fs/promises')
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `## PR preflight\n\n- status: \`${result.preflightStatus}\`\n- base freshness: \`${result.baseFreshness}\`\n${result.preflightIssues.map(issue => `- ${issue}`).join('\n')}\n`)
  }
  if (result.preflightStatus === 'POLICY_ERROR') {
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
