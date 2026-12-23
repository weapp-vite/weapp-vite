import type { HostEventHandler, MiniProgramEventLike } from './types'
import { WEAPP_REACT_EVENT_DATASET_KEY, WEAPP_REACT_TAP_OWNER_KEY } from '@weapp-core/constants'
import { HostElement } from './hostTree'

interface EventHostRoot {
  flush: () => void
  getNode: (sid: string) => unknown
}

export type ReactEventPhase = 'capture' | 'bubble' | 'both'

function normalizeEventType(type: string) {
  return type
    .replace(/^(?:capture[-:]*)?(?:bind|catch)[-:]*/i, '')
    .replace(/[-_:]/g, '')
    .toLowerCase()
}

function findEventProp(props: Record<string, unknown>, type: string, capture: boolean) {
  const suffix = capture ? 'Capture' : ''
  const normalizedType = normalizeEventType(type)
  return Object.keys(props).find((name) => {
    if (!name.startsWith('on') || (capture ? !name.endsWith(suffix) : name.endsWith('Capture'))) {
      return false
    }
    const eventName = name.slice(2, suffix ? -suffix.length : undefined)
    return normalizeEventType(eventName) === normalizedType
  })
}

export function dispatchHostEvent(root: EventHostRoot, nativeEvent: MiniProgramEventLike, phase: ReactEventPhase = 'both') {
  const receiver = nativeEvent.currentTarget?.dataset?.[WEAPP_REACT_EVENT_DATASET_KEY]
  if (typeof receiver !== 'string') {
    return
  }
  let rawSid = receiver
  if (nativeEvent.type === 'tap') {
    const origin = nativeEvent.target as MiniProgramEventLike['currentTarget']
    const dataset = origin?.dataset
    // Static hosts can also emit non-bubbling taps. Their nearest binding is fixed by
    // WXML, even if a handler removes a node before a later native callback arrives.
    const owner = nativeEvent.mark?.[WEAPP_REACT_TAP_OWNER_KEY] ?? dataset?.[WEAPP_REACT_TAP_OWNER_KEY]
    if (phase === 'both' && owner !== undefined && owner !== receiver) {
      return
    }
    const sid = dataset?.[WEAPP_REACT_EVENT_DATASET_KEY]
    if (typeof sid === 'string') {
      rawSid = sid
    }
    else if (phase !== 'both' && typeof owner === 'string') {
      rawSid = owner
    }
  }

  const target = root.getNode(rawSid)
  if (!(target instanceof HostElement)) {
    return
  }

  const path: HostElement[] = []
  let current: HostElement | null = target
  while (current) {
    path.push(current)
    current = current.parent instanceof HostElement ? current.parent : null
  }

  if (phase !== 'both') {
    const capture = phase === 'capture'
    const phaseOwner = path.find(node => findEventProp(node.props, nativeEvent.type, capture))
    if (phaseOwner?.sid !== receiver) {
      return
    }
  }

  let stopped = false
  const event = {
    currentTarget: target,
    detail: nativeEvent.detail ?? {},
    nativeEvent,
    stopPropagation: () => {
      stopped = true
      nativeEvent.stopPropagation?.()
    },
    target,
    type: nativeEvent.type,
  }
  if (phase !== 'bubble') {
    for (let index = path.length - 1; index >= 0; index--) {
      const node = path[index]!
      const propName = findEventProp(node.props, nativeEvent.type, true)
      if (!propName) {
        continue
      }
      const handler = node.props[propName]
      if (typeof handler === 'function') {
        event.currentTarget = node
        ;(handler as HostEventHandler)(event)
      }
      if (stopped) {
        root.flush()
        return
      }
    }
  }

  if (phase === 'capture') {
    root.flush()
    return
  }

  for (const node of path) {
    const propName = findEventProp(node.props, nativeEvent.type, false)
    if (!propName) {
      continue
    }
    const handler = node.props[propName]
    if (typeof handler === 'function') {
      event.currentTarget = node
      ;(handler as HostEventHandler)(event)
    }
    if (stopped) {
      break
    }
  }
  root.flush()
}
