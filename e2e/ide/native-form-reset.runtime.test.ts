import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertAuthorIssueOutputs, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { createDomAcceptance } from '../utils/domAcceptance'
import { buildIssueRegressionProject } from '../utils/issueRegressionProject'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'

const FIXTURE = 'e2e-apps/github-issues/fixtures/native-form-reset'
const ROUTE = '/pages/index/index'

describe('issue #1441 native form reset', () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    await buildIssueRegressionProject(project, 'weapp')
    await assertAuthorIssueOutputs(path.join(project, 'dist'), ['pages/index/index', 'components/field/index'])
    host = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#name', '#result'] })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({
      project,
      closeSession: async () => { await host?.close() },
      stopDev: () => {},
    })
  })

  it('resets controlled form values once without submitting', async (context) => {
    const acceptance = createDomAcceptance(context, FIXTURE, [
      {
        id: 'first-submit',
        route: ROUTE,
        action: '输入 Ada 并提交，包含包装组件中的输入和选中的选项',
        nodes: [{ selector: '#submits', text: '1' }, { selector: '#result', text: 'Ada|inner|a' }],
      },
      {
        id: 'clear-and-submit',
        route: ROUTE,
        action: '清空选项后提交，保留原输入和包装组件的值',
        nodes: [{ selector: '#submits', text: '2' }, { selector: '#result', text: 'Ada|inner|' }],
      },
      {
        id: 'disabled-reset',
        route: ROUTE,
        action: '点击禁用的重置按钮，既不重置也不提交',
        nodes: [{ selector: '#reset-events', text: '0' }, { selector: '#submits', text: '2' }],
      },
      {
        id: 'outside-reset',
        route: ROUTE,
        action: '点击表单外的重置按钮，既不重置也不提交',
        nodes: [{ selector: '#reset-events', text: '0' }, { selector: '#submits', text: '2' }],
      },
      {
        id: 'form-reset',
        route: ROUTE,
        action: '点击表单内的重置按钮，点击和重置事件各触发一次，不提交表单',
        nodes: [
          { selector: '#reset-taps', text: '1' },
          { selector: '#reset-events', text: '1' },
          { selector: '#submits', text: '2' },
        ],
      },
      {
        id: 'submit-after-reset',
        route: ROUTE,
        action: '重置后再次提交，受控输入和选项为空，包装组件的输入保留',
        nodes: [
          { selector: '#submits', text: '3' },
          { selector: '#result', text: '|inner|' },
          { selector: '#reset-events', text: '1' },
        ],
      },
    ])

    const app = host!
    const page = await app.currentPage()
    if (!page) {
      throw new Error(`Native form reset page ${ROUTE} is not ready`)
    }

    const tap = async (selector: string) => {
      const button = await page.$(selector, { fallback: false })
      if (!button) {
        throw new Error(`Native form button ${selector} was not found`)
      }
      // DevTools 的 Element.tap 不执行按钮的原生表单默认动作。
      if (resolveRuntimeProviderName() === 'devtools') {
        await button.touchstart()
        await button.touchend()
      }
      else {
        await button.tap()
      }
    }

    await acceptance.act('first-submit', async () => {
      const input = await page.$('#name', { fallback: false })
      if (!input || !('input' in input) || typeof input.input !== 'function') {
        throw new TypeError('Native form input #name does not support input()')
      }
      await input.input('Ada')
      await tap('#submit')
    })
    await acceptance.check('first-submit', app, page)

    await acceptance.act('clear-and-submit', async () => {
      await tap('#clear')
      await tap('#submit')
    })
    await acceptance.check('clear-and-submit', app, page)

    await acceptance.act('disabled-reset', () => tap('#disabled'))
    await acceptance.check('disabled-reset', app, page)
    await acceptance.act('outside-reset', () => tap('#outside'))
    await acceptance.check('outside-reset', app, page)
    await acceptance.act('form-reset', () => tap('#reset'))
    await acceptance.check('form-reset', app, page)
    await acceptance.act('submit-after-reset', () => tap('#submit'))
    await acceptance.check('submit-after-reset', app, page)
  })
})
