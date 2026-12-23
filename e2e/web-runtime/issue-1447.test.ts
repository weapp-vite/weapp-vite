import type { Browser, Page } from 'playwright'
import type { PreviewServer } from 'vite'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildIssueRegressionProject, createIssueRegressionProject } from '../utils/issueRegressionProject'

const FIXTURE_ID = 1447

describe('issue #1447: Web multiSelector preserves pending selection during column updates', { concurrent: false }, () => {
  let project: string | undefined
  let server: PreviewServer | undefined
  let browser: Browser | undefined
  let page: Page | undefined
  const errors: string[] = []

  beforeAll(async () => {
    project = await createIssueRegressionProject(FIXTURE_ID)
    await buildIssueRegressionProject(project, 'web')
    server = await preview({ root: project, configFile: false, build: { outDir: 'dist/web' }, preview: { host: '127.0.0.1', port: 0, open: false } })
    browser = await chromium.launch({ headless: true, channel: process.env.WEAPP_VITE_WEB_E2E_CHANNEL })
    page = await browser.newPage()
    page.on('pageerror', error => errors.push(error.message))
  })

  afterAll(async () => {
    await page?.close()
    await browser?.close()
    if (server) {
      await new Promise<void>((resolve, reject) => server!.httpServer.close(error => error ? reject(error) : resolve()))
    }
  })

  it('confirms [0,1] after changing the dependent range and writing back the same value array', async () => {
    await page!.goto(server!.resolvedUrls!.local[0]!)
    const picker = page!.locator('weapp-picker#issue-1447-picker')
    expect(await picker.count()).toBe(1)
    await page!.locator('#open').click()

    const columns = picker.locator('select')
    await columns.nth(0).selectOption('0')
    await columns.nth(1).selectOption('1')
    await picker.locator('button').nth(1).click()
    await page!.waitForFunction(() => document.querySelector('wv-page-pages-index-index')?.shadowRoot?.querySelector('#result')?.textContent === '[0,1]')
    expect(await page!.locator('#result').textContent()).toBe('[0,1]')
    expect(errors).toEqual([])
  })
})
