import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: '@wevu/pixijs',
    include: ['src/**/*.test.ts'],
    globals: true,
  },
})
