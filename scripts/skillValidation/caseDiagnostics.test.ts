import assert from 'node:assert/strict'
import { it } from 'vitest'
import { describeCaseIssues } from '../../skills/scripts/case-diagnostics.mjs'

it('points to the missing validation case and the owning skill', () => {
  const lines = describeCaseIssues(
    [{ code: 'case.missing-skill', path: '$.cases' }],
    { version: 1, cases: [{ id: 'a-case', skill: 'skill-a' }] },
    { 'pkg-a': { skills: ['skill-a', 'skill-b'] } },
  )
  assert.deepEqual(lines, ['skill skill-b is missing a validation case in maintainers/skillValidation/cases.json'])
})

it('names the case and expected dependency for invalid entries', () => {
  const lines = describeCaseIssues(
    [
      { code: 'case.skill', path: '$.cases[0].skill' },
      { code: 'case.dependencies', path: '$.cases[0].dependencies' },
    ],
    { version: 1, cases: [{ id: 'a-case', skill: 'skill-a', dependencies: ['pkg-b'] }] },
    { 'pkg-a': { skills: ['skill-a'] } },
  )
  assert.deepEqual(lines, [
    'case a-case must reference a discovered package skill exactly once (found skill-a)',
    'case a-case dependencies must be exactly ["pkg-a"]',
  ])
})

it('falls back to the case id and issue code for other problems', () => {
  const lines = describeCaseIssues(
    [{ code: 'case.mode', path: '$.cases[0].mode' }],
    { version: 1, cases: [{ id: 'a-case' }] },
    {},
  )
  assert.deepEqual(lines, ['case a-case: case.mode'])
})
