import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    'index': 'src/index.ts',
    'precompiled': 'src/precompiled.ts',
    'precompiledRuntime': 'src/precompiledRuntime.ts',
    'precompile/index': 'src/precompile/index.ts',
    'precompile/catalog/runtime': 'src/precompile/catalog/runtime.ts',
    'precompile/core/runtimeJson': 'src/precompile/core/runtimeJson.ts',
    'precompile/core/schemaRuntime': 'src/precompile/core/schemaRuntime.ts',
  },
  format: ['esm'],
  target: 'es2018',
  dts: true,
  clean: true,
  minify: true,
  hash: false,
  root: 'src',
  unbundle: true,
  deps: {
    neverBundle: [/^@wevu\/a2ui-precompiled\//],
    resolveDepSubpath: true,
  },
  sourcemap: true,
})
