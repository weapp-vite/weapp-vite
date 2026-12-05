import type { HeadlessWxEventChannel, HeadlessWxNavigateToOption } from '../host/wx/core'
import type { HeadlessUniEventHandler } from '../host/wx/eventBus'

interface Subscription {
  listener: HeadlessUniEventHandler
  once: boolean
}

export interface NavigationEventChannel {
  eventChannel: HeadlessWxEventChannel
  close: () => void
}

export function createNavigationEventChannel(events?: HeadlessWxNavigateToOption['events']): NavigationEventChannel {
  const listeners = new Map<string, Set<Subscription>>()
  const pending = new Map<string, unknown[][]>()
  let closed = false

  function dispatch(name: string, args: unknown[]) {
    if (closed) {
      return
    }
    const subscribers = listeners.get(name)
    if (!subscribers) {
      // 页面加载与导航成功回调不在同一阶段；先发出的事件等待该名称的监听器。
      const buffered = pending.get(name)
      if (buffered) {
        buffered.push(args)
      }
      else {
        pending.set(name, [args])
      }
      return
    }
    for (const subscription of [...subscribers]) {
      if (!subscribers.has(subscription) || closed) {
        continue
      }
      if (subscription.once) {
        subscribers.delete(subscription)
      }
      const { listener } = subscription
      listener(...args)
    }
  }

  function subscribe(name: string, listener: HeadlessUniEventHandler, once: boolean) {
    if (closed) {
      return
    }
    let subscribers = listeners.get(name)
    if (!subscribers) {
      subscribers = new Set()
      listeners.set(name, subscribers)
    }
    subscribers.add({ listener, once })
    const buffered = pending.get(name)
    if (buffered) {
      pending.delete(name)
      for (const args of buffered) {
        dispatch(name, args)
      }
    }
  }

  const eventChannel: HeadlessWxEventChannel = {
    emit: (name, ...args) => dispatch(name, args),
    on: (name, listener) => subscribe(name, listener, false),
    once: (name, listener) => subscribe(name, listener, true),
    off(name, listener) {
      const subscribers = listeners.get(name)
      if (!listener) {
        subscribers?.clear()
      }
      else if (subscribers) {
        for (const subscription of subscribers) {
          if (subscription.listener === listener) {
            subscribers.delete(subscription)
          }
        }
      }
    },
  }
  if (events) {
    for (const [name, listener] of Object.entries(events)) {
      eventChannel.on(name, listener)
    }
  }
  return {
    eventChannel,
    close() {
      closed = true
      listeners.clear()
      pending.clear()
    },
  }
}
