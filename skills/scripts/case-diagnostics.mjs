/**
 * 把维护用例契约错误翻译成可执行的修复提示：指出缺失的技能、出错的 case 与期望依赖。
 */
const CASE_INDEX_REGEX = /^\$\.cases\[(\d+)\]/

export function describeCaseIssues(issues, catalog, distributionPackages) {
  const ownerBySkill = new Map()
  for (const [owner, config] of Object.entries(distributionPackages ?? {})) {
    for (const skill of Array.isArray(config?.skills) ? config.skills : []) {
      ownerBySkill.set(skill, owner)
    }
  }
  const cases = Array.isArray(catalog?.cases) ? catalog.cases : []
  const lines = []
  if (Array.isArray(catalog?.cases)) {
    const covered = new Set(cases.map(item => item?.skill).filter(skill => typeof skill === 'string'))
    for (const skill of ownerBySkill.keys()) {
      if (!covered.has(skill)) {
        lines.push(`skill ${skill} is missing a validation case in maintainers/skillValidation/cases.json`)
      }
    }
  }
  for (const issue of issues) {
    if (issue.code === 'case.missing-skill') {
      continue
    }
    const match = CASE_INDEX_REGEX.exec(issue.path ?? '')
    const item = match ? cases[Number(match[1])] : undefined
    const id = typeof item?.id === 'string' ? item.id : `#${match?.[1] ?? '?'}`
    if (issue.code === 'case.skill') {
      lines.push(`case ${id} must reference a discovered package skill exactly once (found ${String(item?.skill)})`)
      continue
    }
    if (issue.code === 'case.dependencies') {
      lines.push(`case ${id} dependencies must be exactly ["${ownerBySkill.get(item?.skill) ?? 'unknown-owner'}"]`)
      continue
    }
    lines.push(`${match ? `case ${id}` : (issue.path ?? '$')}: ${issue.code}`)
  }
  return lines
}
