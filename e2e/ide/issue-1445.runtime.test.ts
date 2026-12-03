import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/native-scroll-offset-units'
const ROUTE = '/pages/index/index'

describe('issue #1445: scroll-view offset units', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [ROUTE.slice(1)])
    host = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#measure'] })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({ project, closeSession: () => host?.close(), stopDev: () => {} })
  })

  it('sets both scroll axes for numeric, px, and rpx bindings', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'number', route: ROUTE, action: '读出初始的数字滚动偏移', nodes: [{ selector: '#offset', text: '20,10' }] },
      {
        id: 'px',
        route: ROUTE,
        action: '切换 px 后，查询与事件的滚动像素值一致',
        nodes: [
          { selector: '#offset', text: '100,60' },
          { selector: '#event', text: '100,60' },
        ],
      },
      {
        id: 'rpx',
        route: ROUTE,
        action: '切换 rpx 后，按实际视窗宽度换算滚动位置',
        nodes: [
          { selector: '#offset', text: '20,10' },
          { selector: '#event', text: '20,10' },
        ],
      },
    ])
    const session = host!
    const page = (await session.currentPage())!
    const tap = async (selector: string) => {
      const node = await page.$(selector, { fallback: false })
      if (!node) {
        throw new Error(`Cannot find scroll demo control ${selector}`)
      }
      await node.tap()
    }

    await tap('#measure')
    await dom.check('number', session, page)
    for (const [step, selector, expected] of [['px', '#pixels', '100,60'], ['rpx', '#responsive', '20,10']] as const) {
      await dom.act(step, async () => {
        await tap(selector)
        await expect.poll(async () => (await page.$('#event', { fallback: false }))?.text()).toBe(expected)
        await tap('#measure')
      })
      await dom.check(step, session, page)
    }
  })
})
