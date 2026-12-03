import type { NativeTapTargetVisitor } from './componentEvent'
import type { HeadlessNativeNode } from './nativeNode'
import type { DatasetNodeLike } from './nodeDataset'
import type { HeadlessTestingNodeEventInit } from './nodeEvents'
import { visitNativeTapTargets } from './componentEvent'
import { createMiniProgramEventPayload } from './eventBinding'
import { resolveEventBindingPhases } from './eventBindingParser'

interface TapHandler {
  call: (event: Record<string, unknown>) => unknown
  event: Record<string, unknown>
}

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
  const snapshot = (receiver: DatasetNodeLike, owner: TapScope, method: string): TapHandler => ({
    call: resolveMethod(owner.id, method),
    event: createMiniProgramEventPayload(receiver, 'tap', owner.init, owner.target),
  })
  let captureHandlers: TapHandler[] | undefined
  let bubbleHandlers: TapHandler[] | undefined
  let navigator: HeadlessNativeNode | undefined
  let button: HeadlessNativeNode | undefined
  let captureStopped = false
  let bubbleStopped = false
  const visit: NativeTapTargetVisitor = (id, target, marks, bindings) => {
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
    const phases = bindings ? null : resolveEventBindingPhases(target.attribs, 'tap')
    const capture = bindings?.captureEventBindings?.get('tap') ?? phases?.capture
    const bubble = bindings?.eventBindings?.get('tap') ?? phases?.bubble
    // 从内向外收集；外层捕获 catch 比已收集的内层捕获和所有冒泡绑定都先执行。
    if (capture?.stopAfter) {
      captureStopped = true
      captureHandlers = undefined
      bubbleHandlers = undefined
    }
    if (capture?.method) {
      captureHandlers ??= []
      captureHandlers.push(snapshot(target, scope, capture.method))
    }
    if (!bubbleStopped) {
      if (!captureStopped && bubble?.method) {
        bubbleHandlers ??= []
        bubbleHandlers.push(snapshot(target, scope, bubble.method))
      }
      bubbleStopped = bubble?.stopAfter ?? false
    }
  }
  for (let current: HeadlessNativeNode | null | undefined = node; current; current = current.parent) {
    if (!bubbleStopped) {
      if (!navigator && current.name === 'navigator') {
        navigator = current
      }
      if (!button && current.name === 'button') {
        button = current
      }
    }
    visitNativeTapTargets(current, visit)
  }
  return { captureHandlers, bubbleHandlers, button, navigator, stopped: captureStopped || bubbleStopped }
}
