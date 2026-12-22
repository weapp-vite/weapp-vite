import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { assertMacosRunnerGroup, macosRunnerPolicy as policy, macosRunnerSettings as settings } from './macos-runner-policy.mjs'

const api = (endpoint, method = 'GET', body) => JSON.parse(execFileSync('gh', ['api', endpoint, '--method', method, ...(body ? ['--input', '-'] : [])], { encoding: 'utf8', ...(body ? { input: JSON.stringify(body) } : {}) }) || 'null')
const repo = api(`/repos/${policy.repository}`)
assert(repo.default_branch === policy.branch, 'Default branch mismatch')
const existing = api('/orgs/weapp-vite/actions/runner-groups?per_page=100').runner_groups.find(group => group.name === policy.group || group.name === 'weapp-vite-pr-macos-vm')
if (!process.argv.includes('--apply')) {
  process.stdout.write(`${JSON.stringify({ existingId: existing?.id, ...settings, selected_repository_ids: [repo.id] }, null, 2)}\n`)
}
else {
  const group = api(`/orgs/weapp-vite/actions/runner-groups${existing ? `/${existing.id}` : ''}`, existing ? 'PATCH' : 'POST', { ...settings, ...(!existing ? { selected_repository_ids: [repo.id] } : {}) })
  api(`/orgs/weapp-vite/actions/runner-groups/${group.id}/repositories`, 'PUT', { selected_repository_ids: [repo.id] })
  const actual = api(`/orgs/weapp-vite/actions/runner-groups/${group.id}`)
  const repositories = api(`/orgs/weapp-vite/actions/runner-groups/${group.id}/repositories`)
  assertMacosRunnerGroup(actual, repositories, repo.id)
  process.stdout.write(`CI_MACOS_RUNNER_GROUP_ID=${group.id}\n`)
}
