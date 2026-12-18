import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { nativeTargets } from '../../scripts/nativeAddonPublication/targets.mjs'
import { selectCiPlatforms } from './ci-platforms.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const policyPath = fileURLToPath(new URL('../ci-toolchain.json', import.meta.url))
const packagePath = `${root}/package.json`

export function readCiToolchain() {
  const policy = JSON.parse(readFileSync(policyPath, 'utf8'))
  validateCiToolchain(policy)
  return policy
}

function versionParts(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(value))
  if (!match) {
    throw new Error(`Invalid Node version: ${value}`)
  }
  return match.slice(1).map(Number)
}

function compareVersions(left, right) {
  const a = versionParts(left)
  const b = versionParts(right)
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) {
      return a[index] - b[index]
    }
  }
  return 0
}

function satisfiesNodeEngine(version, engine) {
  const candidate = versionParts(version)
  return engine.split(' || ').some((range) => {
    const normalized = range.trim()
    const caret = /^\^(\d+)\.(\d+)\.(\d+)$/u.exec(normalized)
    const minimum = /^>=(\d+)\.(\d+)\.(\d+)$/u.exec(normalized)
    if (!caret && !minimum) {
      throw new Error(`Unsupported Node engine range: ${normalized}`)
    }
    const floor = (caret ?? minimum).slice(1).map(Number)
    if (compareVersions(version, floor.join('.')) < 0) {
      return false
    }
    return !caret || candidate[0] === floor[0]
  })
}

/** 从正式 engines 提取声明的 major，用于核对“声明兼容”与“CI 验证”不再静默漂移。 */
function engineMajors(engine) {
  return engine.split(' || ').map((range) => {
    const match = /^(?:\^|>=)(\d+)\.\d+\.\d+$/u.exec(range.trim())
    if (!match) {
      throw new Error(`Unsupported Node engine range: ${range.trim()}`)
    }
    return Number(match[1])
  })
}

/** 支持线 major 只来自单表，按升序返回；矩阵与别名统一使用 lts/lts-1。 */
export function supportedNodeMajors(policy) {
  return Object.keys(policy.node?.support ?? {}).map(Number).sort((left, right) => left - right)
}

/**
 * 导出给 workflow 的策略保持单表形状：支持线只有 `support` 一张表，不再派生
 * `preferred` / `minimum` 两份副本（选择器改成白名单后，workflow 侧已无任何消费，
 * 留着只会让「单表是唯一来源」重新退化成两份可漂移的表）。
 * `minimumFloor` 是最低支持线的最低版本，供需要在最低线上验证的步骤引用，避免硬编码 major 键；
 * 默认版本仍由 .node-version 与最高支持线的一致性约束保证。
 */
export function exportCiToolchain(policy) {
  const support = policy.node.support
  const majors = supportedNodeMajors(policy)
  return selectCiPlatforms({ isPr: false, ciToolchain: {
    ...policy,
    node: {
      declaredOnlyMajors: policy.node.declaredOnlyMajors,
      minimumFloor: support[String(majors[0])].minimum,
      support,
    },
  } }).ciToolchain
}

