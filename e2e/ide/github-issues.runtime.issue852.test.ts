import type { CustomElement } from '@weapp-vite/miniprogram-automator'
import type { MiniProgramWithRuntimeLogs } from '../utils/automator'
import fs from 'node:fs/promises'
import path from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resetAutomatorRuntimeLogs } from '../utils/automator'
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
import { isUninspectableDevtoolsConsoleError } from './runtimeErrors'

const ISSUE_ROUTE = '/pages/issue-852/index'

async function readIssueWxml() {
  return await fs.readFile(path.join(DIST_ROOT, 'pages/issue-852/index.wxml'), 'utf8')
}

async function readAppJson() {
  return JSON.parse(await fs.readFile(path.join(DIST_ROOT, 'app.json'), 'utf8')) as {
    pages?: string[]
    preloadRule?: Record<string, unknown>
  }
}

describe('e2e app: github-issues / issue #852', { concurrent: false }, () => {
  beforeAll(async () => {
    await prepareGithubIssuesBuild()
  }, PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT)

  afterAll(async () => {
    await closeSharedMiniProgram()
  })

  it('renders numeric separator bindings in component props, attributes and text', async (ctx) => {
    const dom = createDomAcceptance(ctx, 'e2e-apps/github-issues', [{
      id: 'initial',
      route: ISSUE_ROUTE,
      action: '检查组件属性和不同进制数字分隔符表达式的实际文本',
      nodes: [
        {
          selector: '#issue-852',
          attributes: {
            'data-decimal': '1000000000000',
            'data-fraction': '1050.95',
            'data-binary': '41349',
            'data-octal': '1198',
            'data-hex': '10531008',
          },
        },
        { selector: '#issue-852-count', scope: ['#issue-852-count-component'], text: 'Count: 1000000' },
        { selector: '#issue852-decimal', text: 'decimal: 1000000000000' },
        { selector: '#issue852-fraction', text: 'fraction: 1050.95' },
        { selector: '#issue852-binary', text: 'binary: 41349' },
        { selector: '#issue852-octal', text: 'octal: 1198' },
        { selector: '#issue852-hex', text: 'hex: 10531008' },
      ],
    }])
    const miniProgram: MiniProgramWithRuntimeLogs = await getSharedMiniProgram(ctx)
    try {
      resetAutomatorRuntimeLogs(miniProgram)
      const issuePage = await relaunchPage(miniProgram, ISSUE_ROUTE, undefined, 45_000, {
        readiness: async (page) => {
          await page.waitForRendered({ selector: '#issue-852', timeout: 5_000 })
          return true
        },
      })
      if (!issuePage) {
        throw new Error('Failed to launch issue-852 page')
      }

      const headless = resolveRuntimeProviderName() === 'headless'
      await expect.poll(async () => {
        if (headless) {
          return miniProgram.evaluate(() => {
            const data = getCurrentPages().at(-1)?.selectComponent('#issue-852-count-component')?.data
            return data && 'value' in data ? data.value : undefined
          })
        }
        const component = await issuePage.$('#issue-852-count-component', { fallback: false, timeout: 1_000 }) as CustomElement | null
        return component?.data('value')
      }, { timeout: 10_000 }).toBe(1_000_000)
      await dom.check('initial', miniProgram, issuePage)

      const runtimeEntries = miniProgram?.__weappViteRuntimeLogMeta?.entries ?? []
      expect(runtimeEntries
        .filter((entry: { level?: string }) => entry.level === 'error' || entry.level === 'exception')
        .filter((entry: unknown) => !isUninspectableDevtoolsConsoleError(entry))).toEqual([])

      const appJson = await readAppJson()
      expect(appJson.pages).toContain('pages/issue-852/index')
      expect(appJson.preloadRule).toBeUndefined()

      const wxml = await readIssueWxml()
      expect(wxml).toContain('value="{{1000000}}"')
      expect(wxml).not.toMatch(/(?:\d_\d|0[bxo]|\d+n\b)/i)
    }
    finally {
      await releaseSharedMiniProgram(miniProgram)
    }
  })
})
