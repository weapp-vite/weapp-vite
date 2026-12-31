import type { App as VueApp } from 'vue'
import type { HeadlessWxAppHideOptions, HeadlessWxLaunchOptions } from '../src'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp, ref } from 'vue'
import { useWorkbenchSession } from '../../../demos/web/src/composables/useWorkbenchSession'
import SimulatorE2EApp from '../../../demos/web/src/e2e/SimulatorE2EApp.vue'
import { builtInScenarios } from '../../../demos/web/src/scenarios'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { querySelectorAll } from '../src/view/selectors'
import { componentNavigationFiles } from '../test/helpers/componentNavigation'
import { conditionalSlotFiles } from '../test/helpers/conditionalSlots'
import { importedTemplateFiles } from '../test/helpers/importedTemplates'
import { createNativeConstructionFiles, nativeConstructionTrace } from '../test/helpers/nativeConstructionPhases'
import { objectLoopFiles } from '../test/helpers/objectLoops'
import { unprojectedSlotFiles } from '../test/helpers/unprojectedSlots'
import { wxsFiles } from '../test/helpers/wxs'
import '../../../demos/web/src/styles.css'

interface SimulatorE2EApi {
  callComponentMethod: (scopeId: string, method: string, ...args: any[]) => unknown
  findComponentScopeIds: (selector: string) => string[]
  getFileText: (filePath: string) => string | null
  getState: () => {
    appData: string
    currentRoute: string
    currentScenarioId: string
    errorMessage: string
    pageData: string
    pageRoutes: string[]
    pageStack: string[]
    previewMarkup: string
    requestLogData: string
    selectedScope: { scopeId?: string, type?: string } | null
    storageData: string
    toastData: string
    viewportSize: { height: number, width: number }
  }
  mockActionSheet: (definition?: { cancel?: boolean, tapIndex?: number }) => void
  mockModal: (definition?: { cancel?: boolean, confirm?: boolean }) => void
  navigateBack: (delta?: number) => void
  openRoute: (route: string) => void
  pickScenario: (scenarioId: string) => void
  selectScope: (scopeId: string) => void
  readScopeSnapshot: (scopeId: string) => unknown
  renderCurrentPage: () => string
  runPageMethod: (method: string) => void
  setNetworkType: (networkType: 'wifi' | '2g' | '3g' | '4g' | '5g' | 'none' | 'unknown') => void
  sessionSnapshot: () => {
    actionSheetLogs: unknown[]
    currentPageBackground: unknown
    currentPageNavigationBar: unknown
    deviceInfo: unknown
    directorySnapshot: string[]
    downloadFileLogs: unknown[]
    enterOptions: HeadlessWxLaunchOptions | null
    fileSnapshot: Record<string, string>
    launchOptions: HeadlessWxLaunchOptions | null
    modalLogs: unknown[]
    networkType: unknown
    previewImage: unknown
    pullDownRefreshState: { active: boolean, stopCalls: number } | null
    requestLogs: unknown[]
    savedFileList: Array<{ createTime: number, filePath: string, size: number }>
    shareMenu: unknown
    storageSnapshot: Record<string, unknown>
    tabBarSnapshot: unknown
    toast: unknown
    uploadFileLogs: unknown[]
  }
  triggerAppHide: (options: HeadlessWxAppHideOptions) => void
  triggerAppShow: (options?: HeadlessWxLaunchOptions) => void
  triggerPullDownRefresh: () => void
  triggerReachBottom: () => void
  triggerResize: (width: number, height: number) => void
  triggerRouteDone: (payload?: Record<string, unknown>) => void
}

function getBridge() {
  return (window as any).__SIMULATOR_E2E__ as SimulatorE2EApi | undefined
}

async function waitFor<T>(
  read: () => T,
  predicate: (value: T) => boolean,
  timeout = 30_000,
  interval = 50,
) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const value = read()
    if (predicate(value)) {
      return value
    }
    await new Promise(resolve => setTimeout(resolve, interval))
  }
  throw new Error('[simulator-browser-e2e] Timed out waiting for condition.')
}

function parseJsonString<T>(value: string): T {
  return JSON.parse(value) as T
}

