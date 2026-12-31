import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
// eslint-disable-next-line e18e/ban-dependencies -- 原生宿主构建需要跨平台进程启动。
import { execa } from 'execa'
import path from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchAutomator } from '../utils/automator'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { createDomAcceptance } from '../utils/domAcceptance'
import { cleanupResidualIdeProcesses } from '../utils/ide-devtools-cleanup'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import { counterCheckpoint, ENTRY_DYNAMIC_ROUTE, ENTRY_ROUTE, entryCheckpoint, GENERIC_ROUTE, INTEROP_EDGES, INTEROP_ROUTE, interopCheckpoint, REACT_FIXTURE, reactControl, STATIC_ROUTE } from './reactRuntimeDom'

const APP_ROOT = process.env.WEAPP_VITE_E2E_REACT_PROJECT
  ? path.resolve(process.env.WEAPP_VITE_E2E_REACT_PROJECT)
  : path.resolve(import.meta.dirname, '../../e2e-apps/react-runtime-spike')
const CLI_PATH = process.env.WEAPP_VITE_E2E_REACT_PROJECT
  ? path.join(path.dirname(createRequire(path.join(APP_ROOT, 'package.json')).resolve('weapp-vite/package.json')), 'bin/weapp-vite.js')
  : path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js')
const HOST = process.env.WEAPP_VITE_E2E_COMPILER_HOST ?? 'wv'
if (HOST !== 'wv' && HOST !== 'vite' && HOST !== 'vite-plus') {
  throw new Error(`Unsupported React fixture host: ${HOST}`)
}
const DIST_ROOT = path.resolve(APP_ROOT, 'dist')
const PAGE_READY_TIMEOUT = 20_000
const STARTUP_READY_TIMEOUT = 15_000

let miniProgram: Awaited<ReturnType<typeof launchAutomator>> | undefined
const runtimeProvider = resolveRuntimeProviderName()

function getMiniProgram() {
  if (!miniProgram) {
    throw new Error('React runtime spike automator is not initialized')
  }
  return miniProgram
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function waitForReactRuntimePageReady(
  app: Awaited<ReturnType<typeof launchAutomator>>,
  route: string,
  predicate: (page: any) => boolean,
  timeoutMs = PAGE_READY_TIMEOUT,
) {
  const startedAt = Date.now()
  let lastResult: unknown

  while (Date.now() - startedAt <= timeoutMs) {
    try {
      lastResult = await app.evaluate((expectedRoute: string) => {
        const normalizeRoute = (value: unknown) => String(value || '')
          .split('?', 1)[0]
          .split('#', 1)[0]
          .replace(/^\/+/, '')
          .replace(/\/+$/g, '')
        const expected = normalizeRoute(expectedRoute)
        const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
        const page = pages
          .slice()
          .reverse()
          .find((item: any) => [item?.route, item?.__route__, item?.path]
            .some(value => normalizeRoute(value) === expected)) as any
        return {
          data: page?.data,
          hasReactEventHandler: typeof page?.__weapp_vite_react_event === 'function',
          hasRuntimeEventHandler: typeof page?.eh === 'function',
          ready: Boolean(page),
          route: page?.route || page?.__route__ || page?.path || '',
        }
      }, route)
      if ((lastResult as any)?.ready && predicate(lastResult)) {
        return lastResult
      }
    }
    catch (error) {
      lastResult = {
        error: error instanceof Error ? error.message : String(error),
      }
    }
    await delay(220)
  }

  throw new Error(`Timed out waiting React runtime page ${route}; lastResult=${JSON.stringify(lastResult)}`)
}

async function launchReactRuntimeSpikeAutomator() {
  const app = await launchAutomator({
    projectPath: APP_ROOT,
    engineBuildFallbackSettleMs: 5_000,
    maxLaunchRetries: 7,
    refreshProjectAfterConnect: true,
    skipRelaunchPageRootCheck: true,
    skipWarmup: true,
  })

  try {
    await app.reLaunch('/pages/index/index')
    await waitForReactRuntimePageReady(
      app,
      '/pages/index/index',
      result => Array.isArray(result?.data?.root?.cn),
      STARTUP_READY_TIMEOUT,
    )
    return app
  }
  catch (error) {
    try {
      await app.close()
    }
    catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'React runtime startup failed and its session cleanup did not complete', { cause: error })
    }
    throw error
  }
}

