import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { it } from 'vitest'
import { validateConsumerGuide } from '../../skills/scripts/consumer-guide.mjs'
import { discoverPackageSkills, discoverPublicSkillSources } from '../../skills/scripts/package-skills.mjs'

const guide = await fs.readFile('website/guide/skills.md', 'utf8')
const packages = await discoverPackageSkills()
const publicSkills = (await discoverPublicSkillSources()).map(source => source.name)

const syntheticGuide = [
  '| 直接依赖包 | 随包 skills |',
  '| --- | --- |',
  '| `pkg-a` | `skill-a`、`skill-b` |',
  '',
  '| Skill | 适用任务 | 优先读取 |',
  '| --- | --- | --- |',
  '| `$skill-a` | 任务 | 资料 |',
  '| `$skill-b` | 任务 | 资料 |',
].join('\n')
const syntheticPackages = [{ name: 'pkg-a', skills: ['skill-a', 'skill-b'] }]
const syntheticPublic = ['skill-a', 'skill-b']

function validateSynthetic(changedGuide) {
  return validateConsumerGuide({ guide: changedGuide, packages: syntheticPackages, publicSkills: syntheticPublic })
}

it('matches the consumer guide tables against discovery', () => {
  assert.deepEqual(validateConsumerGuide({ guide, packages, publicSkills }), [])
})

it('reports install table drift from discovery', () => {
  assert.deepEqual(validateSynthetic(syntheticGuide.split('\n').filter(line => !line.startsWith('| `pkg-a` |')).join('\n')), [
    'install table is missing package pkg-a; run `pnpm agents:generate`',
  ])
  assert.deepEqual(validateSynthetic(syntheticGuide.replace('| `pkg-a` | `skill-a`、`skill-b` |', '| `pkg-a` | `skill-a` |')), [
    'install table package pkg-a must list skill-a、skill-b; run `pnpm agents:generate`',
  ])
  assert.deepEqual(validateSynthetic(syntheticGuide.replace('| `pkg-a` |', '| `pkg-x` |')), [
    'install table is missing package pkg-a; run `pnpm agents:generate`',
    'install table has unknown package pkg-x; run `pnpm agents:generate`',
  ])
})

it('reports quick reference drift from the public skill set', () => {
  assert.deepEqual(validateSynthetic(syntheticGuide.split('\n').filter(line => !line.startsWith('| `$skill-b` |')).join('\n')), [
    'quick reference table is missing skill skill-b; add a `$skill-b` row',
  ])
  assert.deepEqual(validateSynthetic(syntheticGuide.replace('| `$skill-a` | 任务 | 资料 |', '| `$skill-a` | 任务 | 资料 |\n| `$skill-a` | 任务 | 资料 |')), [
    'quick reference table lists skill skill-a more than once; keep a single `$skill-a` row',
  ])
  assert.deepEqual(validateSynthetic(syntheticGuide.replace('| `$skill-b` |', '| `$skill-c` |')), [
    'quick reference table is missing skill skill-b; add a `$skill-b` row',
    'quick reference table has unknown skill skill-c; remove the row or use the discovered name',
  ])
})
