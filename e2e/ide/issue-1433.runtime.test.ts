import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { assertAuthorIssueOutputs } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { createDomAcceptance } from '../utils/domAcceptance'
import { reactControl } from './reactRuntimeDom'

const FIXTURE = 'e2e-apps/github-issues/fixtures/react-native-tap-phases'
const ROUTE = '/pages/index/index'

describe('issue #1433: React native bridge tap phases', { concurrent: false }, () => {
  let app: MiniProgram | undefined

  beforeAll(async () => {
    const project = path.resolve(import.meta.dirname, '../..', FIXTURE)
    await runWeappViteBuildWithLogCapture({
      cliPath: path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js'),
      projectRoot: project,
      cwd: project,
      platform: 'weapp',
      label: 'ide:issue-1433-react-native-tap-phases',
    })
    await assertAuthorIssueOutputs(path.join(project, 'dist'), [ROUTE.slice(1)])
    app = await launchAutomator({ projectPath: project, warmupRoute: ROUTE, warmupRootSelectors: ['#paired'] })
  }, 180_000)

  afterAll(async () => {
    await app?.close()
    app = undefined
  })

  it('dispatches each native capture and bubble callback once', async (context) => {
    if (!app) {
      throw new Error('Issue #1433 DevTools project did not start')
    }
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'initial', route: ROUTE, action: '原生 bridge 同时绑定 React capture 与 bubble 监听', nodes: [{ selector: '#events', text: 'ready' }] },
      { id: 'bubbling', route: ROUTE, action: '点击原生子按钮，同一次 tap 依次派发一个 capture 和一个 bubble', nodes: [{ selector: '#events', text: 'capture|bubble' }] },
      { id: 'capture-only', route: ROUTE, action: 'native-card 触发 bubbles=false 的 capturePhase tap，只派发 paired 的 React capture', nodes: [{ selector: '#events', text: 'capture|bubble|capture' }] },
      { id: 'single-capture', route: ROUTE, action: '点击仅有捕获绑定的原生 bridge 后代按钮，捕获组件与祖先冒泡各派发一次', nodes: [{ selector: '#events', text: 'capture|bubble|capture|capture-only|ancestor-bubble' }] },
      { id: 'direct', route: ROUTE, action: '原生组件直接触发普通目标事件，只由冒泡入口派发 React bubble', nodes: [{ selector: '#events', text: 'capture|bubble|capture|capture-only|ancestor-bubble|bubble' }] },
    ])
    const page = await app.currentPage({ appFunctionFallback: false })
    if (!page) {
      throw new Error('Issue #1433 page did not open')
    }
    await dom.check('initial', app, page)
    await (await reactControl(page, '#emitter', ['#paired'])).tap()
    await dom.check('bubbling', app, page)
    await page.callMethod('emitNative', 'emitCaptureOnlyTap')
    await dom.check('capture-only', app, page)
    await (await reactControl(page, '#action', ['#capture-only', '#emitter'])).tap()
    await dom.check('single-capture', app, page)
    await page.callMethod('emitNative', 'emitDirect')
    await dom.check('direct', app, page)
  })
})
