#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseTriggerRegressionCases } from './skill-trigger-regression-cases.mjs'

const DEFAULT_CHECKLIST = 'skills/skill-trigger-regression-checklist.md'
const BACKTICK_REGEX = /`/g
const WHITESPACE_REGEX = /\s+/g
const CHECKLIST_ID_REGEX = /^[A-Z]+\d+$/u

function parseArgs(argv) {
  const options = {
    checklist: DEFAULT_CHECKLIST,
    file: '',
    json: false,
  }

  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--json') {
      options.json = true
      continue
    }
    if (token === '--checklist') {
      options.checklist = argv[i + 1] ?? DEFAULT_CHECKLIST
      i += 1
      continue
    }
    if (token === '--file') {
      options.file = argv[i + 1] ?? ''
      i += 1
      continue
    }
    if (token === '-h' || token === '--help') {
      printHelp()
      process.exit(0)
    }
  }

  return options
}

function printHelp() {
  console.log('Usage:')
  console.log('  node skills/scripts/score-skill-trigger-regression.mjs [--file <results.md>] [--checklist <path>] [--json]')
  console.log('')
  console.log('Options:')
  console.log('  --checklist   Markdown checklist with case definitions')
  console.log('  --file        Results table with filled actual skills (optional)')
  console.log('  --json        Print JSON report')
}

function normalizeSkill(raw) {
  if (!raw) {
    return ''
  }
  return raw
    .toLowerCase()
    .replace(BACKTICK_REGEX, '')
    .replace(WHITESPACE_REGEX, ' ')
    .trim()
}

function toPercent(part, total) {
  if (!total) {
    return '0.0%'
  }
  return `${((part / total) * 100).toFixed(1)}%`
}

function formatGate(value) {
  if (value === null) {
    return 'N/A'
  }
  return value ? 'PASS' : 'FAIL'
}

function parseTableRows(markdownText) {
  const rows = []
  const lines = markdownText.split('\n')

  for (const line of lines) {
    if (!line.startsWith('|')) {
      continue
    }
    const parts = line.split('|').map(item => item.trim())
    if (parts.length < 8) {
      continue
    }

    const id = parts[1]
    if (!CHECKLIST_ID_REGEX.test(id)) {
      continue
    }

    rows.push({
      id,
      question: parts[2],
      expected: parts[3],
      actual: parts[4],
      result: parts[5],
      note: parts[6],
    })
  }

  return rows
}

/** 结果表可以留空提问与预期列；填写时必须与清单定义一致，未知编号直接判为无效输入。 */
function validateResultRows(rows, cases) {
  const issues = []
  for (const row of rows) {
    const definition = cases.expectedById[row.id]
    if (!definition) {
      issues.push(`Unknown trigger regression case id in results: ${row.id}`)
      continue
    }
    if (row.question && row.question.replace(WHITESPACE_REGEX, ' ').trim() !== definition.question?.replace(WHITESPACE_REGEX, ' ').trim()) {
      issues.push(`Results row ${row.id} question does not match the checklist definition`)
    }
    if (row.expected && normalizeSkill(row.expected) !== normalizeSkill(definition.expectedSkill)) {
      issues.push(`Results row ${row.id} expected skill does not match the checklist definition`)
    }
  }
  return issues
}

function calc(rows, cases) {
  const evaluated = []

  for (const row of rows) {
    const expectedSkill = cases.expectedById[row.id]?.expectedSkill
    const actualSkill = normalizeSkill(row.actual)
    const hasActual = Boolean(actualSkill)
    const pass = hasActual && expectedSkill === actualSkill
    evaluated.push({
      ...row,
      expectedSkill,
      actualSkill,
      hasActual,
      pass,
    })
  }

  const filledRows = evaluated.filter(item => item.hasActual)
  const totalPass = filledRows.filter(item => item.pass).length

  const perSkill = Object.entries(cases.mainSkillCases).map(([skill, ids]) => {
    const items = evaluated.filter(item => ids.includes(item.id))
    const filled = items.filter(item => item.hasActual)
    const pass = filled.filter(item => item.pass).length
    return {
      skill,
      pass,
      filled: filled.length,
      rate: filled.length ? pass / filled.length : 0,
      passThreshold: filled.length ? pass >= 3 : null,
    }
  })

  const boundaryItems = evaluated.filter(item => cases.kinds.boundary.has(item.id) && item.hasActual)
  const boundaryFailItems = boundaryItems.filter(item => !item.pass)
  const wrongSkillCounter = new Map()
  for (const item of boundaryFailItems) {
    const key = item.actualSkill || '(empty)'
    wrongSkillCounter.set(key, (wrongSkillCounter.get(key) ?? 0) + 1)
  }

  let boundaryViolation = false
  for (const [, count] of wrongSkillCounter.entries()) {
    if (count > 1) {
      boundaryViolation = true
      break
    }
  }

  const conflictItems = evaluated.filter(item => cases.kinds.conflict.has(item.id) && item.hasActual)
  const conflictPass = conflictItems.filter(item => item.pass).length
  const mainEvaluatedItems = perSkill.filter(item => item.filled > 0)

  const overall = {
    filledCount: filledRows.length,
    totalCount: evaluated.length,
    passCount: totalPass,
    passRate: filledRows.length ? totalPass / filledRows.length : 0,
  }

  const gate = {
    mainSkillRule: mainEvaluatedItems.length ? mainEvaluatedItems.every(item => item.passThreshold) : null,
    boundaryRule: boundaryItems.length ? !boundaryViolation : null,
    conflictRule: conflictItems.length ? conflictPass === conflictItems.length : null,
  }

  return {
    overall,
    perSkill,
    boundary: {
      filled: boundaryItems.length,
      fail: boundaryFailItems.length,
      wrongSkillCounter: Object.fromEntries(wrongSkillCounter.entries()),
      pass: boundaryItems.length ? !boundaryViolation : null,
    },
    conflict: {
      filled: conflictItems.length,
      pass: conflictPass,
      rate: conflictItems.length ? conflictPass / conflictItems.length : 0,
      allPass: conflictItems.length ? conflictPass === conflictItems.length : null,
    },
    gate,
    details: evaluated,
  }
}

function printHuman(report, checklistPath, resultsPath, cases) {
  console.log(`Checklist: ${checklistPath}`)
  console.log(`Results: ${resultsPath || '(none provided)'}`)
  console.log('')

  console.log('Overall')
  console.log(`- Filled rows: ${report.overall.filledCount}/${report.overall.totalCount}`)
  console.log(`- Pass: ${report.overall.passCount}/${report.overall.filledCount} (${toPercent(report.overall.passCount, report.overall.filledCount)})`)
  console.log('')

  console.log('Main Skill Hit Rate')
  for (const item of report.perSkill) {
    console.log(`- ${item.skill}: ${item.pass}/${item.filled} (${toPercent(item.pass, item.filled)}) | rule(pass>=3): ${formatGate(item.passThreshold)}`)
  }
  console.log('')

  console.log(`Boundary Rule (${[...cases.kinds.boundary].join('/')})`)
  console.log(`- Boundary pass: ${formatGate(report.boundary.pass)}`)
  console.log(`- Wrong-skill distribution: ${JSON.stringify(report.boundary.wrongSkillCounter)}`)
  console.log('')

  console.log(`Conflict Rule (${[...cases.kinds.conflict].join('/')})`)
  console.log(`- Conflict pass: ${report.conflict.pass}/${report.conflict.filled} (${toPercent(report.conflict.pass, report.conflict.filled)})`)
  console.log(`- All conflict cases pass: ${formatGate(report.conflict.allPass)}`)
  console.log('')

  console.log('Gate Summary')
  console.log(`- Main skill rule: ${formatGate(report.gate.mainSkillRule)}`)
  console.log(`- Boundary rule: ${formatGate(report.gate.boundaryRule)}`)
  console.log(`- Conflict rule: ${formatGate(report.gate.conflictRule)}`)
}

function main() {
  const options = parseArgs(process.argv)
  const checklistPath = path.resolve(process.cwd(), options.checklist)
  const resultsPath = options.file ? path.resolve(process.cwd(), options.file) : ''
  const cases = parseTriggerRegressionCases(fs.readFileSync(checklistPath, 'utf8'))
  const rows = resultsPath ? parseTableRows(fs.readFileSync(resultsPath, 'utf8')) : []
  const issues = validateResultRows(rows, cases)
  if (issues.length > 0) {
    for (const issue of issues) {
      console.error(issue)
    }
    process.exitCode = 1
    return
  }
  const report = calc(rows, cases)

  if (options.json) {
    console.log(JSON.stringify(report, null, 2))
    return
  }

  printHuman(report, checklistPath, resultsPath, cases)
}

export { calc, parseTableRows, validateResultRows }

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main()
}
