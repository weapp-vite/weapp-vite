import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { analyzeScript } from '@weapp-vite/language-service'
import { describe, expect, it } from 'vitest'
import { assertAuthorIssueOutputs, buildAuthorIssueFixture, prepareAuthorIssueFixture } from '../utils/authorIssueFixture'

const FIXTURE = 'e2e-apps/github-issues/fixtures/issue-1476'
const WXS_PATH = 'modules/goal/ui/swipe-paint.wxs'

describe('issue #1476 WXS ES5 identifiers', { concurrent: false }, () => {
  it('emits parseable WXS for nullish coalescing and optional chaining', async () => {
    const project = await prepareAuthorIssueFixture(FIXTURE)
    try {
      const output = await buildAuthorIssueFixture(project, 'default')
      await assertAuthorIssueOutputs(output, ['pages/index/index'])
      const wxs = await readFile(path.join(output, WXS_PATH), 'utf8')
      const analysis = analyzeScript(wxs, WXS_PATH, { platform: 'weapp', sourceKind: 'native' })

      expect(wxs).toContain('node.getDataset().baseStyle')
      expect(wxs).toContain('node.setStyle')
      expect(analysis.diagnostics).toEqual([])
    }
    finally {
      await rm(project, { recursive: true, force: true })
    }
  }, 180_000)
})
