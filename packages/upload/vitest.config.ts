import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    // 上传生命周期用例会拉起真实子进程，文件并行会挤压彼此的超时预算。
    fileParallelism: false,
  },
})
