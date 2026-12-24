import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { validateNativeContextShape } from './native-pr-identity.mjs'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const sortedKeys = value => Object.keys(value).sort()

/**
 * 核对冻结上下文登记的后置任务集合。
 * needs 是静态 YAML，无法从 pr-checks.json 生成，因此计划阶段把策略派生的 tier 写进冻结上下文；
 * 裁决再与当前策略核对一次，声明漂移会让裁决放宽错误的任务，比缺少声明更危险。
 */
export function parseDeferredJobs(value, profiles) {
  assert(Array.isArray(value), 'Missing deferred job declaration')
  assert(value.every(name => typeof name === 'string' && name), 'Invalid deferred job declaration')
  const declared = [...value].sort()
  assert.equal(new Set(declared).size, declared.length, 'Duplicated deferred job declaration')
  const names = Object.keys(profiles)
  assert(declared.every(name => names.includes(name)), 'Unknown deferred job declaration')
  assert.deepEqual(declared, names.filter(name => (profiles[name].tier ?? 1) > 1).sort(), 'Deferred job declaration must match the profile tiers')
  return new Set(declared)
}

/** 只裁决本轮已冻结的完整任务切片，不读取远端或把旧快照宣称为最新主线验收。 */
export function assertNativePrVerdict(context, needs, profiles) {
  validateNativeContextShape(context)
  assert(record(profiles) && Object.keys(profiles).length > 0, 'Invalid native PR profiles')
  const names = Object.keys(profiles)
  assert(names.every(name => !['approval', 'plan', 'macos', 'documentation', 'verdict'].includes(name)), 'Invalid native PR profile job ID')
  const deferred = parseDeferredJobs(context.deferredJobs, profiles)
  assert(record(context.selections), 'Invalid frozen profile selections')
  assert.deepEqual(sortedKeys(context.selections), [...names].sort(), 'Incomplete or unknown frozen profile selections')
  assert(names.every(name => typeof context.selections[name] === 'boolean'), 'Invalid frozen profile selection')
  assert.equal(typeof context.documentationOnly, 'boolean', 'Invalid frozen documentation selection')
  const selected = names.filter(name => context.selections[name])
  assert(context.documentationOnly ? selected.length === 0 : selected.length > 0, 'Frozen snapshot must select profiles or documentation only')
  assert(record(needs), 'Invalid native PR job results')
  const jobs = ['approval', 'plan', 'macos', ...names, 'documentation']
  assert.deepEqual(sortedKeys(needs), [...jobs].sort(), 'Incomplete or unknown native PR job results')
  const results = {}
  for (const name of jobs) {
    assert(record(needs[name]), `Invalid native PR job result: ${name}`)
    results[name] = needs[name].result
  }
  assert.equal(results.approval, 'success', 'Native PR job approval must be success')
  assert.equal(results.plan, 'success', 'Native PR job plan must be success')
  // 合并组直接在完整平台矩阵执行，文档路由也不启动独立 macOS lane。
  const macos = context.documentationOnly || context.event === 'merge_group' || context.macosRequired === false ? 'skipped' : 'success'
  assert.equal(results.macos, macos, `Native PR job macos must be ${macos}`)
  const documentation = context.documentationOnly ? 'success' : 'skipped'
  assert.equal(results.documentation, documentation, `Native PR job documentation must be ${documentation}`)
  // 只有后置任务会因上游失败被跳过；前置任务一旦被选中就必须真的成功，跳过会掩盖失败。
  const failed = Object.values(results).some(result => !['success', 'skipped'].includes(result))
  for (const name of names) {
    if (!context.selections[name]) {
      assert.equal(results[name], 'skipped', `Native PR job ${name} must be skipped`)
      continue
    }
    const deferredSkip = deferred.has(name) && failed
    assert(results[name] === 'success' || (results[name] === 'skipped' && deferredSkip), `Native PR job ${name} must be success`)
  }
  return context
}

/** 按层级汇总本轮结果，让读者直接看出前置检查是否全部真实执行。 */
function tierSummary(needs, profiles, deferred) {
  const group = tier1 => ['macos', ...Object.keys(profiles)]
    .filter(name => deferred.has(name) !== tier1)
    .map(name => `${name}=${needs[name].result}`)
    .join(', ')
  return `tier 1 前置：${group(true)}\ntier 2 后置：${group(false)}`
}

async function main() {
  const { profiles: declared } = JSON.parse(await readFile(new URL('../pr-checks.json', import.meta.url), 'utf8'))
  const profiles = Object.fromEntries(Object.entries(declared).filter(([, profile]) => profile?.pr !== false))
  const needs = JSON.parse(process.env.PR_NEEDS_JSON)
  const frozen = JSON.parse(process.env.PR_FROZEN_CONTEXT)
  if (frozen.preflightStatus === 'STALE_BASE') {
    validateNativeContextShape(frozen)
    assert(frozen.event === 'pull_request' && frozen.isPr === true, 'STALE_BASE requires an ordinary pull_request context')
    throw new Error(`PR snapshot requires revalidation because frozen base ${frozen.baseSha} is stale. Selected checks were skipped, so this is not a test failure. Create a fresh snapshot against current main or use the merge queue.`)
  }
  const context = assertNativePrVerdict(frozen, needs, profiles)
  const deferred = parseDeferredJobs(frozen.deferredJobs, profiles)
  process.stdout.write(`PR snapshot checks passed for frozen merge ${context.checkoutSha} (base ${context.baseSha}, head ${context.headSha}).\n${tierSummary(needs, profiles, deferred)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  })
}
