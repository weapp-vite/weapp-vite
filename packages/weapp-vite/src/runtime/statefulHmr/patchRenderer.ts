import type * as t from '@babel/types'
import type { BindingHmrUpdate, DevEngine } from 'rolldown/experimental'
import type { ModuleGraphDelta } from 'rolldown/experimental/runtime'
import type { StatefulHmrOutputFile } from './outputWriter'
import type { StatefulHmrDevEngineUpdate } from './viteAdapter'
import { DevRuntime } from 'rolldown/experimental/runtime'
import { parseJsLike } from '../../utils/babel'

// 原生图是 JS 对象字面量（含十六进制 epoch），不能作为 JSON 读取或执行宿主代码。
function readGraphValue(node: t.Node | null | undefined): unknown {
  switch (node?.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
      return node.value
    case 'NullLiteral':
      return null
    case 'ArrayExpression':
      return node.elements.map(readGraphValue)
    case 'ObjectExpression': {
      const value: Record<string, unknown> = Object.create(null)
      for (const field of node.properties) {
        if (field.type !== 'ObjectProperty' || field.computed
          || (field.key.type !== 'Identifier' && field.key.type !== 'StringLiteral' && field.key.type !== 'NumericLiteral')) {
          throw new Error('Rolldown HMR 模块图包含非静态字段。')
        }
        value[field.key.type === 'Identifier' ? field.key.name : field.key.value] = readGraphValue(field.value)
      }
      return value
    }
    default:
      throw new Error('Rolldown HMR 模块图包含非字面量。')
  }
}

function* readGraphStatements(statements: t.Statement[]): Generator<ModuleGraphDelta> {
  for (const statement of statements) {
    if (statement.type !== 'ExpressionStatement' || statement.expression.type !== 'CallExpression') {
      continue
    }
    const { callee, arguments: args } = statement.expression
    // 最终入口由 protectStatefulHmrNativeEntries 包装为立即执行函数。
    if (callee.type === 'ArrowFunctionExpression' && callee.body.type === 'BlockStatement') {
      yield* readGraphStatements(callee.body.body)
    }
    else if (callee.type === 'MemberExpression' && !callee.computed
      && callee.object.type === 'Identifier' && (callee.object.name === '__rolldown_runtime__' || callee.object.name === '__rolldown_payload__')
      && callee.property.type === 'Identifier' && callee.property.name === 'registerGraph') {
      yield readGraphValue(args[0]) as ModuleGraphDelta
    }
  }
}

export function* readModuleGraphs(code: string): Generator<ModuleGraphDelta> {
  if (code.includes('registerGraph')) {
    yield* readGraphStatements(parseJsLike(code).program.body)
  }
}

/** 每个原生引擎维护独立的会话编号；完整输出替换基线，增量输出补充新依赖。 */
export class StatefulHmrPatchRenderer {
  private graph?: DevRuntime

  indexBundleModules(output: readonly StatefulHmrOutputFile[]): number {
    const graph = new DevRuntime()
    for (const item of output) {
      if (item.type === 'chunk') {
        for (const delta of readModuleGraphs(item.code)) {
          graph.registerGraph(delta)
        }
      }
    }
    this.graph = graph
    return graph.nums.size
  }

  async render(engine: Pick<DevEngine, 'renderPatch'>, update: BindingHmrUpdate): Promise<StatefulHmrDevEngineUpdate> {
    if (update.type !== 'Changed') {
      return update
    }
    const { changedIds, staleIds, gen } = update
    const graph = this.graph
    // 新依赖在旧图中还没有编号，由原生引擎从已知根沿静态边补齐。
    if (graph?.epoch === undefined || (!changedIds.some(id => graph.nums.has(id)) && !staleIds.some(id => graph.nums.has(id)))) {
      return { type: 'FullReload', reason: 'Rolldown HMR 缺少可用于拉取补丁的模块图或模块编号。' }
    }
    // 客户端按实际执行状态选择接收边界，服务端须为所有可能重跑的导入方提供工厂。
    const roots = new Set(changedIds)
    for (const id of roots) {
      for (const importer of graph.getImporters(id)) {
        roots.add(importer)
      }
    }
    for (const id of staleIds) {
      roots.add(id)
    }
    graph.setOutputGeneration(gen)
    const patch = await engine.renderPatch(graph.encodeHave(roots))
    if (graph !== this.graph) {
      return { type: 'Noop' }
    }
    if (patch.type === 'Reload') {
      return { type: 'FullReload', reason: patch.reason }
    }
    for (const delta of readModuleGraphs(patch.code)) {
      graph.registerGraph(delta, gen)
    }
    // 原生客户端在拉取前失效旧工厂；小程序只收到一次交付，因此将同一操作放在 payload 前。
    const code = `__rolldown_runtime__.markStale(${JSON.stringify(staleIds)}, ${gen});\n${patch.code}`
    const filename = `__rolldown_hmr_patch_${gen}.js`
    let sourcemap: string | undefined
    if (patch.sourcemap) {
      const map = JSON.parse(patch.sourcemap)
      map.mappings = `;${map.mappings}`
      map.file = filename
      sourcemap = JSON.stringify(map)
    }
    return { type: 'Patch', changedIds, code, filename, seq: gen, sourcemap }
  }
}
