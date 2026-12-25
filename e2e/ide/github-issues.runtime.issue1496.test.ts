import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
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

describe('e2e app: github-issues / issue #1496', { concurrent: false }, () => {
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

  it('reproduces AppService-only console forwarding while a WXS observer runs during a drag', async (context) => {
    const headless = resolveRuntimeProviderName() === 'headless'
    const dom = createDomAcceptance(context, 'e2e-apps/github-issues', [
      { id: 'initial', route: ROUTE, action: '首屏执行 WXS observer', nodes: [{ selector: '#issue1496-observer', text: 'observer=0' }] },
      { id: 'drag', route: ROUTE, action: '拖动触发 AppService 与 WXS observer', nodes: [{ selector: '#issue1496-observer', text: 'observer=1' }] },
    ])
    const miniProgram = await getSharedMiniProgram(context)
    const consoleEvents: unknown[] = []
    const onConsole = (entry: unknown) => consoleEvents.push(entry)
    miniProgram.on('console', onConsole)
    try {
      if (!headless) {
        await miniProgram.enableLog()
      }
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
      await miniProgram.flushConsole?.()

      const headlessEntries = (miniProgram as MiniProgram & { __weappViteRuntimeLogMeta?: { entries?: unknown[] } }).__weappViteRuntimeLogMeta?.entries ?? []
      const received = JSON.stringify(headless ? headlessEntries : consoleEvents)
      expect(received).toContain('appservice-wrote')
      expect(received).not.toContain('wxs-wrote')
      process.stdout.write(`[issue-1496 console] provider=${headless ? 'headless' : 'devtools'} appservice=true wxs=false events=${headless ? headlessEntries.length : consoleEvents.length}\n`)

      if (!headless) {
        consoleEvents.length = 0
        await miniProgram.enableLog(6_000, { viewLayer: true })
        await page!.callMethod('recordPaint')
        await expect.poll(() => page!.$('#issue1496-observer').then(node => node?.text())).toContain('observer=2')
        await expect.poll(() => consoleEvents.some(entry =>
          typeof entry === 'object' && entry !== null && 'source' in entry
          && entry.source === 'appservice' && JSON.stringify(entry).includes('appservice-wrote'),
        )).toBe(true)
        await miniProgram.enableLog(6_000, { viewLayer: false })

        const info = await miniProgram.send('Tool.getInfo', {}, { timeout: 5_000 })
        const protocol = await miniProgram.CDP().listProtocol()
        process.stdout.write(`[issue-1496 protocol] ide=${info.version ?? '<unknown>'} baseLibrary=${info.SDKVersion ?? '<unknown>'} runtimeProtocol=${JSON.stringify(protocol).includes('Runtime')} pageProtocol=${JSON.stringify(protocol).includes('Page.getElements')}\n`)
      }
    }
    finally {
      if (typeof miniProgram.off === 'function') {
        miniProgram.off('console', onConsole)
      }
      else {
        miniProgram.removeListener('console', onConsole)
      }
      await releaseSharedMiniProgram(miniProgram)
    }
  }, 90_000)
})
