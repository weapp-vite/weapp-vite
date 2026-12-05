import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    platform: 'weapp',
    srcRoot: 'src',
    vue: { enable: true },
  },
})
