import { defineConfig } from 'tsdown'

const entry = {
  index: './src/index.ts',
  renderer: './src/renderer.ts',
  components: './src/components.ts',
  types: './src/types.ts',
}

export default defineConfig([
  {
    entry,
    format: ['esm'],
    target: 'es2018',
    dts: true,
    // 声明打包会移除源码中的三斜线引用，消费者需要它解析 WechatMiniprogram。
    banner: { dts: '/// <reference types="miniprogram-api-typings" />' },
    clean: true,
    minify: true,
    hash: false,
    unbundle: true,
    deps: {
      resolveDepSubpath: true,
    },
    sourcemap: false,
    failOnWarn: false,
  },
  {
    entry,
    outDir: './dist/dev',
    format: ['esm'],
    target: 'es2018',
    dts: false,
    clean: false,
    minify: false,
    hash: false,
    unbundle: true,
    deps: {
      resolveDepSubpath: true,
    },
    sourcemap: true,
    failOnWarn: false,
  },
])
