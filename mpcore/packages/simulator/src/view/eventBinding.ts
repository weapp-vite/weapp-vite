import type { HeadlessTestingNodeEventInit } from './nodeHandle'
import { collectEventBindings, resolveEventBindingPhases, resolveExecutableEventBinding } from './eventBindingParser'
import { collectNodeDataset } from './nodeDataset'
import { readTouchEventPayload } from './nodeEvents'

export interface MiniProgramEventBinding {
  method: string
  stopAfter: boolean
}

export function collectMiniProgramEventBindings(attributes: Record<string, string> = {}): Map<string, MiniProgramEventBinding> {
  return collectEventBindings(attributes, false).eventBindings
}

export function resolveMiniProgramEventBinding(
  attributes: Record<string, string> | undefined,
  eventName: string,
): MiniProgramEventBinding | null {
  return resolveEventBindingPhases(attributes, eventName, false)?.bubble ?? null
}

/**
 * 节点声明中是否存在该事件派发时会执行的 handler（冒泡或捕获阶段）。
 * 以可执行 method 为准：空绑定只影响传播，不算命中，也不会遮蔽另一阶段的可执行绑定。
 */
export function hasMiniProgramEventBinding(
  attributes: Record<string, string> | undefined,
  eventName: string,
): boolean {
  return resolveExecutableEventBinding(attributes, eventName) !== null
}

/** 冒泡时保留原始 target，currentTarget 则属于当前执行绑定的节点。 */
export function createMiniProgramEventPayload(
  node: { attribs?: Record<string, string>, dataset?: Record<string, unknown> },
  eventName: string,
  event: HeadlessTestingNodeEventInit,
  origin = node,
) {
  const dataset = collectNodeDataset(node)
  const nodeId = node.attribs?.id ?? ''
  const isOrigin = node === origin
  return {
    ...readTouchEventPayload(event),
    bubbles: false,
    capturePhase: false,
    composed: false,
    currentTarget: {
      dataset: isOrigin ? event.currentTarget?.dataset ?? event.dataset ?? dataset : dataset,
      id: isOrigin ? event.currentTarget?.id ?? event.id ?? nodeId : nodeId,
    },
    detail: event.detail,
    mark: event.mark,
    target: {
      dataset: event.target?.dataset ?? event.dataset ?? (isOrigin ? dataset : collectNodeDataset(origin)),
      id: event.target?.id ?? event.id ?? origin.attribs?.id ?? '',
    },
    timeStamp: Date.now(),
    type: eventName,
  }
}
