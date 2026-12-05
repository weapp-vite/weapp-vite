import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findMarkupElements } from '../ci/githubIssuesBuild/markup'
import { prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { assertIssuePageArtifacts } from '../utils/issueClassicDev'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/wevu-handlerless-stop'
const ROUTE = '/pages/vue/index'

describe('wevu handlerless @click.stop (uni-app #3628)', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertIssuePageArtifacts(project)
    const wxml = await readFile(path.join(project, 'dist/pages/vue/index.wxml'), 'utf8')
    const silent = findMarkupElements(wxml, 'button').find(node => node.attribs.id === 'silent')
    expect(Object.keys(silent?.attribs ?? {})).toContainEqual(expect.stringMatching(/^catch:?tap$/))
    host = await launchAutomator({
      projectPath: project,
      bridgeProjectMode: 'direct',
      warmupRoute: ROUTE,
      warmupRootSelectors: ['#summary'],
    })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({
      project,
      closeSession: async () => { await host?.close() },
      stopDev: () => {},
    })
  }, 120_000)

  it('stops the silent button from bubbling without swallowing the tap', async (context) => {
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'initial', route: ROUTE, action: 'Read ancestor, action and submission counts', nodes: [{ selector: '#summary', text: '0:0:0' }] },
      { id: 'normal', route: ROUTE, action: 'An ordinary tap invokes the action and bubbles', nodes: [{ selector: '#summary', text: '1:1:0' }] },
      { id: 'silent', route: ROUTE, action: 'The silent button submits the form but does not bubble', nodes: [{ selector: '#summary', text: '1:1:1' }] },
      { id: 'handled', route: ROUTE, action: 'An explicit stop handler still runs without bubbling', nodes: [{ selector: '#summary', text: '1:2:1' }] },
    ])
    const page = await host!.currentPage()
    const tap = async (selector: string) => {
      const button = await page.$(selector, { fallback: false })
      expect(button, selector).toBeTruthy()
      // DevTools 的 Element.tap 不执行按钮的原生表单默认动作。
      if (resolveRuntimeProviderName() === 'devtools') {
        await button!.touchstart()
        await button!.touchend()
      }
      else {
        await button!.tap()
      }
    }
    await dom.check('initial', host!, page)
    await tap('#normal')
    await dom.check('normal', host!, page)
    await tap('#silent')
    await dom.check('silent', host!, page)
    await tap('#handled')
    await dom.check('handled', host!, page)
  })
})
