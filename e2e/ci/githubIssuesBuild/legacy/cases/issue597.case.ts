import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { expect, it } from 'vitest'
import { createHeadlessSession } from '../../../../../mpcore/packages/simulator/src/runtime'
import { runBuild } from '../builders/standard'
import { APP_ROOT, DIST_ROOT } from '../constants'
import { stripGeneratedScopeAttrs } from '../helpers'

export const group = 'standard'
export const order = 45

export function registerGithubIssuesBuildCase() {
  it('issue #597: preserves same-name conditional slot branches', async () => {
    await runBuild()

    const pageWxmlPath = path.join(DIST_ROOT, 'pages/issue-597/index.wxml')
    const componentWxmlPath = path.join(DIST_ROOT, 'components/issue-597/Issue597Card/index.wxml')

    const pageWxml = stripGeneratedScopeAttrs(await fs.readFile(pageWxmlPath, 'utf-8'))
    const componentWxml = await fs.readFile(componentWxmlPath, 'utf-8')

    expect(pageWxml).not.toContain('vue-slots="{{{')
    expect(pageWxml).not.toContain('vue-slots="{{ {[')
    expect(pageWxml).toContain('<block wx:if="{{abc}}"><view slot="header" class="issue597-header-a" data-issue597-branch="if">header if branch</view></block>')
    expect(pageWxml).toContain('<block wx:else><text slot="header" class="issue597-header-b" data-issue597-branch="else">header else branch</text></block>')
    expect(pageWxml).not.toContain('<text slot="header" class="issue597-header-b" data-issue597-branch="else" />\n</issue597-card>')
    expect(componentWxml).toContain('<slot name="header" />')

    const session = createHeadlessSession({ projectPath: APP_ROOT })
    try {
      const page = session.reLaunch('/pages/issue-597/index')
      const observe = () => ({ branch: page.data.abc, slots: session.selectComponent('issue597-card')?.properties.vueSlots })
      await expect.poll(observe).toEqual({ branch: true, slots: { header: true } })
      page._runE2E('toggle')
      await expect.poll(observe).toEqual({ branch: false, slots: { header: true } })
    }
    finally {
      session.close()
    }
  })
}
