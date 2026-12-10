import type { A2uiPrecompiledBuild } from './index.ts'
import { readFile } from 'node:fs/promises'
import { posix, resolve } from 'node:path'
import { transformCoreSource } from './core/transform.ts'

const virtualPrefix = '\0wevu-a2ui-precompiled:'
const sourcePrefix = '@wevu/a2ui-precompiled/'

const coreEntries: Readonly<Partial<Record<string, string>>> = {
  '@a2ui/web_core/catalog': 'src/catalog/index.js',
  '@a2ui/web_core/errors': 'src/errors.js',
  '@a2ui/web_core/expressions': 'src/expressions/index.js',
  '@a2ui/web_core/processing': 'src/processing/index.js',
  '@a2ui/web_core/reactivity': 'src/reactivity/index.js',
  '@a2ui/web_core/resolution': 'src/resolution/index.js',
  // 标准函数仅使用此入口导出的正则分析器。
  '@a2ui/web_core/v1_0': 'src/common/regex_subset.js',
}

const runtimeEntries: Readonly<Partial<Record<string, string>>> = {
  'catalog-runtime': 'precompile/catalog/runtime.mjs',
  'runtime-json': 'precompile/core/runtimeJson.mjs',
  'schema-runtime': 'precompile/core/schemaRuntime.mjs',
}

interface PreparedBuild {
  coreRoot: string
  runtimeRoot: string
  subpackageRoot?: string
  modules: Readonly<Record<string, string>>
}

function getModule(id: string | undefined) {
  return id?.startsWith(virtualPrefix) ? id.slice(virtualPrefix.length) : undefined
}

function toId(name: string) {
  return virtualPrefix + name
}

export function createPrecompiledPlugin(prepared: PreparedBuild): A2uiPrecompiledBuild {
  function filePath(name: string): string {
    const root = name.startsWith('core/') ? prepared.coreRoot : prepared.runtimeRoot
    return resolve(root, name.slice(name.indexOf('/') + 1))
  }

  return {
    plugin: {
      name: 'wevu-a2ui-precompiled',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        if (source === '@wevu/a2ui/precompiled') {
          return toId('runtime/precompiledRuntime.mjs')
        }
        const parent = getModule(importer)
        if (parent === undefined) {
          return null
        }
        if (source.startsWith(sourcePrefix)) {
          const name = source.slice(sourcePrefix.length)
          if (Object.hasOwn(prepared.modules, name)) {
            return toId(`generated/${name}`)
          }
          if (name === 'uax31') {
            return toId('core/src/common/uax31.js')
          }
          if (Object.hasOwn(runtimeEntries, name)) {
            return toId(`runtime/${runtimeEntries[name]}`)
          }
          throw new Error(`Unknown precompiled A2UI module: ${source}`)
        }
        if (Object.hasOwn(coreEntries, source)) {
          return toId(`core/${coreEntries[source]}`)
        }
        if (source.startsWith('./') || source.startsWith('../')) {
          const next = posix.join(posix.dirname(parent), source)
          if (!next.startsWith(`${parent.split('/')[0]}/`)) {
            throw new Error(`Precompiled A2UI import escapes its runtime: ${source}`)
          }
          return toId(next)
        }
        if (/^(?:zod(?:\/|$)|zod-to-json-schema|@a2ui\/web_core(?:\/|$))/.test(source)) {
          throw new Error(`Unexpected dependency in the precompiled A2UI runtime: ${source}`)
        }
        return this.resolve(source, filePath(parent), { ...options, skipSelf: true })
      },
      async load(id) {
        const name = getModule(id)
        if (name === undefined) {
          return null
        }
        if (name.startsWith('generated/')) {
          return prepared.modules[name.slice('generated/'.length)]
        }
        const file = filePath(name)
        this.addWatchFile(file)
        const code = await readFile(file, 'utf8')
        if (!name.startsWith('core/')) {
          return code
        }
        const runtime = transformCoreSource(code.replaceAll('\r\n', '\n'), name.slice('core/'.length)) ?? code
        if (/(?:from|import\s*\()\s*['"](?:zod[/'"]|zod-to-json-schema)|from\s*['"][^'"]*\/rpc[/'"]/.test(runtime)) {
          throw new Error(`Schema compiler or RPC reached the precompiled A2UI runtime: ${name}`)
        }
        return runtime
      },
    },
    chunkGroup: {
      name: prepared.subpackageRoot ? `${prepared.subpackageRoot}/a2ui-runtime` : 'a2ui-runtime',
      test: id => getModule(id) !== undefined,
      priority: 2,
      minShareCount: 1,
      includeDependenciesRecursively: false,
    },
  }
}
