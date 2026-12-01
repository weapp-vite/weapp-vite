import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { it } from 'vitest'
import { discoverPublicSkillSources } from '../../skills/scripts/package-skills.mjs'
import { calc, parseTableRows, validateResultRows } from '../../skills/scripts/score-skill-trigger-regression.mjs'
import { parseTriggerRegressionCases } from '../../skills/scripts/skill-trigger-regression-cases.mjs'

const checklist = await fs.readFile('skills/skill-trigger-regression-checklist.md', 'utf8')

it('derives every public skill scoring section from the trigger regression checklist', async () => {
  const cases = parseTriggerRegressionCases(checklist)
  for (const source of await discoverPublicSkillSources()) {
    assert.ok(cases.mainSkillCases[source.name], source.name)
  }
  assert.deepEqual(cases.mainSkillCases['recent-capability-routing'], ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9'])
  assert.deepEqual(cases.mainSkillCases['weapp-acceptance'], ['M1', 'M2'])
  assert.deepEqual(cases.mainSkillCases['weapp-devtools-e2e-best-practices'], ['I1', 'I2', 'I3', 'I4', 'I5'])
  assert.deepEqual(cases.mainSkillCases['weapp-vite-best-practices'], ['A1', 'A2', 'A3', 'A4', 'E1', 'E2', 'E3', 'E4'])
  assert.equal(cases.expectedById.A5?.expectedSkill, 'weapp-vite-vue-sfc-best-practices')
  assert.equal(cases.expectedById.X14?.expectedSkill, 'weapp-acceptance')
  assert.ok(cases.kinds.boundary.has('I6') && cases.kinds.boundary.has('M3') && cases.kinds.boundary.has('A5'))
  assert.equal(cases.kinds.boundary.has('I5'), false)
  assert.ok(cases.kinds.conflict.has('X14'))
})

it('rejects conflicting or incomplete case definitions', () => {
  const section = ['## 用例清单', '', '### A. weapp-vite-best-practices', '', '1. 提问：问题', '   预期 skill：`weapp-vite-best-practices`']
  assert.throws(() => parseTriggerRegressionCases([
    ...section,
    '',
    '## 验收场景新增用例',
    '',
    '| ID | 提问 | 预期 skill | 实际 skill | 备注 |',
    '| --- | --- | --- | --- | --- |',
    '| A1 | 问题 | wevu-best-practices | | |',
  ].join('\n')), /Conflicting definitions for trigger regression case A1/u)
  assert.throws(() => parseTriggerRegressionCases(['## 冲突场景回归', '', '1. 提问：问题', '   预期次 skill：`wevu-best-practices`'].join('\n')), /X1 is missing its expected skill line/u)
})

it('scores filled result rows against the derived expectations', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const rows = parseTableRows([
    '| A1   | q |   | weapp-vite-best-practices | P | |',
    '| A2   | q |   | weapp-vite-best-practices | P | |',
    '| A3   | q |   | wevu-best-practices | F | |',
    '| A4   | q |   | weapp-vite-best-practices | P | |',
    '| A5   | q |   | weapp-vite-vue-sfc-best-practices | P | |',
    '| X14  | q |   | weapp-acceptance | P | |',
  ].join('\n'))
  const report = calc(rows, cases)
  assert.deepEqual(report.perSkill.find(item => item.skill === 'weapp-vite-best-practices'), { skill: 'weapp-vite-best-practices', pass: 3, filled: 4, rate: 0.75, passThreshold: true })
  assert.equal(report.boundary.pass, true)
  assert.equal(report.conflict.allPass, true)
  assert.equal(report.gate.mainSkillRule, true)
})

it('validates result rows against the checklist definitions', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const question = cases.expectedById.A1?.question
  assert.ok(question)
  const rows = text => parseTableRows(text)
  assert.deepEqual(validateResultRows(rows(`| A1 | ${question} | weapp-vite-best-practices | weapp-vite-best-practices | P | |`), cases), [])
  assert.deepEqual(validateResultRows(rows('| A1 |  |  | weapp-vite-best-practices | P | |'), cases), [])
  assert.match(validateResultRows(rows(`| A1 | ${question} | wevu-best-practices | weapp-vite-best-practices | P | |`), cases)[0], /expected skill does not match/u)
  assert.match(validateResultRows(rows('| A1 | 其他提问 |  | weapp-vite-best-practices | P | |'), cases)[0], /question does not match/u)
  assert.match(validateResultRows(rows('| Z99 |  |  | weapp-vite-best-practices | P | |'), cases)[0], /Unknown trigger regression case id in results: Z99/u)
})

it('uses the derived expectation even when the results row disagrees', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const report = calc(parseTableRows('| A1 |  | wevu-best-practices | weapp-vite-best-practices | P | |'), cases)
  assert.equal(report.overall.passCount, 1)
})
