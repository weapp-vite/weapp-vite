import fs from 'node:fs'
import { discoverPackageSkills } from '../../skills/scripts/package-skills.mjs'

export const SKILLS_GUIDE_FILE = 'website/guide/skills.md'

type Markers = readonly [string, string]

const INSTALL_TABLE_MARKERS: Markers = ['<!-- package-install-table:start -->', '<!-- package-install-table:end -->']

interface PackageSkillOwner {
  name: string
  directory: string
  skills: string[]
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

export async function expectedSkillsGuideDocument() {
  const content = fs.readFileSync(SKILLS_GUIDE_FILE, 'utf8')
  return replaceGeneratedBlock(SKILLS_GUIDE_FILE, content, INSTALL_TABLE_MARKERS, renderInstallTable(await discoverPackageSkills()))
}
