/**
 * CI policy 测试套件的目录归属。
 *
 * 套件成员只按目录 glob 发现：新增契约测试放置到对应目录即可进入门禁，
 * 不需要在 package.json 或验证清单里补文件名。`pr-actions` 与 `release`
 * 共享的 workflow 契约放在 `scripts/workflow-contracts/`，由两个套件同时收录；
 * 因此这些共享契约必须保持只读、可重复执行，且任一套件 glob 都必须命中真实文件。
 */
export const SHARED_CONTRACT_GLOB = 'scripts/workflow-contracts/**/*.test.ts'

export const CI_SUITE_GLOBS = {
  'release': [
    'scripts/release/**/*.test.{ts,mjs}',
    'scripts/repoctlReleaseDeadline/**/*.test.ts',
    'scripts/publicTypeTestCoverage/**/*.test.ts',
    'scripts/autoChangeset/**/*.test.mjs',
    'scripts/docs/**/*.test.mjs',
    'scripts/releaseIntent/**/*.test.ts',
    SHARED_CONTRACT_GLOB,
  ],
  'pr-actions': [
    'scripts/pr-actions/**/*.test.{ts,mjs}',
    'scripts/performanceGate/**/*.test.{ts,mjs}',
    'scripts/prAdmission/**/*.test.mjs',
    'scripts/nodeSupport/**/*.test.mjs',
    'scripts/consumerBatches/**/*.test.mjs',
    'scripts/refresh-deepwiki/**/*.test.ts',
    SHARED_CONTRACT_GLOB,
  ],
  'repository-policy': [
    'scripts/repository-policy/**/*.test.mjs',
  ],
} as const
