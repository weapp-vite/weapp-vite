import { check, incomplete } from './report.mjs'

/** 记录 main 上不得设为必需的 PR 状态检查。 */
export function validateMergeProtectionPolicy(policy) {
  const queue = policy?.mergeQueue
  if (!policy || policy.branch !== 'main' || policy.forbiddenRequiredStatusCheck !== 'PR snapshot checks'
    || !queue || queue.enabled !== true || queue.requiredStatusCheck !== 'Merge Group Gate'
    || queue.initialGroupSize !== 1 || queue.strategy !== 'fifo') {
    throw new TypeError('无效的 .github/pr-admission.json mergeProtection 配置')
  }
  return policy
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const positiveId = value => Number.isSafeInteger(value) && value > 0

function statusChecks(value, integrationKey) {
  if (!Array.isArray(value) || value.some(row => !object(row) || typeof row.context !== 'string' || !row.context
    || (row[integrationKey] !== undefined && row[integrationKey] !== null && !Number.isSafeInteger(row[integrationKey])))) {
    throw new TypeError('必需状态检查 API 响应无效，无法核验检查名称')
  }
  return value.map(row => ({ context: row.context, integrationId: row[integrationKey] }))
}

function statusContexts(value) {
  if (!Array.isArray(value) || value.some(context => typeof context !== 'string' || !context)) {
    throw new TypeError('必需状态检查 API 响应缺少有效的 contexts')
  }
  return value
}

function checkNotRequired(policy, source, required) {
  return check(`${source} 不将 ${policy.forbiddenRequiredStatusCheck} 设为必需检查`, false, required)
}

function classicCheck(policy, protection) {
  if (!object(protection) || !object(protection.enforce_admins) || typeof protection.enforce_admins.enabled !== 'boolean'
    || (Object.hasOwn(protection, 'enabled') && typeof protection.enabled !== 'boolean')) {
    throw new TypeError('分支保护 API 响应缺少状态检查配置，无法完成核验')
  }
  const required = Object.hasOwn(protection, 'required_status_checks') ? protection.required_status_checks : null
  if (required !== null && (!object(required)
    || (Object.hasOwn(required, 'enforcement_level') && !['off', 'non_admins', 'everyone'].includes(required.enforcement_level)))) {
    throw new TypeError('分支保护 API 返回了无效的状态检查配置')
  }
  const enforced = required !== null && protection.enabled !== false && required.enforcement_level !== 'off'
  if (!enforced) {
    return checkNotRequired(policy, `${policy.branch} 经典分支保护`, false)
  }
  const contexts = statusContexts(required.contexts)
  const checks = statusChecks(required.checks, 'app_id')
  const requiredByContext = contexts.includes(policy.forbiddenRequiredStatusCheck)
    || checks.some(row => row.context === policy.forbiddenRequiredStatusCheck)
  return checkNotRequired(policy, `${policy.branch} 经典分支保护`, requiredByContext)
}

function ruleChecks(rule) {
  if (!object(rule.parameters) || typeof rule.parameters.strict_required_status_checks_policy !== 'boolean') {
    throw new TypeError('有效分支规则 API 返回了无效的状态检查配置')
  }
  return {
    strict: rule.parameters.strict_required_status_checks_policy,
    checks: statusChecks(rule.parameters.required_status_checks, 'integration_id'),
  }
}

function sameChecks(left, right) {
  const signature = checks => checks
    .map(row => JSON.stringify([row.context, row.integrationId]))
    .sort()
  return left.strict === right.strict && JSON.stringify(signature(left.checks)) === JSON.stringify(signature(right.checks))
}

function rulesetCheck(policy, rule, ruleset) {
  if (!positiveId(rule.ruleset_id) || !['Repository', 'Organization', 'Enterprise'].includes(rule.ruleset_source_type)
    || typeof rule.ruleset_source !== 'string' || !rule.ruleset_source
    || !object(ruleset) || ruleset.id !== rule.ruleset_id || ruleset.source !== rule.ruleset_source
    || ruleset.source_type !== rule.ruleset_source_type || ruleset.target !== 'branch'
    || !['active', 'disabled', 'evaluate'].includes(ruleset.enforcement)
    || !Array.isArray(ruleset.rules) || ruleset.rules.some(row => !object(row) || typeof row.type !== 'string')) {
    throw new TypeError('规则集 API 缺少匹配的来源或执行状态，无法完成核验')
  }
  const effective = ruleChecks(rule)
  const configured = ruleset.rules.filter(row => row.type === 'required_status_checks').map(ruleChecks)
  if (!configured.some(value => sameChecks(value, effective))) {
    throw new TypeError('规则集 API 未返回匹配的有效状态检查规则')
  }
  const required = ruleset.enforcement === 'active'
    && configured.some(value => value.checks.some(row => row.context === policy.forbiddenRequiredStatusCheck))
  return checkNotRequired(policy, `${policy.branch} 规则集 ${ruleset.id}`, required)
}

/** 读取经典保护和适用规则集，确认 PR snapshot checks 没有作为必需检查生效。 */
export async function checkLiveMergeProtection(policy, { repository, root, gh }) {
  const results = []
  try {
    validateMergeProtectionPolicy(policy)
    if (!/^[\w.-]+\/[\w.-]+$/u.test(repository ?? '') || typeof gh !== 'function') {
      throw new TypeError('分支保护核验需要 owner/repo 和只读 gh 查询器')
    }
    const get = async endpoint => JSON.parse(await gh(['api', '--method', 'GET', endpoint], root))
    let protection
    try {
      protection = await get(`repos/${repository}/branches/${encodeURIComponent(policy.branch)}/protection`)
    }
    catch (error) {
      if (!/\bHTTP 404\b/u.test(error.message)) {
        throw error
      }
    }
    if (protection !== undefined) {
      results.push(classicCheck(policy, protection))
    }
    const rules = []
    for (let page = 1; ; page++) {
      const rows = await get(`repos/${repository}/rules/branches/${encodeURIComponent(policy.branch)}?per_page=100&page=${page}`)
      if (!Array.isArray(rows) || rows.some(row => !object(row) || typeof row.type !== 'string')) {
        throw new TypeError('有效分支规则 API 响应不是有效规则数组')
      }
      rules.push(...rows)
      if (rows.length < 100) {
        break
      }
    }
    const required = rules.filter(rule => rule.type === 'required_status_checks')
    for (const rule of required) {
      if (!positiveId(rule.ruleset_id) || !['Repository', 'Organization', 'Enterprise'].includes(rule.ruleset_source_type)
        || typeof rule.ruleset_source !== 'string' || !rule.ruleset_source) {
        throw new TypeError('有效分支规则 API 缺少规则集来源，无法完成核验')
      }
      ruleChecks(rule)
    }
    const rulesets = new Map()
    for (const rule of required) {
      if (!rulesets.has(rule.ruleset_id)) {
        rulesets.set(rule.ruleset_id, await get(`repos/${repository}/rulesets/${rule.ruleset_id}?includes_parents=true`))
      }
      results.push(rulesetCheck(policy, rule, rulesets.get(rule.ruleset_id)))
    }
    const requiredStatusCheck = results.some(result => result.status === 'fail')
    results.push(check(`main 不强制要求 ${policy.forbiddenRequiredStatusCheck}`, false, requiredStatusCheck))
  }
  catch (error) {
    results.push(incomplete(`${repository}: main 分支状态检查保护`, error instanceof SyntaxError ? 'GitHub API 响应不是有效 JSON' : error.message))
  }
  return results
}
