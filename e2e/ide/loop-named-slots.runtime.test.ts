import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertLoopScopes } from '../../e2e-apps/github-issues/fixtures/loop-named-slots/assertLoopScopes.mjs'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/loop-named-slots'
const ROUTE = '/pages/slots/index'

function outlets(provided: string[]) {
  return ['a1', 'a2', 'a3', 'a4'].map(name => ({
    selector: `//*[@data-outlet="${name}"]`,
    query: 'xpath' as const,
    text: provided.includes(name) ? name : '',
  }))
}

describe('issue #1424: uni-app #5534 loop-scoped named slots', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    const dist = path.join(project, 'dist')
    await assertAuthorIssueOutputs(dist, [ROUTE.slice(1), 'components/slotList/index'])
    await assertLoopScopes(dist)
    host = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#reorder'] })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({ project, closeSession: () => host?.close(), stopDev: () => {} })
  })

  it('projects into each matching outlet and clears removed names without remounting', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'initial', route: ROUTE, action: '检查四个独立出口各自收到的内容', nodes: outlets(['a1', 'a2', 'a3', 'a4']) },
      { id: 'reordered', route: ROUTE, action: '调整声明顺序并删除 a3，其他出口保持匹配', nodes: outlets(['a4', 'a2', 'a1']) },
      { id: 'empty', route: ROUTE, action: '清空声明，四个出口仍在但没有投影内容', nodes: outlets([]) },
    ])
    const page = (await host!.currentPage())!
    await dom.check('initial', host!, page)
    const reorder = await page.$('#reorder')
    expect(reorder).toBeTruthy()
    await reorder!.tap()
    await dom.check('reordered', host!, page)
    const clear = await page.$('#clear')
    expect(clear).toBeTruthy()
    await clear!.tap()
    await dom.check('empty', host!, page)
  })
})