describe('simulator browser e2e', { concurrent: false }, () => {
  it('renders values read from native component data through a page ref', () => {
    const files: Array<[string, string]> = [
      ['app.json', JSON.stringify({ pages: ['pages/index/index'] })],
      ['app.js', 'App({})'],
      ['pages/index/index.json', JSON.stringify({ usingComponents: { probe: '/components/probe' } })],
      ['pages/index/index.js', `Page({data:{label:'pending'},inspect(){this.setData({label:this.selectComponent('#probe').readNative()})},update(){this.selectComponent('#probe').update();this.inspect()}})`],
      ['pages/index/index.wxml', '<probe id="probe" /><text id="ref-label">{{label}}</text>'],
      ['components/probe.json', '{"component":true}'],
      ['components/probe.js', `Component({data:{label:'native'},methods:{readNative(){return this.__data__.label},update(){this.setData({label:'updated'})}}})`],
      ['components/probe.wxml', '<text>{{label}}</text>'],
    ]
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(files) })
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const page = session.reLaunch('/pages/index/index')
      session.renderCurrentPage()
      page.inspect()
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#ref-label')?.textContent).toBe('native')
      page.update()
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#ref-label')?.textContent).toBe('updated')
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it('retains component lifecycle DOM when returning to a cached tab', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(componentNavigationFiles) })
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const page = session.reLaunch('/pages/a/index')
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#history')?.textContent).toBe('hide=0 show=1')
      session.switchTab('/pages/b/index')
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#history')).toBeNull()
      session.switchTab('/pages/a/index')
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#history')?.textContent).toBe('hide=1 show=2')
      page.setData({ visible: false })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#history')).toBeNull()
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it('renders object and numeric WXML loops and updates their DOM', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(objectLoopFiles) })
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const page = session.reLaunch('/pages/index/index')
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#api-fetch')?.textContent).toBe('fetch=function')
      expect(preview.querySelector('#api-xmlHttpRequest')?.textContent).toBe('xmlHttpRequest=undefined')
      page.setData({ apis: { response: 'function' } })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#api-fetch')).toBeNull()
      expect(preview.querySelector('#api-response')?.textContent).toBe('response=function')
      page.setData({ apis: 4 })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(Array.from(preview.querySelectorAll('text'), item => item.textContent)).toEqual(['0=0', '1=1', '2=2', '3=3'])
      page.setData({ apis: 0 })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('text')).toBeNull()
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it('queries route attributes in rendered navigation links', () => {
    const files: Array<[string, string]> = objectLoopFiles.map(([file, source]) => [file, file.endsWith('.wxml')
      ? '<navigator url="{{url}}"><text class="path">detail</text></navigator>'
      : source])
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(files) })
    try {
      const page = session.reLaunch('/pages/index/index')
      page.setData({ url: '/pages/detail/index?id=42&from=home' })
      const rendered = session.renderCurrentPage()
      const nodes = querySelectorAll(rendered.root, 'navigator[url="/pages/detail/index?id=42&from=home"] .path')
      expect(nodes).toHaveLength(1)
    }
    finally {
      session.close()
    }
  })

  it('renders WXS calls through the browser session without leaking page modules into imports or components', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(wxsFiles) })
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const page = session.reLaunch('/pages/index/index')
      for (const [platform, variant] of [['weapp', 'primary'], ['updated', 'danger']]) {
        page.setData({ platform, variants: [variant] })
        preview.innerHTML = session.renderCurrentPage().wxml
        expect(preview.querySelector('#platform-marker')?.textContent).toBe(`MP_PLATFORM=${platform}`)
        const tagged = preview.querySelector('#tagged')
        expect(tagged?.className).toBe(`van-button van-button--${variant}`)
        expect(tagged?.textContent).toBe('Array,Object,String,Number,Boolean,Date,RegExp,Function')
        expect(preview.querySelector('#local')?.textContent).toBe(platform)
        expect(preview.querySelector('#imported')?.textContent).toBe(`imported:${platform}`)
        expect(preview.querySelector('#component')?.textContent).toBe(`component:${platform}`)
        expect(preview.querySelector('#import-leak')?.textContent).toBe('')
        expect(preview.querySelector('#component-leak')?.textContent).toBe('')
        expect(preview.querySelector('#inline')?.textContent).toBe('undefined:undefined')
        expect(preview.querySelector('#payload')?.textContent).toBe('wxs-copy')
        expect(preview.querySelector('#literal')?.textContent).toBe('<tag></script> value.constructor')
        expect([...preview.querySelectorAll('.loop')].map(node => node.textContent)).toEqual([platform, 'second'])
        expect(preview.querySelector('wxs')).toBeNull()
        expect(page.data.payload).toEqual({ label: 'original' })
      }
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it('renders imported templates with private dependencies and component page query', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(importedTemplateFiles) })
    const page = session.reLaunch('/pages/index/index?source=router')
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#query')?.textContent).toBe('router:router')
      expect(preview.querySelector('#card .label')?.textContent).toBe('initial')
      expect([...preview.querySelectorAll('.label')].map(node => node.textContent)).toEqual(['initial', 'initial'])
      expect(preview.querySelector('#not-exported')).toBeNull()
      page.setData({ label: 'updated' })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect([...preview.querySelectorAll('.label')].map(node => node.textContent)).toEqual(['updated', 'updated'])
    }
    finally {
      preview.remove()
    }
  })

  it('removes conditional slot nodes after closing and reopening the host', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(conditionalSlotFiles) })
    const page = session.reLaunch('/pages/index/index')
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#first')?.textContent).toBe('first-initial')
      expect(preview.querySelector('#header')?.textContent).toBe('header-initial')
      expect(preview.querySelector('#second')).toBeNull()
      page.setData({ branch: 1, open: false, label: 'updated' })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#first')).toBeNull()
      page.setData({ open: true })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#first')).toBeNull()
      expect(preview.querySelector('#header')).toBeNull()
      expect(preview.querySelector('#second')?.textContent).toBe('second-updated')
      expect(preview.querySelector('#third')).toBeNull()
      page.setData({ branch: 2 })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#second')).toBeNull()
      expect(preview.querySelector('#third')?.textContent).toBe('third-updated')
    }
    finally {
      preview.remove()
    }
  })

  it('keeps unprojected declarations alive while updating the visible keyed slot tree', () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(unprojectedSlotFiles) })
    const page = session.reLaunch('/pages/index/index')
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const original = page.findLeaf('one')
      const events = page.readEvents() as Array<{ kind: string, label: string }>
      expect(events.map(event => event.label).sort()).toEqual(['header', 'one', 'three', 'two'])
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('.leaf-label')).toBeNull()
      page.setData({ open: true })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect([...preview.querySelectorAll('.leaf-label')].map(node => node.textContent)).toEqual(['header', 'one', 'two', 'three'])
      page.setData({ open: false, rows: [{ id: 'a', label: 'three' }, { id: 'a/b', label: 'two' }, { id: '1', label: 'one' }] })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('.leaf-label')).toBeNull()
      expect(page.findLeaf('one')).toBe(original)
      page.setData({ open: true })
      preview.innerHTML = session.renderCurrentPage().wxml
      expect([...preview.querySelectorAll('.leaf-label')].map(node => node.textContent)).toEqual(['header', 'three', 'two', 'one'])
      expect(events.map(event => event.kind)).toEqual(['attached', 'attached', 'attached', 'attached'])
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it.each([false, true])('matches native construction and event phases with an initially open=%s outlet', async (open) => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(createNativeConstructionFiles(open)) })
    const preview = document.createElement('div')
    document.body.append(preview)
    try {
      const page = session.reLaunch('/pages/index/index')
      const events = await waitFor(
        () => page.readEvents(),
        value => Array.isArray(value) && value.at(-1)?.at === 'page.ready',
      )
      expect(events).toEqual(nativeConstructionTrace)
      preview.innerHTML = session.renderCurrentPage().wxml
      expect(preview.querySelector('#internal')?.textContent).toBe('passed')
      expect(preview.textContent).toBe(open ? 'passedslotted' : 'passed')
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  let app: VueApp | undefined
  let defaultViewportSize = { height: 812, width: 375 }
  let mountNode: HTMLDivElement | undefined

  beforeAll(async () => {
    mountNode = document.createElement('div')
    mountNode.id = 'app'
    document.body.innerHTML = ''
    document.body.appendChild(mountNode)
    app = createApp(SimulatorE2EApp)
    app.mount(mountNode)

    await waitFor(
      () => getBridge(),
      bridge => typeof bridge?.getState === 'function',
    )
    defaultViewportSize = getBridge()!.getState().viewportSize
  })

  beforeEach(async () => {
    const bridge = getBridge()!
    bridge.pickScenario('wechat-template')
    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'wechat-template' && state.currentRoute === 'pages/index/index',
      20_000,
    )
  })

  afterEach(() => {
    getBridge()?.triggerResize(defaultViewportSize.width, defaultViewportSize.height)
  })

  afterAll(() => {
    app?.unmount()
    mountNode?.remove()
  })

  it('boots the demo with the default scenario and renders a page', () => {
    const state = getBridge()!.getState()
    expect(state.currentScenarioId).toBe('wechat-template')
    expect(state.currentRoute).toBe('pages/index/index')
    expect(state.pageStack).toEqual(['pages/index/index'])
    expect(state.previewMarkup).toContain('page')
    expect(state.previewMarkup).toContain('id="template-metric-summary"')
    expect(state.previewMarkup).toContain('模板指标 12')
    expect(state.previewMarkup).not.toContain('<template')
    expect(getBridge()!.sessionSnapshot().deviceInfo).toMatchObject({
      brand: 'devtools',
      model: 'headless-simulator',
      platform: 'devtools',
    })
    const reloadIcon = mountNode!.querySelector('[class~="icon-[mdi--reload]"]')
    expect(reloadIcon).not.toBeNull()
    expect(getComputedStyle(reloadIcon!).maskImage).toContain('data:image/svg+xml')
    const reloadBounds = reloadIcon!.getBoundingClientRect()
    expect(reloadBounds.width).toBeGreaterThan(0)
    expect(reloadBounds.height).toBeGreaterThan(0)
  })

  it('keeps the page selected by App.onLaunch in the rendered browser preview', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('launch-redirect')
    const state = await waitFor(
      () => bridge.getState(),
      next => next.currentScenarioId === 'launch-redirect'
        && next.currentRoute === 'pages/login/index'
        && next.previewMarkup.includes('id="launch-login"')
        && parseJsonString<{ events: string[] }>(next.appData).events.includes('login:ready'),
    )
    expect(state.pageStack).toEqual(['pages/login/index'])
    expect(state.previewMarkup).toContain('login: launch')
    expect(parseJsonString<{ loads: string[], launchCalls: number }>(state.appData))
      .toMatchObject({ loads: ['home', 'login'], launchCalls: 1 })
    expect(parseJsonString<{ events: string[] }>(state.appData).events).toEqual([
      'app:launch:start',
      'app:launch:end',
      'app:show',
      'home:load',
      'home:show',
      'home:unload',
      'login:load',
      'login:show',
      'redirect:success',
      'redirect:complete',
      'login:ready',
    ])
    bridge.openRoute('pages/home/index')
    const home = await waitFor(
      () => bridge.getState(),
      next => next.currentRoute === 'pages/home/index',
    )
    expect(home.previewMarkup).toContain('id="launch-home"')
  })

  it('selects the redirected launch page when loading a project directly', () => {
    const state = useWorkbenchSession(ref({ height: 812, width: 375 }))
    const scenario = builtInScenarios.find(item => item.id === 'launch-redirect')!
    try {
      state.loadSession(scenario.name, scenario.files, scenario.id)
      expect(state.previewMarkup.value).toContain('id="launch-login"')
      expect(state.selectedScope.value).toMatchObject({
        scopeId: 'page:pages/login/index',
        type: 'page',
      })
    }
    finally {
      state.session.value?.close()
    }
  })

  it('loads a subpackage module through require.async in the browser demo', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('require-async')
    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'require-async' && state.currentRoute === 'pages/index/index',
      20_000,
    )

    bridge.runPageMethod('loadAsyncModule')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => parseJsonString<{ asyncResult: string }>(nextState.pageData).asyncResult.length > 0,
      20_000,
    )

    expect(parseJsonString<{ asyncResult: string }>(state.pageData).asyncResult)
      .toBe('async-default:async-named')
    expect(parseJsonString<{ runtimeGlobals: Record<string, string> }>(state.pageData).runtimeGlobals).toEqual({
      btoa: 'undefined',
      crypto: 'undefined',
      CustomEvent: 'undefined',
      document: 'undefined',
      Event: 'undefined',
      fetch: 'undefined',
      global: 'undefined',
      location: 'undefined',
      navigator: 'undefined',
      queueMicrotask: 'undefined',
      self: 'undefined',
      window: 'undefined',
    })
  })

  it('loads local plugin exports, components, and pages in the browser demo', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('plugin-runtime')
    const hostState = await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'plugin-runtime'
        && state.currentRoute === 'pages/index/index'
        && state.previewMarkup.includes('id="plugin-runtime-card"'),
      20_000,
    )

    expect(hostState.previewMarkup).toContain('plugin card: 42')
    bridge.runPageMethod('openPluginPage')
    const pluginState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'plugin-private://wxpluginprovider/pages/hello/index',
      20_000,
    )
    expect(pluginState.previewMarkup).toContain('id="plugin-runtime-page"')
    expect(pluginState.previewMarkup).toContain('plugin page')
  })

  it('keeps wx storage state observable through the browser debug bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-lab' && state.currentRoute === 'pages/lab/index',
      20_000,
    )
    bridge.runPageMethod('storeSnapshot')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => parseJsonString<Record<string, any>>(nextState.pageData).storageSnapshot !== '',
      20_000,
    )
    const pageData = parseJsonString<{ storageSnapshot: string }>(state.pageData)
    const pageStorageSnapshot = parseJsonString<Record<string, unknown>>(pageData.storageSnapshot)
    expect(pageStorageSnapshot).toEqual({
      count: 3,
      status: 'stable',
    })
    expect(parseJsonString<Record<string, unknown>>(state.storageData)).toEqual({
      'component-lab': {
        ...pageStorageSnapshot,
      },
    })
  })

  it('preserves PascalCase WXML component aliases in the browser runtime', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentScenarioId === 'component-lab'
        && nextState.currentRoute === 'pages/lab/index'
        && nextState.previewMarkup.includes('data-sim-component="PascalCaseCard"'),
      20_000,
    )

    const scopeIds = bridge.findComponentScopeIds('PascalCaseCard')
    expect(scopeIds).toHaveLength(1)
    expect(bridge.readScopeSnapshot(scopeIds[0])).toMatchObject({
      properties: {
        status: 'pascal',
      },
      type: 'component',
    })
  })

  it('matches WeChat component event binding precedence in the browser runtime', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-lab' && state.currentRoute === 'pages/lab/index',
      20_000,
    )
    bridge.runPageMethod('runEventBindingCompatibility')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => parseJsonString<Record<string, any>>(nextState.pageData).eventBindingCompatibility.length === 5,
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(state.pageData).eventBindingCompatibility).toEqual([
      'legacy-probe',
      'colon-hyphen',
      'legacy-underscore',
      'colon-underscore',
      'legacy-duplicate-underscore',
    ])
  })

  it('runs uni event bus and font APIs in the browser runtime', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-lab' && state.currentRoute === 'pages/lab/index',
      20_000,
    )
    bridge.runPageMethod('runUniCompatibilityLab')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => Boolean(parseJsonString<Record<string, any>>(nextState.pageData).uniCompatibilityInfo),
      20_000,
    )
    const pageData = parseJsonString<{ uniCompatibilityInfo: string }>(state.pageData)
    expect(parseJsonString(pageData.uniCompatibilityInfo)).toEqual({
      events: ['on:first', 'once:first', 'on:second'],
      fontResult: { errMsg: 'loadFontFace:ok' },
      locale: 'zh-Hans',
      pixels: 50,
      safeAreaInsets: {
        bottom: 0,
        left: 0,
        right: 0,
        top: 20,
      },
    })
  })

  it('runs Component() page methods and lifecycles through the browser bridge', async () => {
    const bridge = getBridge()!
    const initialResizeMarker = `resize:${bridge.getState().viewportSize.width}`
    bridge.pickScenario('component-page')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-page'
        && state.currentRoute === 'pages/index/index'
        && parseJsonString<{ lifecycleLog?: string[] }>(state.pageData).lifecycleLog?.includes('routeDone:undefined') === true,
      20_000,
    )
    bridge.triggerRouteDone({ from: 'browser-e2e' })
    bridge.triggerResize(412, 915)
    bridge.runPageMethod('snapshotLifecycle')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.previewMarkup.includes('routeDone:browser-e2e|resize:412'),
      20_000,
    )
    expect(state.errorMessage).toBe('')
    expect(state.previewMarkup).toContain('data-scenario="component-page"')
    expect(state.previewMarkup).toContain(`created|attached|load|show|${initialResizeMarker}|ready|routeDone:undefined|routeDone:browser-e2e|resize:412`)
    expect(parseJsonString<Record<string, any>>(state.pageData)).toMatchObject({
      lifecycleLog: ['created', 'attached', 'load', 'show', initialResizeMarker, 'ready', 'routeDone:undefined', 'routeDone:browser-e2e', 'resize:412'],
      snapshot: `created|attached|load|show|${initialResizeMarker}|ready|routeDone:undefined|routeDone:browser-e2e|resize:412`,
    })
    const previewShadowRoot = Array.from(mountNode!.querySelectorAll('*'))
      .map(element => element.shadowRoot)
      .find((root): root is ShadowRoot => root !== null)
    await waitFor(
      () => previewShadowRoot?.querySelector('#attachment-bound-value')?.textContent,
      value => value === 'attachment-bound-value',
    )
    expect(previewShadowRoot?.querySelector('#attachment-bound-value')?.textContent).toBe('attachment-bound-value')

    bridge.runPageMethod('openNext')
    await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/next/index' && nextState.pageStack.length === 2,
      20_000,
    )
    bridge.navigateBack()
    await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/index/index' && nextState.pageStack.length === 1,
      20_000,
    )
    bridge.runPageMethod('snapshotLifecycle')

    const resumedState = await waitFor(
      () => bridge.getState(),
      nextState => nextState.previewMarkup.includes('resize:412|hide|show'),
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(resumedState.pageData)).toMatchObject({
      lifecycleLog: [
        'created',
        'attached',
        'load',
        'show',
        initialResizeMarker,
        'ready',
        'routeDone:undefined',
        'routeDone:browser-e2e',
        'resize:412',
        'hide',
        'show',
      ],
    })
    await waitFor(
      () => previewShadowRoot?.querySelector('#attachment-bound-value')?.textContent,
      value => value === 'attachment-bound-value',
    )
    expect(previewShadowRoot?.querySelector('#attachment-bound-value')?.textContent).toBe('attachment-bound-value')
  })

  it('switches scenarios and keeps browser session runtime functional', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-lab' && state.currentRoute === 'pages/lab/index',
      20_000,
    )

    bridge.runPageMethod('inspectCard')
    bridge.runPageMethod('inspectCardIntersection')
    bridge.runPageMethod('inspectCardMedia')
    bridge.runPageMethod('inspectCardVideo')
    bridge.runPageMethod('inspectCompoundCard')
    bridge.runPageMethod('inspectScopedComponentQuery')
    bridge.runPageMethod('inspectScopedSelectAll')
    bridge.runPageMethod('inspectScopedMetaQuery')
    bridge.runPageMethod('inspectCompoundSelector')
    bridge.runPageMethod('runVideoContextLab')
    bridge.runPageMethod('runIntersectionObserverLab')
    bridge.runPageMethod('runMediaQueryObserverLab')
    bridge.runPageMethod('runAnimationLab')
    bridge.runPageMethod('runCanvasLab')
    bridge.runPageMethod('exportCanvasLab')
    bridge.runPageMethod('saveExportedCanvasLab')
    bridge.runPageMethod('saveMissingCanvasImageLab')
    bridge.runPageMethod('inspectExportedCanvasImageLab')
    bridge.runPageMethod('inspectMissingCanvasImageLab')
    bridge.runPageMethod('previewCanvasImageLab')
    bridge.runPageMethod('previewInvalidCanvasImageLab')
    bridge.runPageMethod('chooseImageLab')
    bridge.runPageMethod('chooseMessageFileLab')
    bridge.runPageMethod('inspectFileInfoLab')
    bridge.runPageMethod('inspectMissingFileInfoLab')
    bridge.runPageMethod('openDocumentLab')
    bridge.runPageMethod('openMissingDocumentLab')
    bridge.runPageMethod('startPullDownRefreshLab')
    bridge.runPageMethod('clipboardLab')
    bridge.runPageMethod('loadingLab')
    bridge.runPageMethod('showShareMenuLab')
    bridge.runPageMethod('updateShareMenuLab')
    bridge.runPageMethod('hideShareMenuLab')
    bridge.runPageMethod('openDefaultModalLab')
    bridge.mockModal({ confirm: false })
    bridge.runPageMethod('openCancelModalLab')
    bridge.runPageMethod('openDefaultActionSheetLab')
    bridge.mockActionSheet({ cancel: true })
    bridge.runPageMethod('openCancelActionSheetLab')
    bridge.runPageMethod('hideTabBarLab')
    bridge.runPageMethod('showTabBarLab')
    bridge.runPageMethod('showTabBarDotLab')
    bridge.runPageMethod('setTabBarBadgeLab')
    bridge.runPageMethod('removeTabBarBadgeLab')
    bridge.runPageMethod('showTabBarDotLab')
    bridge.runPageMethod('hideTabBarDotLab')
    bridge.runPageMethod('updateNavigationTitleLab')
    bridge.runPageMethod('updateNavigationColorLab')
    bridge.runPageMethod('showNavigationLoadingLab')
    bridge.runPageMethod('hideNavigationLoadingLab')
    bridge.runPageMethod('setLightBackgroundLab')
    bridge.runPageMethod('setBackgroundColorLab')
    bridge.runPageMethod('setInvalidBackgroundLab')
    bridge.runPageMethod('startWatchingNetworkLab')
    bridge.runPageMethod('inspectNetworkLab')
    bridge.runPageMethod('inspectLocationLab')
    bridge.setNetworkType('none')
    bridge.setNetworkType('4g')
    bridge.runPageMethod('stopWatchingNetworkLab')
    bridge.setNetworkType('5g')
    bridge.runPageMethod('compressChosenImageLab')
    bridge.runPageMethod('compressMissingImageLab')
    bridge.runPageMethod('chooseVideoLab')
    bridge.runPageMethod('saveMissingChosenVideoLab')
    bridge.runPageMethod('inspectChosenVideoLab')
    bridge.runPageMethod('inspectMissingChosenVideoLab')
    bridge.runPageMethod('chooseMediaLab')
    bridge.runPageMethod('saveTempVideoLab')
    bridge.runPageMethod('saveMissingTempVideoLab')
    bridge.runPageMethod('inspectCanvasQuery')
    bridge.triggerResize(412, 915)
    bridge.runPageMethod('runFileManagerLab')
    bridge.runPageMethod('runMissingStatLab')
    bridge.runPageMethod('runMissingReadDirLab')
    bridge.runPageMethod('runMissingReadFileLab')
    bridge.runPageMethod('runMissingUnlinkLab')
    bridge.runPageMethod('runMissingCopyFileLab')
    bridge.runPageMethod('runMissingMkdirLab')
    bridge.runPageMethod('runMissingRenameLab')
    bridge.runPageMethod('runMissingRmdirLab')
    bridge.runPageMethod('runMissingAccessLab')
    bridge.runPageMethod('runUnsupportedWriteEncodingLab')
    bridge.runPageMethod('runUnsupportedAppendEncodingLab')
    bridge.runPageMethod('runUnsupportedReadEncodingLab')
    bridge.runPageMethod('loadMockQueue')
    bridge.runPageMethod('runFileTransferLab')
    bridge.runPageMethod('runFileTransferFailureLab')
    bridge.runPageMethod('runSaveFileMissingTempLab')
    bridge.runPageMethod('runSavedCopyOverwriteLab')
    bridge.runPageMethod('runSavedOverwriteLab')
    bridge.runPageMethod('runSavedOrderingLab')
    bridge.runPageMethod('runSavedRemovalLab')
    bridge.runPageMethod('runSavedMissingInfoLab')
    bridge.runPageMethod('runSavedMissingRemovalLab')
    bridge.runPageMethod('runSavedRenameOverwriteLab')
    bridge.runPageMethod('runSavedRenameOutLab')
    bridge.runPageMethod('storeSnapshot')
    bridge.runPageMethod('toastSnapshot')

    const state = await waitFor(
      () => bridge.getState(),
      (nextState) => {
        const pageData = parseJsonString<Record<string, any>>(nextState.pageData)
        return Boolean(
          pageData.componentSnapshot
          && pageData.compoundComponentSnapshot
          && pageData.scopedComponentRect
          && pageData.scopedComponentList
          && pageData.scopedComponentMeta
          && pageData.compoundSelectorSnapshot
          && pageData.intersectionObserverSnapshot
          && pageData.mediaQueryObserverSnapshot
          && pageData.animationSnapshot
          && pageData.canvasSnapshot
          && pageData.canvasSavedImageInfo
          && pageData.canvasSavedImageMissingInfo
          && pageData.canvasImageInfo
          && pageData.canvasImageInfoMissing
          && pageData.previewImageInfo
          && pageData.previewImageInvalidInfo
          && pageData.chosenImageInfo
          && pageData.chosenImageDetail
          && pageData.chosenMessageFileInfo
          && pageData.chosenMessageFileImageDetail
          && pageData.chosenMessageFileVideoDetail
          && pageData.tempFileInfo
          && pageData.savedFileDigestInfo
          && pageData.missingFileInfo
          && pageData.openDocumentInfo
          && pageData.openSavedDocumentInfo
          && pageData.openMissingDocumentInfo
          && pageData.startPullDownRefreshInfo
          && pageData.pullDownRefreshInfo
          && pageData.clipboardSetInfo
          && pageData.clipboardReadInfo
          && pageData.loadingShownInfo
          && pageData.loadingHiddenInfo
          && pageData.shareMenuShownInfo
          && pageData.shareMenuUpdatedInfo
          && pageData.shareMenuHiddenInfo
          && pageData.modalDefaultInfo
          && pageData.modalCancelInfo
          && pageData.actionSheetDefaultInfo
          && pageData.actionSheetCancelInfo
          && pageData.tabBarHiddenInfo
          && pageData.tabBarShownInfo
          && pageData.tabBarDotInfo
          && pageData.tabBarHideDotInfo
          && pageData.tabBarBadgeInfo
          && pageData.tabBarRemoveBadgeInfo
          && pageData.navigationBarTitleInfo
          && pageData.navigationBarColorInfo
          && pageData.navigationBarLoadingShownInfo
          && pageData.navigationBarLoadingHiddenInfo
          && pageData.backgroundLightInfo
          && pageData.backgroundColorInfo
          && pageData.backgroundInvalidInfo
          && pageData.locationInfo
          && pageData.networkInitialInfo
          && pageData.networkCurrentInfo
          && Array.isArray(pageData.networkLogs)
          && pageData.networkLogs.length === 3
          && pageData.compressedImageInfo
          && pageData.compressedImageDetail
          && pageData.compressedImageMissingInfo
          && pageData.chosenVideoInfo
          && pageData.chosenVideoSavedInfo
          && pageData.chosenVideoMissingSaveInfo
          && pageData.chosenVideoDetail
          && pageData.chosenVideoDetailMissing
          && pageData.chosenMediaInfo
          && pageData.chosenMediaImageDetail
          && pageData.chosenMediaVideoSavedInfo
          && pageData.chosenMediaVideoDetail
          && pageData.tempVideoSavedInfo
          && pageData.tempVideoSavedMissingInfo
          && pageData.canvasTempFileContent
          && pageData.canvasTempFilePath
          && pageData.canvasQuerySnapshot
          && pageData.videoContextSnapshot
          && pageData.directorySnapshot
          && pageData.downloadSnapshot
          && pageData.fileTransferFailureInfo
          && pageData.fileManagerMissingAccessInfo
          && pageData.fileManagerMissingCopyInfo
          && pageData.fileManagerMissingMkdirInfo
          && pageData.fileManagerMissingReadInfo
          && pageData.fileManagerMissingReadDirInfo
          && pageData.fileManagerMissingRenameInfo
          && pageData.fileManagerMissingRmdirInfo
          && pageData.fileManagerMissingStatInfo
          && pageData.fileManagerMissingUnlinkInfo
          && pageData.fileManagerUnsupportedAppendEncodingInfo
          && pageData.fileManagerUnsupportedReadEncodingInfo
          && pageData.fileManagerUnsupportedWriteEncodingInfo
          && pageData.fileManagerSnapshot
          && pageData.requestSnapshot
          && pageData.savedFileInfo
          && pageData.saveFileMissingTempInfo
          && pageData.savedCopyOverwriteInfo
          && pageData.savedOrderingInfo
          && pageData.savedOverwriteInfo
          && pageData.savedFilePath
          && pageData.savedMissingInfo
          && pageData.savedMissingRemovalInfo
          && pageData.savedPostRemovalReadInfo
          && pageData.savedRenameOverwriteInfo
          && pageData.savedRemovalInfo
          && pageData.savedRenameOutInfo
          && pageData.storageSnapshot
          && pageData.toastState
          && pageData.uploadedSnapshot,
        )
      },
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(pageData.componentSnapshot).toContain('"size":1')
    expect(pageData.compoundComponentSnapshot).toContain('"count":3')
    expect(pageData.compoundComponentSnapshot).toContain('"status":"stable"')
    expect(pageData.compoundComponentSnapshot).toContain('"size":1')
    expect(pageData.compoundSelectorSnapshot).toContain('"id":"status-card-pulse"')
    expect(pageData.compoundSelectorSnapshot).toContain('"phase":"pulse"')
    expect(pageData.intersectionObserverSnapshot).toContain('"id":"observer-card"')
    expect(pageData.intersectionObserverSnapshot).toContain('"intersectionRatio":1')
    expect(pageData.intersectionObserverSnapshot).toContain('"top":24')
    expect(pageData.mediaQueryObserverSnapshot).toContain('"matches":true')
    expect(pageData.mediaQueryObserverSnapshot).toContain('"width":412')
    expect(pageData.animationSnapshot).toContain('"type":"opacity"')
    expect(pageData.animationSnapshot).toContain('"type":"rotate"')
    expect(pageData.canvasSnapshot).toContain('"canvasId":"lab-canvas"')
    expect(pageData.canvasSnapshot).toContain('"type":"beginPath"')
    expect(pageData.canvasSnapshot).toContain('"type":"arc"')
    expect(pageData.canvasSnapshot).toContain('"type":"arcTo"')
    expect(pageData.canvasSnapshot).toContain('"type":"bezierCurveTo"')
    expect(pageData.canvasSnapshot).toContain('"type":"clip"')
    expect(pageData.canvasSnapshot).toContain('"args":["evenodd"]')
    expect(pageData.canvasSnapshot).toContain('"type":"quadraticCurveTo"')
    expect(pageData.canvasSnapshot).toContain('"type":"rect"')
    expect(pageData.canvasSnapshot).toContain('"type":"save"')
    expect(pageData.canvasSnapshot).toContain('"type":"restore"')
    expect(pageData.canvasSnapshot).toContain('"type":"setLineCap"')
    expect(pageData.canvasSnapshot).toContain('"type":"setLineDash"')
    expect(pageData.canvasSnapshot).toContain('"type":"setLineJoin"')
    expect(pageData.canvasSnapshot).toContain('"type":"setMiterLimit"')
    expect(pageData.canvasSnapshot).toContain('"type":"fillText"')
    expect(pageData.canvasSnapshot).toContain('"type":"setFontSize"')
    expect(pageData.canvasSnapshot).toContain('"type":"setGlobalAlpha"')
    expect(pageData.canvasSnapshot).toContain('"type":"setShadow"')
    expect(pageData.canvasSnapshot).toContain('"type":"setTextAlign"')
    expect(pageData.canvasSnapshot).toContain('"type":"setTextBaseline"')
    expect(pageData.canvasSnapshot).toContain('"type":"strokeText"')
    expect(pageData.canvasSnapshot).toContain('"fontSize":16')
    expect(pageData.canvasSnapshot).toContain('"globalAlpha":0.6')
    expect(pageData.canvasSnapshot).toContain('"lineCap":"round"')
    expect(pageData.canvasSnapshot).toContain('"lineDash":[6,3]')
    expect(pageData.canvasSnapshot).toContain('"lineDashOffset":2')
    expect(pageData.canvasSnapshot).toContain('"lineJoin":"bevel"')
    expect(pageData.canvasSnapshot).toContain('"miterLimit":6')
    expect(pageData.canvasSnapshot).toContain('"shadowBlur":4')
    expect(pageData.canvasSnapshot).toContain('"shadowColor":"#112233"')
    expect(pageData.canvasSnapshot).toContain('"textAlign":"start"')
    expect(pageData.canvasSnapshot).toContain('"textBaseline":"alphabetic"')
    expect(pageData.canvasSnapshot).toContain('"/tmp/lab-thumb.png",2,4')
    expect(pageData.canvasSnapshot).toContain('"/tmp/lab-sprite.png",0,0,24,24,8,10,12,14')
    expect(pageData.canvasSnapshot).toContain('"type":"drawImage"')
    expect(pageData.canvasTempFilePath).toContain('headless://wxfile/temp/')
    expect(pageData.canvasTempFileContent).toContain('"canvasId":"lab-canvas"')
    expect(pageData.canvasTempFileContent).toContain('"type":"fillRect"')
    expect(pageData.canvasTempFileContent).toContain('"fileType":"png"')
    expect(pageData.canvasSavedImageInfo).toContain('"errMsg":"saveImageToPhotosAlbum:ok"')
    expect(pageData.canvasSavedImageMissingInfo).toContain('"error":"saveImageToPhotosAlbum:fail file not found: headless://wxfile/temp/missing-component-lab-canvas-export.png"')
    expect(pageData.canvasImageInfo).toContain('"errMsg":"getImageInfo:ok"')
    expect(pageData.canvasImageInfo).toContain('"width":60')
    expect(pageData.canvasImageInfo).toContain('"height":40')
    expect(pageData.canvasImageInfo).toContain('"type":"png"')
    expect(pageData.canvasImageInfoMissing).toContain('"error":"getImageInfo:fail file not found: headless://wxfile/temp/missing-component-lab-canvas-image-info.png"')
    expect(pageData.previewImageInfo).toContain('"errMsg":"previewImage:ok"')
    expect(pageData.previewImageInvalidInfo).toContain('"error":"previewImage:fail invalid urls"')
    expect(pageData.chosenImageInfo).toContain('"errMsg":"chooseImage:ok"')
    expect(pageData.chosenImageInfo).toContain('headless://wxfile/temp/chosen-image-01.jpg')
    expect(pageData.chosenImageDetail).toContain('"errMsg":"getImageInfo:ok"')
    expect(pageData.chosenImageDetail).toContain('"type":"jpeg"')
    expect(pageData.chosenImageDetail).toContain('"width":160')
    expect(pageData.chosenImageDetail).toContain('"height":120')
    expect(pageData.chosenMessageFileInfo).toContain('"errMsg":"chooseMessageFile:ok"')
    expect(pageData.chosenMessageFileInfo).toContain('"name":"message-file-01.png"')
    expect(pageData.chosenMessageFileInfo).toContain('"type":"pdf"')
    expect(pageData.chosenMessageFileInfo).toContain('"type":"mp4"')
    expect(pageData.chosenMessageFileImageDetail).toContain('"errMsg":"getImageInfo:ok"')
    expect(pageData.chosenMessageFileImageDetail).toContain('"type":"png"')
    expect(pageData.chosenMessageFileImageDetail).toContain('"width":160')
    expect(pageData.chosenMessageFileVideoDetail).toContain('"errMsg":"getVideoInfo:ok"')
    expect(pageData.chosenMessageFileVideoDetail).toContain('"type":"mp4"')
    expect(pageData.chosenMessageFileVideoDetail).toContain('"duration":20')
    expect(pageData.tempFileInfo).toContain('"errMsg":"getFileInfo:ok"')
    expect(pageData.tempFileInfo).toContain('"size":23')
    expect(pageData.tempFileInfo).toContain('"digest":"9ff15fd9f0a597794a846fcacdb42538"')
    expect(pageData.savedFileDigestInfo).toContain('"errMsg":"getFileInfo:ok"')
    expect(pageData.savedFileDigestInfo).toContain('"size":23')
    expect(pageData.savedFileDigestInfo).toContain('"digest":"ae09af7f8346ddea3b2dac248fb4795cc7880ed1"')
    expect(pageData.missingFileInfo).toContain('"error":"getFileInfo:fail no such file or directory, stat \'headless://wxfile/temp/missing-file-info.txt\'"')
    expect(pageData.openDocumentInfo).toContain('"errMsg":"openDocument:ok"')
    expect(pageData.openSavedDocumentInfo).toContain('"errMsg":"openDocument:ok"')
    expect(pageData.openMissingDocumentInfo).toContain('"error":"openDocument:fail no such file or directory, open \'headless://wxfile/temp/missing-open-document.pdf\'"')
    expect(pageData.startPullDownRefreshInfo).toContain('"errMsg":"startPullDownRefresh:ok"')
    expect(pageData.pullDownRefreshInfo).toContain('"handled":true')
    expect(pageData.clipboardSetInfo).toContain('"errMsg":"setClipboardData:ok"')
    expect(pageData.clipboardReadInfo).toContain('"errMsg":"getClipboardData:ok"')
    expect(pageData.clipboardReadInfo).toContain('"data":"component-lab clipboard payload"')
    expect(pageData.loadingShownInfo).toContain('"errMsg":"showLoading:ok"')
    expect(pageData.loadingHiddenInfo).toContain('"errMsg":"hideLoading:ok"')
    expect(pageData.shareMenuShownInfo).toContain('"errMsg":"showShareMenu:ok"')
    expect(pageData.shareMenuUpdatedInfo).toContain('"errMsg":"updateShareMenu:ok"')
    expect(pageData.shareMenuHiddenInfo).toContain('"errMsg":"hideShareMenu:ok"')
    expect(pageData.modalDefaultInfo).toContain('"confirm":true')
    expect(pageData.modalDefaultInfo).toContain('"cancel":false')
    expect(pageData.modalCancelInfo).toContain('"confirm":false')
    expect(pageData.modalCancelInfo).toContain('"cancel":true')
    expect(pageData.actionSheetDefaultInfo).toContain('"tapIndex":0')
    expect(pageData.actionSheetCancelInfo).toContain('"error":"showActionSheet:fail cancel"')
    expect(pageData.tabBarHiddenInfo).toContain('"errMsg":"hideTabBar:ok"')
    expect(pageData.tabBarShownInfo).toContain('"errMsg":"showTabBar:ok"')
    expect(pageData.tabBarDotInfo).toContain('"errMsg":"showTabBarRedDot:ok"')
    expect(pageData.tabBarHideDotInfo).toContain('"errMsg":"hideTabBarRedDot:ok"')
    expect(pageData.tabBarBadgeInfo).toContain('"errMsg":"setTabBarBadge:ok"')
    expect(pageData.tabBarRemoveBadgeInfo).toContain('"errMsg":"removeTabBarBadge:ok"')
    expect(pageData.navigationBarTitleInfo).toContain('"errMsg":"setNavigationBarTitle:ok"')
    expect(pageData.navigationBarColorInfo).toContain('"errMsg":"setNavigationBarColor:ok"')
    expect(pageData.navigationBarLoadingShownInfo).toContain('"errMsg":"showNavigationBarLoading:ok"')
    expect(pageData.navigationBarLoadingHiddenInfo).toContain('"errMsg":"hideNavigationBarLoading:ok"')
    expect(pageData.backgroundLightInfo).toContain('"errMsg":"setBackgroundTextStyle:ok"')
    expect(pageData.backgroundColorInfo).toContain('"errMsg":"setBackgroundColor:ok"')
    expect(pageData.backgroundInvalidInfo).toContain('"error":"setBackgroundTextStyle:fail invalid textStyle"')
    expect(parseJsonString(pageData.locationInfo)).toEqual({
      accuracy: 10,
      altitude: 0,
      errMsg: 'getLocation:ok',
      horizontalAccuracy: 10,
      latitude: 31.2304,
      longitude: 121.4737,
      speed: 0,
      verticalAccuracy: 0,
    })
    expect(pageData.networkInitialInfo).toContain('"networkType":"wifi"')
    expect(pageData.networkCurrentInfo).toContain('"networkType":"4g"')
    expect(pageData.networkCurrentInfo).toContain('"isConnected":true')
    expect(pageData.networkLogs).toEqual([
      'get:wifi',
      'change:none:false',
      'change:4g:true',
    ])
    expect(parseJsonString(pageData.scopedComponentRect)).toEqual({
      id: '',
      dataset: {},
      bottom: 29,
      height: 20,
      left: 6,
      right: 36,
      top: 9,
      width: 30,
    })
    expect(parseJsonString(pageData.scopedComponentList)).toEqual([
      {
        dataset: {
          kind: 'alpha',
        },
        id: 'component-multi-a',
      },
      {
        dataset: {
          kind: 'beta',
        },
        id: 'component-multi-b',
      },
    ])
    expect(parseJsonString(pageData.scopedComponentMeta)).toEqual({
      context: {
        type: 'unsupported-context',
      },
      mark: {
        source: 'component-card',
      },
      node: {
        type: 'view',
      },
    })
    expect(pageData.compressedImageInfo).toContain('"errMsg":"compressImage:ok"')
    expect(pageData.compressedImageInfo).toContain('headless://wxfile/temp/compressed-image-')
    expect(pageData.compressedImageDetail).toContain('"errMsg":"getImageInfo:ok"')
    expect(pageData.compressedImageDetail).toContain('"type":"jpeg"')
    expect(pageData.compressedImageDetail).toContain('"width":64')
    expect(pageData.compressedImageDetail).toContain('"height":48')
    expect(pageData.compressedImageMissingInfo).toContain('"error":"compressImage:fail file not found: headless://wxfile/temp/missing-compress-image.jpg"')
    expect(pageData.chosenVideoInfo).toContain('"errMsg":"chooseVideo:ok"')
    expect(pageData.chosenVideoInfo).toContain('"duration":18')
    expect(pageData.chosenVideoInfo).toContain('"width":640')
    expect(pageData.chosenVideoInfo).toContain('"height":360')
    expect(pageData.chosenVideoSavedInfo).toContain('"errMsg":"saveVideoToPhotosAlbum:ok"')
    expect(pageData.chosenVideoMissingSaveInfo).toContain('"error":"saveVideoToPhotosAlbum:fail file not found: headless://wxfile/temp/missing-chosen-video.mp4"')
    expect(pageData.chosenVideoDetail).toContain('"errMsg":"getVideoInfo:ok"')
    expect(pageData.chosenVideoDetail).toContain('"duration":18')
    expect(pageData.chosenVideoDetail).toContain('"type":"mp4"')
    expect(pageData.chosenVideoDetailMissing).toContain('"error":"getVideoInfo:fail file not found: headless://wxfile/temp/missing-video-info.mp4"')
    expect(pageData.chosenMediaInfo).toContain('"errMsg":"chooseMedia:ok"')
    expect(pageData.chosenMediaInfo).toContain('"type":"mix"')
    expect(pageData.chosenMediaInfo).toContain('"fileType":"image"')
    expect(pageData.chosenMediaInfo).toContain('"fileType":"video"')
    expect(pageData.chosenMediaImageDetail).toContain('"errMsg":"getImageInfo:ok"')
    expect(pageData.chosenMediaImageDetail).toContain('"type":"jpeg"')
    expect(pageData.chosenMediaVideoSavedInfo).toContain('"errMsg":"saveVideoToPhotosAlbum:ok"')
    expect(pageData.chosenMediaVideoDetail).toContain('"errMsg":"getVideoInfo:ok"')
    expect(pageData.chosenMediaVideoDetail).toContain('"duration":19')
    expect(pageData.tempVideoSavedInfo).toContain('"errMsg":"saveVideoToPhotosAlbum:ok"')
    expect(pageData.tempVideoSavedMissingInfo).toContain('"error":"saveVideoToPhotosAlbum:fail file not found: headless://wxfile/temp/missing-component-lab-video.mp4"')
    expect(pageData.canvasQuerySnapshot).toContain('"canvasId":"lab-canvas"')
    expect(pageData.canvasQuerySnapshot).toContain('"type":"fillRect"')
    expect(pageData.videoContextSnapshot).toContain('"phase":"fullscreen"')
    expect(pageData.videoContextSnapshot).toContain('"currentTime":6')
    expect(pageData.videoContextSnapshot).toContain('"fullScreen":false')
    expect(pageData.directorySnapshot).toBe('["daily"]')
    expect(pageData.downloadSnapshot).toContain('"errMsg":"downloadFile:ok"')
    expect(pageData.fileTransferFailureInfo).toContain('"downloadNoMockError":"No downloadFile mock matched in headless runtime: https://mock.mpcore.dev/files/component-lab-unmatched-report.txt"')
    expect(pageData.fileTransferFailureInfo).toContain('"uploadMissingFileError":"uploadFile:fail file not found: headless://temp/component-lab-missing-upload.txt"')
    expect(pageData.fileTransferFailureInfo).toContain('"uploadNoMockError":"No uploadFile mock matched in headless runtime: https://mock.mpcore.dev/upload/component-lab-unmatched-report"')
    expect(pageData.fileManagerMissingAccessInfo).toContain('"missingAccessError":"access:fail no such file or directory')
    expect(pageData.fileManagerMissingCopyInfo).toContain('"missingCopyError":"copyFile:fail no such file or directory')
    expect(pageData.fileManagerMissingMkdirInfo).toContain('"missingMkdirError":"mkdir:fail no such file or directory')
    expect(pageData.fileManagerMissingReadInfo).toContain('"missingReadError":"readFile:fail no such file or directory')
    expect(pageData.fileManagerMissingReadDirInfo).toContain('"missingReadDirError":"readdir:fail no such file or directory')
    expect(pageData.fileManagerMissingRenameInfo).toContain('"missingRenameError":"rename:fail no such file or directory')
    expect(pageData.fileManagerMissingRmdirInfo).toContain('"missingRmdirError":"rmdir:fail no such file or directory')
    expect(pageData.fileManagerMissingStatInfo).toContain('"missingStatError":"stat:fail no such file or directory')
    expect(pageData.fileManagerMissingUnlinkInfo).toContain('"missingUnlinkError":"unlink:fail no such file or directory')
    expect(pageData.fileManagerUnsupportedAppendEncodingInfo).toContain('"unsupportedAppendEncodingError":"Unsupported file encoding in headless runtime: latin1"')
    expect(pageData.fileManagerUnsupportedReadEncodingInfo).toContain('"unsupportedReadEncodingError":"Unsupported file encoding in headless runtime: latin1"')
    expect(pageData.fileManagerUnsupportedWriteEncodingInfo).toContain('"unsupportedWriteEncodingError":"Unsupported file encoding in headless runtime: latin1"')
    expect(pageData.fileManagerSnapshot).toContain('"isDirectory":true')
    expect(pageData.fileManagerSnapshot).toContain('"isFile":true')
    expect(pageData.fileManagerSnapshot).toContain('"text":"component-lab"')
    expect(pageData.fileManagerSnapshot).toContain('"archiveRemoved":true')
    expect(pageData.requestSnapshot).toContain('"queue":"alpha"')
    expect(pageData.savedFileInfo).toContain('"errMsg":"getSavedFileInfo:ok"')
    expect(pageData.savedFileInfo).toContain('"size":20')
    expect(pageData.saveFileMissingTempInfo).toContain('"missingTempSaveError":"saveFile:fail tempFilePath not found: headless://temp/component-lab-missing-save-source.txt"')
    expect(pageData.savedCopyOverwriteInfo).toContain('"afterSize":10')
    expect(pageData.savedCopyOverwriteInfo).toContain('"filePath":"headless://saved/component-lab/copies/target.txt"')
    expect(pageData.savedOrderingInfo).toContain('"createTimesArePositive":true')
    expect(pageData.savedOrderingInfo).toContain('"headless://saved/component-lab/ordering/alpha.txt"')
    expect(pageData.savedOrderingInfo).toContain('"headless://saved/component-lab/ordering/zeta.txt"')
    expect(pageData.savedOverwriteInfo).toContain('"afterSize":14')
    expect(pageData.savedOverwriteInfo).toContain('"filePath":"headless://saved/component-lab/snapshots/report.txt"')
    expect(pageData.savedFilePath).toContain('headless://wxfile/saved/')
    expect(pageData.savedMissingInfo).toContain('"missingInfoError":"getSavedFileInfo:fail no such file or directory')
    expect(pageData.savedMissingRemovalInfo).toContain('"missingRemoveError":"removeSavedFile:fail no such file or directory')
    expect(pageData.savedPostRemovalReadInfo).toContain('"postRemovalReadError":"readFile:fail no such file or directory')
    expect(pageData.savedRenameOverwriteInfo).toContain('"afterSize":10')
    expect(pageData.savedRenameOverwriteInfo).toContain('"filePath":"headless://saved/component-lab/transfers/target.txt"')
    expect(pageData.savedRemovalInfo).toContain('"hasSavedRegistration":false')
    expect(pageData.savedRemovalInfo).toContain('"removeErrMsg":"removeSavedFile:ok"')
    expect(pageData.savedRemovalInfo).toContain('"missingInfoError":"getSavedFileInfo:fail no such file or directory')
    expect(pageData.savedRenameOutInfo).toContain('"hasSavedRegistration":false')
    expect(pageData.savedRenameOutInfo).toContain('"movedText":"rename-out"')
    expect(pageData.storageSnapshot).toContain('"status"')
    expect(pageData.toastState).toContain('showToast:ok')
    expect(pageData.uploadedSnapshot).toContain('"accepted":true')
    const savedCopyOverwriteInfo = parseJsonString<{ afterCreateTime: number, afterSize: number, beforeCreateTime: number, filePath: string }>(pageData.savedCopyOverwriteInfo)
    expect(savedCopyOverwriteInfo.afterCreateTime).toBe(savedCopyOverwriteInfo.beforeCreateTime)
    const savedRenameOverwriteInfo = parseJsonString<{ afterCreateTime: number, afterSize: number, beforeCreateTime: number, filePath: string }>(pageData.savedRenameOverwriteInfo)
    expect(savedRenameOverwriteInfo.afterCreateTime).toBe(savedRenameOverwriteInfo.beforeCreateTime)
    const savedOverwriteInfo = parseJsonString<{ afterCreateTime: number, afterSize: number, beforeCreateTime: number, filePath: string }>(pageData.savedOverwriteInfo)
    expect(savedOverwriteInfo.afterCreateTime).toBe(savedOverwriteInfo.beforeCreateTime)
    const savedOrderingInfo = parseJsonString<{ createTimesArePositive: boolean, filePaths: string[] }>(pageData.savedOrderingInfo)
    expect(savedOrderingInfo.filePaths).toEqual([
      'headless://saved/component-lab/ordering/alpha.txt',
      'headless://saved/component-lab/ordering/zeta.txt',
    ])
    expect(bridge.sessionSnapshot().openedDocument).toEqual({
      filePath: 'headless://saved/open-document/report.txt',
      fileType: 'txt',
      showMenu: false,
      visible: true,
    })
    expect(bridge.sessionSnapshot().pullDownRefreshState).toEqual({
      active: false,
      stopCalls: 1,
    })
    expect(bridge.sessionSnapshot().clipboardData).toEqual({
      data: 'component-lab clipboard payload',
    })
    expect(bridge.sessionSnapshot().loading).toBeNull()
    expect(bridge.sessionSnapshot().shareMenu).toEqual({
      isUpdatableMessage: true,
      menus: ['shareAppMessage', 'shareTimeline'],
      visible: false,
      withShareTicket: true,
    })
    expect(bridge.sessionSnapshot().modalLogs).toEqual([
      {
        cancelColor: '#000000',
        cancelText: '取消',
        confirmColor: '#576B95',
        confirmText: '确定',
        content: 'Confirm flow',
        result: {
          cancel: false,
          confirm: true,
          errMsg: 'showModal:ok',
        },
        showCancel: true,
        title: 'Warmup',
      },
      {
        cancelColor: '#000000',
        cancelText: '返回',
        confirmColor: '#576B95',
        confirmText: '继续',
        content: 'Cancel flow',
        result: {
          cancel: true,
          confirm: false,
          errMsg: 'showModal:ok',
        },
        showCancel: true,
        title: 'Blocker',
      },
    ])
    expect(bridge.sessionSnapshot().actionSheetLogs).toEqual([
      {
        itemList: ['copy', 'open'],
        result: {
          errMsg: 'showActionSheet:ok',
          tapIndex: 0,
        },
      },
      {
        itemList: ['copy', 'open'],
      },
    ])
    expect(bridge.sessionSnapshot().tabBarSnapshot).toEqual({
      items: [
        { badge: null, index: 0, pagePath: 'pages/lab/index', redDot: false, text: 'Lab' },
        { badge: null, index: 1, pagePath: 'pages/profile/index', redDot: false, text: 'Profile' },
      ],
      visible: true,
    })
    expect(bridge.sessionSnapshot().currentPageNavigationBar).toEqual({
      animation: {
        duration: 240,
        timingFunction: 'easeIn',
      },
      backgroundColor: '#135790',
      frontColor: '#ffffff',
      loading: false,
      title: 'Lab Updated',
    })
    expect(bridge.sessionSnapshot().currentPageBackground).toEqual({
      backgroundColor: '#444444',
      backgroundColorBottom: '#666666',
      backgroundColorTop: '#555555',
      textStyle: 'light',
    })
    expect(bridge.sessionSnapshot().networkType).toEqual({
      errMsg: 'getNetworkType:ok',
      networkType: '5g',
    })

    const scopeIds = bridge.findComponentScopeIds('status-card')
    expect(scopeIds).toHaveLength(1)
    const renderedHosts = new DOMParser().parseFromString(bridge.renderCurrentPage(), 'text/html')
    const host = renderedHosts.querySelector('[data-sim-component="status-card"]')
    expect(host?.getAttribute('id')).toBe('status-card')
    expect(host?.querySelector('#status-card-pulse')).not.toBeNull()
    const renderedComponents = [...renderedHosts.querySelectorAll('[data-sim-component]')]
    const matchingHosts = renderedComponents.filter(node => node.querySelector('#status-card-pulse'))
    expect(matchingHosts.map(node => node.id)).toEqual(['status-card', 'pascal-case-card'])
    expect(new Set(matchingHosts.map(node => node.getAttribute('data-sim-scope'))).size).toBe(2)
    expect(bridge.readScopeSnapshot(scopeIds[0])).toMatchObject({
      properties: {
        count: 3,
      },
      type: 'component',
    })
    const nestedBadgeScopeIds = bridge.findComponentScopeIds('status-card mini-badge')
    expect(nestedBadgeScopeIds).toHaveLength(1)
    expect(bridge.readScopeSnapshot(nestedBadgeScopeIds[0])).toMatchObject({
      data: {
        ping: 'ready',
      },
      properties: {
        label: 'stable',
      },
      type: 'component',
    })
    bridge.selectScope(scopeIds[0])
    const selectedComponentState = await waitFor(
      () => bridge.getState(),
      state => state.selectedScope?.scopeId === scopeIds[0],
      20_000,
    )
    expect(selectedComponentState.selectedScope).toMatchObject({
      properties: {
        count: 3,
        status: 'stable',
      },
      scopeId: scopeIds[0],
      type: 'component',
    })

    bridge.callComponentMethod(scopeIds[0], 'pulse')
    const pulsedPageState = await waitFor(
      () => parseJsonString<Record<string, any>>(bridge.getState().pageData),
      snapshot => Array.isArray(snapshot.events) && snapshot.events.includes('pulse-1') && Boolean(snapshot.eventShape),
      20_000,
    )
    expect(pulsedPageState.events).toContain('pulse-1')
    expect(parseJsonString(pulsedPageState.eventShape)).toEqual({
      bubbles: true,
      composed: true,
      dataset: {
        role: 'main',
      },
      targetId: 'status-card',
    })
    const shadow = Array.from(mountNode!.querySelectorAll('*'))
      .map(element => element.shadowRoot)
      .find((root): root is ShadowRoot => root !== null)
    const bindTarget = shadow?.querySelector<HTMLElement>('#tap-bind-chain')
    const catchTarget = shadow?.querySelector<HTMLElement>('#tap-catch-chain')
    expect(bindTarget).toBeTruthy()
    expect(catchTarget).toBeTruthy()
    bindTarget!.click()
    catchTarget!.click()
    const tappedPageState = await waitFor(
      () => parseJsonString<Record<string, any>>(bridge.getState().pageData),
      snapshot => Array.isArray(snapshot.tapTrail) && snapshot.tapTrail.length >= 3,
      20_000,
    )
    expect(tappedPageState.tapTrail).toEqual([
      'inner-bind',
      'outer-bind',
      'inner-catch',
    ])

    bridge.callComponentMethod(scopeIds[0], 'inspectNested')
    const nestedSnapshot = await waitFor(
      () => bridge.readScopeSnapshot(scopeIds[0]) as Record<string, any> | null,
      snapshot => Boolean(snapshot?.data?.nestedBadge),
      20_000,
    )
    expect(nestedSnapshot?.data?.nestedBadge).toContain('"label":"stable"')
    expect(nestedSnapshot?.data?.nestedBadge).toContain('"size":1')
    const intersectionSnapshot = await waitFor(
      () => bridge.readScopeSnapshot(scopeIds[0]) as Record<string, any> | null,
      snapshot => Boolean(snapshot?.data?.componentIntersectionSnapshot),
      20_000,
    )
    expect(intersectionSnapshot?.data?.componentIntersectionSnapshot).toContain('"id":"component-observer-target"')
    expect(intersectionSnapshot?.data?.componentIntersectionSnapshot).toContain('"intersectionRatio":1')
    expect(intersectionSnapshot?.data?.componentIntersectionSnapshot).toContain('"top":16')
    const initialMediaSnapshot = await waitFor(
      () => bridge.readScopeSnapshot(scopeIds[0]) as Record<string, any> | null,
      snapshot => Array.isArray(snapshot?.data?.componentMediaMatches) && snapshot.data.componentMediaMatches.length >= 1,
      20_000,
    )
    expect(initialMediaSnapshot?.data?.componentMediaMatches?.[0]).toBe(true)
    const resizedMediaSnapshot = await waitFor(
      () => bridge.readScopeSnapshot(scopeIds[0]) as Record<string, any> | null,
      snapshot => Array.isArray(snapshot?.data?.componentMediaMatches) && snapshot.data.componentMediaMatches.includes(false),
      20_000,
    )
    expect(resizedMediaSnapshot?.data?.componentMediaMatches).toContain(true)
    expect(resizedMediaSnapshot?.data?.componentMediaMatches).toContain(false)
    const videoSnapshot = await waitFor(
      () => bridge.readScopeSnapshot(scopeIds[0]) as Record<string, any> | null,
      snapshot => Array.isArray(snapshot?.data?.componentVideoLogs) && snapshot.data.componentVideoLogs.length === 4,
      20_000,
    )
    expect(videoSnapshot?.data?.componentVideoLogs).toEqual([
      'play:{"currentTime":8}',
      'pause:{"currentTime":8}',
      'fullscreen:{"currentTime":8,"fullScreen":true}',
      'fullscreen:{"currentTime":8,"fullScreen":false}',
    ])

    const sessionSnapshot = bridge.sessionSnapshot()
    expect(sessionSnapshot.directorySnapshot).toContain('headless://saved/component-lab/reports')
    expect(sessionSnapshot.directorySnapshot).toContain('headless://saved/component-lab/reports/daily')
    expect(sessionSnapshot.directorySnapshot).not.toContain('headless://saved/component-lab/archive')
    expect(sessionSnapshot.downloadFileLogs).toHaveLength(2)
    expect(sessionSnapshot.downloadFileLogs).toContainEqual(expect.objectContaining({
      matched: false,
      url: 'https://mock.mpcore.dev/files/component-lab-unmatched-report.txt',
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: pageData.savedFilePath,
      size: 'component-lab report'.length,
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/copies/target.txt',
      size: 'alpha-beta'.length,
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/ordering/alpha.txt',
      size: 'alpha'.length,
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/ordering/zeta.txt',
      size: 'zeta'.length,
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/snapshots/report.txt',
      size: 'second-version'.length,
    }))
    expect(sessionSnapshot.savedFileList).toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/transfers/target.txt',
      size: 'alpha-beta'.length,
    }))
    expect(sessionSnapshot.savedFileList).not.toContainEqual(expect.objectContaining({
      filePath: 'headless://temp/component-lab-missing-save-source.txt',
    }))
    expect(sessionSnapshot.savedFileList).not.toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/removals/report.txt',
    }))
    expect(sessionSnapshot.savedFileList).not.toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/transfers/source.txt',
    }))
    expect(sessionSnapshot.savedFileList).not.toContainEqual(expect.objectContaining({
      filePath: 'headless://saved/component-lab/transfers/rename-out.txt',
    }))
    expect(sessionSnapshot.uploadFileLogs).toHaveLength(2)
    expect(sessionSnapshot.requestLogs).toHaveLength(1)
    expect(sessionSnapshot.requestLogs[0]).toMatchObject({
      matched: true,
      method: 'GET',
      url: 'https://mock.mpcore.dev/api/queue-health',
    })
    expect(sessionSnapshot.storageSnapshot).toEqual({
      'component-lab': {
        count: 3,
        status: 'stable',
      },
    })
    expect(sessionSnapshot.toast).toEqual({
      duration: 1500,
      icon: 'success',
      mask: false,
      title: 'status:stable',
    })
    expect(sessionSnapshot.previewImage).toEqual({
      current: pageData.canvasTempFilePath,
      urls: [
        pageData.canvasTempFilePath,
        'headless://wxfile/temp/preview-component-lab-alt.png',
      ],
      visible: true,
    })
    expect(sessionSnapshot.uploadFileLogs).toContainEqual(expect.objectContaining({
      fileContent: 'upload-no-mock',
      matched: false,
      url: 'https://mock.mpcore.dev/upload/component-lab-unmatched-report',
    }))
    expect(parseJsonString<{ timeline: string[] }>(state.appData).timeline[0]).toContain('component-lab:onLaunch:')
    expect(parseJsonString<Record<string, unknown>>(state.storageData)).toEqual(sessionSnapshot.storageSnapshot)
    expect(parseJsonString<Record<string, unknown> | null>(state.toastData)).toEqual(sessionSnapshot.toast)
    expect(parseJsonString<unknown[]>(state.requestLogData)).toEqual(sessionSnapshot.requestLogs)
    expect(Object.values(sessionSnapshot.fileSnapshot)).toContain('component-lab report')
    expect(bridge.getFileText('headless://saved/component-lab/reports/daily/report.txt')).toBe('component-lab')
    expect(sessionSnapshot.fileSnapshot['headless://saved/component-lab/removals/report.txt']).toBeUndefined()
    expect(sessionSnapshot.fileSnapshot['headless://temp/component-lab-download-no-mock.txt']).toBeUndefined()
    expect(sessionSnapshot.fileSnapshot['headless://temp/component-lab-renamed.txt']).toBe('rename-out')
  })

  it('supports selector-based pageScrollTo through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('commerce-shell')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'commerce-shell' && state.currentRoute === 'pages/home/index',
      20_000,
    )

    bridge.runPageMethod('pingSelectorScroll')

    const state = await waitFor(
      () => bridge.getState(),
      (nextState) => {
        const pageData = parseJsonString<Record<string, any>>(nextState.pageData)
        return pageData.scrollTop === 228 && Array.isArray(pageData.logs) && pageData.logs.includes('home:pageScrollTo:selector:complete')
      },
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(pageData.scrollTop).toBe(228)
    expect(pageData.logs).toContain('home:onPageScroll:{"scrollTop":228}')
    expect(pageData.logs).toContain('home:pageScrollTo:selector:success')
    expect(pageData.logs).toContain('home:pageScrollTo:selector:complete')
  })

  it('opens routes directly through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('component-lab')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'component-lab' && state.currentRoute === 'pages/lab/index',
      20_000,
    )

    bridge.openRoute('pages/profile/index')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/profile/index' && nextState.pageStack.length === 1,
      20_000,
    )

    expect(state.pageStack).toEqual(['pages/profile/index'])
    expect(state.pageRoutes).toContain('pages/profile/index')
    expect(state.previewMarkup).toContain('profile')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
    expect(bridge.readScopeSnapshot('page:pages/profile/index')).toMatchObject({
      data: {},
      properties: {},
      scopeId: 'page:pages/profile/index',
      type: 'page',
    })
    bridge.selectScope('page:pages/profile/index')
    const selectedPageState = await waitFor(
      () => bridge.getState(),
      nextState => nextState.selectedScope?.scopeId === 'page:pages/profile/index',
      20_000,
    )
    expect(selectedPageState.selectedScope).toMatchObject({
      data: {},
      properties: {},
      scopeId: 'page:pages/profile/index',
      type: 'page',
    })
  })

  it('opens subpackage routes directly through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.openRoute('package-flow/queue/index')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'package-flow/queue/index' && nextState.pageStack.length === 1,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(state.pageStack).toEqual(['package-flow/queue/index'])
    expect(state.pageRoutes).toContain('package-flow/queue/index')
    expect(pageData.title).toBe('Queue')
    expect(pageData.from).toBe('unknown')
    expect(pageData.logs).toContain('queue:onShow')
    expect(state.previewMarkup).toContain('Queue')
    expect(state.previewMarkup).toContain('From: unknown')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
    expect(bridge.readScopeSnapshot('page:package-flow/queue/index')).toMatchObject({
      data: expect.objectContaining({
        from: 'unknown',
        title: 'Queue',
      }),
      properties: {},
      scopeId: 'page:package-flow/queue/index',
      type: 'page',
    })
  })

  it('reports direct bridge route failures and clears them after recovery', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.openRoute('package-flow/ghost/index')
    const failureState = await waitFor(
      () => bridge.getState(),
      state => state.errorMessage.includes('Unknown route for browser simulator navigation: /package-flow/ghost/index'),
      20_000,
    )
    expect(failureState.currentRoute).toBe('pages/hub/index')
    expect(failureState.pageStack).toEqual(['pages/hub/index'])

    bridge.openRoute('package-flow/queue/index')
    const recoveredState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.errorMessage === '',
      20_000,
    )
    expect(recoveredState.pageStack).toEqual(['package-flow/queue/index'])
    expect(parseJsonString<Record<string, any>>(recoveredState.pageData).title).toBe('Queue')
  })

  it('reports invalid page method calls through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('missingHubMethod')
    const failureState = await waitFor(
      () => bridge.getState(),
      state => state.errorMessage.includes('Method "missingHubMethod" does not exist on browser simulator page pages/hub/index.'),
      20_000,
    )
    expect(failureState.currentRoute).toBe('pages/hub/index')
    expect(failureState.pageStack).toEqual(['pages/hub/index'])

    bridge.runPageMethod('openQueue')
    const recoveredState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.errorMessage === '',
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(recoveredState.pageData).title).toBe('Queue')
  })

  it('drives browser session host features through the demo workbench api', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    const initialState = await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze',
      20_000,
    )
    const launchOptionsJson = '{"path":"pages/hub/index","query":{},"referrerInfo":{},"scene":1001}'
    expect(parseJsonString<{ timeline: string[] }>(initialState.appData).timeline).toEqual([
      `maze:onLaunch:${launchOptionsJson}`,
      `maze:onShow:${launchOptionsJson}`,
      `maze:wx:onAppShow:${launchOptionsJson}`,
      `maze:wx:onAppShow:${launchOptionsJson}`,
    ])

    bridge.runPageMethod('openQueue')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index',
      20_000,
    )

    bridge.runPageMethod('openDetail')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/detail/index',
      20_000,
    )

    bridge.triggerResize(390, 844)
    bridge.triggerRouteDone({ from: 'browser-e2e' })
    bridge.triggerPullDownRefresh()
    bridge.triggerReachBottom()
    bridge.navigateBack(1)
    const showOptions = {
      path: 'package-flow/queue/index',
      query: { from: 'app-resume' },
      referrerInfo: {
        appId: 'wx-browser-e2e',
        extraData: {},
      },
      scene: 1037,
    }
    bridge.triggerAppHide({ reason: 2 })
    bridge.triggerAppShow(showOptions)
    const warmTimeline = parseJsonString<{ timeline: string[] }>(bridge.getState().appData).timeline
    expect(warmTimeline.slice(-6)).toEqual([
      'maze:wx:onAppHide:{"reason":2}',
      'maze:wx:onAppHide:{"reason":2}',
      'maze:onHide:{"reason":2}',
      `maze:wx:onAppShow:${JSON.stringify(showOptions)}`,
      `maze:wx:onAppShow:${JSON.stringify(showOptions)}`,
      `maze:onShow:${JSON.stringify(showOptions)}`,
    ])

    bridge.navigateBack(1)
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/hub/index',
      20_000,
    )
    bridge.runPageMethod('removeAppLifecycleListeners')
    const removedHideOptions = { reason: 3 as const }
    bridge.triggerAppHide(removedHideOptions)
    bridge.triggerAppShow(showOptions)
    const removedTimeline = parseJsonString<{ timeline: string[] }>(bridge.getState().appData).timeline
    expect(removedTimeline.slice(-2)).toEqual([
      `maze:onHide:${JSON.stringify(removedHideOptions)}`,
      `maze:onShow:${JSON.stringify(showOptions)}`,
    ])

    bridge.runPageMethod('openQueue')

    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'package-flow/queue/index',
      20_000,
    )
    expect(state.viewportSize).toEqual({ width: 390, height: 844 })
    const appTimeline = parseJsonString<{ timeline: string[] }>(state.appData).timeline
    expect(appTimeline[0]).toContain('maze:onLaunch:')
    expect(appTimeline.filter(entry => entry.startsWith('maze:onLaunch:'))).toHaveLength(1)
    expect(appTimeline.filter(entry => entry.startsWith('maze:onHide:'))).toEqual([
      'maze:onHide:{"reason":2}',
      'maze:onHide:{"reason":3}',
    ])
    expect(appTimeline.filter(entry => entry.startsWith('maze:onShow:'))).toEqual([
      `maze:onShow:${launchOptionsJson}`,
      `maze:onShow:${JSON.stringify(showOptions)}`,
      `maze:onShow:${JSON.stringify(showOptions)}`,
    ])
    expect(appTimeline.filter(entry => entry.startsWith('maze:wx:onAppHide:'))).toEqual([
      'maze:wx:onAppHide:{"reason":2}',
      'maze:wx:onAppHide:{"reason":2}',
    ])
    expect(appTimeline.filter(entry => entry.startsWith('maze:wx:onAppShow:'))).toEqual([
      `maze:wx:onAppShow:${launchOptionsJson}`,
      `maze:wx:onAppShow:${launchOptionsJson}`,
      `maze:wx:onAppShow:${JSON.stringify(showOptions)}`,
      `maze:wx:onAppShow:${JSON.stringify(showOptions)}`,
    ])
    const queuePageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(queuePageData.title).toBe('Queue')
    expect(queuePageData.from).toBe('hub')
    expect(state.previewMarkup).toContain('Queue')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)

    const snapshot = bridge.sessionSnapshot()
    expect(snapshot.launchOptions).toEqual({
      path: 'pages/hub/index',
      query: {},
      referrerInfo: {},
      scene: 1001,
    })
    expect(snapshot.enterOptions).toEqual(showOptions)
    expect(Array.isArray(snapshot.requestLogs)).toBe(true)
    expect(snapshot.pullDownRefreshState).toEqual({
      active: true,
      stopCalls: 0,
    })
    expect(snapshot.storageSnapshot).toBeTypeOf('object')
  })

  it('keeps selected scope aligned with the current page after bridge navigation', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    const hubState = await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.selectedScope?.scopeId === 'page:pages/hub/index',
      20_000,
    )
    expect(hubState.currentRoute).toBe('pages/hub/index')

    bridge.runPageMethod('openQueue')
    const queueState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.selectedScope?.scopeId === 'page:package-flow/queue/index',
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(queueState.pageData).title).toBe('Queue')

    bridge.runPageMethod('openDetail')
    const detailState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/detail/index' && state.selectedScope?.scopeId === 'page:package-flow/detail/index',
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(detailState.pageData).title).toBe('Detail')

    bridge.navigateBack(2)
    const backState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/hub/index' && state.selectedScope?.scopeId === 'page:pages/hub/index',
      20_000,
    )
    expect(parseJsonString<Record<string, any>>(backState.pageData).title).toBe('Route Maze Hub')
  })

  it('reports missing route navigation through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('openQueue')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index',
      20_000,
    )

    bridge.runPageMethod('openMissing')
    const state = await waitFor(
      () => bridge.getState(),
      (nextState) => {
        const pageData = parseJsonString<Record<string, any>>(nextState.pageData)
        const appData = parseJsonString<{ timeline: string[] }>(nextState.appData)
        return nextState.currentRoute === 'package-flow/queue/index'
          && Array.isArray(pageData.logs)
          && pageData.logs.includes('queue:ghost:complete')
          && appData.timeline.some(entry => entry.includes('maze:onPageNotFound:'))
      },
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    const appData = parseJsonString<{ timeline: string[] }>(state.appData)
    expect(state.pageStack).toEqual([
      'pages/hub/index',
      'package-flow/queue/index',
    ])
    expect(pageData.logs).toContain('queue:ghost:complete')
    expect(pageData.logs.find((entry: string) => entry.startsWith('queue:ghost:')))
      .toContain('Unknown route for browser simulator navigation: ../ghost/index?from=queue')
    expect(appData.timeline.find(entry => entry.includes('maze:onPageNotFound:')))
      .toContain('"path":"package-flow/ghost/index"')
    expect(appData.timeline.find(entry => entry.includes('maze:onPageNotFound:')))
      .toContain('"from":"queue"')
  })

  it('tracks redirect navigation through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('openQueue')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.pageStack.length === 2,
      20_000,
    )

    bridge.runPageMethod('openDetail')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/detail/index' && state.pageStack.length === 3,
      20_000,
    )

    bridge.runPageMethod('replaceInsights')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/insights/index' && nextState.pageStack.length === 3,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(state.pageStack).toEqual([
      'pages/hub/index',
      'package-flow/queue/index',
      'pages/insights/index',
    ])
    expect(pageData.title).toBe('Insights')
    expect(pageData.from).toBe('detail')
    expect(state.previewMarkup).toContain('Insights')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
  })

  it('tracks switchTab navigation through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('openQueue')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.pageStack.length === 2,
      20_000,
    )

    bridge.runPageMethod('bounceSettings')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/settings/index' && nextState.pageStack.length === 1,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    const storageData = parseJsonString<Record<string, any>>(state.storageData)
    expect(state.pageStack).toEqual(['pages/settings/index'])
    expect(storageData['route-maze-switch-tab-success-route']).toBe('pages/settings/index')
    expect(pageData.title).toBe('Settings Tab')
    expect(pageData.logs).toContain('settings-tab:onShow')
    expect(pageData.logs).not.toContain(expect.stringContaining('settings-tab:onTabItemTap:'))
    expect(state.previewMarkup).toContain('Settings Tab')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
  })

  it('tracks switchTab return to hub through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('switchSettings')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/settings/index' && state.pageStack.length === 1,
      20_000,
    )

    bridge.runPageMethod('backHub')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'pages/hub/index' && nextState.pageStack.length === 1,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(state.pageStack).toEqual(['pages/hub/index'])
    expect(pageData.title).toBe('Route Maze Hub')
    expect(pageData.logs).toContain('hub:onShow')
    expect(state.previewMarkup).toContain('Route Maze Hub')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
  })

  it('tracks relaunch navigation through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('relaunchQueue')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'package-flow/queue/index' && nextState.pageStack.length === 1,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(state.pageStack).toEqual(['package-flow/queue/index'])
    expect(pageData.title).toBe('Queue')
    expect(pageData.from).toBe('relaunch')
    expect(state.previewMarkup).toContain('Queue')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
  })

  it('tracks hub-to-insights redirect flow through the web demo bridge', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('openInsights')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/insights/index' && state.pageStack.length === 2,
      20_000,
    )

    bridge.runPageMethod('replaceToQueue')
    const state = await waitFor(
      () => bridge.getState(),
      nextState => nextState.currentRoute === 'package-flow/queue/index' && nextState.pageStack.length === 2,
      20_000,
    )

    const pageData = parseJsonString<Record<string, any>>(state.pageData)
    expect(state.pageStack).toEqual([
      'pages/hub/index',
      'package-flow/queue/index',
    ])
    expect(pageData.title).toBe('Queue')
    expect(pageData.from).toBe('insights')
    expect(state.previewMarkup).toContain('Queue')
    expect(bridge.renderCurrentPage()).toBe(state.previewMarkup)
  })

  it('mounts and preserves native custom tabBar components through the web preview', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('custom-tab-bar')

    const initialState = await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'custom-tab-bar'
        && state.currentRoute === 'pages/home/index'
        && state.previewMarkup.includes('custom-tab-marker:home:1:0'),
      20_000,
    )
    const initialAppData = parseJsonString<{
      attached: number[]
      detached: number[]
      nextTabId: number
    }>(initialState.appData)
    expect(initialAppData).toMatchObject({
      attached: [1],
      detached: [],
      nextTabId: 1,
    })

    const homeScopeId = bridge.findComponentScopeIds('custom-tab-bar')[0]
    expect(homeScopeId).toBe('page:pages/home/index/custom-tab-bar')
    expect(bridge.readScopeSnapshot(homeScopeId!)).toMatchObject({
      data: {
        instanceId: 1,
        owner: 'home',
        taps: 0,
      },
      type: 'component',
    })

    const previewShadowRoot = Array.from(mountNode!.querySelectorAll('*'))
      .map(element => element.shadowRoot)
      .find((shadowRoot): shadowRoot is ShadowRoot => shadowRoot !== null)
    const profileControl = previewShadowRoot?.querySelector<HTMLElement>('#custom-tab-profile')
    expect(profileControl).toBeTruthy()
    profileControl?.click()

    const profileState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/profile/index'
        && state.previewMarkup.includes('custom-tab-marker:profile:2:0'),
      20_000,
    )
    expect(profileState.pageStack).toEqual(['pages/profile/index'])
    expect(bridge.readScopeSnapshot('page:pages/profile/index/custom-tab-bar')).toMatchObject({
      data: {
        instanceId: 2,
        owner: 'profile',
        taps: 0,
      },
      type: 'component',
    })

    const homeControl = previewShadowRoot?.querySelector<HTMLElement>('#custom-tab-home')
    expect(homeControl).toBeTruthy()
    homeControl?.click()

    const revisitedHomeState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/home/index'
        && state.previewMarkup.includes('custom-tab-marker:home:1:1'),
      20_000,
    )
    expect(revisitedHomeState.pageStack).toEqual(['pages/home/index'])
    expect(bridge.findComponentScopeIds('custom-tab-bar').sort()).toEqual([
      homeScopeId,
      'page:pages/profile/index/custom-tab-bar',
    ].sort())

    bridge.runPageMethod('openDetail')
    const detailState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/detail/index'
        && !state.previewMarkup.includes('custom-tab-marker'),
      20_000,
    )
    expect(detailState.pageStack).toEqual(['pages/home/index', 'pages/detail/index'])
    expect(parseJsonString<{ detached: number[] }>(detailState.appData).detached).toEqual([])

    bridge.navigateBack()
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/home/index'
        && state.previewMarkup.includes('custom-tab-marker:home:1:1'),
      20_000,
    )

    bridge.openRoute('pages/profile/index')
    const relaunchedState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/profile/index'
        && state.previewMarkup.includes('custom-tab-marker:profile:3:0'),
      20_000,
    )
    const relaunchedAppData = parseJsonString<{
      attached: number[]
      detached: number[]
      nextTabId: number
    }>(relaunchedState.appData)
    expect(relaunchedAppData.attached).toEqual([1, 2, 3])
    expect(relaunchedAppData.detached).toHaveLength(2)
    expect(relaunchedAppData.detached).toEqual(expect.arrayContaining([1, 2]))
  })

  it('tracks browser route stack transitions through runtime navigation', async () => {
    const bridge = getBridge()!
    bridge.pickScenario('route-maze')

    await waitFor(
      () => bridge.getState(),
      state => state.currentScenarioId === 'route-maze' && state.currentRoute === 'pages/hub/index',
      20_000,
    )

    bridge.runPageMethod('openQueue')
    await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/queue/index' && state.pageStack.length === 2,
      20_000,
    )

    bridge.runPageMethod('openDetail')
    const detailState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'package-flow/detail/index' && state.pageStack.length === 3,
      20_000,
    )
    expect(detailState.pageStack).toEqual([
      'pages/hub/index',
      'package-flow/queue/index',
      'package-flow/detail/index',
    ])

    bridge.navigateBack(2)
    const backState = await waitFor(
      () => bridge.getState(),
      state => state.currentRoute === 'pages/hub/index' && state.pageStack.length === 1,
      20_000,
    )
    expect(backState.pageStack).toEqual(['pages/hub/index'])
  })
})
