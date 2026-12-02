/**
 * 从触发回归清单派生评分脚本的用例清单：预期 skill、主用例分组、边界与冲突集合。
 * 清单是唯一事实源，新增 skill 只需改清单正文。
 */
const SECTION_REGEX = /^### (\w+)\. (.+)$/u
const ITEM_REGEX = /^(\d+)\. (边界提问|提问)：(.*)$/u
const EXPECTED_SKILL_REGEX = /^\s+预期主? skill：`([^`]+)`$/u
const H2_REGEX = /^## (.+)$/u
const DEFINITION_SECTIONS = new Set(['用例清单', '近期能力边界用例'])
const CONFLICT_SECTION = '冲突场景回归'
const ACCEPTANCE_SECTION = '验收场景新增用例'
const ID_REGEX = /^[A-Z]+\d+$/u

function splitCells(line) {
  return line.split('|').map(cell => cell.trim())
}

/** 保留分组在清单中的首次出现顺序，输出与人类阅读顺序一致。 */
function addMainCase(mainSkillCases, group, id) {
  const list = mainSkillCases[group] ?? (mainSkillCases[group] = [])
  if (!list.includes(id)) {
    list.push(id)
  }
}

function register(cases, id, expectedSkill, kind, mainGroup, question) {
  if (!ID_REGEX.test(id)) {
    throw new Error(`Invalid trigger regression case id: ${id}`)
  }
  const existing = cases.expectedById[id]
  if (existing) {
    if (existing.expectedSkill !== expectedSkill || existing.kind !== kind) {
      throw new Error(`Conflicting definitions for trigger regression case ${id}`)
    }
  }
  else {
    cases.expectedById[id] = { expectedSkill, kind, question }
    cases.kinds[kind].add(id)
  }
  if (kind === 'main') {
    addMainCase(cases.mainSkillCases, mainGroup, id)
  }
}

/**
 * 解析清单正文：主/边界用例按 `### <字母>. <skill>` 分节，冲突用例取 `预期主 skill`，
 * 验收表按备注列区分主、边界和冲突。评分结果由单独的结果表提供，不在此解析。
 */
export function parseTriggerRegressionCases(markdown) {
  const kinds = { main: new Set(), boundary: new Set(), conflict: new Set() }
  const cases = { expectedById: {}, mainSkillCases: {}, kinds }
  let h2 = ''
  let section = null
  let pendingItem = null
  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.replace(/\r$/u, '')
    const heading = H2_REGEX.exec(line)
    if (heading) {
      h2 = heading[1].trim()
      section = null
      continue
    }
    const subSection = SECTION_REGEX.exec(line)
    if (subSection) {
      section = DEFINITION_SECTIONS.has(h2) ? { letter: subSection[1], group: subSection[2].split('（')[0].trim() } : null
      continue
    }
    const item = ITEM_REGEX.exec(line)
    if (item && (section || h2 === CONFLICT_SECTION)) {
      pendingItem = {
        id: `${section?.letter ?? 'X'}${item[1]}`,
        kind: item[2] === '边界提问' ? 'boundary' : (section ? 'main' : 'conflict'),
        group: section?.group,
        question: item[3].trim(),
      }
      continue
    }
    if (pendingItem) {
      const expected = EXPECTED_SKILL_REGEX.exec(line)
      if (expected) {
        register(cases, pendingItem.id, expected[1], pendingItem.kind, pendingItem.group ?? expected[1], pendingItem.question)
        pendingItem = null
      }
      continue
    }
    if (!line.startsWith('|') || h2 !== ACCEPTANCE_SECTION) {
      continue
    }
    const cells = splitCells(line)
    if (cells.length !== 7) {
      continue
    }
    const [id, question, expectedSkill, note] = [cells[1], cells[2], cells[3], cells[5]]
    if (ID_REGEX.test(id) && expectedSkill) {
      const kind = note === '边界' ? 'boundary' : (note === '冲突' ? 'conflict' : 'main')
      register(cases, id, expectedSkill, kind, expectedSkill, question)
    }
  }
  if (pendingItem) {
    throw new Error(`Trigger regression case ${pendingItem.id} is missing its expected skill line`)
  }
  return cases
}