export function validateCiToolchain(policy) {
  if (policy.version !== 1) {
    throw new Error('Unsupported CI toolchain policy version')
  }
  for (const name of ['ubuntu', 'windows', 'macos']) {
    if (typeof policy.runners?.[name] !== 'string' || !policy.runners[name]) {
      throw new Error(`Missing runner policy: ${name}`)
    }
  }
  if (new Set(Object.values(policy.runners)).size !== 3) {
    throw new Error('Runner policy must contain unique labels')
  }
  if (policy.runners.macos === 'macos-latest') {
    throw new Error('macOS CI must use a pinned runner label')
  }
  const targets = policy.nativeAddon?.targets
  if (!Array.isArray(targets) || targets.length !== nativeTargets.length) {
    throw new Error('Native addon runner policy must cover every supported target')
  }
  for (const [index, target] of nativeTargets.entries()) {
    const policyTarget = targets[index]
    if (policyTarget?.id !== target.id || typeof policyTarget.runner !== 'string' || !policyTarget.runner) {
      throw new Error(`Invalid native addon runner mapping for ${target.id}`)
    }
  }
  const defaultVersion = readFileSync(`${root}/.node-version`, 'utf8').trim()
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'))
  const engine = packageJson.engines?.node
  if (typeof engine !== 'string' || !engine) {
    throw new Error('Root package must declare a Node engine')
  }
  if (!satisfiesNodeEngine(defaultVersion, engine)) {
    throw new Error(`CI default Node version is outside package engine (${defaultVersion})`)
  }
  // 支持线只登记在一张表：每个 major 同时给出 minimum 与 preferred，避免两表交叉漂移。
  const support = policy.node?.support
  if (!support || typeof support !== 'object' || Array.isArray(support) || Object.keys(support).length === 0) {
    throw new Error('Node support policy must declare at least one major')
  }
  const majors = supportedNodeMajors(policy)
  if (majors.length < 2 || majors.some(major => !Number.isInteger(major) || major < 1) || new Set(majors).size !== majors.length) {
    throw new Error('Node support minimums must declare at least two unique majors')
  }
  // workflow 只用 lts/lts-1 表达新旧线，由 setup-node 按当时的 LTS 状态解析；支持线必须是相邻的偶数 LTS 主线。
  if (majors.some(major => major % 2 !== 0) || majors.some((major, index) => index > 0 && major !== majors[index - 1] + 2)) {
    throw new Error('Node support majors must be consecutive even LTS lines resolved by lts/lts-1')
  }
  for (const major of majors) {
    const key = String(major)
    const entry = support[key]
    const preferred = entry?.preferred
    const minimum = entry?.minimum
    if (!preferred || !minimum || typeof preferred !== 'string' || typeof minimum !== 'string'
      || Number(versionParts(preferred)[0]) !== major || Number(versionParts(minimum)[0]) !== major) {
      throw new Error(`Incomplete Node ${major} policy`)
    }
    if (compareVersions(preferred, minimum) < 0) {
      throw new Error(`Node ${major} preferred version is below its minimum`)
    }
    if (!satisfiesNodeEngine(minimum, engine) || !satisfiesNodeEngine(preferred, engine)) {
      throw new Error(`Node ${major} policy is outside package engine`)
    }
  }
  if (support[String(majors.at(-1))].preferred !== defaultVersion) {
    throw new Error(`CI default Node version must match the highest support line preferred (${defaultVersion})`)
  }
  // engines 可以继续声明未纳入 CI 支持线的 major，但必须显式登记为“仅声明”，避免声明范围与验证范围静默漂移。
  const declaredOnly = policy.node?.declaredOnlyMajors ?? []
  if (!Array.isArray(declaredOnly) || declaredOnly.some(major => !Number.isInteger(major) || major < 1) || new Set(declaredOnly).size !== declaredOnly.length) {
    throw new Error('Node declared-only majors must be unique positive integers')
  }
  if (declaredOnly.some(major => majors.includes(major))) {
    throw new Error('Node declared-only majors must not be support majors')
  }
  const declared = engineMajors(engine)
  if (new Set(declared).size !== declared.length) {
    throw new Error('Root package Node engine must declare unique majors')
  }
  for (const major of declared) {
    if (!majors.includes(major) && !declaredOnly.includes(major)) {
      throw new Error(`Node ${major} engine is neither a support major nor a declared-only major`)
    }
  }
  // 反向绑定：仅声明线必须仍是 engine 声明的 major，避免 engine 收缩后留下陈旧登记。
  if (declaredOnly.some(major => !declared.includes(major))) {
    throw new Error('Node declared-only majors must exist in the root package engine')
  }
  if (!Array.isArray(policy.bun?.matrix) || policy.bun.matrix.length === 0 || policy.bun.matrix.some(value => typeof value !== 'string' || !value.trim()) || new Set(policy.bun.matrix).size !== policy.bun.matrix.length) {
    throw new Error('Bun matrix must contain unique non-empty entries')
  }
  for (const value of [policy.parallel?.default, policy.parallel?.macos]) {
    if (!Number.isInteger(value) || value < 1) {
      throw new Error('CI parallel limits must be positive integers')
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const policy = readCiToolchain()
  if (process.argv[2] === 'check') {
    process.stdout.write('CI toolchain policy is valid\n')
  }
  else if (process.argv[2] === 'export') {
    process.stdout.write(`policy=${JSON.stringify(exportCiToolchain(policy))}\n`)
  }
  else {
    throw new Error('Usage: ci-toolchain.mjs <check|export>')
  }
}
