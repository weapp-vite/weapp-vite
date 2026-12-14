import type { HeadlessWx } from '../host/wx/api'
import type { HeadlessPageInstance } from '../runtime/pageInstance'
import type { ResolveNativeFormComponent } from './nativeForm'
import type { HeadlessTestingNodeEventInit } from './nodeHandle'
import { getNativeNodeOwner } from './componentEvent'
import { createMiniProgramEventPayload, resolveMiniProgramEventBinding } from './eventBinding'
import { resolveExecutableEventBinding } from './eventBindingParser'
import { getNativeBooleanValue } from './nativeBoolean'
import { prepareNativeFormAction, updateNativeFormControl } from './nativeForm'
import { dispatchNativeRefresherEvent } from './nativeRefresher'
import { collectNativeTap } from './nativeTap'
import { collectNodeDataset } from './nodeDataset'
import { resolveNativeScrollBounds } from './nodeGeometry'

export interface HeadlessNativeNode {
  attribs?: Record<string, string>
  children?: HeadlessNativeNode[]
  name?: string
  dataset?: Record<string, unknown>
  data?: string
  type?: string
  parent?: HeadlessNativeNode | null
}

interface ScrollViewState {
  boundTop: number
  boundLeft: number
  scrollTop: number
  scrollLeft: number
  maxTop: number
  maxLeft: number
}

const pageScrollViews = new WeakMap<HeadlessPageInstance, Map<string, ScrollViewState>>()

function coordinate(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(0, number) : 0
}

const SCROLL_LENGTH_RE = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(r?px)$/

function scrollCoordinate(value: string | undefined, windowWidth: number) {
  const length = value?.trim().match(SCROLL_LENGTH_RE)
  if (!length) {
    return coordinate(value)
  }
  const amount = Number(length[1])
  return coordinate(length[2] === 'rpx' ? amount * windowWidth / 750 : amount)
}

function nodeKey(node: HeadlessNativeNode) {
  return node.attribs?.['data-sim-node'] ?? ''
}

/** 按稳定渲染键把保留的测试节点句柄映射到当前树；有键但已移除时返回 undefined。 */
export function resolveNativeNode(root: HeadlessNativeNode, node: HeadlessNativeNode): HeadlessNativeNode | undefined {
  const key = nodeKey(node)
  if (!key) {
    return node
  }
  let match: HeadlessNativeNode | undefined
  const visit = (current: HeadlessNativeNode) => {
    if (current.attribs?.['data-sim-node'] === key) {
      match = current
      return
    }
    for (const child of current.children ?? []) {
      if (!match) {
        visit(child)
      }
    }
  }
  visit(root)
  return match
}

/** 原生滚动位置独立于绑定值；未改变的绑定不能覆盖用户滚动。 */
export function syncNativeScrollViews(
  page: HeadlessPageInstance,
  root: HeadlessNativeNode,
  windowWidth: number,
  emit: (scopeId: string | null, method: string, event: Record<string, unknown>) => void,
) {
  let states = pageScrollViews.get(page)
  let present: Set<string> | undefined
  const visit = (node: HeadlessNativeNode) => {
    if (node.name === 'scroll-view') {
      const key = nodeKey(node)
      present ??= new Set()
      present.add(key)
      if (!states) {
        states = new Map()
        pageScrollViews.set(page, states)
      }
      const boundTop = scrollCoordinate(node.attribs?.['scroll-top'], windowWidth)
      const boundLeft = scrollCoordinate(node.attribs?.['scroll-left'], windowWidth)
      const bounds = resolveNativeScrollBounds(node, windowWidth)
      const scrollY = node.attribs?.['scroll-y']
      const scrollX = node.attribs?.['scroll-x']
      const maxTop = scrollY !== undefined && scrollY !== 'false' && scrollY !== '0' ? bounds.maxTop : 0
      const maxLeft = scrollX !== undefined && scrollX !== 'false' && scrollX !== '0' ? bounds.maxLeft : 0
      let state = states.get(key)
      const previousTop = state?.scrollTop ?? 0
      const previousLeft = state?.scrollLeft ?? 0
      if (!state) {
        state = { boundTop, boundLeft, scrollTop: boundTop, scrollLeft: boundLeft, maxTop, maxLeft }
        states.set(key, state)
      }
      else {
        if (state.boundTop !== boundTop) {
          state.scrollTop = boundTop
          state.boundTop = boundTop
        }
        if (state.boundLeft !== boundLeft) {
          state.scrollLeft = boundLeft
          state.boundLeft = boundLeft
        }
      }
      state.maxTop = maxTop
      state.maxLeft = maxLeft
      state.scrollTop = Math.min(state.scrollTop, maxTop)
      state.scrollLeft = Math.min(state.scrollLeft, maxLeft)
      if (state.scrollTop !== previousTop || state.scrollLeft !== previousLeft) {
        const binding = resolveMiniProgramEventBinding(node.attribs, 'scroll')
        if (binding?.method) {
          const target = { id: node.attribs?.id ?? '', dataset: collectNodeDataset(node) }
          emit(node.attribs?.['data-sim-scope'] ?? null, binding.method, {
            type: 'scroll',
            timeStamp: Date.now(),
            detail: { scrollTop: state.scrollTop, scrollLeft: state.scrollLeft },
            target,
            currentTarget: target,
          })
        }
      }
    }
    for (const child of node.children ?? []) {
      visit(child)
    }
  }
  visit(root)
  if (states) {
    for (const key of states.keys()) {
      if (!present?.has(key)) {
        states.delete(key)
      }
    }
  }
}

