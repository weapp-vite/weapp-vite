import type { RolldownOutput } from 'rolldown'
import { DevRuntime } from 'rolldown/experimental/runtime'
import { readModuleGraphs } from '../patchRenderer'

/** 使用本次完整输出登记的模块编号，保留解析器返回的查询后缀。 */
export function lazyEntryQuery(bundle: RolldownOutput, id: string) {
  const runtime = new DevRuntime()
  for (const item of bundle.output) {
    if (item.type === 'chunk') {
      for (const graph of readModuleGraphs(item.code)) {
        runtime.registerGraph(graph)
      }
    }
  }
  if (!runtime.dynamicImporters.has(id)) {
    throw new Error(`Missing dynamic import target: ${id}`)
  }
  return runtime.encodeHave(new Set(), new Set([id]))
}
