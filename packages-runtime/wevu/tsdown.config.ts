import { defineConfig } from 'tsdown'

const entry = {
  'index': './src/index.ts',
  'native-dom': './src/nativeDom/index.ts',
  'compiler': './src/compiler',
  'internal-reactivity': './src/internal-reactivity',
  'internal-runtime': './src/internal-runtime',
  'internal-template': './src/internal-template',
  'store': './src/store/index.ts',
  'api': './src/api',
  'api/vitest': './src/apiVitest',
  'api/vitest/setup': './src/apiVitestSetup',
  'fetch': './src/fetch',
  'router': './src/router',
  'router/auto-routes': './src/router/auto-routes',
  'web-apis': './src/web-apis',
  'vue-demi': './src/vue-demi',
}

const declarationEntry = {
  ...entry,
  'config': './src/config/index.ts',
  'types': './src/types/index.ts',
  'jsx-runtime': './src/jsx-runtime',
  'weapp/jsx-runtime': './src/weapp/jsx-runtime',
  'alipay/jsx-runtime': './src/alipay/jsx-runtime',
  'tt/jsx-runtime': './src/tt/jsx-runtime',
  'miniprogram/jsx-runtime': './src/miniprogram/jsx-runtime',
}

export default defineConfig([
  {
    entry: declarationEntry,
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    format: ['esm'],
    // 发布 ESM 保留平台宏的可选链，最终应用构建再按宿主 target 降级。
    target: 'es2020',
    dts: true,
    // dts: {
    //   compilerOptions: {
    //     declarationMap: true,
    //   },
    //   sourcemap: true,
    // },
    clean: true,
    minify: true,
    hash: false,
    unbundle: true,
    deps: {
      resolveDepSubpath: true,
    },
    sourcemap: false,
    failOnWarn: false,
    checks: {
      pluginTimings: false,
    },
  },
  {
    entry: {
      ...entry,
      // 将平台全局访问与通用探测拆开，避免已知平台保留整套探测逻辑。
      'platform-globals': './src/runtime/platform/globals.ts',
      'platform-alipay': './src/runtime/register/component/alipayRegistration.ts',
      'platform-generic': './src/runtime/platform/generic.ts',
    },
    define: { 'process.env.NODE_ENV': JSON.stringify('development') },
    outDir: './dist/dev',
    format: ['esm'],
    target: 'es2020',
    dts: false,
    clean: false,
    minify: false,
    hash: false,
    // 开发入口共享模块并保留源码映射，生产入口继续按文件发布以支持精细裁剪。
    unbundle: false,
    outputOptions: {
      chunkFileNames(chunk) {
        const ids = chunk.moduleIds.map(id => id.replaceAll('\\', '/'))
        if (ids.some(id => id.endsWith('/runtime/register/component/alipayRegistration.ts'))) {
          return 'runtime/register/component/alipayRegistration.mjs'
        }
        if (ids.some(id => id.endsWith('/runtime/platform/generic.ts'))) {
          return 'runtime/platform/generic.mjs'
        }
        if (ids.some(id => id.endsWith('/runtime/template.ts'))) {
          return 'runtime/template.mjs'
        }
        if (ids.some(id => id.includes('/src/reactivity/') || id.endsWith('/src/utils.ts'))) {
          return 'reactivity/[name].mjs'
        }
        return '[name].mjs'
      },
    },
    deps: {
      resolveDepSubpath: true,
    },
    sourcemap: true,
    failOnWarn: false,
    checks: {
      pluginTimings: false,
    },
  },
])
