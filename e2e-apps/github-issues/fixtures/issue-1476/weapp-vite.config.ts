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
          appid: 'wx6ffee4673b257014',
          projectname: `issue-1476-wxs-identifiers-${mode}`,
          compileType: 'miniprogram',
          libVersion: '3.17.4',
          setting: { es6: false, minifyWXML: false },
        },
      },
    },
  },
}))
