import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { launch as launchRuntime } from '../src/testing'
import { cleanupTempDirs, createAsyncComponentFixture, createBaseFixture, createComponentFixture, createNavigationFixture, createNestedComponentFixture } from './helpers'

declare const wx: unknown

describe('headless testing bridge', () => {
  const tempDirs: string[] = []
  const sessions: Array<{ close: () => Promise<void> }> = []

  async function launch(options: Parameters<typeof launchRuntime>[0]) {
    const session = await launchRuntime(options)
    sessions.push(session)
    return session
  }

  afterEach(async () => {
    for (const session of sessions.splice(0)) {
      await session.close()
    }
    cleanupTempDirs(tempDirs)
  })

  it('resolves generic component hosts one rendered scope at a time', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })
    const page = await miniProgram.reLaunch('/pages/lab/index')
    const hosts = await page.$$('component')
    expect(hosts).toHaveLength(1)
    expect(await hosts[0]!.attr('id')).toBe('status-card')
    const nested = await hosts[0]!.$$('component')
    expect(nested).toHaveLength(1)
    expect(await nested[0]!.attr('id')).toBe('mini-badge')
    expect(await (await nested[0]!.$('#mini-badge-inner'))!.text()).toBe('stable')
    expect(await page.$$('#mini-badge-inner')).toEqual([])
    expect(await hosts[0]!.$$('#mini-badge-inner')).toEqual([])
  })

  it('launches a session and exposes current page handles', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    expect(await page.data('__e2eResult.status')).toBe('ready')

    const currentPage = await miniProgram.currentPage()
    expect(currentPage).not.toBeNull()
    expect(await currentPage?.data('__e2eData.greeting')).toBe('Hello')

    const dataSnapshot = await currentPage?.data('__e2eData') as Record<string, unknown>
    dataSnapshot.greeting = 'mutated outside the runtime'
    expect(await currentPage?.data('__e2eData.greeting')).toBe('Hello')
  })

  it('opens the configured entry page when launching a session', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)

    const miniProgram = await launch({ projectPath })
    const currentPage = await miniProgram.currentPage()

    await expect(miniProgram.toolInfo()).resolves.toEqual({
      version: 'mpcore-simulator',
    })
    await expect(miniProgram.evaluate(() => ({
      // eslint-disable-next-line node/prefer-global/buffer -- 此处验证小程序执行上下文不会泄漏 Node Buffer。
      Buffer: typeof globalThis['Buffer'],
      fetch: typeof fetch,
      process: typeof process,
      queueMicrotask: typeof queueMicrotask,
      setTimeout: typeof setTimeout,
      structuredClone: typeof structuredClone,
      URLSearchParams: typeof URLSearchParams,
      wx: typeof wx,
      wxFromGlobalThis: typeof (globalThis as typeof globalThis & { wx?: unknown }).wx,
    }))).resolves.toEqual({
      Buffer: 'undefined',
      fetch: 'undefined',
      process: 'undefined',
      queueMicrotask: 'undefined',
      setTimeout: 'function',
      structuredClone: 'undefined',
      URLSearchParams: 'undefined',
      wx: 'object',
      wxFromGlobalThis: 'object',
    })
    expect(currentPage?.path).toBe('pages/index/index')
    expect(await currentPage?.data('__e2eResult.status')).toBe('ready')

    const query = await miniProgram.callWxMethod('createSelectorQuery') as any
    const [rootRect] = query
      .select('#greeting-button')
      .boundingClientRect()
      .exec()
    expect(rootRect).toMatchObject({
      height: 667,
      width: 375,
    })
  })

  it('updates rendered page data through the protocol without retaining caller objects', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })
    try {
      const page = await miniProgram.reLaunch('/pages/index/index')
      const payload = { __e2eData: { greeting: 'Updated' } }
      await page.setData(payload)
      payload.__e2eData.greeting = 'caller mutation'
      expect(await (await page.$('#greeting-button'))?.text()).toBe('Updated')
      await page.setData({ '__e2eData.greeting': 'Restored' })
      expect(await (await page.$('#greeting-button'))?.text()).toBe('Restored')
      await miniProgram.close()
      await expect(page.setData({})).rejects.toThrow()
    }
    finally {
      await miniProgram.close()
    }
  })

  it('calls page methods through the testing bridge', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    await page.callMethod('onTap')

    expect(await page.data('__e2eResult')).toEqual({
      status: 'tapped',
      detail: 'tap handled',
    })
  })

  it('returns undefined for an optional route-only method that is absent', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })
    const page = await miniProgram.currentPage()

    expect(page).not.toBeNull()
    if (!page) {
      throw new Error('Expected the configured page to be active.')
    }
    await expect(page.callMethodWithOptions('runE2E', { routeOnly: true })).resolves.toBeUndefined()
    await expect(page.callMethod('runE2E')).rejects.toThrow('does not exist')
  })

  it('renders component lifecycles before invoking page methods', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })

    const page = await miniProgram.reLaunch('/pages/lab/index')

    await expect(page.callMethod('inspectReadyBeforeSelection')).resolves.toEqual({
      card: true,
      ready: true,
    })
  })

  it('calls host wx methods and supports scoped testing timeouts', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.callWxMethod('setStorageSync', 'testing-bridge', {
      count: 2,
      status: 'ready',
    })
    await expect(miniProgram.callWxMethodWithOptions('getStorageSync', {
      timeout: 100,
    }, 'testing-bridge')).resolves.toEqual({
      count: 2,
      status: 'ready',
    })
    await miniProgram.callWxMethodWithOptions('removeStorageSync', {
      timeout: 100,
    }, 'testing-bridge')
    await expect(miniProgram.callWxMethod('getStorageSync', 'testing-bridge')).resolves.toBeUndefined()
    await expect(miniProgram.callWxMethod('missingHostMethod')).rejects.toThrow(
      'wx.missingHostMethod is not available in headless runtime',
    )

    const page = await miniProgram.reLaunch('/pages/index/index?source=testing-bridge')
    expect(page.path).toBe('pages/index/index')
    expect(page.query).toEqual({
      source: 'testing-bridge',
    })
    await page.callMethodWithOptions('onTap', {
      routeOnly: true,
      timeout: 100,
    })
    expect(await page.data('__e2eResult.status')).toBe('tapped')
    await expect(page.callMethodWithOptions('neverResolve', {
      timeout: 10,
    })).rejects.toThrow('Timed out calling page method "neverResolve"')
  })

  it('reLaunches through the host wx navigation boundary', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    fs.writeFileSync(path.join(projectPath, 'dist/app.js'), `
const hostReLaunch = wx.reLaunch
wx.reLaunch = function (options) {
  globalThis.__testingBridgeHostReLaunch = true
  return hostReLaunch.call(this, options)
}
App({})
`)
    fs.writeFileSync(path.join(projectPath, 'dist/pages/index/index.js'), `
Page({
  data: {
    usedHostReLaunch: false,
  },
  onLoad() {
    this.setData({
      usedHostReLaunch: globalThis.__testingBridgeHostReLaunch === true,
    })
  },
})
`)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')

    expect(await page.data('usedHostReLaunch')).toBe(true)
  })

  it('triggers tap bindings from rendered nodes and maps dataset keys', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    const button = await page.$('#greeting-button')

    expect(button).not.toBeNull()
    expect(await button?.dataset()).toEqual({
      cardType: 'primary',
      phase: 'initial',
    })

    await button?.tap()

    expect(await page.data('__e2eResult')).toEqual({
      status: 'tapped',
      detail: 'tap handled',
    })
    expect(await page.data('__e2eTap')).toEqual({
      currentTarget: {
        dataset: {
          cardType: 'primary',
          phase: 'initial',
        },
        id: 'greeting-button',
      },
      target: {
        dataset: {
          cardType: 'primary',
          phase: 'initial',
        },
        id: 'greeting-button',
      },
    })
  })

  it('triggers arbitrary bound events from rendered nodes', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    const input = await page.$('#greeting-input')

    expect(input).not.toBeNull()
    expect(await input?.dataset()).toEqual({
      field: 'greeting',
    })

    await input?.trigger('input', {
      detail: {
        value: 'Updated by trigger',
      },
    })

    expect(await page.data('__e2eInput')).toEqual({
      detail: {
        value: 'Updated by trigger',
      },
      type: 'input',
    })
  })

  it('dispatches capture-only and phased bindings from raw node triggers', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')

    // 只有捕获绑定的自定义事件在节点自身执行，不再按“缺少绑定”拒绝派发。
    await (await page.$('#capture-ping'))!.trigger('ping')
    expect(await page.data('__e2ePing')).toBe('capture')

    // 两种阶段同时声明时保持原有优先级：只执行冒泡绑定一次，捕获绑定不会重复执行。
    await page.setData({ __e2ePingBubbleCount: 0, __e2ePingCaptureCount: 0 })
    await (await page.$('#both-ping'))!.trigger('ping')
    expect(await page.data('__e2ePing')).toBe('bubble')
    expect(await page.data('__e2ePingBubbleCount')).toBe(1)
    expect(await page.data('__e2ePingCaptureCount')).toBe(0)

    // 空冒泡绑定（如无处理函数的 .stop 修饰符）不算命中，不会遮蔽可执行的捕获绑定。
    await (await page.$('#empty-bubble-ping'))!.trigger('ping')
    expect(await page.data('__e2ePing')).toBe('capture')

    // 原生表单控件的事件派发按同一分阶段规则解析绑定：只有捕获绑定也会执行并拿到编辑后的 detail。
    await (await page.$('#capture-input'))!.input('captured text')
    expect(await page.data('__e2eInput.detail.value')).toBe('captured text')

    await (await page.$('#empty-bubble-input'))!.input('empty bubble keeps capture')
    expect(await page.data('__e2eInput.detail.value')).toBe('empty bubble keeps capture')
  })

  it('provides convenience helpers for input, change and blur events', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    const input = await page.$('#greeting-input')

    expect(input).not.toBeNull()

    await input?.input('Typed from helper')
    await input?.change('Committed from helper')
    await input?.blur('Blurred from helper')

    expect(await page.data('__e2eInput')).toEqual({
      detail: {
        value: 'Typed from helper',
      },
      type: 'input',
    })
    expect(await page.data('__e2eChange')).toEqual({
      detail: {
        value: 'Committed from helper',
      },
      type: 'change',
    })
    expect(await page.data('__e2eBlur')).toEqual({
      detail: {
        value: 'Blurred from helper',
      },
      type: 'blur',
    })
  })

  it('waits for selectors and async text updates through the testing bridge', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')

    const button = await page.waitForSelector('#greeting-button')
    expect(await button?.text()).toBe('Hello')

    await page.callMethod('showAsyncText')
    expect(await page.waitForText('async ready')).toBe('async ready')

    const asyncNode = await page.waitForSelector('#async-text')
    expect(await asyncNode?.text()).toBe('async ready')

    await page.callMethod('clearAsyncText')
    await page.waitForTextGone('async ready')
    expect(await page.waitForSelector('#missing-node', {
      state: 'detached',
      timeout: 30,
    })).toBeNull()

    await expect(page.waitForSelector('#missing-node', {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for selector "#missing-node" to appear')
    await expect(page.waitForText('definitely-missing-text', {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for text "definitely-missing-text"')
    await expect(page.waitForTextGone('async ready', {
      timeout: 10,
    })).resolves.toBeUndefined()
  })

  it('waits for async page data updates through the testing bridge', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')

    expect(await page.waitForData('__e2eAsyncCount', 0, {
      timeout: 30,
    })).toBe(0)

    await page.callMethod('bumpAsyncCount')

    expect(await page.waitForData('__e2eAsyncCount', 2)).toBe(2)
    expect(await page.waitForData('__e2eAsyncCount', (value: unknown) => Number(value) >= 2, {
      timeout: 30,
    })).toBe(2)

    const countNode = await page.waitForSelector('#async-count')
    expect(await countNode?.text()).toBe('2')

    await expect(page.waitForData('__e2eAsyncCount', 99, {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for data "__e2eAsyncCount"')
  })

  it('runs wx.nextTick callbacks after setData in headless runtime', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    await page.callMethod('runNextTickUpdate')

    expect(await page.waitForData('__e2eResult.detail', 'next-tick-ready', {
      timeout: 200,
    })).toBe('next-tick-ready')
    expect(await page.data('__e2eResult')).toEqual({
      status: 'next-tick-ready',
      detail: 'next-tick-ready',
    })
  })

  it('waits for async current-page navigation through the session handle', async () => {
    const projectPath = createNavigationFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const homePage = await miniProgram.currentPage()
    expect(homePage).not.toBeNull()
    if (!homePage) {
      throw new Error('Expected the configured home page to be active.')
    }
    await vi.waitFor(async () => expect(await homePage.data('logs')).toContain('home:onReady'))
    await homePage.callMethod('goDetailLater')

    const detailPage = await miniProgram.waitForCurrentPage('/pages/detail/index')

    expect(detailPage).not.toBeNull()
    await vi.waitFor(async () => expect(await detailPage?.data('logs')).toContain('detail:onReady'))
    expect(await detailPage?.data('logs')).toEqual([
      'home:onLoad:{}',
      'home:onShow',
      'home:onReady',
      'home:onHide',
      'detail:onLoad:{"from":"home-later"}',
      'detail:onShow',
      'detail:onReady',
    ])

    await expect(miniProgram.waitForCurrentPage('/pages/missing/index', {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for current page "pages/missing/index"')
  })

  it('renders interpolated wxml and supports basic selectors', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/index/index')
    const root = await page.$('page')
    expect(root).not.toBeNull()

    const panelRows = await page.$$('.panel-row')
    expect(panelRows).toHaveLength(4)
    expect(await panelRows[0]?.text()).toBe('Status: ready')
    expect(await panelRows[3]?.text()).toBe('Target: index snapshot')

    const templateSummary = await page.$('#template-summary')
    expect(await templateSummary?.text()).toBe('Template: index snapshot')

    const wxml = await root?.wxml()
    expect(wxml).toContain('<view id="greeting-button" data-phase="initial" data-card-type="primary" bind:tap="onTap">Hello</view>')
    expect(wxml).toContain('Status: ready')
    expect(wxml).toContain('Greeting: Hello')
    expect(wxml).toContain('Template: index snapshot')
    expect(wxml).not.toContain('<template')
  })

  it('exposes automator-compatible rendered node probes', async () => {
    const projectPath = createBaseFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })
    const page = await miniProgram.reLaunch('/pages/index/index')

    await expect(page.renderedNodes('#greeting-button')).resolves.toEqual([
      {
        bottom: 1,
        dataset: {
          cardType: 'primary',
          phase: 'initial',
        },
        height: 1,
        id: 'greeting-button',
        left: 0,
        right: 1,
        top: 0,
        width: 1,
      },
    ])
    const renderedSelectors = await page.renderedSelectorNodes([
      '#greeting-button',
      '.panel-row',
    ])
    expect(renderedSelectors['#greeting-button']).toMatchObject([{ id: 'greeting-button' }])
    expect(renderedSelectors['.panel-row']).toHaveLength(4)
    expect(renderedSelectors['.panel-row']?.[0]).toMatchObject({ height: 1, width: 1 })
    await expect(page.waitForRendered({
      dataset: {
        phase: 'initial',
      },
      selector: '#greeting-button',
    })).resolves.toContain('"selector":"#greeting-button"')
    await expect(page.waitForRendered({ text: 'Greeting: Hello' })).resolves.toContain('Greeting: Hello')
    await expect(page.waitForRendered({
      dataset: {
        phase: 'missing',
      },
      selector: '#greeting-button',
      timeout: 20,
    })).rejects.toThrow('Timed out waiting page rendered: selector=#greeting-button')

    await miniProgram.close()
    await expect(page.renderedNodes('#greeting-button')).rejects.toThrow('closed')
  })

  it('exposes provider-compatible navigation methods', async () => {
    const projectPath = createNavigationFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })

    const home = await miniProgram.reLaunch('/pages/home/index')
    expect(home.path).toBe('pages/home/index')

    const detail = await miniProgram.navigateTo('/pages/detail/index?from=testing-handle')
    expect(detail.path).toBe('pages/detail/index')
    expect(detail.query).toEqual({ from: 'testing-handle' })

    const back = await miniProgram.navigateBack()
    expect(back?.path).toBe('pages/home/index')

    await miniProgram.navigateTo('/pages/detail/index')
    const settings = await miniProgram.redirectTo('/pages/settings/index?from=redirect')
    expect(settings.path).toBe('pages/settings/index')
    expect(settings.query).toEqual({ from: 'redirect' })

    const profile = await miniProgram.switchTab('/pages/profile/index')
    expect(profile.path).toBe('pages/profile/index')
    expect(await miniProgram.getCurrentPages()).toHaveLength(1)

    await miniProgram.close()
  })

  it('renders custom component output through the testing bridge', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')

    expect(await page.wxml()).toContain('count: 2')
    await page.callMethod('inspect')
    expect(await page.data('snapshot')).toContain('"size":1')
  })

  it('dispatches component node events to the component instance through the testing bridge', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const trigger = await (await page.$('#status-card'))!.$('#card-trigger')

    expect(trigger).not.toBeNull()
    await trigger?.tap()

    expect(await page.data('log')).toEqual(['status-card'])
  })

  it('targets custom events at the component host and preserves mark through the testing bridge', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const trigger = await (await page.$('#status-card'))!.$('#card-trigger')

    expect(trigger).not.toBeNull()
    await trigger!.tap({
      mark: {
        source: 'testing-bridge',
      },
    })

    const snapshot = await page.data('eventSnapshot') as string
    expect(JSON.parse(snapshot) as unknown).toEqual({
      currentTargetDataset: { role: 'main' },
      currentTargetId: 'status-card',
      mark: { source: 'testing-bridge' },
      targetDataset: { role: 'main' },
      targetId: 'status-card',
    })
    const views = await page.$$('view')
    expect(await Promise.all(views.map(view => view.text()))).toContain(snapshot)
    await miniProgram.close()
  })

  it('exposes scope snapshots through the testing bridge session handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const wxml = await page.wxml()
    const scopeIds = Array.from(wxml.matchAll(/data-sim-scope="([^"]+)"/g), match => match[1]!)
    const componentScopeId = scopeIds.find(scopeId => scopeId.includes('status-card'))

    expect(componentScopeId).toBeTruthy()
    expect(await miniProgram.scopeSnapshot(componentScopeId!)).toMatchObject({
      properties: {
        count: 2,
      },
      type: 'component',
    })
  })

  it('selects component scope handles directly from the testing bridge session handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const component = await miniProgram.selectComponent('#status-card')
    const components = await miniProgram.selectAllComponents('status-card')

    expect(component).not.toBeNull()
    expect(component?.scopeId).toContain('status-card')
    expect(components).toHaveLength(1)
    expect(await component?.snapshot()).toMatchObject({
      properties: {
        count: 2,
      },
      type: 'component',
    })

    await component?.callMethod('pulse')
    const currentPage = await miniProgram.currentPage()
    expect(await currentPage?.data('log')).toEqual(['status-card'])
    expect(await (await component?.page())?.data('count')).toBe(2)
    expect(await (await component?.pageScope())?.snapshot()).toMatchObject({
      type: 'page',
    })
  })

  it('queries rendered component hosts by id and preserves their scoped descendants', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({ projectPath })
    const page = await miniProgram.reLaunch('/pages/lab/index')
    const hosts = await page.$$('#status-card')
    expect(hosts).toHaveLength(1)
    expect(await hosts[0]!.attr('class')).toBe('primary-card')
    expect(await hosts[0]!.attr('data-role')).toBe('main')
    expect(await (await hosts[0]!.$('#card-trigger'))?.text()).toBe('count: 2')
    expect(await page.$$('component')).toHaveLength(1)
    expect(await page.$$('status-card.primary-card')).toHaveLength(1)
    await (await hosts[0]!.$('#card-trigger'))!.tap()
    expect(await page.data('log')).toEqual(['status-card'])
  })

  it('clears stale component interaction targets before direct component method calls', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const component = await miniProgram.selectComponent('#status-card')
    const input = await (await page.$('#status-card'))!.$('#card-input')

    expect(component).not.toBeNull()
    expect(input).not.toBeNull()

    await input?.input('typed-in-component')
    await component?.callMethod('pulse')

    expect(await page.data('eventSnapshot')).toContain('"targetId":"status-card"')
    expect(await page.data('eventSnapshot')).toContain('"targetDataset":{"role":"main"}')
  })

  it('supports compound component selectors through the testing bridge session handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const component = await miniProgram.selectComponent('status-card.primary-card[data-role="main"]')
    const components = await miniProgram.selectAllComponents('status-card.primary-card[data-role="main"]')

    expect(component).not.toBeNull()
    expect(components).toHaveLength(1)
    expect(await component?.snapshot()).toMatchObject({
      properties: {
        count: 2,
      },
      type: 'component',
    })
  })

  it('returns null for missing compound component selectors through the testing bridge session handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')

    await expect(miniProgram.selectComponent('status-card.primary-card[data-role="missing"]')).resolves.toBeNull()
    await expect(miniProgram.selectAllComponents('status-card.primary-card[data-role="missing"]')).resolves.toEqual([])
  })

  it('dispatches component input, change and blur events through the testing bridge', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const input = await (await page.$('#status-card'))!.$('#card-input')

    expect(input).not.toBeNull()

    await input?.input('typed-in-component')
    await input?.change('changed-in-component')
    await input?.blur('blurred-in-component')
    await page.callMethod('inspectForm')

    expect(await page.data('formSnapshot')).toContain('"input":"typed-in-component"')
    expect(await page.data('formSnapshot')).toContain('"change":"changed-in-component"')
    expect(await page.data('formSnapshot')).toContain('"blur":"blurred-in-component"')
  })

  it('supports nested component selection from a testing scope handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.selectComponent('#status-card')
    const badge = await card?.selectComponent('#mini-badge')
    const badges = await card?.selectAllComponents('mini-badge')

    expect(card).not.toBeNull()
    expect(badge).not.toBeNull()
    expect(badges).toHaveLength(1)
    expect(await badge?.snapshot()).toMatchObject({
      data: {
        readyState: 'ready',
      },
      properties: {
        label: 'stable',
      },
      type: 'component',
    })
  })

  it('supports descendant component selectors through the testing bridge session handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const badge = await miniProgram.selectComponent('status-card mini-badge')
    const badges = await miniProgram.selectAllComponents('status-card mini-badge')

    expect(badge).not.toBeNull()
    expect(badges).toHaveLength(1)
    expect(await badge?.snapshot()).toMatchObject({
      properties: {
        label: 'stable',
      },
      type: 'component',
    })
  })

  it('returns null for missing descendant component selectors through the testing bridge session handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')

    await expect(miniProgram.selectComponent('status-card ghost-badge')).resolves.toBeNull()
    await expect(miniProgram.selectAllComponents('status-card ghost-badge')).resolves.toEqual([])
  })

  it('supports owner component lookup from a nested testing scope handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.selectComponent('#status-card')
    const badge = await card?.selectComponent('#mini-badge')
    const owner = await badge?.ownerComponent()

    expect(owner).not.toBeNull()
    expect(owner?.scopeId).toContain('status-card')
    expect(await owner?.snapshot()).toMatchObject({
      properties: {
        status: 'stable',
      },
      type: 'component',
    })
  })

  it('waits for owner component lookup from a nested testing scope handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.waitForComponent('#status-card', {
      timeout: 200,
    })
    const badge = await card.waitForComponent('#mini-badge', {
      timeout: 200,
    })
    const owner = await badge.waitForOwnerComponent({
      timeout: 200,
    })

    expect(owner.scopeId).toContain('status-card')
    expect(await owner.snapshot()).toMatchObject({
      properties: {
        status: 'stable',
      },
    })
  })

  it('waits for nested components through a testing scope handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.waitForComponent('#status-card', {
      timeout: 200,
    })
    const badge = await card.waitForComponent('#mini-badge', {
      timeout: 200,
    })
    const badges = await card.waitForComponents('mini-badge', 1, {
      timeout: 200,
    })

    expect(badge.scopeId).toContain('mini-badge')
    expect(badges).toHaveLength(1)
  })

  it('waits for descendant selectors through a testing scope handle', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.waitForComponent('status-card', {
      timeout: 200,
    })
    const badge = await card.waitForComponent('mini-badge', {
      timeout: 200,
    })

    expect(badge.scopeId).toContain('mini-badge')
    expect(await badge.snapshot()).toMatchObject({
      properties: {
        label: 'stable',
      },
    })
  })

  it('reports timeout messages for missing compound and descendant selectors through the testing bridge', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const card = await miniProgram.waitForComponent('status-card', {
      timeout: 200,
    })

    await expect(miniProgram.waitForComponent('status-card.primary-card[data-role="missing"]', {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for component "status-card.primary-card[data-role="missing"]" in headless testing runtime.')
    await expect(card.waitForComponent('ghost-badge', {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for component "ghost-badge" in headless testing runtime.')
    await expect(card.waitForComponents('ghost-badge', 1, {
      timeout: 30,
    })).rejects.toThrow('Timed out waiting for 1 component(s) matching "ghost-badge" in headless testing runtime.')
  })

  it('waits for components to appear through the testing bridge session handle', async () => {
    const projectPath = createAsyncComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    await miniProgram.reLaunch('/pages/lab/index')
    const component = await miniProgram.waitForComponent('#status-card', {
      timeout: 200,
    })
    const components = await miniProgram.waitForComponents('status-card', 2, {
      timeout: 200,
    })

    expect(component).not.toBeNull()
    expect(component?.scopeId).toContain('status-card')
    expect(components).toHaveLength(2)
  })

  it('waits for components to appear through the testing bridge page handle', async () => {
    const projectPath = createAsyncComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const component = await page.waitForComponent('#status-card', {
      timeout: 200,
    })
    const components = await page.waitForComponents('status-card', 2, {
      timeout: 200,
    })

    expect(component).not.toBeNull()
    expect(component?.scopeId).toContain('status-card')
    expect(components).toHaveLength(2)
  })

  it('bridges from a testing node handle to its owning scope handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const trigger = await (await page.$('#status-card'))!.$('#card-trigger')
    const scope = await trigger?.scope()

    expect(scope).not.toBeNull()
    expect(scope?.scopeId).toContain('status-card')
    expect(await scope?.snapshot()).toMatchObject({
      properties: {
        count: 2,
      },
      type: 'component',
    })
  })

  it('bridges from a testing node handle back to the current page handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const trigger = await (await page.$('#status-card'))!.$('#card-trigger')
    const currentPage = await trigger?.page()

    expect(currentPage).not.toBeNull()
    expect(await currentPage?.data('count')).toBe(2)
  })

  it('distinguishes component scope and page scope from a testing node handle', async () => {
    const projectPath = createComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const trigger = await (await page.$('#status-card'))!.$('#card-trigger')
    const componentScope = await trigger?.componentScope()
    const pageScope = await trigger?.pageScope()

    expect(componentScope).not.toBeNull()
    expect(pageScope).not.toBeNull()
    expect(componentScope?.scopeId).toContain('status-card')
    expect(pageScope?.scopeId).toBe('page:pages/lab/index')
    expect(await pageScope?.snapshot()).toMatchObject({
      type: 'page',
    })
  })

  it('bridges from a nested node handle to its owner component scope', async () => {
    const projectPath = createNestedComponentFixture()
    tempDirs.push(projectPath)
    const miniProgram = await launch({
      projectPath,
    })

    const page = await miniProgram.reLaunch('/pages/lab/index')
    const card = (await page.$('#status-card'))!
    const badgeNode = await (await card.$('#mini-badge'))!.$('#mini-badge-inner')
    const ownerScope = await badgeNode?.ownerComponentScope()

    expect(ownerScope).not.toBeNull()
    expect(ownerScope?.scopeId).toContain('status-card')
    expect(await ownerScope?.snapshot()).toMatchObject({
      properties: {
        status: 'stable',
      },
      type: 'component',
    })
  })
})