export function getNativeScrollOffset(page: HeadlessPageInstance, node: HeadlessNativeNode) {
  const state = pageScrollViews.get(page)?.get(nodeKey(node))
  return {
    scrollTop: state?.scrollTop ?? 0,
    scrollLeft: state?.scrollLeft ?? 0,
  }
}

/** 原生交互更新宿主状态，导航仍交给统一 wx 路由入口。 */
export function dispatchNativeNodeEvent(
  page: HeadlessPageInstance,
  node: HeadlessNativeNode,
  eventName: string,
  event: HeadlessTestingNodeEventInit,
  wx: HeadlessWx,
  resolveMethod: (scopeId: string | null, method: string) => (event: Record<string, unknown>) => unknown,
  onHandlerResult?: (result: unknown) => void,
  resolveComponent?: ResolveNativeFormComponent,
) {
  if (dispatchNativeRefresherEvent(page, node, eventName, event, target => getNativeScrollOffset(page, target).scrollTop)) {
    return true
  }
  if (eventName === 'scroll' && node.name === 'scroll-view') {
    const detail = event.detail as { scrollTop?: unknown, scrollLeft?: unknown } | undefined
    const state = pageScrollViews.get(page)?.get(nodeKey(node))
    if (state) {
      if (detail?.scrollTop !== undefined) {
        state.scrollTop = Math.min(coordinate(detail.scrollTop), state.maxTop)
      }
      if (detail?.scrollLeft !== undefined) {
        state.scrollLeft = Math.min(coordinate(detail.scrollLeft), state.maxLeft)
      }
    }
    event.detail = Object.assign(
      event.detail && typeof event.detail === 'object' ? event.detail : {},
      getNativeScrollOffset(page, node),
    )
    return true
  }
  if (eventName !== 'tap') {
    const edit = updateNativeFormControl(page, node, eventName, event.detail)
    if (!edit) {
      return false
    }
    const owner = getNativeNodeOwner(node) ?? { target: node, scopeId: node.attribs?.['data-sim-scope'] ?? null }
    const binding = resolveExecutableEventBinding(owner.target.attribs, eventName)
    const result = binding
      ? resolveMethod(owner.scopeId, binding.method)(createMiniProgramEventPayload(owner.target, eventName, event))
      : undefined
    if (eventName === 'input' && node.name === 'input' && typeof result === 'string') {
      edit.value = result
    }
    onHandlerResult?.(result)
    return true
  }
  let eligibility: HeadlessNativeNode | null | undefined = node
  while (eligibility) {
    if (eligibility.name === 'button') {
      const owner = getNativeNodeOwner(eligibility)?.target ?? eligibility
      if (getNativeBooleanValue(owner, 'disabled')) {
        return true
      }
      break
    }
    eligibility = eligibility.parent
  }
  const { button, navigator, captureHandlers, bubbleHandlers, stopped } = collectNativeTap(node, event, resolveMethod)
  let handled = stopped || Boolean(captureHandlers || bubbleHandlers)
  // 先固定可达路径及其所有者，再执行可能移除组件或同步导航的回调。
  const formAction = button
    ? prepareNativeFormAction(button, page, event, resolveMethod, resolveComponent)
    : undefined
  if (captureHandlers) {
    for (let index = captureHandlers.length - 1; index >= 0; index--) {
      const handler = captureHandlers[index]!
      const result = handler.call(handler.event)
      onHandlerResult?.(result)
    }
  }
  if (bubbleHandlers) {
    for (const handler of bubbleHandlers) {
      const result = handler.call(handler.event)
      onHandlerResult?.(result)
    }
  }
  if (formAction) {
    handled = true
    formAction.reset?.()
    if (formAction.call) {
      const result = formAction.call(formAction.event)
      onHandlerResult?.(result)
    }
  }
  if (!navigator) {
    return handled
  }
  const openType = navigator.attribs?.['open-type'] ?? 'navigate'
  const url = navigator.attribs?.url ?? ''
  switch (openType) {
    case 'navigate':
      wx.navigateTo({ url })
      break
    case 'redirect':
      wx.redirectTo({ url })
      break
    case 'switchTab':
      wx.switchTab({ url })
      break
    case 'reLaunch':
      wx.reLaunch({ url })
      break
    case 'navigateBack':
      wx.navigateBack({ delta: Number(navigator.attribs?.delta ?? 1) })
      break
    default:
      return handled
  }
  return true
}
