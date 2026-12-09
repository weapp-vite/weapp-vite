import type { Element, Page } from '@weapp-vite/miniprogram-automator'
import type { TestContext } from 'vitest'
import { expect } from 'vitest'
import { queryDomElements } from '../../utils/domAcceptance/query'

export async function checkScopedFlexRow(context: TestContext, page: Page) {
  const host = await page.$('#issue521-host', { fallback: false, timeout: 5_000 })
  if (!host) {
    throw new Error('Expected #issue521-host in the rendered page')
  }
  const candidates = await queryDomElements<Element>(
    selector => host.$$(selector, { timeout: 5_000 }),
    'component',
    'devtools',
    'css',
  )
  const owners: Element[] = []
  for (const candidate of candidates) {
    if ((await candidate.$$('#issue521-a', { timeout: 5_000 })).length === 1) {
      owners.push(candidate)
    }
  }
  expect(owners).toHaveLength(1)
  const owner = owners[0]
  if (!owner) {
    throw new Error('Expected one rendered owner for the scoped flex row')
  }
  const rects = []
  for (const id of ['a', 'b']) {
    const item = await owner.$(`#issue521-${id}`, { timeout: 5_000 })
    if (!item) {
      throw new Error(`Expected scoped slot item #issue521-${id}`)
    }
    const node = await item.$('.issue521-flex-item', { timeout: 5_000 })
    if (!node) {
      throw new Error(`Expected .issue521-flex-item inside #issue521-${id}`)
    }
    rects.push(await node.offset())
  }
  await context.annotate(JSON.stringify({ checkpoint: 'initial', route: page.path, source: 'devtools-page-frame', rects }), 'layout-evidence')
  for (const rect of rects) {
    expect(rect.width).toBeGreaterThan(0)
    expect(rect.height).toBeGreaterThan(0)
  }
  expect(Math.abs(rects[0].top - rects[1].top)).toBeLessThanOrEqual(1)
  expect(rects[1].left).toBeGreaterThanOrEqual(rects[0].left + rects[0].width)
}
