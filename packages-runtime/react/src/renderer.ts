import type { ReactNode } from 'react'
import type { ReactEventPhase } from './event'
import type { HostRenderMode } from './hostTree'
import type { HostProps, MiniProgramEventLike, MiniProgramPageAdapter } from './types'
import { WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME, WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME } from '@weapp-core/constants'
import { createContext } from 'react'
import Reconciler from 'react-reconciler'
import { DefaultEventPriority, NoEventPriority } from 'react-reconciler/constants'
import { name as rendererPackageName, version as rendererVersion } from '../package.json'
import { dispatchHostEvent } from './event'
import { HostElement, HostRoot, HostText } from './hostTree'
import { createNativeDomBackend } from './nativeDom'

function propsChanged(previous: HostProps, next: HostProps) {
  const previousKeys = Object.keys(previous).filter(key => key !== 'children')
  const nextKeys = Object.keys(next).filter(key => key !== 'children')
  if (previousKeys.length !== nextKeys.length) {
    return true
  }
  return nextKeys.some(key => previous[key] !== next[key])
}

type HostContext = Record<string, never>
type HostNode = HostElement | HostText
type MiniProgramHostConfig = Reconciler.HostConfig<
  string,
  HostProps,
  HostRoot,
  HostElement,
  HostText,
  never,
  never,
  never,
  never,
  HostNode,
  HostContext,
  never,
  ReturnType<typeof setTimeout>,
  -1,
  null,
  null,
  never,
  never,
  never,
  never
>

let currentUpdatePriority = NoEventPriority
const hostContext: HostContext = {}

const hostConfig: MiniProgramHostConfig = {
  HostTransitionContext: createContext(null) as never,
  NotPendingTransition: null,
  afterActiveInstanceBlur() {},
  appendChild(parent: HostElement, child: HostElement | HostText) {
    parent.append(child)
  },
  appendChildToContainer(parent: HostRoot, child: HostElement | HostText) {
    parent.append(child)
  },
  appendInitialChild(parent: HostElement, child: HostElement | HostText) {
    parent.append(child, false)
  },
  beforeActiveInstanceBlur() {},
  bindToConsole(methodName, args) {
    // eslint-disable-next-line no-console -- Reconciler 的日志重放需要保留宿主 console 的方法和调用接收者。
    const method: unknown = console[methodName as keyof typeof console]
    return typeof method === 'function' ? method.bind(console, ...args) : () => {}
  },
  cancelTimeout: clearTimeout,
  clearContainer(container: HostRoot) {
    container.clear()
  },
  commitMount() {},
  commitTextUpdate(text: HostText, _previous: string, next: string) {
    text.setValue(next)
  },
  commitUpdate(
    element: HostElement,
    _type: string,
    previous: HostProps,
    next: HostProps,
  ) {
    if (!propsChanged(previous, next)) {
      return
    }
    element.updateProps(next, element.root.shouldNotifyPropUpdate(previous, next))
  },
  createInstance(type: string, props: HostProps, root: HostRoot) {
    return new HostElement(root, root.createElementSid(props), type, props)
  },
  createTextInstance(text: string, root: HostRoot) {
    return new HostText(root, root.nextSid(), text)
  },
  detachDeletedInstance() {},
  extraDevToolsConfig: null,
  finalizeInitialChildren() {
    return false
  },
  getChildHostContext(parentContext: HostContext) {
    return parentContext
  },
  getCurrentUpdatePriority() {
    return currentUpdatePriority
  },
  getInstanceFromNode() {
    return null
  },
  getInstanceFromScope() {
    return null
  },
  getPublicInstance(instance: HostElement | HostText) {
    return instance
  },
  getRootHostContext(): HostContext {
    return hostContext
  },
  getSuspendedCommitReason() {
    return null
  },
  hideInstance(instance: HostElement) {
    instance.updateProps({
      ...instance.props,
      hidden: true,
    })
  },
  hideTextInstance(instance: HostText) {
    instance.setValue('')
  },
  insertBefore(parent: HostElement, child: HostElement | HostText, before: HostElement | HostText) {
    parent.insertBefore(child, before)
  },
  insertInContainerBefore(parent: HostRoot, child: HostElement | HostText, before: HostElement | HostText) {
    parent.insertBefore(child, before)
  },
  isPrimaryRenderer: true,
  maySuspendCommit() {
    return false
  },
  maySuspendCommitInSyncRender() {
    return false
  },
  maySuspendCommitOnUpdate() {
    return false
  },
  noTimeout: -1,
  preloadInstance() {
    return true
  },
  prepareForCommit() {
    return null
  },
  preparePortalMount() {},
  prepareScopeUpdate() {},
  requestPostPaintCallback(callback: (time: number) => void) {
    setTimeout(() => callback(Date.now()), 0)
  },
  resetFormInstance() {},
  resolveEventTimeStamp() {
    return -1.1
  },
  resolveEventType() {
    return null
  },
  resolveUpdatePriority() {
    return currentUpdatePriority === NoEventPriority ? DefaultEventPriority : currentUpdatePriority
  },
  removeChild(parent: HostElement, child: HostElement | HostText) {
    parent.remove(child)
  },
  removeChildFromContainer(parent: HostRoot, child: HostElement | HostText) {
    parent.remove(child)
  },
  rendererPackageName,
  rendererVersion,
  resetAfterCommit(container: HostRoot) {
    container.flush()
  },
  resetTextContent() {},
  scheduleMicrotask(callback: () => void) {
    Promise.resolve().then(callback)
  },
  scheduleTimeout: setTimeout,
  setCurrentUpdatePriority(priority: number) {
    currentUpdatePriority = priority
  },
  shouldAttemptEagerTransition() {
    return false
  },
  shouldSetTextContent() {
    return false
  },
  supportsHydration: false,
  supportsMicrotasks: true,
  supportsMutation: true,
  supportsPersistence: false,
  suspendInstance() {},
  suspendOnActiveViewTransition() {},
  startSuspendingCommit() {
    return null
  },
  trackSchedulerEvent() {},
  unhideInstance(instance: HostElement, props: HostProps) {
    instance.updateProps(props)
  },
  unhideTextInstance(instance: HostText, text: string) {
    instance.setValue(text)
  },
  waitForCommitToBeReady() {
    return null
  },
  warnsIfNotActing: true,
}

