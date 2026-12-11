import { expect, it } from 'vitest'
import { verifyFrozenDocumentation } from '../../.github/scripts/lint-frozen-documentation.mjs'
import { isRootPolicyDocument, isSkillOnlyFile, lightweightChanges, requiredDocumentContracts, requiredLightweightContracts } from './documentPolicy.mjs'

it('assigns only known root documents to standalone static validation', () => {
  for (const file of ['CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'AGENTS.md', 'AGENTS.local.md', 'CLAUDE.md', 'README.md', 'README.en.md', 'LICENSE', 'LICENSE.md', 'docs/guide.md', 'docs/alien-signals/index.md']) {
    expect(isRootPolicyDocument(file)).toBe(true)
  }
  for (const file of ['packages/core/README.md', 'website/index.md', 'scripts/generate-agents.mjs', 'pnpm-lock.yaml', 'README.md/package.json', 'README.unknown.json', 'docs/guide.mjs']) {
    expect(isRootPolicyDocument(file)).toBe(false)
  }
})

it('limits skill-only files to skill content, trigger regression, release notes and skill docs', () => {
  for (const file of [
    'mpcore/packages/test/skills/mpcore-test/SKILL.md',
    'packages-runtime/wevu/skills/wevu-best-practices/agents/openai.yaml',
    'skills/skill-trigger-regression-checklist.md',
    'maintainers/skillValidation/cases.json',
    'maintainers/skills/weapp-vite-website-curator/SKILL.md',
    '.changeset/common-package-skills.md',
    'website/guide/skills.md',
    'website/packages/mpcore-test.md',
    'website/.vitepress/components/AiLearningPage.vue',
  ]) {
    expect(isSkillOnlyFile(file), file).toBe(true)
  }
  for (const file of [
    'skills/scripts/score-skill-trigger-regression.mjs',
    'mpcore/packages/test/package.json',
    'mpcore/packages/test/src/index.ts',
    'packages/weapp-vite/skills',
    'scripts/skillValidation/packageSkills.test.ts',
    'website/index.md',
    'website/guide/index.md',
    'website/.vitepress/data/other.ts',
    'pnpm-lock.yaml',
    'README.md/skills/x.md',
  ]) {
    expect(isSkillOnlyFile(file), file).toBe(false)
  }
})

it('checks both rename sides, deletes, unknown inputs and listing truncation', () => {
  expect(lightweightChanges([{ filename: 'CONTRIBUTING.md', status: 'modified' }])).toEqual(['CONTRIBUTING.md'])
  expect(lightweightChanges([{ filename: 'AGENTS.local.md', status: 'removed' }])).toEqual([])
  expect(lightweightChanges([{ filename: 'README.en.md', previous_filename: 'README.md', status: 'renamed' }])).toEqual(['README.en.md'])
  for (const files of [[], null, [{ filename: 'README.md' }], [{ filename: 'README.md', status: 'renamed' }], [{ filename: 'README.md', previous_filename: 'src/index.ts', status: 'renamed' }], [{ filename: 'CONTRIBUTING.md', status: 'modified' }, { filename: 'pnpm-lock.yaml', status: 'modified' }], Array.from({ length: 3000 }, () => ({ filename: 'README.md', status: 'modified' }))]) {
    expect(lightweightChanges(files)).toBeNull()
  }
})

it('routes a skill-only change to lightweight checks and admits a skill owner manifest only with its skills directory', () => {
  const skill = { filename: 'mpcore/packages/test/skills/mpcore-test/SKILL.md', status: 'added' }
  const manifest = { filename: 'mpcore/packages/test/package.json', status: 'modified' }
  const files = [
    skill,
    manifest,
    { filename: 'maintainers/skillValidation/cases.json', status: 'modified' },
    { filename: '.changeset/common-package-skills.md', status: 'added' },
    { filename: 'website/packages/mpcore-test.md', status: 'added' },
    { filename: 'AGENTS.md', status: 'modified' },
    { filename: 'mpcore/packages/test/skills/mpcore-test/references/old.md', status: 'removed' },
  ]
  expect(lightweightChanges(files)).toEqual([
    '.changeset/common-package-skills.md',
    'AGENTS.md',
    'maintainers/skillValidation/cases.json',
    'mpcore/packages/test/package.json',
    'mpcore/packages/test/skills/mpcore-test/SKILL.md',
    'website/packages/mpcore-test.md',
  ])
  expect(lightweightChanges([manifest])).toBeNull()
  expect(lightweightChanges([...files, { filename: 'mpcore/packages/test/src/index.ts', status: 'modified' }])).toBeNull()
  expect(lightweightChanges([{ ...skill, previous_filename: 'mpcore/packages/test/src/index.ts', status: 'renamed' }])).toBeNull()
  expect(lightweightChanges([{ ...skill, previous_filename: 'skills/mpcore-test/SKILL.md', status: 'renamed' }])).toEqual([skill.filename])
  expect(lightweightChanges([...files, { filename: 'skills/scripts/package-skills.mjs', status: 'modified' }])).toBeNull()
  expect(lightweightChanges([{ ...skill, previous_filename: 'skills/scripts/package-skills.mjs', status: 'renamed' }])).toBeNull()
})

it('retains only applicable generated document and public skill contracts', () => {
  expect(requiredDocumentContracts(['CONTRIBUTING.md', 'AGENTS.local.md', 'README.md', 'LICENSE'])).toEqual([])
  expect(requiredDocumentContracts(['AGENTS.md', 'CLAUDE.md'])).toEqual(['agents'])
  expect(requiredDocumentContracts(['packages/weapp-vite/AGENTS.md', 'scripts/agents/content/root-intro.md'])).toEqual(['agents'])
  expect(requiredDocumentContracts(['skills/example/SKILL.md', 'skills/scripts/check-public-skill-sync.mjs'])).toEqual(['skills'])
  expect(requiredDocumentContracts([
    'packages/weapp-vite/skills/weapp-vite-best-practices/SKILL.md',
    'packages-runtime/wevu/skills/wevu-best-practices/agents/openai.yaml',
    'packages-runtime/json-render/skills/wevu-json-render-best-practices/references/components-and-resolver.md',
  ])).toEqual(['skills'])
  expect(requiredDocumentContracts(['packages/create-weapp-vite/src/generated/agents.ts'])).toEqual(['agents'])
  expect(requiredDocumentContracts(['website/guide/skills.md'])).toEqual(['skills'])
})

it.each([
  'maintainers/skillValidation/feedback.json',
  'scripts/skillValidation/contracts.mjs',
])('retains the skill contract for an isolated maintenance change: %s', (file) => {
  expect(requiredDocumentContracts([file])).toEqual(['skills'])
})

it('adds release note and quality gates to lightweight skill changes only', () => {
  expect(requiredLightweightContracts(['CONTRIBUTING.md'])).toEqual([])
  expect(requiredLightweightContracts(['AGENTS.md'])).toEqual(['agents'])
  expect(requiredLightweightContracts(['skills/skill-trigger-regression-checklist.md', '.changeset/common-package-skills.md'])).toEqual(['skills'])
  expect(requiredLightweightContracts(['mpcore/packages/test/skills/mpcore-test/SKILL.md', 'AGENTS.md'])).toEqual(['agents', 'skills', 'changeset'])
  expect(requiredLightweightContracts(['website/guide/skills.md', 'website/packages/mpcore-test.md'])).toEqual(['skills', 'seo'])
})

it('checks deleted or renamed generated targets even when no lint path survives', async () => {
  const calls = []
  const run = async (command, args) => {
    calls.push({ command, args })
  }
  await verifyFrozenDocumentation([], requiredDocumentContracts(['AGENTS.md']), run)
  expect(calls.map(call => call.args)).toEqual([['run', 'agents:check']])
  calls.length = 0
  await verifyFrozenDocumentation([], [], run)
  expect(calls).toEqual([])
  await verifyFrozenDocumentation(['README.md'], [], run)
  expect(calls[0].args).toEqual(['node_modules/eslint/bin/eslint.js', 'README.md'])
  calls.length = 0
  const paths = ['mpcore/packages/test/package.json', 'mpcore/packages/test/skills/mpcore-test/SKILL.md']
  await verifyFrozenDocumentation(paths, ['skills', 'changeset', 'seo'], run)
  expect(calls.map(call => call.args)).toEqual([
    ['node_modules/eslint/bin/eslint.js', ...paths],
    ['run', 'skills:check'],
    ['run', 'check:publishable-workspace-changeset', '--changed-files', JSON.stringify(paths)],
    ['run', 'seo:quality:strict'],
  ])
  await expect(verifyFrozenDocumentation([], ['arbitrary-command'], run)).rejects.toThrow('Invalid frozen lightweight checks')
  await expect(verifyFrozenDocumentation(['scripts/input.mjs'], [], run)).rejects.toThrow('Invalid frozen lightweight paths')
})
