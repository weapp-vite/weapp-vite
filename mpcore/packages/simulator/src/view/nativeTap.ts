import type { MiniProgramEventBinding } from './eventBinding'
import type { HeadlessNativeNode } from './nativeNode'
import type { DatasetNodeLike } from './nodeDataset'
import type { HeadlessTestingNodeEventInit } from './nodeEvents'
import { visitNativeTapTargets } from './componentEvent'
import { createMiniProgramEventPayload, resolveMiniProgramEventBinding } from './eventBinding'

interface TapScope {
  id: string | null
  target: DatasetNodeLike
  init: HeadlessTestingNodeEventInit & { mark: Record<string, unknown> }
}

/** 在回调前固定各声明作用域可见的目标、最近的同名 mark，以及可达的原生默认行为。 */
export function collectNativeTap(
  node: HeadlessNativeNode,
  event: HeadlessTestingNodeEventInit,
  resolveMethod: (scopeId: string | null, method: string) => (event: Record<string, unknown>) => unknown,
) {
  let scope: TapScope | undefined
  let scopes: Map<string | null, TapScope> | undefined
  let handlers: Array<{ event: Record<string, unknown>, call: (event: Record<string, unknown>) => unknown }> | undefined
  let navigator: HeadlessNativeNode | undefined
  let button: HeadlessNativeNode | undefined
  let stopped = false
  const visit = (id: string | null, target: DatasetNodeLike, marks?: Record<string, unknown>, bindings?: Map<string, MiniProgramEventBinding>) => {
    if (stopped && (!marks || event.mark)) {
      return
    }
    if (scope?.id !== id) {
      // 第一次跨边界才保存作用域；投影返回声明侧时，恢复原目标而不是用宿主替代它。
      if (scope) {
        scopes ??= new Map([[scope.id, scope]])
      }
      scope = scopes?.get(id)
      if (!scope) {
        const mark = event.mark ?? {}
        const init = scopes
          ? { ...event, id: undefined, dataset: undefined, target: undefined, currentTarget: undefined, mark }
          : { ...event, mark }
        scope = { id, target, init }
        scopes?.set(id, scope)
      }
    }
    if (marks && !event.mark) {
      for (const key of Object.keys(marks)) {
        if (!Object.hasOwn(scope.init.mark, key)) {
          scope.init.mark[key] = marks[key]
        }
      }
    }
    if (!stopped) {
      const binding = bindings ? bindings.get('tap') : resolveMiniProgramEventBinding(target.attribs, 'tap')
      if (binding?.method) {
        handlers ??= []
        handlers.push({ call: resolveMethod(id, binding.method), event: createMiniProgramEventPayload(target, 'tap', scope.init, scope.target) })
      }
      stopped = binding?.stopAfter ?? false
    }
  }
  for (let current: HeadlessNativeNode | null | undefined = node; current; current = current.parent) {
    if (!stopped) {
      if (!navigator && current.name === 'navigator') {
        navigator = current
      }
      if (!button && current.name === 'button') {
        button = current
      }
    }
    visitNativeTapTargets(current, visit)
    // catch 截断处理器与导航路径，但已收集的事件仍能看到声明树上方的 mark。
    if (stopped && (event.mark || !handlers)) {
      break
    }
  }
  return { handlers, button, navigator, stopped }
}
