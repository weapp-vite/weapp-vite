import { existsSync } from 'node:fs'
import { glob } from 'node:fs/promises'
import path from 'node:path'
import { CI_SUITE_GLOBS } from './testSuites.ts'

export const ROOT_REPOSITORY_TEST_GLOBS = ['scripts/**/*.test.ts', 'integrations/shared-hmr-tailwind/**/*.test.ts']
export const SCRIPT_TEST_GLOBS = ['scripts/**/*.test.mjs', 'scripts/**/*.test.ts']

/** 真实外部子进程夹具独占串行分组，避免与其他项目争用启动和执行资源。 */
export const REPOSITORY_SUBPROCESS_TEST_FILES = [
  'scripts/release/check-changeset-frontmatter.test.ts',
  'scripts/verification/build.test.ts',
  'scripts/verification/changes.test.ts',
  'scripts/verification/prePush/snapshot.test.ts',
  'scripts/verifyVitePlusTemplates/publicTypes.test.ts',
]

/** 受管测试自行取得机器租约并启动真实资源，分类不改变完整入口的发现范围。 */
const MANAGED_SCRIPT_TESTS = new Set([
  'scripts/dependencyContracts/vite.test.ts',
  'scripts/performanceGate/devShutdown.integration.test.ts',
])

/** 根入口与独立工具入口共用发现规则，补集和并集都按真实文件去重。 */
export async function scriptTestInventory(root: string): Promise<{ all: string[], root: Set<string>, managed: Set<string> }> {
  const all: string[] = []
  for await (const file of glob(SCRIPT_TEST_GLOBS, { cwd: root, exclude: ['**/node_modules/**', '**/.git/**'] })) {
    all.push(file.replaceAll('\\', '/'))
  }
  return {
    all: [...new Set(all)].sort(),
    root: new Set(all.filter(file => ROOT_REPOSITORY_TEST_GLOBS.some(pattern => path.posix.matchesGlob(file, pattern)))),
    managed: new Set(all.filter(file => MANAGED_SCRIPT_TESTS.has(file))),
  }
}

/** 工作流清单按 pr-actions 套件目录发现；存在工具目录却没有任何契约说明归属或 glob 已失效。 */
export async function workflowContractInventory(root: string, inventory: string[]): Promise<string[]> {
  const discovered = new Set<string>()
  for await (const file of glob([...CI_SUITE_GLOBS['pr-actions']], { cwd: root, exclude: ['**/node_modules/**', '**/.git/**'] })) {
    discovered.add(file.replaceAll('\\', '/'))
  }
  const owned = inventory.filter(file => discovered.has(file))
  if (!owned.length && existsSync(path.join(root, 'scripts'))) {
    throw new Error('pr-actions 套件目录没有发现任何契约测试，请检查套件目录归属')
  }
  return owned
}
