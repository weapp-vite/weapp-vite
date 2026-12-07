import type { HeadlessPageInstance } from '../src/runtime'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { createHeadlessSession } from '../src/runtime'
import { launch } from '../src/testing'
import { HeadlessTestingNodeHandle } from '../src/view/nodeHandle'
import { querySelectorAll } from '../src/view/selectors'
import { cleanupTempDirs, createBaseFixture } from './helpers'
import { nativeScrollFiles } from './helpers/nativeScroll'
import { nativeTapOwnershipFiles } from './helpers/nativeTapOwnership'
import { assertSelectorMeasurements } from './helpers/selectorMeasurements'

const tempDirs: string[] = []
const sessions: Array<{ close: () => void | Promise<void> }> = []

function setDataAndCommit(page: HeadlessPageInstance, patch: Record<string, unknown>) {
  return new Promise<void>(resolve => page.setData(patch, resolve))
}

function createProject(files = nativeScrollFiles) {
  const projectPath = createBaseFixture()
  tempDirs.push(projectPath)
  for (const [file, source] of files) {
    const output = path.join(projectPath, 'dist', file)
    fs.mkdirSync(path.dirname(output), { recursive: true })
    fs.writeFileSync(output, source)
  }
  return projectPath
}

afterEach(async () => {
  for (const session of sessions.splice(0)) {
    // 先关闭会话中的托管任务，再恢复真实计时器。
    await session.close()
  }
  vi.useRealTimers()
  cleanupTempDirs(tempDirs)
})

