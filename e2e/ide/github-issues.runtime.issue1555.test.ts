import process from 'node:process'
import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDomAcceptance } from '../utils/domAcceptance'
import { resolveRuntimeProviderName } from '../utils/runtimeProvider'
import {
  closeSharedMiniProgram,
  DIST_ROOT,
  getSharedMiniProgram,
  PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT,
  prepareGithubIssuesBuild,
  relaunchPage,
  releaseSharedMiniProgram,
} from './github-issues.runtime.shared'

const ROUTE = '/pages/issue-1496/index'
const TOUCH = { identifier: 7, pageX: 42, pageY: 64, clientX: 42, clientY: 64 }
const MOVED = { identifier: 7, pageX: 48, pageY: 80, clientX: 48, clientY: 80 }

function hasConsoleEntry(entries: Record<string, unknown>[], source: string, message: string) {
  return entries.some(entry => entry.source === source && JSON.stringify(entry).includes(message))
}

describe('e2e app: github-issues / issue #1555', { concurrent: false }, () => {
  beforeAll(async () => {
    await prepareGithubIssuesBuild()
    for (const file of ['js', 'json', 'wxml', 'wxss']) {
      expect(await fs.pathExists(path.join(DIST_ROOT, `pages/issue-1496/index.${file}`))).toBe(true)
    }
    expect(await fs.pathExists(path.join(DIST_ROOT, 'pages/issue-1496/observer.wxs'))).toBe(true)
    const emittedWxs = await fs.readFile(path.join(DIST_ROOT, 'pages/issue-1496/observer.wxs'), 'utf8')
    expect(emittedWxs).toContain('wxs-wrote')
  }, PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT)

  afterAll(async () => {
    await closeSharedMiniProgram()
  })

  it.skipIf(resolveRuntimeProviderName() === 'headless')('forwards WXS console output after opting in and reinstalls after reLaunch', async (context) => {
    const dom = createDomAcceptance(context, 'e2e-apps/github-issues', [
      { id: 'initial', route: ROUTE, action: '重启含有 WXS observer 和空 view 的页面', nodes: [{ selector: '#issue1496-observer', text: 'observer=0' }] },
      { id: 'drag', route: ROUTE, action: '触发 AppService 和 WXS observer 输出', nodes: [{ selector: '#issue1496-observer', text: 'observer=1' }] },
    ])
    const miniProgram = await getSharedMiniProgram(context)
    const consoleEvents: Record<string, unknown>[] = []
    const onConsole = (entry: unknown) => {
      if (entry !== null && typeof entry === 'object') {
        consoleEvents.push(entry as Record<string, unknown>)
      }
    }
    miniProgram.on('console', onConsole)
    try {
      await miniProgram.enableLog(6_000, { viewLayer: true })
      const page = await relaunchPage(miniProgram, ROUTE)
      expect(page).toBeDefined()
      await expect.poll(() => page!.$('#issue1496-observer').then(node => node?.text())).toContain('observer=0')
      await dom.check('initial', miniProgram, page!)

      const surface = await page!.$('#issue1496-touch')
      expect(surface).toBeDefined()
      await surface!.touchstart({ touches: [TOUCH], changedTouches: [TOUCH] })
      await surface!.touchmove({ touches: [MOVED], changedTouches: [MOVED] })
      await surface!.touchend({ touches: [], changedTouches: [MOVED] })
      await expect.poll(() => page!.data('writeCount')).toBe(1)
      await expect.poll(() => page!.$('#issue1496-observer').then(node => node?.text())).toContain('observer=1')
      await dom.check('drag', miniProgram, page!)
      await expect.poll(() => hasConsoleEntry(consoleEvents, 'appservice', 'appservice-wrote')).toBe(true)
      await expect.poll(() => hasConsoleEntry(consoleEvents, 'webview', 'wxs-wrote')).toBe(true)

      const info = await miniProgram.send('Tool.getInfo', {}, { timeout: 5_000 })
      process.stdout.write(`[issue-1555 console] provider=devtools ide=${info.version ?? '<unknown>'} baseLibrary=${info.SDKVersion ?? '<unknown>'} appservice=true webview=true events=${consoleEvents.length}\n`)
    }
    finally {
      miniProgram.off('console', onConsole)
      await releaseSharedMiniProgram(miniProgram)
    }
  }, 90_000)
})
