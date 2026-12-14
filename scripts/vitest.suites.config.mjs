import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { DEV_PROCESS_CLEANUP_HOOK_TIMEOUT_MS } from '../e2e/utils/devProcessCleanup/shutdown.ts'
import { CI_SUITE_GLOBS } from './verification/testSuites.ts'
import { localReporters, localTestPolicy } from './verificationBenchmark/localReporterConfig.mjs'

/** 具名门禁套件按目录归属拆分项目；通用入口仍由 `vitest.config.mjs` 单独声明。 */
const projects = Object.entries(CI_SUITE_GLOBS).map(([name, include]) => ({
  test: { name, include: [...include] },
}))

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
