import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, buildAuthorIssueFixture, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/issue-1417'
const ROUTE = '/pages/index/index'
const TYPE_TAG_ROUTE = '/pages/type-tags/index'

describe('WXS runtime compatibility: #1417 and #1426', () => {
  let project: string | undefined
  let host: Awaited<ReturnType<typeof launchAutomator>> | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    const output = await buildAuthorIssueFixture(project, 'default')
    await assertAuthorIssueOutputs(output, [ROUTE.slice(1), TYPE_TAG_ROUTE.slice(1)])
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

  it('renders converted numbers across reentry and preserves type tags after an update', async (context) => {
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
      {
        id: 'type-tag',
        route: TYPE_TAG_ROUTE,
        action: '通过 WXS 类型名识别数组并生成按钮修饰类',
        nodes: [{ selector: '#tag', text: 'Array' }, { selector: '#modifier', text: 'van-button--primary' }],
      },
      {
        id: 'updated-type-tag',
        route: TYPE_TAG_ROUTE,
        action: '替换数组后仍能识别类型和新的按钮修饰类',
        nodes: [{ selector: '#tag', text: 'Array' }, { selector: '#modifier', text: 'van-button--danger' }],
      },
    ])
    await acceptance.check('initial', host!, (await host!.currentPage())!)
    await acceptance.check('reentry', host!, await host!.reLaunch(ROUTE))
    const page = await host!.reLaunch(TYPE_TAG_ROUTE)
    await acceptance.check('type-tag', host!, page)
    const change = await page.$('#change')
    expect(change).toBeTruthy()
    await change!.tap()
    await acceptance.check('updated-type-tag', host!, page)
  })
})
