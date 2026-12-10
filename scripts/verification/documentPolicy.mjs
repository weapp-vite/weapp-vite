/** 仅根贡献、代理约定、仓库文档和 skill 专属内容属于独立轻量校验；包文档和生成规则继续交给所属检查。 */
export function isRootPolicyDocument(file) {
  return typeof file === 'string' && (/^(?:docs\/.+\.md|CODE_OF_CONDUCT\.md|SECURITY\.md|CONTRIBUTING\.md|AGENTS(?:\.local)?\.md|CLAUDE\.md|README(?:[.-][\w-]+)?\.md|LICENSE(?:\.md|\.txt)?)$/u.test(file))
}

export const DOCUMENT_CONTRACTS = {
  agents: 'agents:check',
  skills: 'skills:check',
  changeset: 'check:publishable-workspace-changeset',
  seo: 'seo:quality:strict',
}

const PACKAGE_SKILL_PATH = /^(?:apps|packages|packages-private|packages-runtime|e2e-apps|templates|benchmarks|mpcore\/(?:packages|demos)|@weapp-core|extensions)\/[^/]+\/skills\//u
const PUBLIC_SKILL_CONTRACT_FILES = new Set([
  'packages/create-weapp-vite/src/agents.ts',
  'website/.vitepress/components/AiLearningPage.vue',
  'website/guide/ai-workflows.md',
  'website/guide/ai.md',
  'website/guide/skills.md',
  'website/packages/create-weapp-vite.md',
])
const SKILL_WEBSITE_DOCUMENT = /^website\/(?:guide\/(?:ai|ai-workflows|skills)\.md|packages\/[^/]+\.md|\.vitepress\/components\/AiLearningPage\.vue)$/u
const SKILL_TOOLING = /^skills\/scripts\//u

/** skill 新增或调整只影响技能正文、触发回归、发布说明与 skill 文档，不触及构建产物；`skills/scripts/` 是被生成器和单测引用的代码，保留完整验证。 */
export function isSkillOnlyFile(file) {
  return typeof file === 'string' && (/^(?:\.changeset\/|maintainers\/skillValidation\/|maintainers\/skills\/)/u.test(file)
    || (file.startsWith('skills/') && !SKILL_TOOLING.test(file))
    || PACKAGE_SKILL_PATH.test(file) || SKILL_WEBSITE_DOCUMENT.test(file))
}

/** 生成目标与规则输入共享最小契约；删除和重命名旧端点也必须参与选择。 */
export function requiredDocumentContracts(files) {
  const checks = new Set()
  for (const file of files) {
    if (/(?:^|\/)AGENTS\.md$/u.test(file) || file === 'CLAUDE.md' || file.startsWith('scripts/agents/')
      || file === 'packages/create-weapp-vite/src/generated/agents.ts') {
      checks.add('agents')
    }
    if (PUBLIC_SKILL_CONTRACT_FILES.has(file) || file.startsWith('skills/') || PACKAGE_SKILL_PATH.test(file)
      || file.startsWith('maintainers/skillValidation/') || file.startsWith('scripts/skillValidation/')) {
      checks.add('skills')
    }
  }
  return Object.keys(DOCUMENT_CONTRACTS).filter(check => checks.has(check))
}

/** 轻量 PR 只为可发布的包技能内容和 skill 文档追加发布说明与质量门禁。 */
export function requiredLightweightContracts(files) {
  const checks = new Set(requiredDocumentContracts(files))
  if (files.some(file => PACKAGE_SKILL_PATH.test(file))) {
    checks.add('changeset')
  }
  if (files.some(file => file.startsWith('website/'))) {
    checks.add('seo')
  }
  return Object.keys(DOCUMENT_CONTRACTS).filter(check => checks.has(check))
}

/** 重命名两端均须属于轻量路径，技能 owner 的清单只在同轮改动其 skills 目录时放行；缺失清单、未知输入和分页截断均保守处理。 */
export function lightweightChanges(files) {
  if (!Array.isArray(files) || !files.length || files.length >= 3000) {
    return null
  }
  const skillOwners = [...new Set(files.flatMap(file => /^(.*)\/skills\//u.exec(file?.filename ?? '')?.slice(1) ?? []))]
  const accepted = file => isRootPolicyDocument(file) || isSkillOnlyFile(file) || skillOwners.some(owner => file === `${owner}/package.json`)
  if (files.some(file => !['added', 'modified', 'removed', 'renamed', 'copied', 'changed'].includes(file.status)
    || !accepted(file.filename)
    || (file.status === 'renamed' && !file.previous_filename)
    || (file.previous_filename !== undefined && !accepted(file.previous_filename)))) {
    return null
  }
  return [...new Set(files.filter(file => file.status !== 'removed').map(file => file.filename))].sort()
}
