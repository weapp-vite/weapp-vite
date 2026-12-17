import type * as t from '@babel/types'
import type { BindingHmrUpdate, DevEngine } from 'rolldown/experimental'
import type { DevRuntime, ModuleGraphDelta } from 'rolldown/experimental/runtime'
import type { StatefulHmrOutputFile } from './outputWriter'
import type { StatefulHmrDevEngineUpdate } from './viteAdapter'
import { parseJsLike } from '../../utils/babel'
import { loadHostDevRuntime } from '../viteHost/engine'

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

// 1.5 协议中只有 [0, localCount) 携带工厂，后面的编号可能只是 import() 的边目标。
function missingDynamicTargets(deltas: ModuleGraphDelta[], required?: Set<string>) {
  for (const delta of deltas) {
    if (!delta.dynamicEdges) {
      continue
    }
    for (const targets of Object.values(delta.dynamicEdges)) {
      for (const index of targets) {
        if (index >= delta.localCount) {
          required ??= new Set()
          required.add(delta.ids[index]!)
        }
      }
    }
  }
  if (required) {
    for (const { ids, localCount } of deltas) {
      for (let i = 0; i < localCount; i++) {
        required.delete(ids[i]!)
      }
    }
  }
  return required
}

/** 每个原生引擎维护独立的会话编号；完整输出替换基线，增量输出补充新依赖。 */
export class StatefulHmrPatchRenderer {
  private baseline?: { graph: DevRuntime, query: DevRuntime }

  indexBundleModules(output: readonly StatefulHmrOutputFile[], source: 'full' | 'partial' = 'full'): number {
    const { DevRuntime } = loadHostDevRuntime()
    const deltas: ModuleGraphDelta[] = []
    let epoch: number | undefined
    for (const item of output) {
      if (item.type === 'chunk') {
        for (const delta of readModuleGraphs(item.code)) {
          if (delta.epoch !== undefined) {
            if (epoch !== undefined && epoch !== delta.epoch) {
              throw new Error('Rolldown HMR 输出包含多个引擎的模块图。')
            }
            epoch = delta.epoch
          }
          deltas.push(delta)
        }
      }
    }
    const previous = this.baseline?.graph
    const graph = source === 'partial' && previous && (epoch === undefined || previous.epoch === epoch)
      ? previous
      : new DevRuntime()
    for (const delta of deltas) {
      graph.registerGraph(delta)
    }
    // 只共享编号表。即使合并同一 epoch 的局部输出，也要隔离旧请求的 generation 和在途结果。
    const query = new DevRuntime()
    query.epoch = graph.epoch
    query.nums = graph.nums
    this.baseline = { graph, query }
    return graph.nums.size
  }

  /** 已执行补丁随当前构建保留并可重放；不推测客户端执行过哪些初始模块。 */
  acknowledgeFactories(generation: number, ids: readonly string[]): void {
    const query = this.baseline?.query
    if (!query || generation !== query.knownGen) {
      return
    }
    for (const id of ids) {
      if (query.nums.has(id)) {
        query.factoriesNotRun.add(id)
      }
    }
  }

  async render(engine: Pick<DevEngine, 'renderPatch'>, update: BindingHmrUpdate): Promise<StatefulHmrDevEngineUpdate> {
    if (update.type !== 'Changed') {
      return update
    }
    const { changedIds, staleIds, gen } = update
    const baseline = this.baseline
    const graph = baseline?.graph
    // 新依赖在旧图中还没有编号，由原生引擎从已知根沿静态边补齐。
    if (!baseline || graph?.epoch === undefined || (!changedIds.some(id => graph.nums.has(id)) && !staleIds.some(id => graph.nums.has(id)))) {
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
    const { query } = baseline
    // 跳代时无法证明中间哪些工厂已失效。正常交付只复用已确认且未失效的依赖。
    if (gen !== query.knownGen + 1) {
      query.factoriesNotRun.clear()
    }
    else {
      for (const id of staleIds) {
        query.factoriesNotRun.delete(id)
      }
      for (const id of changedIds) {
        query.factoriesNotRun.delete(id)
      }
    }
    query.maxNum = graph.maxNum
    query.setOutputGeneration(gen)
    let patch = await engine.renderPatch(query.encodeHave(roots))
    if (baseline !== this.baseline) {
      return { type: 'Noop' }
    }
    if (patch.type === 'Reload') {
      return { type: 'FullReload', reason: patch.reason }
    }
    let deltas = [...readModuleGraphs(patch.code)]
    const missing = missingDynamicTargets(deltas)
    if (missing?.size) {
      // 宿主不能按需联网。只补拉一次完整 payload，不拼接两份代码或提前提交探测到的编号。
      const { DevRuntime } = loadHostDevRuntime()
      const expanded = new DevRuntime()
      expanded.epoch = graph.epoch
      expanded.maxNum = graph.maxNum
      expanded.setOutputGeneration(gen)
      // 前一份响应不一定重复列出所有已知根；只复制请求用到的编号，不复制整张图。
      for (const id of roots) {
        const num = graph.nums.get(id)
        if (num !== undefined) {
          expanded.nums.set(id, num)
        }
      }
      for (const { ids, nums } of deltas) {
        nums?.forEach((num, index) => {
          const id = ids[index]!
          if (missing.has(id)) {
            expanded.nums.set(id, num)
            expanded.maxNum = Math.max(expanded.maxNum, num)
          }
        })
      }
      for (const id of missing) {
        if (!expanded.nums.has(id)) {
          return { type: 'FullReload', reason: `Rolldown HMR 缺少动态依赖编号：${id}` }
        }
        roots.add(id)
      }
      patch = await engine.renderPatch(expanded.encodeHave(roots))
      if (baseline !== this.baseline) {
        return { type: 'Noop' }
      }
      if (patch.type === 'Reload') {
        return { type: 'FullReload', reason: patch.reason }
      }
      deltas = [...readModuleGraphs(patch.code)]
      missingDynamicTargets(deltas, missing)
      if (missing.size) {
        return { type: 'FullReload', reason: `Rolldown HMR 补丁缺少动态依赖工厂：${missing.values().next().value}` }
      }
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
    for (const delta of deltas) {
      graph.registerGraph(delta, gen)
    }
    return { type: 'Patch', changedIds, code, filename, seq: gen, sourcemap }
  }
}
