import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: './src/index.ts',
    core: './src/core.ts',
    diagnostics: './src/diagnostics.ts',
    auto: './src/auto.ts',
    vite: './src/vite/index.ts',
    platform: './src/platform/index.ts',
  },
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
