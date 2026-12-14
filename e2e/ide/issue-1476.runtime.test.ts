import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { analyzeScript } from '@weapp-vite/language-service'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, buildAuthorIssueFixture, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/issue-1476'
const ROUTE = '/pages/index/index'
const WXS_PATH = 'modules/goal/ui/swipe-paint.wxs'

describe('issue #1476 WXS ES5 identifiers', () => {
  let project: string | undefined
  let host: Awaited<ReturnType<typeof launchAutomator>> | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    const output = await buildAuthorIssueFixture(project, 'default')
    await assertAuthorIssueOutputs(output, ['pages/index/index'])
    const wxs = await readFile(path.join(output, WXS_PATH), 'utf8')
    expect(analyzeScript(wxs, WXS_PATH, { platform: 'weapp', sourceKind: 'native' }).diagnostics).toEqual([])
    host = await launchAutomator({
      projectPath: output,
      warmupRoute: ROUTE,
      warmupRootSelectors: ['#issue-1476-probe'],
    })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({
      project,
      closeSession: async () => { await host?.close() },
      stopDev: () => {},
    })
  })

  it('loads the page with WXS nullish and optional-chain code on the selected runtime', async (context) => {
    const node = {
      selector: '#issue-1476-probe',
      text: 'WXS module loaded',
      ...(resolveRuntimeProviderName() === 'devtools' ? { visible: true } : {}),
    }
    const acceptance = createDomAcceptance(context, FIXTURE, [
      { id: 'initial', route: ROUTE, action: '确认 WXS 模块解析后页面正常显示', nodes: [node] },
      { id: 'reentry', route: ROUTE, action: '重新进入后仍能加载含空值合并和可选链的 WXS 模块', nodes: [node] },
    ])

    await acceptance.check('initial', host!, (await host!.currentPage())!)
    await acceptance.check('reentry', host!, await host!.reLaunch(ROUTE))
  })
})
