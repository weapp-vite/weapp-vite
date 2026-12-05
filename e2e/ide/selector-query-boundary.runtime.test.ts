import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'
import { attachRuntimeErrorCollector } from './runtimeErrors'

const FIXTURE = 'e2e-apps/github-issues/fixtures/selector-query-boundary'
const ROUTE = '/pages/index/index'

describe('native SelectorQuery component boundaries', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [ROUTE.slice(1), 'components/panel/index', 'components/child/index'])
    host = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#query'] })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({ project, closeSession: () => host?.close(), stopDev: () => {} })
  })

  it('limits page and component queries and returns deep matches in order', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      {
        id: 'page-scope',
        route: ROUTE,
        action: '页面普通选择器只返回页面内的匹配节点',
        nodes: [{ selector: '#page-result', text: 'public' }],
      },
      {
        id: 'component-scope',
        route: ROUTE,
        action: '组件内的普通选择器不进入子组件',
        nodes: [{ selector: '#panel-result', text: 'private-panel' }],
      },
      {
        id: 'deep-order',
        route: ROUTE,
        action: '跨组件选择器按节点顺序返回父组件和子组件内的匹配节点',
        nodes: [{ selector: '#deep-result', text: 'private-panel,private-child' }],
      },
    ])
    const session = host!
    const errors = attachRuntimeErrorCollector(session)
    try {
      const page = (await session.currentPage())!
      await (await page.$('#query'))!.tap()
      await dom.check('page-scope', session, page)
      await dom.check('component-scope', session, page)
      await dom.check('deep-order', session, page)
      expect(errors.getAll()).toEqual([])
    }
    finally {
      errors.dispose()
    }
  })
})
