import { access, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildAuthorIssueFixture, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'

const FIXTURE = 'e2e-apps/github-issues/fixtures/issue-1417'
const ROUTE = 'pages/index/index'

describe('issue #1417 WXS Number conversion', { concurrent: false }, () => {
  let project: string | undefined

  afterEach(async () => {
    if (project) {
      await rm(project, { recursive: true, force: true })
    }
    project = undefined
  })

  it('emits WXS-safe numeric conversion and keeps the other WXS parser global', async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    const output = await buildAuthorIssueFixture(project, 'default')
    const wxsFile = path.join(output, `${ROUTE.slice(0, ROUTE.lastIndexOf('/'))}/number.wxs`)
    const wxs = await readFile(wxsFile, 'utf8')

    expect(wxs).toContain('+value.toFixed(2)')
    expect(wxs).toContain('+parts[2]')
    expect(wxs).toContain('parseFloat(value)')
    expect(wxs).not.toMatch(/\bNumber\s*\(/)
    for (const extension of ['js', 'json', 'wxml']) {
      await access(path.join(output, `${ROUTE}.${extension}`))
    }
  }, 180_000)
})
