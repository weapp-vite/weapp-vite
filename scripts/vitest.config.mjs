import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { DEV_PROCESS_CLEANUP_HOOK_TIMEOUT_MS } from '../e2e/utils/devProcessCleanup/shutdown.ts'
import { CI_SUITE_GLOBS } from './verification/testSuites.ts'
import { SCRIPT_TEST_GLOBS } from './verification/toolTests.ts'
import { localReporters, localTestPolicy } from './verificationBenchmark/localReporterConfig.mjs'

/** 门禁套件按目录选择；`repo-scripts` 承接其余文件与验证计划传入的显式过滤，且不与套件项目重复执行。 */
const suiteGlobs = [...new Set(Object.values(CI_SUITE_GLOBS).flat())]
const projects = [
  { test: { name: 'repo-scripts', include: SCRIPT_TEST_GLOBS, exclude: suiteGlobs } },
  ...Object.entries(CI_SUITE_GLOBS).map(([name, include]) => ({
    test: { name, include: [...include] },
  })),
]

export default defineConfig({
  // 工具契约只需剥离类型，不能要求无关 app 先生成受管 tsconfig。
  oxc: { tsconfig: false },
  plugins: [{
    name: 'scripts:published-node-conditions',
    config: {
      order: 'post',
      handler(config) {
        // 覆盖 Vitest 合并后的默认条件，按原生 Node 加载发布产物。
        config.environments.ssr.resolve.conditions = ['node']
      },
    },
  }],
  test: {
    reporters: localReporters(),
    ...localTestPolicy(),
    setupFiles: [path.resolve(import.meta.dirname, '../e2e/vitest.e2e.dev-process.setup.ts')],
    hookTimeout: DEV_PROCESS_CLEANUP_HOOK_TIMEOUT_MS,
    environment: 'node',
    projects,
  },
})
