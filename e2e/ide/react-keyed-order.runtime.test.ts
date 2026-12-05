import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import type { DomNodeExpectation } from '../utils/domAcceptance/types'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertAuthorIssueOutputs } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { createDomAcceptance } from '../utils/domAcceptance'
import { reactControl } from './reactRuntimeDom'

const FIXTURE = 'e2e-apps/github-issues/fixtures/react-keyed-order'
const ROUTE = '/pages/index/index'

function orderedNodes(rows: string[], toggle = '移除 b'): DomNodeExpectation[] {
  // Query document order, not individual row IDs: finding each row alone would miss a misplaced sibling.
  const siblings = '//*[@id="keyed-list"]//button | //*[@id="tail"]'
  const labels = [...rows, '固定兄弟', '倒序', toggle]
  return [
    { selector: siblings, query: 'xpath', count: labels.length },
    ...labels.map((text, index) => ({ selector: `(${siblings})[${index + 1}]`, query: 'xpath' as const, text })),
  ]
}

describe('issue #1438: React keyed row order', () => {
  let app: MiniProgram

  beforeAll(async () => {
    const project = path.resolve(import.meta.dirname, '../..', FIXTURE)
    await runWeappViteBuildWithLogCapture({
      cliPath: path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js'),
      projectRoot: project,
      cwd: project,
      platform: 'weapp',
      label: 'ide:react-keyed-order',
    })
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [ROUTE.slice(1)])
    app = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#row-a'] })
  }, 180_000)

  afterAll(async () => {
    await app?.close()
  })

  it('moves existing rows before the fixed sibling and resets only a reinserted row', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'initial', route: ROUTE, action: '首屏三行按 a、b、c 排列，固定兄弟和控件在末尾', nodes: orderedNodes(['a:0', 'b:0', 'c:0']) },
      { id: 'increment-a', route: ROUTE, action: '点击 a，只更新 a 的计数', nodes: orderedNodes(['a:1', 'b:0', 'c:0']) },
      { id: 'increment-a-again', route: ROUTE, action: '再次点击 a，让三个计数在倒序前可以区分', nodes: orderedNodes(['a:2', 'b:0', 'c:0']) },
      { id: 'increment-b', route: ROUTE, action: '点击 b，保留 a 和 c 的计数', nodes: orderedNodes(['a:2', 'b:1', 'c:0']) },
      { id: 'reversed', route: ROUTE, action: '倒序后显示 c、b、a，计数跟随各行，固定兄弟保持在后', nodes: orderedNodes(['c:0', 'b:1', 'a:2']) },
      { id: 'moved-c', route: ROUTE, action: '点击移到首行的 c，它仍更新自己的计数', nodes: orderedNodes(['c:1', 'b:1', 'a:2']) },
      { id: 'removed', route: ROUTE, action: '移除 b，保留 c、a 及其原计数', nodes: orderedNodes(['c:1', 'a:2'], '插回 b') },
      { id: 'reinserted', route: ROUTE, action: '插回 b，只有 b 的计数重置', nodes: orderedNodes(['c:1', 'b:0', 'a:2']) },
    ])
    const page = await app.currentPage({ appFunctionFallback: false })
    if (!page) {
      throw new Error('Keyed order page did not open')
    }
    await dom.check('initial', app, page)
    for (const [selector, checkpoint] of [
      ['#row-a', 'increment-a'],
      ['#row-a', 'increment-a-again'],
      ['#row-b', 'increment-b'],
      ['#reverse', 'reversed'],
      ['#row-c', 'moved-c'],
      ['#toggle-b', 'removed'],
      ['#toggle-b', 'reinserted'],
    ] as const) {
      await (await reactControl(page, selector)).tap()
      await dom.check(checkpoint, app, page)
    }
  })
})
