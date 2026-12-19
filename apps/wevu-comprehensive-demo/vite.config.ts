import { wevuECharts } from '@wevu/echarts/vite'
import { defineConfig } from 'weapp-vite'
import { TDesignResolver, VantResolver } from 'weapp-vite/auto-import-components/resolvers'

export default defineConfig(({ mode }) => ({
  build: {
    minify: mode === 'production',
    rolldownOptions: {
      output: {
        codeSplitting: {
          // 仅将引擎和注册助手放在一起，避免异步入口为了加载 core 而执行趋势页的交互模块。
          groups: [{
            name: 'pages/echarts/engine',
            test: /node_modules\/(?:echarts|zrender)\/|\/(?:@wevu|packages-runtime)\/echarts\/dist\/core\.mjs$/,
            minShareCount: 2,
            priority: 10,
          }, {
            // 趋势与 AED 页面共用的注册逻辑依赖引擎，不能提到主包，也不属于纯异步入口。
            name: 'pages/echarts/register',
            test: /\/(?:@wevu|packages-runtime)\/echarts\/dist\/register\.mjs$/,
            minShareCount: 2,
            // 先让框架的共享 vendor 分组认领主包画布也要读取的默认引擎引用。
            priority: 1,
          }],
        },
      },
    },
  },
  plugins: [
    wevuECharts(),
    {
      name: 'check-chart-engine-boundary',
      apply: 'build',
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || /^pages\/(?:echarts|chart-gallery)\//.test(chunk.fileName)) {
            continue
          }
          for (const id of chunk.moduleIds) {
            if (/\/node_modules\/(?:echarts|zrender)\//.test(id) && chunk.modules[id]?.renderedLength) {
              this.error(`图表引擎不应进入 ${chunk.fileName}：${id}`)
            }
          }
        }
      },
    },
  ],
  weapp: {
    srcRoot: 'src', // 源代码目录
    chunks: {
      dynamicImports: 'native',
    },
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
