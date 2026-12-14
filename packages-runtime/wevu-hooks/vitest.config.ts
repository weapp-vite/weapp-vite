import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: '@wevu/hooks',
    include: ['src/**/*.test.ts'],
    globals: true,
  },
})
