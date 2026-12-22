import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export const macosRunnerPolicy = JSON.parse(readFileSync(new URL('../../.github/macos-runners.json', import.meta.url), 'utf8'))
export const macosRunnerSettings = {
  name: macosRunnerPolicy.group,
  visibility: 'selected',
  allows_public_repositories: true,
  restricted_to_workflows: true,
  selected_workflows: macosRunnerPolicy.workflows.map(workflow => `${macosRunnerPolicy.repository}/.github/workflows/${workflow}@refs/heads/${macosRunnerPolicy.branch}`),
}

/** 配置写入和宿主执行都核对同一组限制，组策略漂移时不启动 VM。 */
export function assertMacosRunnerGroup(group, repositories, repositoryId) {
  assert(group.name === macosRunnerSettings.name && group.restricted_to_workflows
    && group.visibility === 'selected' && group.allows_public_repositories
    && Array.isArray(group.selected_workflows)
    && JSON.stringify([...group.selected_workflows].sort()) === JSON.stringify([...macosRunnerSettings.selected_workflows].sort())
    && repositories.total_count === 1 && repositories.repositories[0]?.id === repositoryId, 'Runner group policy read-back failed')
}
