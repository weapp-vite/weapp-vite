import type { ComponentOptions, ComponentPublicInstance } from '../../component'
import type { WeappComponentInstance } from '../../component/elementTypes'
import type { PageLifetimeInvocation } from '../../component/types'
import type { PageRecord, RouteMeta } from './options'
import { WEVU_PAGE_LAYOUT_NAME_KEY, WEVU_PAGE_LAYOUT_PROPS_KEY, WEVU_PAGE_LAYOUT_SETTER_KEY } from '@weapp-core/constants'
import { getEntryWebviewId } from './events'

const ROUTE_META_SYMBOL = Symbol('@weapp-vite/web:route-meta')
const PAGE_STATE_SYMBOL = Symbol('@weapp-vite/web:page-state')

interface RouteMetaCarrier {
  [ROUTE_META_SYMBOL]?: RouteMeta
  route?: string
  options?: Record<string, string>
  webviewId?: number
  __wxWebviewId__?: number
  renderer?: 'webview'
}

interface PageInstanceState {
  loaded: boolean
  visible: boolean
}

interface PageStateCarrier {
  [PAGE_STATE_SYMBOL]?: PageInstanceState
}

type PageLifetimeAwareComponent = HTMLElement & Partial<Pick<WeappComponentInstance, '__weappInvokePageLifetime'>>

function getRouteMeta(instance: ComponentPublicInstance): RouteMeta | undefined {
  return (instance as RouteMetaCarrier)[ROUTE_META_SYMBOL]
}

function getPageState(instance: ComponentPublicInstance): PageInstanceState {
  const target = instance as PageStateCarrier
  target[PAGE_STATE_SYMBOL] ??= { loaded: false, visible: false }
  return target[PAGE_STATE_SYMBOL]!
}

function walkElementsDeep(root: ParentNode, collector: Set<HTMLElement>) {
  const nodes = Array.from((root as ParentNode & { childNodes?: ArrayLike<unknown> }).childNodes ?? [])
  for (const node of nodes) {
    if (!(node instanceof HTMLElement)) {
      continue
    }
    collector.add(node)
    walkElementsDeep(node, collector)
    if (node.shadowRoot) {
      walkElementsDeep(node.shadowRoot, collector)
    }
  }
}

export function dispatchPageLifetimeToComponents(
  page: ComponentPublicInstance,
  ...invocation: PageLifetimeInvocation
) {
  const host = page as ComponentPublicInstance & {
    renderRoot?: ShadowRoot | HTMLElement
    shadowRoot?: ShadowRoot | null
  }
  const root = host.renderRoot ?? host.shadowRoot ?? host
  if (!root || typeof root.querySelectorAll !== 'function') {
    return
  }
  const elements = new Set<HTMLElement>()
  walkElementsDeep(root, elements)
  for (const element of elements) {
    const component = element as PageLifetimeAwareComponent
    if (typeof component.__weappInvokePageLifetime === 'function') {
      component.__weappInvokePageLifetime(...invocation)
    }
  }
}

export function attachRouteMeta(
  element: HTMLElement & ComponentPublicInstance,
  meta: RouteMeta,
) {
  const carrier = element as RouteMetaCarrier
  carrier[ROUTE_META_SYMBOL] = meta
  carrier.route = meta.id
  carrier.options = meta.query
  carrier.webviewId = getEntryWebviewId(meta.entry)
  carrier.__wxWebviewId__ = carrier.webviewId
  carrier.renderer = 'webview'
}

export function hidePageInstance(instance: ComponentPublicInstance, record: PageRecord) {
  const state = getPageState(instance)
  if (!state.visible) {
    return
  }
  dispatchPageLifetimeToComponents(instance, 'hide')
  record.hooks.onHide?.call(instance)
  state.visible = false
}

export function showPageInstance(instance: ComponentPublicInstance, record: PageRecord) {
  const state = getPageState(instance)
  if (state.visible || !state.loaded) {
    return
  }
  record.hooks.onShow?.call(instance)
  dispatchPageLifetimeToComponents(instance, 'show')
  state.visible = true
}

export function augmentPageComponentOptions(component: ComponentOptions, record: PageRecord) {
  const lifetimes = component.lifetimes ?? {}
  const originalCreated = lifetimes?.created
  const originalAttached = lifetimes?.attached
  const originalReady = lifetimes?.ready
  const originalDetached = lifetimes?.detached

  const onResize = record.hooks.onResize
  const componentResize = component.pageLifetimes?.resize

  const enhanced: ComponentOptions = {
    ...component,
    ...(onResize && {
      pageLifetimes: {
        ...component.pageLifetimes,
        resize: componentResize
          ? function resize(event) {
            onResize.call(this, event)
            componentResize.call(this, event)
          }
          : onResize,
      },
    }),
    lifetimes: {
      ...lifetimes,
      created(this: ComponentPublicInstance) {
        originalCreated?.call(this)
        const target = this as ComponentPublicInstance & Record<string, any>
        target[WEVU_PAGE_LAYOUT_SETTER_KEY] = (layout: string | false, props?: Record<string, any>) => {
          target.setData?.({
            [WEVU_PAGE_LAYOUT_NAME_KEY]: layout === false ? '__wv_no_layout' : layout,
            [WEVU_PAGE_LAYOUT_PROPS_KEY]: layout === false ? {} : (props ?? {}),
          })
        }
        getPageState(this)
        record.instances.add(this)
      },
      attached(this: ComponentPublicInstance) {
        originalAttached?.call(this)
        const meta = getRouteMeta(this)
        if (meta?.entry) {
          meta.entry.instance = this
        }
        const state = getPageState(this)
        if (!state.loaded) {
          record.hooks.onLoad?.call(this, meta?.query ?? {})
          state.loaded = true
        }
        if (meta?.entry.active !== false) {
          record.hooks.onShow?.call(this)
          state.visible = true
        }
      },
      ready(this: ComponentPublicInstance) {
        originalReady?.call(this)
        record.hooks.onReady?.call(this)
        if (getPageState(this).visible) {
          dispatchPageLifetimeToComponents(this, 'show')
        }
        const entry = getRouteMeta(this)?.entry
        if (entry) {
          entry.ready = true
          entry.onRouteReady?.()
        }
      },
      detached(this: ComponentPublicInstance) {
        originalDetached?.call(this)
        const meta = getRouteMeta(this)
        if (meta?.entry) {
          meta.entry.instance = undefined
        }
        const state = getPageState(this)
        hidePageInstance(this, record)
        if (state.loaded) {
          record.hooks.onUnload?.call(this)
        }
        state.loaded = false
        state.visible = false
        record.instances.delete(this)
      },
    },
  }

  return enhanced
}
