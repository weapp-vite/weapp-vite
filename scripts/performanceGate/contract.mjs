import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const policy = JSON.parse(readFileSync(new URL('./policy.json', import.meta.url), 'utf8'))
// 单侧冒烟的场景、证据和校验规则未变。先让默认分支支持新格式，再升级此字段。
export const smokeSamplingContract = 'paired-v5-runtime-profile'
export const modes = ['manual', 'automatic']
export const counts = [1, 20, 50, 69]
export const runtimes = ['classic', 'stateful-experimental']
export const shards = [
  'build',
  ...policy.templates.flatMap(t => runtimes.map(runtime => `hmr:${runtime}:${t.id}`)),
  'auto-build',
  'auto-hmr',
]

export function assertSha(sha) {
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) {
    throw new Error('Expected a full commit SHA')
  }
  return sha
}

export function metricsForShard(shard) {
  if (!shards.includes(shard)) {
    throw new Error(`Unknown performance shard: ${shard}`)
  }
  if (shard === 'build') {
    return policy.templates.flatMap(t => ['first', 'repeat'].map(p => `build:${t.id}:${p}`))
  }
  if (shard.startsWith('auto-')) {
    const phases = shard === 'auto-build' ? ['first', 'repeat'] : ['first:edit', 'first:restore', 'repeat:edit', 'repeat:restore']
    return counts.flatMap(n => modes.flatMap(m => phases.map(p => `${shard}:${n}:${m}:${p}`)))
  }
  const template = policy.templates.find(t => t.id === shard.split(':')[2])
  return template.scenarios.flatMap(s => ['first', 'repeat'].flatMap(p => ['edit', 'restore'].map(a => `${shard}:${s}:${p}:${a}`)))
}

/** 旧 v3 / v4 / v5 仅用于完成已登记运行的报告；场景、基线与原始证据仍须完整核验。 */
export function isReportSamplingContract(contract) {
  return contract === policy.samplingContract || contract === 'paired-v5-runtime-profile' || contract === 'paired-v4-template-consumption' || contract === 'paired-v3-profile-capability'
}

/**
 * 冒烟报告只记录单次提交的正确性证据，可以消费已经启动的历史契约。
 * 完整性能汇总按冻结计划接受当前契约或已登记的 v3 / v4 / v5，禁止不同契约混采。
 */
export function isSmokeSamplingContract(contract) {
  return contract === smokeSamplingContract || isReportSamplingContract(contract) || contract === 'paired-v2-template-shards'
}

export function targetKey(target, samplingContract = policy.samplingContract) {
  assertSha(target.headSha)
  assertSha(target.baselineSha)
  return createHash('sha256').update(JSON.stringify([target.headSha, target.baselineSha, samplingContract, policy.templates, policy.operatingSystems, counts, runtimes])).digest('hex')
}

export function statusContext(target, samplingContract = policy.samplingContract) {
  return `Performance Nightly / ${targetKey(target, samplingContract).slice(0, 32)}`
}

export function createMatrix(targets) {
  return targets.flatMap(target => policy.operatingSystems.flatMap(os => shards.map((shard, index) => ({
    target: target.id,
    os,
    shard,
    artifact: `performance-full-${target.id}-${os}-${index}`,
    headSha: target.headSha,
    baselineSha: target.baselineSha,
    headRepository: target.headRepository,
  }))))
}

export function confirmationConfigurations(metrics) {
  return [...new Set(metrics.map(id => id.split(':').slice(0, 3).join(':')))]
}

export function needsSmoke(files) {
  return files.some(file => (/^(?:packages|packages-runtime|mpcore|apps|templates|test|e2e|e2e-apps|scripts|patches)\//.test(file)
    && !/\.(?:md|mdx)$/.test(file))
  || /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|(?:eslint|vitest|tsconfig)[^/]*|\.npmrc)$/.test(file)
  || /^\.github\/(?:actions|scripts|workflows)\//.test(file))
}

/** 冒烟执行完整单配置生命周期，但不生成统计样本对。 */
export function smokeMetrics(shard) {
  return metricsForShard(shard).filter(id => !id.startsWith('auto-') || ['1', '69'].includes(id.split(':')[1]))
}

/** 计划显式保存场景顺序，后续不重新从移动分支生成清单。 */
export function frozenManifest() {
  return { templates: policy.templates, metrics: shards.flatMap(metricsForShard) }
}
