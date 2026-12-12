import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'index': './src/index.ts',
    'upload-worker': './src/worker.ts',
  },
  dts: true,
  clean: true,
  format: ['esm'],
  outExtensions() {
    return {
      js: '.mjs',
    }
  },
  target: 'node20',
  failOnWarn: false,
  deps: {
    onlyBundle: false,
    resolveDepSubpath: true,
  },
})
