import { defineProject } from 'vitest/config'

export default defineProject({
  root: import.meta.dirname,
  test: {
    name: 'wevu-graphics-games',
    include: ['scripts/*.test.mjs'],
  },
})
