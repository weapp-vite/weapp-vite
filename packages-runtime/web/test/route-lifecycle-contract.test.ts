// @vitest-environment happy-dom

import type { ComponentPublicInstance, PageResizeEvent } from '../src/runtime/component/types'
import type { PageStackEntry } from '../src/runtime/polyfill/routeRuntime/options'
import {
  WEVU_PAGE_LAYOUT_NAME_KEY,
  WEVU_PAGE_LAYOUT_PROPS_KEY,
  WEVU_PAGE_LAYOUT_SETTER_KEY,
} from '@weapp-core/constants'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as wevu from 'wevu'
import {
  initializePageRoutes,
  navigateBack,
  navigateTo,
  registerComponent,
  registerPage,
} from '../src/runtime/polyfill/routeRuntime'
import {
  attachRouteMeta,
  augmentPageComponentOptions,
  dispatchPageLifetimeToComponents,
  hidePageInstance,
  showPageInstance,
} from '../src/runtime/polyfill/routeRuntime/lifecycle'
import { installWebModuleRegistration, registerWebWevuComponent } from '../src/runtime/wevu'

function createRecord() {
  return {
    hooks: {
      onHide: vi.fn(),
      onLoad: vi.fn(),
      onReady: vi.fn(),
      onShow: vi.fn(),
      onUnload: vi.fn(),
    },
    instances: new Set<any>(),
    tag: 'weapp-page-contract',
  }
}

