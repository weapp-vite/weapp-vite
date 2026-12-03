import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    srcRoot: 'src',
    react: { renderMode: 'dynamic' },
  },
})
