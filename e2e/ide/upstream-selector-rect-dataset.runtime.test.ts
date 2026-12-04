import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/upstream-selector-rect-dataset'
const ROUTE = '/pages/index/index'

function expectedSummary(rows: [string, string, number][]) {
  const all = rows.map(([id, itemId, position]) => ({ id, dataset: { itemId, position } }))
  return JSON.stringify({ all, first: all[0], missing: null, missingAll: [] })
}

describe('Taro #10874: native selector rectangle metadata', () => {
  let project: string | undefined
  let host: MiniProgram

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [ROUTE.slice(1)])
    host = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#measure'] })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({ project, closeSession: () => host?.close(), stopDev: () => {} })
  })

  it('renders each matched id and typed dataset in current row order before and after setData', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      {
        id: 'initial',
        route: ROUTE,
        action: '读取初始节点的矩形元数据',
        nodes: [{ selector: '#summary', text: expectedSummary([['first', 'alpha', 0], ['second', 'beta', 2]]) }],
      },
      {
        id: 'updated-rows',
        route: ROUTE,
        action: '等待重排后的节点渲染新绑定值',
        nodes: [{ selector: '#second', text: 'beta-updated' }],
      },
      {
        id: 'updated',
        route: ROUTE,
        action: '重读当前节点顺序及更新后的 dataset',
        nodes: [{ selector: '#summary', text: expectedSummary([['second', 'beta-updated', 3], ['first', 'alpha', 1]]) }],
      },
    ])
    const page = (await host.currentPage())!
    await (await page.$('#measure'))!.tap()
    await dom.check('initial', host, page)
    await (await page.$('#update'))!.tap()
    await dom.check('updated-rows', host, page)
    await (await page.$('#measure'))!.tap()
    await dom.check('updated', host, page)
  })
})
