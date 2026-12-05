import assert from 'node:assert/strict'

const qualityPlatform = './.github/workflows/reusable-quality-platform.yml'

/** 两个质量入口必须使用同一个验证主体，否则冻结快照覆盖不到真实执行路径。 */
export function assertQualityPlatformEntries(workflow) {
  const entries = ['build', 'build-release-pr'].map(id => workflow?.jobs?.[id]?.uses)
  assert(entries.every(entry => entry === qualityPlatform), 'Unknown or mixed verification workflow topology')
}

/** 冻结完整 job，包括步骤、环境与失败策略；composite action 冻结其完整 runs。 */
export function workflowTopology(workflow) {
  return structuredClone(workflow.jobs ?? workflow.runs)
}
