import { expect } from 'vitest'
import { createHeadlessSession } from '../../mpcore/packages/simulator/src/runtime'

export async function assertIssue597ConditionalSlots(projectPath: string) {
  const session = createHeadlessSession({ projectPath })
  try {
    const page = session.reLaunch('/pages/issue-597/index')
    const observe = () => ({ branch: page.data.abc, slots: session.selectComponent('issue597-card')?.properties.vueSlots })
    await expect.poll(observe).toEqual({ branch: true, slots: { header: true } })
    page._runE2E('toggle')
    await expect.poll(observe).toEqual({ branch: false, slots: { header: true } })
  }
  finally {
    await session.close()
  }
}
