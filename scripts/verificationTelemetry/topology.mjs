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

const localUses = /uses:\s*(\.\/\.github\/(?:workflows|actions)\/[^\s'"]+)/gu
const reusableWorkflow = /^\.github\/workflows\/reusable-[\w-]+\.yml$/u

/**
 * 冻结集合必须与 PR 验证入口实际引用的文件一致：
 * 快照键不可脱离引用图，图中出现的 reusable workflow 也不可漏登记。
 * 入口不可读时整体失败，避免空集合被当作“没有需要冻结的文件”。
 */
export async function assertTopologyCoverage({ snapshot, entry, read }) {
  const reachable = new Set()
  const pending = [entry]
  while (pending.length) {
    const file = pending.pop()
    if (reachable.has(file)) {
      continue
    }
    const text = await read(file)
    if (text === null) {
      continue
    }
    reachable.add(file)
    for (const [, reference] of text.matchAll(localUses)) {
      const target = reference.replace(/^\.\//u, '')
      pending.push(target.endsWith('.yml') ? target : `${target}/action.yml`)
    }
  }
  assert(reachable.size > 0, `Topology entry is not readable: ${entry}`)
  const untracked = Object.keys(snapshot).filter(file => !reachable.has(file))
  assert.deepEqual(untracked, [], `Frozen topology files are not reachable from ${entry}: ${untracked.join(', ')}`)
  const unregistered = [...reachable].filter(file => reusableWorkflow.test(file) && !Object.hasOwn(snapshot, file))
  assert.deepEqual(unregistered, [], `Reusable workflows must be frozen in candidate-topology.json: ${unregistered.join(', ')}`)
}
