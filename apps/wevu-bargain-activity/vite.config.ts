import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  build: { outDir: 'dist/weapp' },
  weapp: {
    srcRoot: 'src',
    web: {
      vite: { build: { outDir: 'dist/web' } },
    },
  },
})
