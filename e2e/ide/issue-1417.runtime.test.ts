import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, buildAuthorIssueFixture, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/issue-1417'
const ROUTE = '/pages/index/index'

describe('issue #1417 WXS Number conversion', () => {
  let project: string | undefined
  let host: Awaited<ReturnType<typeof launchAutomator>> | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    const output = await buildAuthorIssueFixture(project, 'default')
    await assertAuthorIssueOutputs(output, ['pages/index/index'])
    const wxs = await readFile(path.join(output, 'pages/index/number.wxs'), 'utf8')
    expect(wxs).toContain('+value.toFixed(2)')
    expect(wxs).toContain('+parts[2]')
    expect(wxs).not.toMatch(/\bNumber\s*\(/)
    host = await launchAutomator({
      projectPath: output,
      warmupRoute: ROUTE,
      warmupRootSelectors: ['#fixed', '#lock-x', '#parsed'],
    })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({
      project,
      closeSession: async () => { await host?.close() },
      stopDev: () => {},
    })
  })

  it('renders converted numbers on first mount and reentry', async (context) => {
    const acceptance = createDomAcceptance(context, FIXTURE, [
      {
        id: 'initial',
        route: ROUTE,
        action: '检查 Number 转换与 parseFloat 首次渲染结果',
        nodes: [
          { selector: '#fixed', text: '1.24' },
          { selector: '#lock-x', text: '3.5' },
          { selector: '#parsed', text: '4.25' },
        ],
      },
      {
        id: 'reentry',
        route: ROUTE,
        action: '重新进入后保留 WXS 数值转换结果',
        nodes: [
          { selector: '#fixed', text: '1.24' },
          { selector: '#lock-x', text: '3.5' },
          { selector: '#parsed', text: '4.25' },
        ],
      },
    ])
    await acceptance.check('initial', host!, (await host!.currentPage())!)
    await acceptance.check('reentry', host!, await host!.reLaunch(ROUTE))
  })
})
