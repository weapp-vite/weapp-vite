import { createHash } from 'node:crypto'
import process from 'node:process'
import { GITHUB_ISSUES_BUILD_BASELINE_LABEL, GITHUB_ISSUES_BUILD_TASK_LABELS } from '../../e2e/ci/githubIssuesBuild/groups.ts'

export type VerificationTopologyId = 'optimized-v2'

export interface VerificationTopology {
  id: VerificationTopologyId
  policy: 'verification-topology-v1'
  policyDigest: string
}

export const TOPOLOGY_ENV = 'WEAPP_VITE_VERIFICATION_TOPOLOGY'
export const TOPOLOGY_POLICY_ENV = 'WEAPP_VITE_VERIFICATION_TOPOLOGY_POLICY'

/** 这十四个 fixture 文件共用最终隔离实现，worker 分区不改变测试范围。 */
export const AUDITED_PARALLEL_FIXTURE_TESTS = [
  'test/auto-import.test.ts',
  'test/utils/fixtureIsolation.test.ts',
  'test/vue/advanced.test.ts',
  'test/vue/class-style-runtime.test.ts',
  'test/vue/compiler.test.ts',
  'test/vue/component-json.test.ts',
  'test/vue/emit-assets.test.ts',
  'test/vue/json-macros-strip.test.ts',
  'test/vue/native-page-layout.test.ts',
  'test/vue/resolver.installation.test.ts',
  'test/vue/runtime-export.test.ts',
  'test/vue/script-setup-define-model.test.ts',
  'test/vue/script-setup-define-props-emits.test.ts',
  'test/vue/sfc-integration.test.ts',
] as const

export const TDESIGN_AGGREGATE_LABEL = 'ide/template-wevu-tdesign-regression.aggregate.test.ts'
export const TDESIGN_SOURCE_LABELS = [
  'ide/template-weapp-vite-wevu-tailwindcss-tdesign-template.class-style-binding.test.ts',
  'ide/template-weapp-vite-wevu-tailwindcss-tdesign-template.form.test.ts',
  'ide/template-weapp-vite-wevu-tailwindcss-tdesign-template.layout-feedback-dialog.test.ts',
  'ide/template-weapp-vite-wevu-tailwindcss-tdesign-template.runtime-errors.test.ts',
] as const

const policy = {
  version: 'verification-topology-v1' as const,
  fixtures: { parallel: AUDITED_PARALLEL_FIXTURE_TESTS },
  tdesign: { aggregate: TDESIGN_AGGREGATE_LABEL },
  common: 'final-source-setup-owner-scheduler-observer-without-added-waits',
  githubIssuesBuild: { baseline: GITHUB_ISSUES_BUILD_BASELINE_LABEL, candidate: GITHUB_ISSUES_BUILD_TASK_LABELS },
  preparation: 'frozen-context-in-job-standalone-aggregate-consumer-batches-node-contract-dedup-v2',
}
export const TOPOLOGY_POLICY_DIGEST = createHash('sha256').update(JSON.stringify(policy)).digest('hex')

/** 显式参数与继承环境必须一致，未知策略和旧策略摘要均在启动前拒绝。 */
export function resolveVerificationTopology(requested?: unknown, env: NodeJS.ProcessEnv = process.env): VerificationTopology {
  const inherited = env[TOPOLOGY_ENV]
  const id = requested ?? inherited ?? 'optimized-v2'
  if (id !== 'optimized-v2') {
    throw new Error('Unknown verification topology')
  }
  if ((inherited !== undefined && inherited !== id)
    || (env[TOPOLOGY_POLICY_ENV] !== undefined && env[TOPOLOGY_POLICY_ENV] !== TOPOLOGY_POLICY_DIGEST)) {
    throw new Error('Verification topology differs from the inherited frozen identity')
  }
  return { id, policy: policy.version, policyDigest: TOPOLOGY_POLICY_DIGEST }
}

/** 回读报告时不从环境补齐缺失身份，防止旧报告冒充新协议。 */
export function assertVerificationTopology(value: unknown): asserts value is VerificationTopology {
  const entry = value as VerificationTopology | undefined
  if (!entry || Object.keys(entry).sort().join(',') !== 'id,policy,policyDigest'
    || entry.id !== 'optimized-v2'
    || entry.policy !== policy.version || entry.policyDigest !== TOPOLOGY_POLICY_DIGEST) {
    throw new Error('Missing or invalid frozen verification topology')
  }
}

export function topologyEnvironment(topology: VerificationTopology): Record<string, string> {
  assertVerificationTopology(topology)
  return { [TOPOLOGY_ENV]: topology.id, [TOPOLOGY_POLICY_ENV]: topology.policyDigest }
}
