import { expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { loopNamedSlotFiles } from '../test/helpers/loopNamedSlots'

it('renders repeated slot declarations by name rather than position and removes stale projections', () => {
  const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(loopNamedSlotFiles) })
  const preview = document.createElement('div')
  function readOutlets() {
    preview.innerHTML = session.renderCurrentPage().wxml
    return [...preview.querySelectorAll('[data-outlet]')].map(node => [node.getAttribute('data-outlet'), node.textContent])
  }
  try {
    const page = session.reLaunch('/pages/index')
    expect(readOutlets()).toEqual([['a', 'a'], ['b', 'b']])
    page.setData({ names: ['b'] })
    expect(readOutlets()).toEqual([['a', ''], ['b', 'b']])
    page.setData({ names: [] })
    expect(readOutlets()).toEqual([['a', ''], ['b', '']])
    page.setData({ open: false })
    expect(readOutlets()).toEqual([['a', ''], ['b', 'alternate']])
  }
  finally {
    session.close()
  }
})