const renderer = Reconciler(hostConfig)

export interface ReactMiniProgramRoot {
  dispatchEvent: (event: MiniProgramEventLike, phase?: ReactEventPhase) => void
  flush: () => void
  getSnapshot: () => ReturnType<HostRoot['snapshot']>
  render: (element: ReactNode) => void
  unmount: () => void
}

export interface ReactMiniProgramRootOptions {
  renderMode?: HostRenderMode
}

/** 同步提交回调中产生的状态更新。 */
export function flushSyncUpdates<Result>(callback: () => Result) {
  return renderer.flushSyncFromReconciler(callback)
}

function createContainer(root: HostRoot) {
  return renderer.createContainer(
    root,
    0,
    null,
    false,
    false,
    '',
    (error) => {
      throw error
    },
    () => {},
    (error) => {
      throw error
    },
    () => {},
    null,
  )
}

function installStaticTapPhaseBridges(adapter: MiniProgramPageAdapter, root: ReactMiniProgramRoot) {
  const page = adapter as MiniProgramPageAdapter & Record<string, unknown>
  const methods = [
    [WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME, 'capture'],
    [WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME, 'bubble'],
  ] as const
  const missing = methods.filter(([name]) => typeof page[name] !== 'function')

  for (const [name] of missing) {
    if (page[name] !== undefined) {
      throw new Error(`React static tap bridge ${name} already exists and is not a function`)
    }
    if (!Object.isExtensible(page)) {
      throw new Error(`React static tap bridge ${name} is missing and the page instance cannot be extended`)
    }
  }

  const installed: Array<{
    name: string
    handler: (event: MiniProgramEventLike) => void
    previous: PropertyDescriptor | undefined
  }> = []
  for (const [name, phase] of missing) {
    const handler = (event: MiniProgramEventLike) => root.dispatchEvent(event, phase)
    const previous = Object.getOwnPropertyDescriptor(page, name)
    Object.defineProperty(page, name, {
      configurable: true,
      value: handler,
      writable: true,
    })
    installed.push({ handler, name, previous })
  }

  return () => {
    for (const { handler, name, previous } of installed) {
      if (page[name] !== handler) {
        continue
      }
      if (previous) {
        Object.defineProperty(page, name, previous)
      }
      else {
        Reflect.deleteProperty(page, name)
      }
    }
  }
}

function createReactRoot(root: HostRoot): ReactMiniProgramRoot {
  const container = createContainer(root)
  return {
    dispatchEvent(event, phase) {
      renderer.flushSyncFromReconciler(() => dispatchHostEvent(root, event, phase))
      root.assertStaticTemplateValid()
      root.flush()
    },
    flush() {
      renderer.flushSyncFromReconciler()
      root.flush()
    },
    getSnapshot() {
      return root.snapshot()
    },
    render(element) {
      renderer.updateContainerSync(element, container, null)
      renderer.flushSyncWork()
      root.assertStaticTemplateValid()
      root.flush()
    },
    unmount() {
      root.beginUnmount()
      renderer.updateContainerSync(null, container, null)
      renderer.flushSyncWork()
      root.flush()
    },
  }
}

/** App 没有页面视图，只运行 hooks，因此不选择宿主渲染后端。 */
export function createReactAppRoot() {
  return createReactRoot(new HostRoot({ setData() {} }))
}

export function createReactMiniProgramRoot(
  adapter: MiniProgramPageAdapter,
  options: ReactMiniProgramRootOptions = {},
): ReactMiniProgramRoot {
  let root: HostRoot
  const backend = createNativeDomBackend(adapter, (target, event) => {
    renderer.flushSyncFromReconciler(() => dispatchHostEvent(root, {
      currentTarget: { dataset: { sid: target.sid } },
      detail: event.detail,
      stopPropagation: event.stopPropagation,
      target,
      type: event.type,
    }))
  })
  root = new HostRoot(adapter, options.renderMode, backend)
  const reactRoot = createReactRoot(root)
  if (options.renderMode !== 'static-bindings') {
    return reactRoot
  }

  const removeStaticTapPhaseBridges = installStaticTapPhaseBridges(adapter, reactRoot)
  return {
    ...reactRoot,
    unmount() {
      try {
        reactRoot.unmount()
      }
      finally {
        removeStaticTapPhaseBridges()
      }
    },
  }
}
