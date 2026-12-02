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
  assert.deepEqual(cases.mainSkillCases['mpcore-test'], ['S1', 'S2', 'S3', 'S4'])
  assert.equal(cases.expectedById.S1?.expectedSkill, 'mpcore-test')
  assert.equal(cases.expectedById.S5?.expectedSkill, 'weapp-devtools-e2e-best-practices')
  assert.equal(cases.expectedById.X14?.expectedSkill, 'weapp-acceptance')
  assert.equal(cases.expectedById.X19?.expectedSkill, 'mpcore-test')
  assert.ok(cases.kinds.boundary.has('I6') && cases.kinds.boundary.has('M3') && cases.kinds.boundary.has('S5'))
  assert.equal(cases.kinds.boundary.has('I5'), false)
  assert.ok(cases.kinds.conflict.has('X14') && cases.kinds.conflict.has('X19'))
})

it('rejects conflicting or incomplete case definitions', () => {
  const section = ['## 用例清单', '', '### S. mpcore-test', '', '1. 提问：问题', '   预期 skill：`mpcore-test`']
  assert.throws(() => parseTriggerRegressionCases([
    ...section,
    '',
    '## 验收场景新增用例',
    '',
    '| ID | 提问 | 预期 skill | 实际 skill | 备注 |',
    '| --- | --- | --- | --- | --- |',
    '| S1 | 问题 | wevu-best-practices | | |',
  ].join('\n')), /Conflicting definitions for trigger regression case S1/u)
  assert.throws(() => parseTriggerRegressionCases(['## 冲突场景回归', '', '1. 提问：问题', '   预期次 skill：`wevu-best-practices`'].join('\n')), /X1 is missing its expected skill line/u)
})

it('scores filled result rows against the derived expectations', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const rows = parseTableRows([
    '| S1   | q |   | mpcore-test | P | |',
    '| S2   | q |   | mpcore-test | P | |',
    '| S3   | q |   | wevu-best-practices | F | |',
    '| S4   | q |   | mpcore-test | P | |',
    '| S5   | q |   | weapp-devtools-e2e-best-practices | P | |',
    '| X19  | q |   | mpcore-test | P | |',
  ].join('\n'))
  const report = calc(rows, cases)
  assert.deepEqual(report.perSkill.find(item => item.skill === 'mpcore-test'), { skill: 'mpcore-test', pass: 3, filled: 4, rate: 0.75, passThreshold: true })
  assert.equal(report.boundary.pass, true)
  assert.equal(report.conflict.allPass, true)
  assert.equal(report.gate.mainSkillRule, true)
})

it('validates result rows against the checklist definitions', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const question = cases.expectedById.S1?.question
  assert.ok(question)
  const rows = text => parseTableRows(text)
  assert.deepEqual(validateResultRows(rows(`| S1 | ${question} | mpcore-test | mpcore-test | P | |`), cases), [])
  assert.deepEqual(validateResultRows(rows('| S1 |  |  | mpcore-test | P | |'), cases), [])
  assert.match(validateResultRows(rows(`| S1 | ${question} | wevu-best-practices | mpcore-test | P | |`), cases)[0], /expected skill does not match/u)
  assert.match(validateResultRows(rows('| S1 | 其他提问 |  | mpcore-test | P | |'), cases)[0], /question does not match/u)
  assert.match(validateResultRows(rows('| S99 |  |  | mpcore-test | P | |'), cases)[0], /Unknown trigger regression case id in results: S99/u)
})

it('uses the derived expectation even when the results row disagrees', () => {
  const cases = parseTriggerRegressionCases(checklist)
  const report = calc(parseTableRows('| S1 |  | wevu-best-practices | mpcore-test | P | |'), cases)
  assert.equal(report.overall.passCount, 1)
})
