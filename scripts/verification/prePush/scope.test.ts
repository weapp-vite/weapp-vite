import { expect, it } from 'vitest'
import { requiresAffectedVerification } from './scope.ts'

it.each([
  [['docs/guide.md', 'website/src/pages/index.tsx'], false],
  [['skills/weapp-devtools-e2e-best-practices/SKILL.md', 'docs/guide.md'], false],
  [['.github/workflows/ci-pr.yml', '.github/actions/setup-node/action.yml'], true],
  [['.github/scripts/publish-ci-overview.mjs'], true],
  [['.github/ci-toolchain.json'], true],
  [['AGENTS.md', 'CONTRIBUTING.md', 'README.md', 'README.zh-CN.md'], false],
  [['CHANGELOG.md'], true],
  [['packages/weapp-vite/src/index.ts'], true],
  [['docs/assets/logo.svg', 'packages/weapp-vite/README.md'], true],
  [['AGENTS.local.md'], true],
  [['packages/weapp-vite/src/index.ts', 'docs/guide.md'], true],
  [[], false],
])('decides affected verification for %j', (files, required) => {
  expect(requiresAffectedVerification(files)).toBe(required)
})

it('treats rename ends and windows separators conservatively', () => {
  expect(requiresAffectedVerification(['docs/old.md', 'packages/weapp-vite/src/new.ts'])).toBe(true)
  expect(requiresAffectedVerification(['docs\\guide.md'])).toBe(false)
})