describe('route page lifecycle contract', () => {
  afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('dispatches page lifetimes through light and shadow DOM trees', () => {
    const page = document.createElement('div') as any
    const renderRoot = document.createElement('main')
    page.renderRoot = renderRoot
    renderRoot.append(document.createTextNode('text'))
    const light = document.createElement('section') as any
    light.__weappInvokePageLifetime = vi.fn()
    const shadowHost = document.createElement('article')
    const shadow = shadowHost.attachShadow({ mode: 'open' })
    const shadowChild = document.createElement('span') as any
    shadowChild.__weappInvokePageLifetime = vi.fn()
    shadow.append(shadowChild)
    renderRoot.append(light, shadowHost)

    const payload = { size: { windowWidth: 380, windowHeight: 720 } }
    dispatchPageLifetimeToComponents(page, 'resize', payload)
    expect(light.__weappInvokePageLifetime).toHaveBeenCalledWith('resize', payload)
    expect(shadowChild.__weappInvokePageLifetime).toHaveBeenCalledWith('resize', payload)

    const shadowPage = document.createElement('div') as any
    shadowPage.attachShadow({ mode: 'open' })
    dispatchPageLifetimeToComponents(shadowPage, 'show')
    dispatchPageLifetimeToComponents(document.createElement('div') as any, 'hide')
    dispatchPageLifetimeToComponents({ renderRoot: {} } as any, 'show')
    dispatchPageLifetimeToComponents({ renderRoot: { querySelectorAll: vi.fn() } } as any, 'show')
  })

  it('delivers logical resize dimensions once to the active native or Wevu page and its components', async () => {
    const nativeId = 'pages/resize-native'
    const wevuId = 'pages/resize-wevu'
    const componentId = 'pages/resize-custom'
    const indirectId = 'pages/resize-indirect'
    const calls: Array<[string, number, number]> = []
    const capture = (name: string) => (event: PageResizeEvent) => {
      calls.push([name, event.size.windowWidth, event.size.windowHeight])
    }
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete')
    const width = vi.spyOn(window, 'innerWidth', 'get')
    const height = vi.spyOn(window, 'innerHeight', 'get')
    const resize = (w: number, h: number) => {
      width.mockReturnValue(w)
      height.mockReturnValue(h)
      window.dispatchEvent(new Event('resize'))
    }

    registerComponent({
      pageLifetimes: { resize: capture('child') },
    }, { id: 'resize-observer' })
    const template = () => '<wv-component-resize-observer></wv-component-resize-observer>'
    registerPage({
      data: { id: 'native' },
      onReady() {
        const page = this as ComponentPublicInstance & { onResize: (event: PageResizeEvent) => void }
        page.onResize({ size: { windowWidth: 320, windowHeight: 640 } })
      },
      onResize(this: ComponentPublicInstance, event) {
        capture(String(this.data.id))(event)
      },
    }, { id: nativeId, template })
    registerWebWevuComponent({
      features: { enableOnResize: true },
      setup() {
        wevu.onResize(capture('wevu'))
        return {}
      },
    }, { kind: 'page', id: wevuId, template })
    registerPage({
      methods: { onResize: capture('page method') },
      pageLifetimes: { resize: capture('page lifetime') },
    }, { id: componentId, template })
    const restore = installWebModuleRegistration({ kind: 'page', id: indirectId, template })
    try {
      wevu.defineComponent({
        onResize: capture('indirect method'),
        pageLifetimes: { resize: capture('indirect lifetime') },
      })
    }
    finally {
      restore()
    }

    initializePageRoutes([nativeId, wevuId, componentId, indirectId])
    await vi.waitFor(() => expect(document.querySelector('[data-weapp-page-active="true"]')?.shadowRoot?.querySelector('wv-component-resize-observer')).toBeInstanceOf(HTMLElement))
    resize(430, 850)
    await navigateTo({ url: `/${wevuId}` })
    await vi.waitFor(() => expect(document.querySelector(`[data-weapp-page="${wevuId}"]`)?.shadowRoot?.querySelector('wv-component-resize-observer')).toBeInstanceOf(HTMLElement))
    resize(840, 480)
    await navigateTo({ url: `/${componentId}` })
    await vi.waitFor(() => expect(document.querySelector(`[data-weapp-page="${componentId}"]`)?.shadowRoot?.querySelector('wv-component-resize-observer')).toBeInstanceOf(HTMLElement))
    resize(700, 460)
    await navigateTo({ url: `/${indirectId}` })
    await vi.waitFor(() => expect(document.querySelector(`[data-weapp-page="${indirectId}"]`)?.shadowRoot?.querySelector('wv-component-resize-observer')).toBeInstanceOf(HTMLElement))
    resize(460, 700)
    await navigateBack({ delta: 3 })
    resize(480, 840)

    expect(calls).toEqual([
      ['native', 320, 640],
      ['native', 430, 850],
      ['child', 430, 850],
      ['wevu', 840, 480],
      ['child', 840, 480],
      ['page method', 700, 460],
      ['page lifetime', 700, 460],
      ['child', 700, 460],
      ['indirect method', 460, 700],
      ['indirect lifetime', 460, 700],
      ['child', 460, 700],
      ['native', 480, 840],
      ['child', 480, 840],
    ])
  })

  it('runs augmented page hooks, layout setters, visibility, and entry cleanup', () => {
    const calls: string[] = []
    const record = createRecord()
    const visibleQueries: string[] = []
    record.hooks.onShow.mockImplementation(function (this: { options?: Record<string, string> }) {
      visibleQueries.push(this.options?.id ?? 'missing')
    })
    const component = augmentPageComponentOptions({
      lifetimes: {
        attached() {
          calls.push('original:attached')
        },
        created() {
          calls.push('original:created')
        },
        detached() {
          calls.push('original:detached')
        },
        ready() {
          calls.push('original:ready')
        },
      },
    }, record as any)
    const instance = document.createElement('div') as any
    instance.setData = vi.fn()
    const entry: PageStackEntry = { active: true, id: 'pages/home', query: { id: '7' } }
    attachRouteMeta(instance, { entry, id: 'pages/home', query: entry.query } as any)

    component.lifetimes!.created!.call(instance)
    expect(record.instances.has(instance)).toBe(true)
    instance[WEVU_PAGE_LAYOUT_SETTER_KEY](false)
    expect(instance.setData).toHaveBeenLastCalledWith({
      [WEVU_PAGE_LAYOUT_NAME_KEY]: '__wv_no_layout',
      [WEVU_PAGE_LAYOUT_PROPS_KEY]: {},
    })
    instance[WEVU_PAGE_LAYOUT_SETTER_KEY]('default', { title: 'Home' })
    expect(instance.setData).toHaveBeenLastCalledWith({
      [WEVU_PAGE_LAYOUT_NAME_KEY]: 'default',
      [WEVU_PAGE_LAYOUT_PROPS_KEY]: { title: 'Home' },
    })
    instance[WEVU_PAGE_LAYOUT_SETTER_KEY]('empty')
    expect(instance.setData).toHaveBeenLastCalledWith({
      [WEVU_PAGE_LAYOUT_NAME_KEY]: 'empty',
      [WEVU_PAGE_LAYOUT_PROPS_KEY]: {},
    })

    component.lifetimes!.attached!.call(instance)
    component.lifetimes!.attached!.call(instance)
    expect(entry.instance).toBe(instance)
    expect(record.hooks.onLoad).toHaveBeenCalledTimes(1)
    expect(record.hooks.onLoad).toHaveBeenCalledWith({ id: '7' })
    expect(record.hooks.onShow).toHaveBeenCalledTimes(2)

    component.lifetimes!.ready!.call(instance)
    showPageInstance(instance, record as any)
    hidePageInstance(instance, record as any)
    hidePageInstance(instance, record as any)
    showPageInstance(instance, record as any)
    expect(record.hooks.onHide).toHaveBeenCalledTimes(1)
    expect(record.hooks.onShow).toHaveBeenCalledTimes(3)
    expect(visibleQueries).toEqual(['7', '7', '7'])

    component.lifetimes!.detached!.call(instance)
    expect(entry.instance).toBeUndefined()
    expect(record.hooks.onUnload).toHaveBeenCalledTimes(1)
    expect(record.instances.has(instance)).toBe(false)
    expect(calls).toEqual([
      'original:created',
      'original:attached',
      'original:attached',
      'original:ready',
      'original:detached',
    ])
  })

  it('handles missing route metadata, inactive entries, and unloaded state guards', () => {
    const record = createRecord()
    const component = augmentPageComponentOptions({}, record as any)
    const instance = document.createElement('div') as any
    instance.setData = vi.fn()

    showPageInstance(instance, record as any)
    hidePageInstance(instance, record as any)
    component.lifetimes!.created!.call(instance)
    component.lifetimes!.attached!.call(instance)
    component.lifetimes!.ready!.call(instance)
    component.lifetimes!.detached!.call(instance)
    component.lifetimes!.detached!.call(instance)
    expect(record.hooks.onLoad).toHaveBeenCalledWith({})
    expect(record.hooks.onUnload).toHaveBeenCalledTimes(1)

    const inactive = document.createElement('div') as any
    const entry = { active: false, id: 'pages/inactive', query: {} }
    attachRouteMeta(inactive, { entry, id: entry.id, query: {} } as any)
    component.lifetimes!.created!.call(inactive)
    component.lifetimes!.attached!.call(inactive)
    component.lifetimes!.ready!.call(inactive)
    expect(record.hooks.onShow).toHaveBeenCalledTimes(1)
    component.lifetimes!.detached!.call(inactive)
  })
})
