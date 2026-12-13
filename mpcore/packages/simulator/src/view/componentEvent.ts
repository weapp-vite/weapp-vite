import type { HeadlessComponentInstance } from '../runtime/componentInstance'
import type { DomNodeLike, RuntimeRendererContext, RuntimeRenderScope } from '../runtime/render/types'
import type { MiniProgramEventBinding } from './eventBinding'
import type { MiniProgramEventPhases } from './eventBindingParser'
import type { NativeBooleanSnapshot } from './nativeBoolean'
import { collectEventBindings, resolveEventBindingPhases } from './eventBindingParser'
import { getNativeBooleanSnapshot } from './nativeBoolean'
import { collectNodeDataset } from './nodeDataset'
import { isValuelessTemplateAttribute } from './templateAttributes'

interface ComponentEventTarget extends Pick<DomNodeLike, 'attribs' | 'dataset'> {
  nativeBooleanValues?: NativeBooleanSnapshot
}

interface ComponentEventNode {
  scope: RuntimeRenderScope
  target: ComponentEventTarget
  slotTarget?: ComponentEventTarget
  marks?: Record<string, unknown>
  hosts?: DomNodeLike[]
  bindings?: Pick<RuntimeRenderScope, 'eventBindings' | 'captureEventBindings'>
}

const eventNodes = new WeakMap<DomNodeLike, ComponentEventNode>()

/** 原生默认行为读取声明所有者与原始属性，避免组件根折叠覆盖宿主边界。 */
export function getNativeNodeOwner(node: DomNodeLike) {
  const entry = eventNodes.get(node)
  return entry ? { scopeId: entry.scope.getScopeId(), target: entry.target } : undefined
}

/** 选择器恢复折叠前的宿主和模板属性，不改写渲染树或事件父链。 */
export function getFoldedComponentRoot(node: DomNodeLike) {
  const entry = eventNodes.get(node)
  if (entry?.hosts) {
    return { hosts: entry.hosts, scopeId: entry.scope.getScopeId(), target: entry.target }
  }
}

/** 展开折叠的宿主；没有绑定的声明节点也决定本作用域的 target 和 mark。 */
export type NativeTapTargetVisitor = (scopeId: string | null, target: ComponentEventTarget, marks?: Record<string, unknown>, bindings?: ComponentEventNode['bindings']) => void

export function visitNativeTapTargets(node: DomNodeLike, visit: NativeTapTargetVisitor) {
  const entry = eventNodes.get(node)
  if (!entry) {
    visit(node.attribs?.['data-sim-scope'] ?? null, node)
    return
  }
  visit(entry.scope.getScopeId(), entry.slotTarget ?? entry.target, entry.marks, entry.bindings)
  if (entry.hosts) {
    for (const host of entry.hosts) {
      const owner = eventNodes.get(host)!
      visit(owner.scope.getScopeId(), owner.target, owner.marks, owner.bindings)
    }
  }
}

/** mark 键保留原始拼写，值保留 WXML 求值类型；block 本身不是事件节点。 */
export function setNativeEventMark(node: DomNodeLike, attribute: string, value: unknown) {
  if (node.name !== 'block') {
    const entry = eventNodes.get(node)!
    const marks = entry.marks ??= Object.create(null)
    marks[attribute.slice(5)] = isValuelessTemplateAttribute(node, attribute) ? true : value
  }
}

/** 在构造子树之前建立父链，created/observer 中的事件也能访问声明树。 */
export function registerComponentEventNode(node: DomNodeLike, scope: RuntimeRenderScope, parent?: DomNodeLike) {
  node.parent = parent ?? null
  eventNodes.set(node, { scope, target: node })
}

/** 宿主与作用域共享同一份分阶段绑定，eventBindings 仍是原有的冒泡存储。 */
export function bindComponentEventHost(node: DomNodeLike) {
  const bindings = collectEventBindings(node.attribs)
  eventNodes.get(node)!.bindings = bindings
  return bindings
}

/** slot 随后会变成透明 block；仅保留原生事件可见的插槽声明，不改变渲染树。 */
export function bindSlotEventNode(node: DomNodeLike, applyBindings: (node: DomNodeLike, scope: RuntimeRenderScope) => void) {
  const bindings = bindComponentEventHost(node)
  // 单独的 name、结构指令和 dataset 不会让宿主编译器为 slot 生成属性初始化。
  if (bindings.eventBindings.size || bindings.captureEventBindings?.size || Object.keys(node.attribs ?? {}).some(key =>
    key.startsWith('mark:') || key.startsWith('slot:') || (!key.includes(':') && key !== 'name' && !key.startsWith('data-')),
  )) {
    const entry = eventNodes.get(node)!
    applyBindings(node, entry.scope)
    entry.slotTarget = { attribs: node.attribs, dataset: node.dataset }
    node.dataset = undefined
  }
}

/** 渲染会把宿主折叠进模板根；事件仍保留两层独立的绑定和声明所有者。 */
export function mergeComponentEventRoot(root: DomNodeLike, host: DomNodeLike) {
  const entry = eventNodes.get(root)!
  if (entry.target === root) {
    entry.target = {
      attribs: root.attribs,
      dataset: root.dataset,
      nativeBooleanValues: getNativeBooleanSnapshot(root),
    }
  }
  entry.hosts ??= []
  entry.hosts.push(host)
  root.parent = host.parent
}

