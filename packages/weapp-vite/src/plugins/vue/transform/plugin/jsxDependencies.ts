import type { PluginContext, SourceMapInput } from 'rolldown'
import type { CompilerContext } from '../../../../context'
import { parseSync } from 'oxc-parser'
import { transformJsxDependencyImports, WE_VU_JSX_VUE_NAMESPACE } from 'wevu/compiler'
import { parseSidecarSourceMetadata } from '../../../../moduleGraph/protocol'
import { isWevuOwnedModuleId } from '../../../../runtime/wevuModules'
import { isPathInside } from '../../../../utils/path'
import { normalizeFsResolvedId } from '../../../../utils/resolvedId'
import { readCompilerInput } from '../../../utils/sourceSnapshot'
import { isVueTransformSourceMapEnabled } from '../compileOptions'

type ProjectConfig = NonNullable<CompilerContext['configService']>

interface DependencyTransform {
  code: string
  map: SourceMapInput
}

export interface JsxDependencyGraph {
  needsAdapter: (id: string, config: ProjectConfig, plugin: PluginContext) => Promise<boolean>
  transform: (source: string, id: string, config: ProjectConfig) => DependencyTransform | null
  tracks: (filename: string) => boolean
}

export const JSX_DEPENDENCY_RE = /[?&]weapp-vite-jsx-dependency(?:[&#]|$)/
const NON_SCRIPT_REQUEST_RE = /[?&](?:url|raw|worker|sharedworker|inline|init)(?:[=&#]|$)/

export function isProjectScript(id: string, config: ProjectConfig) {
  if (id.startsWith('\0') || /[/\\]node_modules[/\\]/.test(id) || NON_SCRIPT_REQUEST_RE.test(id)) {
    return false
  }
  const filename = normalizeFsResolvedId(id)
  return (isPathInside(config.absoluteSrcRoot, filename) || isPathInside(config.cwd, filename)) && !isWevuOwnedModuleId(filename)
}

export function canScopeJsxDependency(id: string, config: ProjectConfig) {
  return /\.[cm]?[jt]s(?:[?#]|$)/.test(id) && !JSX_DEPENDENCY_RE.test(id)
    && isProjectScript(id, config) && !parseSidecarSourceMetadata(id)
}

/** 只跟踪组合函数和转导出使用的值依赖；类型和纯副作用导入不需要另一份模块实例。 */
function collectRequests(filename: string, source: string) {
  const { staticImports, staticExports } = parseSync(filename, source).module
  const requests = new Set<string>()
  for (const item of staticImports) {
    if (item.entries.some(entry => !entry.isType)) {
      requests.add(item.moduleRequest.value)
    }
  }
  for (const item of staticExports) {
    for (const entry of item.entries) {
      if (entry.moduleRequest && !entry.isType) {
        requests.add(entry.moduleRequest.value)
      }
    }
  }
  return requests
}

/** 只在 JSX 实际请求本地脚本时沿依赖边判定；未抵达 Vue 绑定的分支保留 Vite 的单例身份。 */
export function createJsxDependencyGraph(): JsxDependencyGraph {
  const facts = new Map<string, Promise<boolean | Set<string>>>()
  const decisions = new Map<string, boolean>()
  const prepared = new Map<string, { source: string, result: DependencyTransform }>()

  async function inspect(filename: string, config: ProjectConfig) {
    let source: string
    try {
      source = await readCompilerInput(config, filename)
    }
    catch (error) {
      // 其他 loader 拥有的非文件模块不能凭路径推断为项目脚本。
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return false
      }
      throw error
    }
    if (!source.includes('from')) {
      return false
    }
    const result = transformJsxDependencyImports(source, filename, isVueTransformSourceMapEnabled(config), WE_VU_JSX_VUE_NAMESPACE)
    if (result) {
      prepared.set(filename, { source, result })
      return true
    }
    return collectRequests(filename, source)
  }

  async function needsAdapter(start: string, config: ProjectConfig, plugin: PluginContext) {
    const cached = decisions.get(start)
    if (cached !== undefined) {
      return cached
    }
    const visited = new Set<string>()
    async function visit(id: string): Promise<boolean> {
      if (visited.has(id)) {
        return false
      }
      const known = decisions.get(id)
      if (known !== undefined) {
        return known
      }
      visited.add(id)
      const filename = normalizeFsResolvedId(id)
      let pending = facts.get(filename)
      if (!pending) {
        if (config.isDev) {
          plugin.addWatchFile(filename)
        }
        pending = inspect(filename, config)
        facts.set(filename, pending)
      }
      const requests = await pending
      if (typeof requests === 'boolean') {
        decisions.set(id, requests)
        return requests
      }
      for (const request of requests) {
        if (request === 'vue' || request === 'wevu' || request.startsWith('wevu/') || request.startsWith('virtual:')) {
          continue
        }
        const resolved = await plugin.resolve(request, id, { skipSelf: true })
        if (resolved && !resolved.external && canScopeJsxDependency(resolved.id, config) && await visit(resolved.id)) {
          decisions.set(id, true)
          return true
        }
      }
      return false
    }
    if (await visit(start)) {
      return true
    }
    // 环上的回边不是反证。只有整个可达分支都未命中，才能复用否定结果。
    for (const id of visited) {
      decisions.set(id, false)
    }
    return false
  }

  function transform(code: string, id: string, config: ProjectConfig) {
    const filename = normalizeFsResolvedId(id)
    const cached = prepared.get(filename)
    prepared.delete(filename)
    return cached?.source === code ? cached.result : transformJsxDependencyImports(code, filename, isVueTransformSourceMapEnabled(config), WE_VU_JSX_VUE_NAMESPACE)
  }

  return { needsAdapter, transform, tracks: filename => facts.has(filename) }
}
