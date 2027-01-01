import type { DomPage } from '../utils/domAcceptance/types'
import { ok as assert } from 'node:assert'
import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDomAcceptance } from '../utils/domAcceptance'
import {
  closeSharedMiniProgram,
  DIST_ROOT,
  getSharedMiniProgram,
  PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT,
  prepareGithubIssuesBuild,
  relaunchPage,
  tapElement,
} from './github-issues.runtime.shared'

const original = '/pages/issue-1592/index'
const ranges = '/pages/issue-1592-ranges/index'

async function texts(page: DomPage, selector: string) {
  const elements = await page.$$(selector, { fallback: false, timeout: 5_000 })
  return Promise.all(elements.map(async element => (await element.text()).trim()))
}

describe('e2e app: github-issues / issue #1592', { concurrent: false }, () => {
  beforeAll(async () => {
    await prepareGithubIssuesBuild()
    const config = await fs.readJSON<{ pages: string[] }>(path.join(DIST_ROOT, 'app.json'))
    assert(config && Array.isArray(config.pages))
    for (const route of [original, ranges]) {
      expect(config.pages).toContain(route.slice(1))
      for (const ext of ['js', 'json', 'wxml']) {
        await expect(fs.pathExists(path.join(DIST_ROOT, `${route.slice(1)}.${ext}`))).resolves.toBe(true)
      }
    }
  }, PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT)

  afterAll(async () => {
    await closeSharedMiniProgram()
  })

  it('renders the original four values with gap on the third view', async (ctx) => {
    const dom = createDomAcceptance(ctx, 'e2e-apps/github-issues', [{
      id: 'original',
      route: original,
      action: '检查原始模板的四项文本和唯一的 gap',
      nodes: [{ selector: 'view', count: 4 }, { selector: '.gap', text: '3' }],
    }])
    const miniProgram = await getSharedMiniProgram(ctx)
    const page = await relaunchPage(miniProgram, original, undefined, 45_000, { readiness: 'route' })
    assert(page)
    await dom.check('original', miniProgram, page)
    expect(await texts(page, 'view')).toEqual(['1', '2', '3', '4'])
  })

  it('updates ranges, captures one-based values and retains zero-based native loops', async (ctx) => {
    const sizes = [['two', 2], ['zero', 0], ['four', 4]] as const
    const dom = createDomAcceptance(ctx, 'e2e-apps/github-issues', [{
      id: 'initial',
      route: ranges,
      action: '验证数织行、原生循环、动态表达式和无效数值',
      nodes: [
        { selector: '#count', text: '4' },
        { selector: '.native', count: 4 },
        { selector: '.invalid', count: 0 },
        { selector: '.cell', count: 4 },
        { selector: '.expression', count: 4 },
        { selector: '.gap', text: '3:2:×' },
      ],
    }, {
      id: 'capture',
      route: ranges,
      action: '点击第三项并核对传入的值和索引',
      nodes: [{ selector: '#captured', text: '3:2' }],
    }, ...sizes.map(([id, count]) => ({
      id,
      route: ranges,
      action: `更新范围至 ${count} 项`,
      nodes: [
        { selector: '#count', text: String(count) },
        { selector: '.cell', count },
        { selector: '.expression', count },
        { selector: '.gap', count: count === 4 ? 1 : 0 },
      ],
    }))])
    const miniProgram = await getSharedMiniProgram(ctx)
    const page = await relaunchPage(miniProgram, ranges, undefined, 45_000, { readiness: 'route' })
    assert(page)
    const cells = ['1:0:█', '2:1:█', '3:2:×', '4:3:█']
    await dom.check('initial', miniProgram, page)
    expect(await texts(page, '.native')).toEqual(['0', '1', '2', '3'])
    expect(await texts(page, '.cell')).toEqual(cells)
    expect(await texts(page, '.expression')).toEqual(['1', '2', '3', '4'])
    await tapElement(page, '#cell-2')
    await dom.check('capture', miniProgram, page)
    for (const [id, count] of sizes) {
      await tapElement(page, `#${id}`)
      await dom.check(id, miniProgram, page)
      expect(await texts(page, '.cell')).toEqual(cells.slice(0, count))
      expect(await texts(page, '.expression')).toEqual(['1', '2', '3', '4'].slice(0, count))
    }
  })
})
