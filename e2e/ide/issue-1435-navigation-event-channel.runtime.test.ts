import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'
import { tapButton } from './issue1172/dom'

const FIXTURE = 'e2e-apps/github-issues/fixtures/navigation-event-channel'
const HOME = '/pages/home/index'
const DETAIL = '/pages/detail/index'

describe('issue #1435: navigateTo event channels', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [HOME.slice(1), DETAIL.slice(1)])
    host = await launchAutomator({
      projectPath: project,
      bridgeProjectMode: 'direct',
      warmupRoute: HOME,
      warmupRootSelectors: ['#open'],
    })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({
      project,
      closeSession: async () => { await host?.close() },
      stopDev: () => {},
    })
  }, 120_000)

  it('keeps messages and replies isolated across two stacked instances of the same detail page', async (context) => {
    const session = host!
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'home', route: HOME, action: '首页尚未打开详情，也没有收到回复', nodes: [
        { selector: '#sender', text: 'waiting' },
        { selector: '#reply', text: 'none' },
      ] },
      { id: 'first-detail', route: DETAIL, action: '从首页打开首层详情，收到首页消息', nodes: [
        { selector: '#message', text: 'A to B' },
        { selector: '#reply', text: 'none' },
      ] },
      { id: 'second-detail', route: DETAIL, action: '再打开同路由的第二层详情，只收到首层发来的消息', nodes: [
        { selector: '#message', text: 'B to C' },
        { selector: '#reply', text: 'none' },
      ] },
      { id: 'back-to-first', route: DETAIL, action: '第二层回复并返回，首层保留原消息并显示第二层回复', nodes: [
        { selector: '#message', text: 'A to B' },
        { selector: '#reply', text: 'two' },
      ] },
      { id: 'back-home', route: HOME, action: '首层回复并返回，首页只收到首层回复', nodes: [
        { selector: '#sender', text: 'connected' },
        { selector: '#reply', text: 'one' },
      ] },
    ])
    async function expectStack(...entries: { path: string, pageId: number, query?: { level: string } }[]) {
      expect(await session.send('App.getPageStack')).toMatchObject({ pageStack: entries })
    }

    await dom.check('home', session)
    const home = (await session.currentPage())!
    const a = { path: HOME.slice(1), pageId: home.pageId }
    await expectStack(a)
    await tapButton(home, 'open')

    await dom.check('first-detail', session)
    const first = (await session.currentPage())!
    const b = { path: DETAIL.slice(1), pageId: first.pageId, query: { level: 'one' } }
    await expectStack(a, b)
    await tapButton(first, 'next')

    await dom.check('second-detail', session)
    const second = (await session.currentPage())!
    expect(second.pageId).not.toBe(first.pageId)
    await expectStack(a, b, { path: DETAIL.slice(1), pageId: second.pageId, query: { level: 'two' } })
    await tapButton(second, 'back')

    await dom.check('back-to-first', session)
    await expectStack(a, b)
    await tapButton(first, 'back')

    await dom.check('back-home', session)
    await expectStack(a)
  })
})
