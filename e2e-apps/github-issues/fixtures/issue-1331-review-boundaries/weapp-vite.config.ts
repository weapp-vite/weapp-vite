import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  build: { outDir: 'dist', minify: false },
  weapp: {
    srcRoot: 'src',
    platform: 'weapp',
    vue: { enable: true },
    multiPlatform: {
      projectConfigs: {
        weapp: {
          appid: 'wxb3d842a4a7e3440d',
          projectname: 'initial-props-review',
          compileType: 'miniprogram',
          libVersion: '3.17.4',
          setting: { es6: true },
        },
      },
    },
  },
})
