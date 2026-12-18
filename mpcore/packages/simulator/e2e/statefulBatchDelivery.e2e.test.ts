// @ts-expect-error Node 侧生成真实 HMR 客户端，浏览器执行同一批次确认协议。
import sources from 'virtual:stateful-batch-delivery-fixture'
import { expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'

it('renders the applied batch and retains its version when the next batch fails', async () => {
  const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(sources as Array<[string, string]>) })
  const preview = document.createElement('div')
  document.body.append(preview)
  try {
    const page = session.reLaunch('/pages/index/index')
    page.publishBatch()
    expect(page.pendingTimers()).toEqual([2000])
    await page.patch()
    expect(page.pendingTimers()).toEqual([])
    preview.innerHTML = session.renderCurrentPage().wxml
    expect(preview.querySelector('#utility')?.className).toBe('py-5_d5')
    expect(preview.querySelector('#utility')?.textContent).toBe('1')
    expect(page.reports().at(-1)).toMatchObject({ version: 1, payloads: ['app.js'] })
    page.publishBatch()
    expect(page.pendingTimers()).toEqual([2000])
    await page.failPatch()
    expect(page.pendingTimers()).toEqual([])
    expect(page.reports().at(-1)).toMatchObject({ action: 'rebuild', version: 1 })
    expect(session.getCurrentPages()[0]).toBe(page)
    page.stopClient()
    expect(page.pendingTimers()).toEqual([])
  }
  finally {
    session.close()
    preview.remove()
  }
})

it('keeps a retired client from applying delayed batches or scheduling more work', async () => {
  const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(sources as Array<[string, string]>) })
  try {
    const page = session.reLaunch('/pages/index/index')
    page.retireClient()
    const reports = page.reports().length
    await page.stalePatch()
    await page.patch()
    expect(page.data).toMatchObject({ utility: 'initial', count: 0 })
    expect(session.renderCurrentPage().wxml).toContain('initial')
    expect(page.reports()).toHaveLength(reports)
    expect(page.pendingTimers()).toEqual([])
  }
  finally {
    session.close()
  }
})
