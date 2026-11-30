import type { Plugin } from 'vite'
import type { CompiledCatalogData, JsonObject } from './catalog/types.ts'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileCatalog } from './catalog/compiler.ts'
import { compileStandardSchemas } from './core/compileStandards.ts'
import { createPrecompiledPlugin } from './plugin.ts'
import { compileWire } from './wire/entry.ts'

export interface A2uiPrecompileOptions {
  /** 只在构建配置中加载的 A2UI 1.0 catalog 文档。 */
  catalogs: readonly Record<string, unknown>[]
  /** 消费预编译会话的普通小程序分包根路径。省略时放在主包。 */
  subpackageRoot?: string
}

export interface A2uiPrecompiledBuild {
  plugin: Plugin
  chunkGroup: {
    name: string
    test: (id: string) => boolean
    priority: number
    minShareCount: number
    includeDependenciesRecursively: false
  }
}

function catalogModule(entries: ReadonlyMap<string, CompiledCatalogData>): string {
  return `import { createCompiledCatalog } from '@wevu/a2ui-precompiled/catalog-runtime'
import { catalogStandards } from '@wevu/a2ui-precompiled/standards'

const entries = new Map(JSON.parse(${JSON.stringify(JSON.stringify([...entries]))}))

export function loadCatalog(id) {
  const data = entries.get(id)
  if (!data) throw new TypeError(\`Unknown precompiled A2UI catalog: \${id}\`)
  const catalog = createCompiledCatalog(data, catalogStandards)
  for (const component of catalog.components.values()) {
    component.schema.compiledMixinLayout = component.compiledMixinLayout
  }
  return catalog
}
`
}

/** 在 Vite 配置中注册目录，并创建不含 schema 编译器的 A2UI 运行时构建。 */
export async function precompileA2ui(options: A2uiPrecompileOptions): Promise<A2uiPrecompiledBuild> {
  const { catalogs, subpackageRoot } = options
  if (!catalogs.length) {
    throw new TypeError('precompileA2ui requires at least one A2UI 1.0 catalog.')
  }
  if (subpackageRoot !== undefined && !/^[\w-]+(?:\/[\w-]+)*$/.test(subpackageRoot)) {
    throw new TypeError('subpackageRoot must be a relative mini-program subpackage root.')
  }
  const require = createRequire(import.meta.url)
  const coreRoot = dirname(dirname(require.resolve('@a2ui/web_core')))
  const runtimeRoot = fileURLToPath(new URL('../', import.meta.url))
  const entries = new Map<string, CompiledCatalogData>()
  const commonNames = new Set<string>()
  for (const document of catalogs) {
    const compiled = await compileCatalog(document as JsonObject, { coreRoot })
    if (entries.has(compiled.catalog.id)) {
      throw new TypeError(`Duplicate precompiled A2UI catalog: ${compiled.catalog.id}`)
    }
    for (const key of Object.keys(compiled.definitions)) {
      const name = /^common:\$defs\/([A-Za-z][A-Za-z0-9]*)$/.exec(key)?.[1]
      if (name) {
        commonNames.add(name)
        compiled.definitions[key] = { kind: 'standard', name }
      }
    }
    entries.set(compiled.catalog.id, compiled)
  }
  const [standards, wire] = await Promise.all([
    compileStandardSchemas(coreRoot, commonNames),
    compileWire({ coreRoot }),
  ])
  return createPrecompiledPlugin({
    coreRoot,
    runtimeRoot,
    subpackageRoot,
    modules: { catalogs: catalogModule(entries), standards, wire },
  })
}
