import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { catalog } from './src/catalog'

const root = import.meta.dirname
const mode = process.env.A2UI_SIZE_MODE === 'precompiled' ? 'precompiled' : 'stock'
const nodeModules = resolve(root, '../../../..', 'node_modules')
const dependencyRoots = {
  '@a2ui/web_core': process.env.A2UI_SIZE_SMOKE_CORE_ROOT ?? resolve(nodeModules, '@a2ui/web_core'),
  '@wevu/web-apis': process.env.A2UI_SIZE_SMOKE_WEB_APIS_ROOT ?? resolve(nodeModules, '@wevu/web-apis'),
  'wevu': process.env.A2UI_SIZE_SMOKE_WEVU_ROOT ?? resolve(nodeModules, 'wevu'),
}

function packageAliases(name: string) {
  const packageRoot = dependencyRoots[name as keyof typeof dependencyRoots]
  const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as {
    exports: Record<string, string | { import?: string, default?: string }>
  }
  function importTarget(target: string | Record<string, unknown>): string | undefined {
    if (typeof target === 'string') {
      return target
    }
    for (const key of ['import', 'default', 'development']) {
      const candidate = target[key]
      if (typeof candidate === 'string') {
        return candidate
      }
      if (candidate && typeof candidate === 'object') {
        const nested = importTarget(candidate as Record<string, unknown>)
        if (nested) {
          return nested
        }
      }
    }
  }
  return Object.entries(manifest.exports).sort(([left], [right]) => right.length - left.length).flatMap(([subpath, target]) => {
    const entry = importTarget(target as string | Record<string, unknown>)
    return entry
      ? [{ find: subpath === '.' ? name : `${name}/${subpath.slice(2)}`, replacement: resolve(packageRoot, entry) }]
      : []
  })
}
const prepared = mode === 'precompiled'
  ? await (await import('@wevu/a2ui/precompile')).precompileA2ui({
      catalogs: [catalog],
      subpackageRoot: 'pages/a2ui',
    })
  : undefined
const runtimeGuard = {
  name: 'a2ui-size-smoke-runtime-guard',
  generateBundle(_options: unknown, bundle: Record<string, { type: string, modules?: Record<string, unknown> }>) {
    if (mode !== 'precompiled') {
      return
    }
    const forbidden = Object.values(bundle)
      .filter(item => item.type === 'chunk')
      .flatMap(item => Object.keys(item.modules ?? {}))
      .filter(id => /node_modules[/\\]zod[/\\]|zod-to-json-schema/.test(id))
    if (forbidden.length > 0) {
      throw new Error(`Precompiled A2UI runtime includes schema tooling: ${forbidden.join(', ')}`)
    }
  },
}

export default {
  root,
  plugins: prepared ? [prepared.plugin, runtimeGuard] : [],
  resolve: {
    alias: [
      { find: '@fixture/session', replacement: resolve(root, `src/session-${mode}.ts`) },
      ...(mode === 'stock' ? packageAliases('@a2ui/web_core') : []),
      ...packageAliases('@wevu/web-apis'),
      ...packageAliases('wevu'),
    ],
  },
  build: {
    outDir: resolve(root, '.tmp', mode, 'dist'),
    minify: 'esbuild',
    target: 'es2018',
    rolldownOptions: {
      ...(prepared ? { preserveEntrySignatures: 'allow-extension' as const } : {}),
      output: {
        codeSplitting: {
          groups: prepared ? [prepared.chunkGroup] : [],
        },
      },
    },
  },
  weapp: {
    srcRoot: 'src',
    platform: 'weapp',
    autoImportComponents: false,
    mcp: { enabled: false },
  },
}
