import { wevuECharts } from '@wevu/echarts/vite'
import { defineConfig } from 'weapp-vite'
import { TDesignResolver, VantResolver } from 'weapp-vite/auto-import-components/resolvers'

export default defineConfig(({ mode }) => ({
  build: {
    minify: mode === 'production',
  },
  plugins: [wevuECharts()],
  weapp: {
    srcRoot: 'src', // 源代码目录
    npm: {
      pruneUnusedFiles: true,
      subPackages: {
        'pages/ui-tdesign/components': {
          dependencies: ['tdesign-miniprogram'],
        },
      },
    },
    routeRules: {
      '/layouts/route-rules-demo': {
        appLayout: {
          name: 'admin',
          props: {
            sidebar: true,
            title: 'Route Rules',
          },
        },
      },
    },
    hmr: {
      sharedChunks: 'auto',
      logLevel: 'verbose',
      profileJson: true,
    },
    autoImportComponents: {
      resolvers: [
        VantResolver(),
        TDesignResolver(),
      ],
      output: true,
      typedComponents: true,
      vueComponents: true,
    },
  },
  // weapp-vite 内置的 Vue 支持会自动处理 .vue 文件，不需要额外插件
}))
