import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    group: './src/group.ts',
    injection: './src/injection.ts',
    register: './src/register.ts',
    registrations: './src/registrations.ts',
    core: './src/core.ts',
    diagnostics: './src/diagnostics.ts',
    auto: './src/auto.ts',
    vite: './src/vite/index.ts',
    platform: './src/platform/index.ts',
  },
  // 保留直接指向 .vue 的具名重导出，让小程序编译器在加载 JS 前识别组件。
  copy: [{ from: './src/index.mjs', to: './dist' }],
  format: ['esm'],
  target: 'es2018',
  dts: true,
  clean: false,
  minify: true,
  hash: false,
  unbundle: true,
  external: [/\.vue$/],
  deps: {
    resolveDepSubpath: true,
  },
  sourcemap: true,
})
