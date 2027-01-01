import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import type { DomCheckpoint } from '../utils/domAcceptance/types'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchAutomator } from '../utils/automator'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { createDomAcceptance } from '../utils/domAcceptance'
import { reactControl } from './reactRuntimeDom'

const FIXTURE = 'e2e-apps/github-issues/fixtures/react-tsx-entries'
const HOME_ROUTE = '/pages/index/index'
const ENTRY_ROUTE = '/pages/entry/index'
const ENTRY_DYNAMIC_ROUTE = '/pages/entry-dynamic/index'
const ENTRY_EVENTS_ROUTE = '/pages/entry-events/index'

function entryCheckpoint(options: { id: string, action: string, page: number, count: number, log: string }): DomCheckpoint {
  const { id, action, page, count, log } = options
  return {
    id,
    action,
    route: ENTRY_ROUTE,
    nodes: [
      { selector: '#route', text: `${ENTRY_ROUTE}?id=${page}` },
      { selector: '#log', text: log },
      { selector: '#increment', text: `count:${count}` },
    ],
  }
}

describe('React TSX entries', { concurrent: false }, () => {
  let app: MiniProgram

  beforeAll(async () => {
    const project = path.resolve(import.meta.dirname, '../..', FIXTURE)
    await runWeappViteBuildWithLogCapture({
      cliPath: path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js'),
      projectRoot: project,
      cwd: project,
      platform: 'weapp',
      label: 'ide:react-tsx-entries',
    })
    app = await launchAutomator({ projectPath: project, warmupRoute: HOME_ROUTE, warmupRootSelectors: ['#home'] })
  }, 180_000)

  afterAll(async () => {
    await app?.close()
  })

  it('registers TSX entries and runs App and page hooks in native lifecycle order', async (context) => {
    const loaded = 'app:launch app:show entry-1:load(1) entry-1:show entry-1:ready'
    const pushed = `${loaded} entry-1:hide entry-2:load(2) entry-2:show entry-2:ready`
    const returned = `${pushed} entry-2:unload entry-1:show`
    const dom = createDomAcceptance(context, FIXTURE, [
      entryCheckpoint({ id: 'loaded', action: 'App 启动后首个 TSX 页面依次执行 load、show、ready', page: 1, count: 0, log: loaded }),
      entryCheckpoint({ id: 'incremented', action: '点击 increment 更新当前页面实例', page: 1, count: 1, log: loaded }),
      entryCheckpoint({ id: 'pushed', action: '同一路由再次入栈，新实例持有独立参数和状态', page: 2, count: 0, log: pushed }),
      entryCheckpoint({ id: 'returned', action: '返回后卸载新实例，原实例保留状态并再次显示', page: 1, count: 1, log: returned }),
      { id: 'dynamic', route: ENTRY_DYNAMIC_ROUTE, action: '动态页面的子组件先于页面组件收到 load', nodes: [{ selector: '#log', text: `${returned} entry-1:unload child:load dynamic:load child:show` }, { selector: '.item', count: 1 }] },
      { id: 'appended', route: ENTRY_DYNAMIC_ROUTE, action: '点击 append 新增列表项', nodes: [{ selector: '.item', count: 2 }] },
    ])
    let page = await app.reLaunch(`${ENTRY_ROUTE}?id=1`)
    await dom.check('loaded', app, page)
    await (await reactControl(page, '#increment')).tap()
    await dom.check('incremented', app, page)
    page = await app.navigateTo(`${ENTRY_ROUTE}?id=2`)
    await dom.check('pushed', app, page)
    page = await app.navigateBack()
    await dom.check('returned', app, page)
    page = await app.reLaunch(ENTRY_DYNAMIC_ROUTE)
    await dom.check('dynamic', app, page)
    await (await reactControl(page, '#append')).tap()
    await dom.check('appended', app, page)
  })

  it('delivers scroll and share events enabled by the page and its imported component', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'top', route: ENTRY_EVENTS_ROUTE, action: '页面打开后停在顶部', nodes: [{ selector: '#scroll', text: 'scroll:0' }] },
      { id: 'scrolled', route: ENTRY_EVENTS_ROUTE, action: '滚动页面后子组件收到滚动位置', nodes: [{ selector: '#scroll', text: 'scroll:300' }] },
    ])
    const page = await app.reLaunch(ENTRY_EVENTS_ROUTE)
    await dom.check('top', app, page)
    expect(await page.callMethod('onShareAppMessage', { from: 'menu' })).toEqual({ title: 'page' })
    expect(await page.callMethod('onShareAppMessage', { from: 'button' })).toEqual({ title: 'panel:button' })
    await app.pageScrollTo(300)
    await dom.check('scrolled', app, page)
  })
})