/** 按渲染完成后的实际宿主父链排序；输入只包含本轮存活的组件作用域。 */
export function orderComponentAttachmentScopes(
  scopeIds: Iterable<string>,
  componentScopes: ReadonlyMap<string, RuntimeRenderScope>,
): string[] {
  const hostScopes = new Map<DomNodeLike, string>()
  for (const scopeId of scopeIds) {
    hostScopes.set(componentScopes.get(scopeId)!.hostNode!, scopeId)
  }

  const ordered: string[] = []
  const visited = new Set<DomNodeLike>()
  const visit = (node: DomNodeLike | null | undefined) => {
    if (!node || visited.has(node)) {
      return
    }
    visited.add(node)
    visit(node.parent)
    // 模板根折叠了宿主，parent 会跳过这些边；先恢复外层到内层的挂载顺序。
    const hosts = eventNodes.get(node)?.hosts
    if (hosts) {
      for (let index = hosts.length - 1; index >= 0; index--) {
        visit(hosts[index])
      }
    }
    const scopeId = hostScopes.get(node)
    if (scopeId !== undefined) {
      ordered.push(scopeId)
    }
  }
  for (const host of hostScopes.keys()) {
    visit(host)
  }
  return ordered
}

export function buildComponentTrigger(
  componentScopeId: string,
  context: {
    componentScopes: Map<string, RuntimeRenderScope>
    session?: Pick<RuntimeRendererContext['session'], 'onComponentEvent'>
  },
) {
  return (
    instance: HeadlessComponentInstance,
    eventName: string,
    detail?: unknown,
    triggerOptions?: Record<string, any>,
  ) => {
    const originScope = context.componentScopes.get(componentScopeId)
    const origin = originScope?.hostNode
    if (!originScope || !origin) {
      return
    }
    context.session?.onComponentEvent?.({ detail, eventName, options: triggerOptions ?? {}, scopeId: componentScopeId })
    const bubbles = triggerOptions?.bubbles ?? false
    const capturePhase = triggerOptions?.capturePhase ?? false
    const composed = triggerOptions?.composed ?? false
    const target = {
      dataset: originScope.dataset ?? collectNodeDataset(origin),
      id: originScope.hostId ?? '',
    }
    const mark = instance.__lastInteractionEvent__?.mark
    const listeners: Array<{
      scope: RuntimeRenderScope
      bindings: MiniProgramEventPhases
      currentTarget: typeof target
      origin: boolean
    }> = []
    const collect = (entry: ComponentEventNode, isOrigin: boolean) => {
      if (!composed && entry.scope.getScopeId() !== originScope.listenerScopeId) {
        return false
      }
      const bindings = entry.bindings
        ? { bubble: entry.bindings.eventBindings?.get(eventName), capture: entry.bindings.captureEventBindings?.get(eventName) }
        : resolveEventBindingPhases(entry.target.attribs, eventName)
      if (bindings?.bubble || bindings?.capture) {
        listeners.push({
          scope: entry.scope,
          bindings,
          currentTarget: isOrigin
            ? target
            : {
                dataset: collectNodeDataset(entry.target),
                id: entry.target.attribs?.id ?? '',
              },
          origin: isOrigin,
        })
      }
      return true
    }
    let current: DomNodeLike | null | undefined = origin
    while (current) {
      const entry = eventNodes.get(current)
      if (entry) {
        if (!collect(entry, current === origin)) {
          break
        }
        let crossedBoundary = false
        for (const host of entry.hosts ?? []) {
          if (!collect(eventNodes.get(host)!, false)) {
            crossedBoundary = true
            break
          }
        }
        if (crossedBoundary) {
          break
        }
      }
      if (!bubbles && !capturePhase) {
        break
      }
      current = current.parent
    }

    // 固定所有可达节点、数据集及实例所有者，回调中的重渲染/移除/导航不会改写本次路径。
    const handlers: Array<{ scope: RuntimeRenderScope, binding: MiniProgramEventBinding, currentTarget: typeof target }> = []
    let stopped = false
    if (capturePhase) {
      for (let index = listeners.length - 1; index >= 0; index--) {
        const listener = listeners[index]!
        const binding = listener.bindings.capture
        if (binding) {
          handlers.push({ scope: listener.scope, binding, currentTarget: listener.currentTarget })
          if (binding.stopAfter) {
            stopped = true
            break
          }
        }
      }
    }
    if (!stopped) {
      for (const listener of listeners) {
        if (!bubbles && !listener.origin) {
          continue
        }
        const binding = listener.bindings.bubble
        if (binding) {
          handlers.push({ scope: listener.scope, binding, currentTarget: listener.currentTarget })
          if (binding.stopAfter) {
            break
          }
        }
      }
    }
    for (const { scope, binding, currentTarget } of handlers) {
      scope.getMethod(binding.method)?.({
        bubbles,
        capturePhase,
        composed,
        currentTarget,
        detail,
        mark,
        target,
        type: eventName,
      })
    }
  }
}
