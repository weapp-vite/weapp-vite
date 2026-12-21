import { cp, mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../..')
const E2E_APP_ID = 'wxb3d842a4a7e3440d'

export async function createIssue1082Project() {
  const parent = path.join(ROOT, '.tmp/e2e-projects')
  await mkdir(parent, { recursive: true })
  const project = await mkdtemp(path.join(parent, 'issue-1082-'))
  await cp(path.join(ROOT, 'e2e-apps/github-issues/fixtures/issue-1082-confirmation'), project, { recursive: true })
  const projectConfigPath = path.join(project, 'project.config.json')
  const projectConfig = JSON.parse(await readFile(projectConfigPath, 'utf8')) as { appid: string }
  projectConfig.appid = E2E_APP_ID
  await writeFile(projectConfigPath, `${JSON.stringify(projectConfig, null, 2)}\n`)
  await mkdir(path.join(project, 'node_modules'))
  // 避免 Windows 穿过整目录 junction 后再次解析 pnpm 的包链接。
  for (const [name, relative] of [['weapp-vite', 'packages/weapp-vite'], ['wevu', 'packages-runtime/wevu']] as const) {
    await symlink(await realpath(path.join(ROOT, relative)), path.join(project, 'node_modules', name), 'junction')
  }
  return project
}
