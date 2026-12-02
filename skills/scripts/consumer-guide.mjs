/**
 * 校验消费指南中的两张人工维护表：随依赖安装表必须与 discovery 的包/技能映射一致，
 * 速查表必须恰好覆盖全部公开 skill。表格内容仍是人写的，检查只阻止静默漂移。
 */

const INSTALL_HEADER = '直接依赖包'
const QUICK_HEADER = '适用任务'
const QUICK_SKILL_REGEX = /^`\$([^`]+)`$/u

function cells(line) {
  return line.split('|').map(cell => cell.trim())
}

function isSeparator(line) {
  return /^\|(?:\s*:?-+:?\s*\|)+$/u.test(line)
}

function stripTicks(value) {
  return value.replaceAll('`', '').trim()
}

function tableRows(guide, header) {
  const lines = guide.split('\n')
  const start = lines.findIndex(line => line.startsWith('|') && line.includes(header))
  if (start === -1) {
    return null
  }
  const rows = []
  for (let index = start + 1; index < lines.length && lines[index].startsWith('|'); index += 1) {
    if (!isSeparator(lines[index])) {
      rows.push(cells(lines[index]))
    }
  }
  return rows
}

function sameSet(actual, expected) {
  const left = [...actual].sort()
  const right = [...expected].sort()
  return left.length === right.length && left.every((value, index) => value === right[index])
}

export function validateConsumerGuide({ guide, packages, publicSkills }) {
  const issues = []
  const installRows = tableRows(guide, INSTALL_HEADER)
  if (!installRows) {
    issues.push(`install table not found; run \`pnpm agents:generate\``)
  }
  else {
    const expected = new Map(packages.map(pkg => [pkg.name, pkg.skills]))
    const seen = new Map()
    for (const row of installRows) {
      const name = stripTicks(row[1] ?? '')
      const skills = stripTicks(row[2] ?? '').split('、').map(skill => skill.trim()).filter(Boolean)
      if (!name) {
        continue
      }
      if (seen.has(name)) {
        issues.push(`install table lists package ${name} more than once; run \`pnpm agents:generate\``)
        continue
      }
      seen.set(name, skills)
    }
    for (const [name, skills] of expected) {
      const row = seen.get(name)
      if (!row) {
        issues.push(`install table is missing package ${name}; run \`pnpm agents:generate\``)
      }
      else if (!sameSet(row, skills)) {
        issues.push(`install table package ${name} must list ${[...skills].sort().join('、')}; run \`pnpm agents:generate\``)
      }
    }
    for (const name of seen.keys()) {
      if (!expected.has(name)) {
        issues.push(`install table has unknown package ${name}; run \`pnpm agents:generate\``)
      }
    }
  }

  const quickRows = tableRows(guide, QUICK_HEADER)
  if (!quickRows) {
    issues.push(`quick reference table not found; add the 公开 Skills 速查 table`)
  }
  else {
    const names = quickRows.flatMap((row) => {
      const match = QUICK_SKILL_REGEX.exec(row[1] ?? '')
      return match ? [match[1]] : []
    })
    const counts = new Map()
    for (const name of names) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    for (const [name, count] of counts) {
      if (count > 1) {
        issues.push(`quick reference table lists skill ${name} more than once; keep a single \`$${name}\` row`)
      }
    }
    const expected = new Set(publicSkills)
    for (const name of expected) {
      if (!counts.has(name)) {
        issues.push(`quick reference table is missing skill ${name}; add a \`$${name}\` row`)
      }
    }
    for (const name of counts.keys()) {
      if (!expected.has(name)) {
        issues.push(`quick reference table has unknown skill ${name}; remove the row or use the discovered name`)
      }
    }
  }
  return issues
}
