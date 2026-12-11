import { expect, it } from 'vitest'
import { requiresAffectedVerification } from './scope.ts'

it.each([
  [['docs/guide.md', '.changeset/release.md', '.vscode/settings.json'], false],
  [['docs/guide.md', 'website/.vitepress/components/mermaid/render.ts'], true],
  [['AGENTS.md'], true],
  [['CLAUDE.md'], true],
  [['skills/weapp-devtools-e2e-best-practices/SKILL.md'], true],
  [['skills/scripts/check-public-skill-sync.mjs'], true],
  [['website/guide/skills.md'], true],
  [['.github/workflows/ci-pr.yml', '.github/actions/setup-node/action.yml'], true],
  [['.github/scripts/publish-ci-overview.mjs'], true],
  [['.github/ci-toolchain.json'], true],
  [['CONTRIBUTING.md', 'README.md', 'README.zh-CN.md', 'LICENSE'], false],
  [['AGENTS.local.md'], false],
  [['CHANGELOG.md'], true],
  [['packages/weapp-vite/src/index.ts'], true],
  [['docs/assets/logo.svg', 'packages/weapp-vite/README.md'], true],
  [['packages/weapp-vite/src/index.ts', 'docs/guide.md'], true],
  [[], false],
])('decides affected verification for %j', (files, required) => {
  expect(requiresAffectedVerification(files)).toBe(required)
})

it('treats rename ends and windows separators conservatively', () => {
  expect(requiresAffectedVerification(['docs/old.md', 'packages/weapp-vite/src/new.ts'])).toBe(true)
  expect(requiresAffectedVerification(['docs\\guide.md'])).toBe(false)
})
