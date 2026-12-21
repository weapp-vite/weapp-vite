import { defineConfig } from 'weapp-vite/config'

export default defineConfig(({ mode }) => ({
  build: { outDir: `dist/${mode}` },
  weapp: {
    platform: 'weapp',
    srcRoot: 'src',
    vue: { enable: false },
    multiPlatform: {
      projectConfigs: {
        weapp: {
          appid: 'wxb3d842a4a7e3440d',
          projectname: `issue-1476-wxs-identifiers-${mode}`,
          compileType: 'miniprogram',
          libVersion: '3.17.4',
          setting: { es6: false, minifyWXML: false },
        },
      },
    },
  },
}))