describe.each(['node', 'browser'] as const)('%s native scroll and tap behavior', (provider) => {
  async function createSession(files = nativeScrollFiles) {
    const session = provider === 'node'
      ? createHeadlessSession({ projectPath: createProject(files) })
      : createBrowserHeadlessSession({ files: createBrowserVirtualFiles(files) })
    sessions.push(session)
    const page = session.reLaunch('/pages/index/index')
    await vi.waitFor(() => expect(session.getApp()!.globalData.stages.at(-1)).toBe('done'))
    return { session, page }
  }

  it('returns matched node IDs and typed datasets in selector measurement callbacks', async () => {
    const { page } = await createSession()
    await setDataAndCommit(page, { top: 50 })
    assertSelectorMeasurements(await page.measureNodes())
  })

  it('clamps bindings to real inline boxes without echoing empty or unsupported geometry', async () => {
    const { page } = await createSession()
    await setDataAndCommit(page, { top: 900, left: 900 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 300, scrollLeft: 200 })
    expect(page.measure('#empty')).toEqual({ id: 'empty', dataset: { itemId: 'alpha', index: 0 }, scrollTop: 0, scrollLeft: 0 })
    expect(page.measure('#vertical')).toEqual({ id: 'vertical', dataset: { itemId: 'beta', index: 1 }, scrollTop: 300, scrollLeft: 0 })
    expect(page.measure('#unsupported')).toEqual({ id: 'unsupported', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    await vi.waitFor(() => expect(page.data.scrolls).toEqual([{ scrollTop: 300, scrollLeft: 200 }]))
  })

  it.each([
    ['', '', true],
    ['margin:0', '', true],
    ['padding:0', '', true],
    ['box-sizing:border-box', 'box-sizing:content-box; padding:0', true],
    ['position:relative', '', true],
    ['position:relative', 'position:relative; top:auto; left:0', true],
    ['', 'position:relative; left:8px', false],
    ['', 'position:absolute', false],
    ['border:none', 'border-color:#ccc', true],
    ['', 'box-sizing:border-box; border:1px solid', true],
    ['', 'BOX-SIZING:BORDER-BOX !important; border-inline-start:4rpx solid', true],
    ['', 'box-sizing:border-box; border:160px solid', false],
    ['', 'box-sizing:border-box; border:var(--border)', false],
    ['', 'box-sizing:content-box !important; box-sizing:border-box; border:1px solid', false],
    ['box-sizing:border-box; border:1px solid', '', false],
    ['box-sizing:content-box; border:1px solid', '', true],
    ['box-sizing:content-box; border-left:120px solid', '', true],
    ['box-sizing:content-box; box-sizing:border-box !important; border:1px solid', '', false],
    ['border:0 solid rgb(0 0 0 / 50%)', 'border-inline-end:0 solid', true],
    ['border-width:0; border-style:solid', 'border-left-style:hidden; border-left-width:4px', true],
    ['border-width:0 1px 0; border-style:solid none solid', '', true],
    ['border-width:0 1px 0; border-style:solid none solid solid', '', false],
    ['border-width:0; border-style:solid; border-right-width:2px', '', false],
    ['border:2px none; border-top-style:solid', '', false],
    ['box-sizing:var(--sizing)', '', false],
    ['border:var(--border)', '', false],
    ['border-radius:8px', '', true],
    ['border-top-left-radius:8px', 'border-start-end-radius:4px', true],
    ['border-radius:8px; border:1px solid', '', false],
    ['padding:0 0px 0rpx .0px', 'margin-top:0; padding-right:0px; margin-bottom:0; padding-left:0rpx', true],
    ['margin:0 0 1px 0', '', false],
    ['', 'margin-left:auto', false],
    ['', 'margin:4px !important; margin:0', false],
  ] as const)('measures scroll offsets with viewport "%s" and content "%s"', async (viewportSpacing, contentSpacing, measurable) => {
    const { page } = await createSession()
    await setDataAndCommit(page, { top: 900, left: 900, width: 240, height: 300, viewportSpacing, contentSpacing })
    expect(page.measure('#scroller')).toMatchObject(measurable
      ? { scrollTop: 200, scrollLeft: 140 }
      : { scrollTop: 0, scrollLeft: 0 })
  })

  it.each([
    ['float:none; clear:none', 60],
    ['FLOAT:LEFT !important', 0],
    ['clear:both', 0],
  ] as const)('measures block stacks with child style "%s"', async (stackChildStyle, scrollTop) => {
    const { page } = await createSession()
    await setDataAndCommit(page, { top: 900, stackChildStyle })
    expect(page.measure('#px-stack')).toMatchObject({ scrollTop })
  })

  it('preserves the measurable axis when a border exceeds the content box on the other axis', async () => {
    const { page } = await createSession()
    await setDataAndCommit(page, {
      top: 900,
      left: 900,
      width: 240,
      height: 300,
      contentSpacing: 'box-sizing:border-box; border-width:0 121px; border-style:solid',
    })
    expect(page.measure('#scroller')).toMatchObject({ scrollTop: 200, scrollLeft: 0 })
  })

  it('resolves px and rpx bindings on both axes using the current window width', async () => {
    const { session, page } = await createSession()
    session.triggerResize({ size: { windowWidth: 450, windowHeight: 800 } })
    await setDataAndCommit(page, { top: '60px', left: '100px' })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 60, scrollLeft: 100 })
    await setDataAndCommit(page, { top: '125.5rpx', left: '500rpx' })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 75.3, scrollLeft: 200 })
    await setDataAndCommit(page, { top: '-20px', left: '11rpx-invalid' })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    await vi.waitFor(() => expect(page.data.scrolls).toEqual([
      { scrollTop: 60, scrollLeft: 100 },
      { scrollTop: 75.3, scrollLeft: 200 },
      { scrollTop: 0, scrollLeft: 0 },
    ]))
  })

  it('clamps offsets in rpx block stacks and fixed-width flex rows', async () => {
    const { session, page } = await createSession()
    session.triggerResize({ size: { windowWidth: 450, windowHeight: 800 } })
    await setDataAndCommit(page, { top: '800rpx', left: '600rpx' })
    expect(page.measure('#stack')).toMatchObject({ scrollTop: 204, scrollLeft: 60 })
    expect(page.measure('#flex-row')).toMatchObject({ scrollTop: 0, scrollLeft: 180 })
    expect(page.measure('#flex-off')).toMatchObject({ scrollTop: 0, scrollLeft: 0 })
    expect(page.measure('#flex-wrap')).toMatchObject({ scrollTop: 0, scrollLeft: 0 })
    await setDataAndCommit(page, { flexEnabled: null })
    expect(page.measure('#flex-row')).toMatchObject({ scrollTop: 0, scrollLeft: 0 })
  })

  it('does not replay a bound position when only its unit changes', async () => {
    const { session, page } = await createSession()
    session.triggerResize({ size: { windowWidth: 450, windowHeight: 800 } })
    await setDataAndCommit(page, { top: 60, left: 90 })
    await vi.waitFor(() => expect(page.data.scrolls).toEqual([{ scrollTop: 60, scrollLeft: 90 }]))
    const node = querySelectorAll(session.renderCurrentPage().root, '#scroller')[0]!
    session.dispatchNativeNodeEvent(node, 'scroll', { detail: { scrollTop: 110, scrollLeft: 130 } })
    await setDataAndCommit(page, { top: '60px', left: '150rpx' })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 110, scrollLeft: 130 })
    expect(page.data.scrolls).toEqual([{ scrollTop: 60, scrollLeft: 90 }])
  })

  it('reclamps shrinking and removed content without replaying an unchanged request when it grows', async () => {
    const { page } = await createSession()
    await setDataAndCommit(page, { top: 250, left: 150 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 250, scrollLeft: 150 })
    await setDataAndCommit(page, { height: 140, width: 130 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 40, scrollLeft: 30 })
    await setDataAndCommit(page, { height: 40, width: 50 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    await setDataAndCommit(page, { height: 400, width: 300, top: 240, left: 140 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 240, scrollLeft: 140 })
    await setDataAndCommit(page, { content: false })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    await setDataAndCommit(page, { content: true })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    await vi.waitFor(() => expect(page.data.scrolls).toEqual([
      { scrollTop: 250, scrollLeft: 150 },
      { scrollTop: 40, scrollLeft: 30 },
      { scrollTop: 0, scrollLeft: 0 },
      { scrollTop: 240, scrollLeft: 140 },
      { scrollTop: 0, scrollLeft: 0 },
    ]))
  })

  it('keeps user offsets independent from unchanged bindings and clamps each enabled axis', async () => {
    const { session, page } = await createSession()
    await setDataAndCommit(page, { top: 100, left: 80 })
    const node = querySelectorAll(session.renderCurrentPage().root, '#scroller')[0]!
    session.dispatchNativeNodeEvent(node, 'scroll', { detail: { scrollTop: 230, scrollLeft: 160 } })
    await setDataAndCommit(page, { unrelated: true })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 230, scrollLeft: 160 })
    await setDataAndCommit(page, { x: false })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 230, scrollLeft: 0 })
    session.dispatchNativeNodeEvent(node, 'scroll', { detail: { scrollTop: 900, scrollLeft: 900 } })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 300, scrollLeft: 0 })
    await setDataAndCommit(page, { y: false, x: true, top: 200, left: 120 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 120 })
    await setDataAndCommit(page, { y: true, top: 0, left: 0 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
  })

  it('sanitizes negative and nonfinite requests and user events before observers see them', async () => {
    const { session, page } = await createSession()
    await setDataAndCommit(page, { top: -50, left: Number.POSITIVE_INFINITY })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
    const root = new HeadlessTestingNodeHandle(session.renderCurrentPage().root, {
      callMethod: (scopeId, method, event) => session.callScopeMethod(scopeId, method, event),
      dispatchNativeEvent: (node, eventName, event, onHandlerResult) => session.dispatchNativeNodeEvent(node, eventName, event, onHandlerResult),
      createPageHandle: () => ({ data: async () => page.data }),
      createScopeHandle: () => null,
      ownerScopeId: () => null,
    })
    const scroller = (await root.$('#scroller'))!
    await scroller.trigger('scroll', { detail: { scrollTop: 900, scrollLeft: 900 } })
    expect(page.data.scrolls.at(-1)).toEqual({ scrollTop: 300, scrollLeft: 200 })
    await scroller.trigger('scroll', { detail: { scrollTop: Number.NaN, scrollLeft: -20 } })
    expect(page.data.scrolls.at(-1)).toEqual({ scrollTop: 0, scrollLeft: 0 })
    expect(page.measure('#scroller')).toEqual({ id: 'scroller', dataset: {}, scrollTop: 0, scrollLeft: 0 })
  })

  it.each([
    ['caught', [{ target: 'caught', currentTarget: 'caught' }]],
    ['nested', [{ target: 'nested', currentTarget: 'nested' }, { target: 'nested', currentTarget: 'middle' }]],
    ['nested-unbound', [{ target: 'nested-unbound', currentTarget: 'middle' }]],
  ])('executes catching handlers once and blocks ancestor navigation for %s', async (id, taps) => {
    const { session, page } = await createSession()
    vi.useFakeTimers()
    const stages = session.getApp()!.globalData.stages as string[]
    stages.length = 0
    const node = querySelectorAll(session.renderCurrentPage().root, `#${id}`)[0]!
    expect(session.dispatchNativeNodeEvent(node, 'tap', {})).toBe(true)
    expect(page.data.taps).toEqual(taps)
    // 先让托管微任务提交导航，再排空宿主任务，避免关闭会话掩盖误导航。
    await Promise.resolve()
    await vi.runAllTimersAsync()
    expect(page.data.taps).toEqual(taps)
    expect(session.getCurrentPages()).toEqual([page])
    expect(stages).toEqual([])
  })

  it.each(['unbound', 'own-catch'])('keeps the native navigator default for %s', async (id) => {
    const { session, page } = await createSession()
    const node = querySelectorAll(session.renderCurrentPage().root, `#${id}`)[0]!
    session.dispatchNativeNodeEvent(node, 'tap', {})
    await vi.waitFor(() => expect(session.getCurrentPages().at(-1)?.route).toBe('pages/detail/index'))
    expect(page.data.taps).toEqual(id === 'own-catch' ? [{ target: id, currentTarget: id }] : [])
  })

  it('does not treat a catch above the navigator as cancellation of its native default', async () => {
    const { session, page } = await createSession()
    const node = querySelectorAll(session.renderCurrentPage().root, '#below-navigator')[0]!
    session.dispatchNativeNodeEvent(node, 'tap', {})
    expect(page.data.taps).toEqual([{ target: 'below-navigator', currentTarget: 'above' }])
    await vi.waitFor(() => expect(session.getCurrentPages().at(-1)?.route).toBe('pages/detail/index'))
  })

  it('executes ordinary tap handlers without creating navigation', async () => {
    const { session, page } = await createSession()
    vi.useFakeTimers()
    const stages = session.getApp()!.globalData.stages as string[]
    stages.length = 0
    const node = querySelectorAll(session.renderCurrentPage().root, '#ordinary')[0]!
    session.dispatchNativeNodeEvent(node, 'tap', {})
    expect(page.data.taps).toEqual([{ target: 'ordinary', currentTarget: 'ordinary' }])
    await Promise.resolve()
    await vi.runAllTimersAsync()
    expect(page.data.taps).toEqual([{ target: 'ordinary', currentTarget: 'ordinary' }])
    expect(session.getCurrentPages()).toEqual([page])
    expect(stages).toEqual([])
  })

  it.each(['remove', 'remove-and-render', 'reLaunch'])('keeps tap ownership when component handlers request %s', async (action) => {
    const { session, page } = await createSession(nativeTapOwnershipFiles)
    await setDataAndCommit(page, { action })
    const node = querySelectorAll(session.renderCurrentPage().root, '#leaf')[0]!
    const mark = { interaction: 'original' }
    const event = { detail: {}, mark }
    expect(session.dispatchNativeNodeEvent(node, 'tap', event)).toBe(true)
    expect(session.getApp()!.globalData.taps).toEqual([
      { owner: 'component', identity: 1, type: 'tap', target: 'leaf', currentTarget: 'leaf', mark },
      { owner: 'page', identity: 1, type: 'close', target: 'card', currentTarget: 'card', mark },
      { owner: 'component', identity: 1, type: 'tap', target: 'leaf', currentTarget: 'ancestor', mark },
      { owner: 'component', identity: 1, type: 'tap', target: 'leaf', currentTarget: 'navigator', mark },
      { owner: 'page', identity: 1, type: 'tap', target: 'card', currentTarget: 'outer', mark },
    ])
    expect(page.data.visible).toBe(false)
    await vi.waitFor(() => expect(session.getCurrentPages().at(-1)?.route).toBe('pages/detail/index'))
    const pages = session.getCurrentPages()
    expect(pages.map(entry => entry.route)).toEqual(['pages/index/index', 'pages/detail/index'])
    expect(pages[1]!.options).toEqual({ from: 'default' })
    if (action === 'reLaunch') {
      expect(pages[0]).not.toBe(page)
      expect(pages[0]!.options).toEqual({ replacement: 'true' })
    }
    else {
      expect(pages[0]).toBe(page)
    }
  })

  it('waits for asynchronous tap handlers and preserves their result and rejection', async () => {
    const { session, page } = await createSession()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    page.onTap = async () => {
      await gate
      await setDataAndCommit(page, { completed: true })
      return 'completed'
    }
    const node = querySelectorAll(session.renderCurrentPage().root, '#ordinary')[0]!
    const handle = new HeadlessTestingNodeHandle(node, {
      callMethod: (scopeId, method, event) => session.callScopeMethod(scopeId, method, event),
      dispatchNativeEvent: (target, type, event, onHandlerResult) => session.dispatchNativeNodeEvent(target, type, event, onHandlerResult),
      createPageHandle: () => ({ data: async () => page.data }),
      createScopeHandle: () => null,
      ownerScopeId: () => null,
    })
    let settled = false
    const pending = handle.tap().then((result) => {
      settled = true
      return result
    })
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(settled).toBe(false)
    expect(page.data.completed).toBeUndefined()
    release()
    expect(await pending).toBe('completed')
    expect(page.data.completed).toBe(true)
    const failure = new Error('tap failed')
    page.onTap = async () => {
      throw failure
    }
    await expect(handle.tap()).rejects.toBe(failure)
  })
})

it('uses the same native propagation through the public testing bridge without duplicate handlers', async () => {
  const miniProgram = await launch({ projectPath: createProject() })
  sessions.push(miniProgram)
  const page = await miniProgram.reLaunch('/pages/index/index')
  vi.useFakeTimers()
  await (await page.$('#nested'))!.tap()
  await Promise.resolve()
  await vi.runAllTimersAsync()
  expect(await page.data('taps')).toEqual([
    { target: 'nested', currentTarget: 'nested' },
    { target: 'nested', currentTarget: 'middle' },
  ])
  expect((await miniProgram.currentPage())?.pageId).toBe(page.pageId)
  vi.useRealTimers()
  await (await page.$('#unbound'))!.tap()
  expect((await miniProgram.waitForCurrentPage('/pages/detail/index'))?.path).toBe('pages/detail/index')
})
