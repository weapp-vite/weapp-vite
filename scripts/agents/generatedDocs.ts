import fs from 'node:fs'
import { discoverPackageSkills } from '../../skills/scripts/package-skills.mjs'

export const CLAUDE_SKILLS_FILE = 'CLAUDE.md'
export const SKILLS_GUIDE_FILE = 'website/guide/skills.md'

type Markers = readonly [string, string]

const BLOCKS = {
  claude: ['<!-- package-skills:start -->', '<!-- package-skills:end -->'],
  guide: ['<!-- package-install-table:start -->', '<!-- package-install-table:end -->'],
} as const satisfies Record<string, Markers>

interface PackageSkillOwner {
  name: string
  directory: string
  skills: string[]
}

/** 与 AGENTS 的 `{{ PACKAGE_SKILLS }}` 共用 discovery 输出与顺序，避免两份手工清单。 */
export function renderPackageSkillList(packages: PackageSkillOwner[]) {
  return packages
    .map(pkg => `- \`${pkg.directory}/skills/\`: ${pkg.skills.map(skill => `\`${skill}\``).join(', ')}`)
    .join('\n')
}

/** 随依赖安装表完全来自 discovery，新增包技能不再手写表格行。 */
export function renderInstallTable(packages: PackageSkillOwner[]) {
  return [
    '| 直接依赖包 | 随包 skills |',
    '| --- | --- |',
    ...packages.map(pkg => `| \`${pkg.name}\` | ${pkg.skills.map(skill => `\`${skill}\``).join('、')} |`),
  ].join('\n')
}

/** 只替换标记块内容；缺少标记说明结构漂移，直接报错而不是猜测位置。 */
export function replaceGeneratedBlock(file: string, content: string, [startMarker, endMarker]: Markers, block: string) {
  const start = content.indexOf(startMarker)
  const end = content.indexOf(endMarker)
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`${file} is missing the generated block markers`)
  }
  return `${content.slice(0, start + startMarker.length)}\n${block}\n${content.slice(end)}`
}

async function expectedDocument(file: string, markers: Markers, render: (packages: PackageSkillOwner[]) => string) {
  const content = fs.readFileSync(file, 'utf8')
  return replaceGeneratedBlock(file, content, markers, render(await discoverPackageSkills()))
}

export async function expectedClaudeSkillsDocument() {
  return expectedDocument(CLAUDE_SKILLS_FILE, BLOCKS.claude, renderPackageSkillList)
}

export async function expectedSkillsGuideDocument() {
  return expectedDocument(SKILLS_GUIDE_FILE, BLOCKS.guide, renderInstallTable)
}