describe('react runtime spike (weapp e2e)', { concurrent: false }, () => {
  beforeAll(async () => {
    if (runtimeProvider === 'devtools') {
      await cleanupResidualIdeProcesses()
    }
    await fs.rm(DIST_ROOT, { force: true, recursive: true })
    if (HOST === 'wv') {
      await runWeappViteBuildWithLogCapture({
        cliPath: CLI_PATH,
        projectRoot: APP_ROOT,
        platform: 'weapp',
        cwd: APP_ROOT,
        label: 'ide:react-runtime-spike',
        skipNpm: true,
      })
    }
    else {
      const require = createRequire(path.join(APP_ROOT, 'package.json'))
      const cli = path.join(path.dirname(require.resolve(`${HOST}/package.json`)), HOST === 'vite-plus' ? 'bin/vp' : 'bin/vite.js')
      await execa(process.execPath, [cli, 'build', '--config', 'vite.react.config.mts', '--mode', 'baseline'], { cwd: APP_ROOT })
    }

    miniProgram = await launchReactRuntimeSpikeAutomator()
  }, 360_000)

  afterAll(async () => {
    try {
      await miniProgram?.close()
    }
    finally {
      miniProgram = undefined
    }
  })

  it('renders React hooks and dispatches host events through generic WXML', async (context) => {
    const dom = createDomAcceptance(context, REACT_FIXTURE, [
      counterCheckpoint({ id: 'initial', action: '首屏显示初始 hooks、context、输入和 keyed 列表', mode: 'generic', count: 0 }),
      counterCheckpoint({ id: 'incremented', action: '点击 increment 更新 count 和 memo doubled', mode: 'generic', count: 1 }),
      counterCheckpoint({ id: 'appended', action: '点击 append 保留已有 keyed 项并新增 item-2', mode: 'generic', count: 1, appended: true }),
      counterCheckpoint({ id: 'input-updated', action: '输入 Ada 并渲染受控问候文本', mode: 'generic', count: 1, appended: true, name: 'Ada' }),
    ])
    const app = getMiniProgram()
    await app.reLaunch(GENERIC_ROUTE)
    const page = await app.currentPage()
    if (!page) {
      throw new Error('Failed to launch React runtime spike page')
    }
    await dom.check('initial', app, page)
    await (await reactControl(page, '#increment')).tap()
    await dom.check('incremented', app, page)
    await (await reactControl(page, '#append')).tap()
    await dom.check('appended', app, page)
    await (await reactControl(page, '#name-input')).input('Ada')
    await dom.check('input-updated', app, page)
  })

  it('delivers each nested React tap once and stops propagation across unmount', async (context) => {
    const tree = '/pages/bubble/index'
    const fixed = '/pages/bubble-static/index'
    const normal = 'normal|middle|outer'
    const stopped = `${normal}|stop`
    const passive = `ready|${stopped}|middle|outer`
    const bridge = `${passive}|bridge|middle|outer`
    const dom = createDomAcceptance(context, REACT_FIXTURE, [
      { id: 'tree-normal', route: tree, action: '一次点击按顺序触发子、中、外三层', nodes: [{ selector: '#summary', text: normal }] },
      { id: 'tree-stop', route: tree, action: '子节点阻止向祖先传播', nodes: [{ selector: '#summary', text: stopped }] },
      { id: 'tree-remove', route: tree, action: '子节点停止传播并卸载', nodes: [{ selector: '#summary', text: `${stopped}|remove` }, { selector: '#remove', count: 0 }] },
      { id: 'static-normal', route: fixed, action: '静态嵌套按顺序分发一次', nodes: [{ selector: '#summary', text: `ready|${normal}` }] },
      { id: 'static-stop', route: fixed, action: '静态子节点停止传播', nodes: [{ selector: '#summary', text: `ready|${stopped}` }] },
      { id: 'static-passive', route: fixed, action: '无监听子节点仍通知祖先', nodes: [{ selector: '#summary', text: passive }] },
      { id: 'native-bridge', route: fixed, action: '原生子组件的捕获监听先执行，随后祖先各接收一次', nodes: [{ selector: '#summary', text: bridge }] },
      { id: 'nested-root', route: fixed, action: '内部 React 根接收一次，外层根可在边界阻止继续冒泡', nodes: [{ selector: '#summary', text: `${bridge}|nested` }, { selector: '#inner-clicks', text: '1' }] },
    ])
    const app = getMiniProgram()
    for (const [route, steps] of [
      [tree, [['normal', 'tree-normal'], ['stop', 'tree-stop'], ['remove', 'tree-remove']]],
      [fixed, [['normal', 'static-normal'], ['stop', 'static-stop'], ['passive', 'static-passive']]],
    ] as const) {
      const page = await app.reLaunch(route)
      for (const [id, checkpoint] of steps) {
        await (await reactControl(page, `#${id}`)).tap()
        await dom.check(checkpoint, app, page)
      }
      if (route === fixed) {
        await (await reactControl(page, '#native-leaf-action', ['#native-bridge'])).tap()
        await dom.check('native-bridge', app, page)
        await (await reactControl(page, '#react-leaf-action', ['#nested-root'])).tap()
        await dom.check('nested-root', app, page)
      }
    }
  })

  it('renders the compiled native WXML page with binding-only payloads', async (context) => {
    const dom = createDomAcceptance(context, REACT_FIXTURE, [
      counterCheckpoint({ id: 'initial', action: '首屏显示静态绑定的 counter 和问候', mode: 'static', count: 0 }),
      counterCheckpoint({ id: 'incremented', action: '点击 increment 通过最小 setData payload 更新文本', mode: 'static', count: 1 }),
      counterCheckpoint({ id: 'input-updated', action: '输入 Ada 更新静态 input binding 和问候', mode: 'static', count: 1, name: 'Ada' }),
    ])
    const app = getMiniProgram()
    await app.reLaunch(STATIC_ROUTE)
    const page = await app.currentPage()
    if (!page) {
      throw new Error('Failed to launch React static binding spike page')
    }
    await dom.check('initial', app, page)

    const initialCount = await app.evaluate(() => {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      const currentPage = pages[pages.length - 1] as any
      const originalSetData = currentPage.setData
      currentPage.__reactStaticPayloads = []
      currentPage.setData = function (payload: Record<string, unknown>, callback?: () => void) {
        currentPage.__reactStaticPayloads.push(payload)
        return originalSetData.call(currentPage, payload, callback)
      }
      return currentPage.data.slots.s3.text
    })

    await (await reactControl(page, '#increment')).tap()
    await dom.check('incremented', app, page)

    const result = await app.evaluate(() => {
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      const currentPage = pages[pages.length - 1] as any
      const payloads = currentPage.__reactStaticPayloads ?? []
      return {
        countAfterTap: currentPage.data.slots.s3.text,
        payloadBytes: payloads.map((payload: Record<string, unknown>) => JSON.stringify(payload).length),
        payloads,
      }
    }) as Record<string, any>

    expect(initialCount).toBe('count:0 doubled:0')
    expect(result.countAfterTap).toBe('count:1 doubled:2')
    expect(result.payloads).toEqual([{ 'slots.s3.text': 'count:1 doubled:2' }])
    expect(result.payloadBytes).toEqual([37])
    await (await reactControl(page, '#name-input')).input('Ada')
    await dom.check('input-updated', app, page)
  })

  it('registers TSX entries and runs App and page hooks in native lifecycle order', async (context) => {
    const loaded = 'app:launch app:show entry-1:load(1) entry-1:show entry-1:ready'
    const pushed = `${loaded} entry-1:hide entry-2:load(2) entry-2:show entry-2:ready`
    const returned = `${pushed} entry-2:unload entry-1:show`
    const dom = createDomAcceptance(context, REACT_FIXTURE, [
      entryCheckpoint({ id: 'loaded', action: 'App 启动后首个 TSX 页面依次执行 load、show、ready', page: 1, count: 0, log: loaded }),
      entryCheckpoint({ id: 'incremented', action: '点击 increment 更新当前页面实例', page: 1, count: 1, log: loaded }),
      entryCheckpoint({ id: 'pushed', action: '同一路由再次入栈，新实例持有独立参数和状态', page: 2, count: 0, log: pushed }),
      entryCheckpoint({ id: 'returned', action: '返回后卸载新实例，原实例保留状态并再次显示', page: 1, count: 1, log: returned }),
      { id: 'dynamic', route: ENTRY_DYNAMIC_ROUTE, action: '动态页面的子组件先于页面组件收到 load', nodes: [{ selector: '#log', text: `${returned} entry-1:unload child:load dynamic:load child:show` }, { selector: '.item', count: 1 }] },
      { id: 'appended', route: ENTRY_DYNAMIC_ROUTE, action: '点击 append 新增列表项', nodes: [{ selector: '.item', count: 2 }] },
    ])
    const app = getMiniProgram()
    let page = await app.reLaunch(`${ENTRY_ROUTE}?id=1`)
    await dom.check('loaded', app, page)
    await (await reactControl(page, '#increment')).tap()
    await dom.check('incremented', app, page)
    page = await app.navigateTo(`${ENTRY_ROUTE}?id=2`)
    await dom.check('pushed', app, page)
    page = await app.navigateBack()
    await dom.check('returned', app, page)
    page = await app.reLaunch(ENTRY_DYNAMIC_ROUTE)
    await dom.check('dynamic', app, page)
    await (await reactControl(page, '#append')).tap()
    await dom.check('appended', app, page)
  })

  it('passes props, change events and default slots across all six interop edges', async (context) => {
    const dom = createDomAcceptance(context, REACT_FIXTURE, [
      interopCheckpoint(0, runtimeProvider),
      ...INTEROP_EDGES.map((_, index) => interopCheckpoint(index + 1, runtimeProvider)),
    ])
    const app = getMiniProgram()
    await app.reLaunch(INTEROP_ROUTE)
    const page = await app.currentPage()
    if (!page) {
      throw new Error('Failed to launch React interop page')
    }
    await dom.check('initial', app, page)
    for (const edge of INTEROP_EDGES) {
      await (await reactControl(page, edge.action, edge.scope)).tap()
      await dom.check(edge.id, app, page)
    }

    const result = await page.callMethodWithOptions('_readInteropE2E', { routeOnly: true, timeout: 30_000 }) as Record<string, any>

    expect(result.reactWevuInitialValue).toBe(2)
    expect(result.props).toEqual([
      { label: 'react-to-native', value: 1 },
      { label: 'react-to-wevu', value: 2 },
      { label: 'native-to-wevu', value: 3 },
      { label: 'native-to-react', value: 4 },
      { label: 'wevu-to-native', value: 5 },
      { label: 'wevu-to-react', value: 6 },
    ])
    expect(result.reactResults).toEqual(['native:2', 'wevu:3'])
    expect(result.nativeParent).toMatchObject({ reactResult: 'react:5', wevuResult: 'wevu:4' })
    expect(result.wevuParent).toMatchObject({ nativeResult: 'native:6', reactResult: 'react:7' })
    expect(result.slots.map((slot: any) => slot.name)).toEqual([
      'react-to-native',
      'react-to-wevu',
      'native-to-wevu',
      'native-to-react',
      'wevu-to-native',
      'wevu-to-react',
    ])
  })
})
