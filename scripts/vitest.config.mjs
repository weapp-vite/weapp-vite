import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { DEV_PROCESS_CLEANUP_HOOK_TIMEOUT_MS } from '../e2e/utils/devProcessCleanup/shutdown.ts'
import { SCRIPT_TEST_GLOBS } from './verification/toolTests.ts'
import { localReporters, localTestPolicy } from './verificationBenchmark/localReporterConfig.mjs'

/**
 * 通用脚本入口：保持单项目，验证计划传入的位置参数与 `--exclude` 才能按 CLI 语义生效。
 * 具名门禁套件（`test:release` 等）使用 `vitest.suites.config.mjs` 的独立项目。
 */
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
    include: SCRIPT_TEST_GLOBS,
  },
})
