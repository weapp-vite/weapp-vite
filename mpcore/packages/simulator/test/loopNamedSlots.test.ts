import os from 'node:os'
import path from 'node:path'
import { DomUtils, parseDocument } from 'htmlparser2'
import { expect, it } from 'vitest'
import { createMemoryArtifactSource } from '../src/kernel'
import { createArtifactProject } from '../src/project'
import { createHeadlessSession } from '../src/runtime'
import { loopNamedSlotFiles } from './helpers/loopNamedSlots'

it('projects each repeated component into its named outlet with independent keyed state', () => {
  const root = path.join(os.tmpdir(), 'mpcore-loop-named-slots')
  const artifactSource = createMemoryArtifactSource(loopNamedSlotFiles.map(([file, source]) => [path.join(root, file), source]))
  const session = createHeadlessSession({ project: createArtifactProject({ miniprogramRootPath: root, artifactSource }) })
  function readOutlets() {
    const document = parseDocument(session.renderCurrentPage().wxml)
    return DomUtils.findAll(node => 'data-outlet' in node.attribs, document.children)
      .map(node => [node.attribs['data-outlet'], DomUtils.textContent(node)])
  }
  try {
    const page = session.reLaunch('/pages/index')
    expect(readOutlets()).toEqual([['a', 'a'], ['b', 'b']])
    const a = session.selectComponent('#label-a')!
    a.setData({ suffix: '!' })
    page.setData({ names: ['a', 'b'] })
    expect(readOutlets()).toEqual([['a', 'a!'], ['b', 'b']])
    expect(session.selectComponent('#label-a')).toBe(a)
    page.setData({ names: [] })
    expect(readOutlets()).toEqual([['a', ''], ['b', '']])
    expect(session.selectComponent('#label-a')).toBeNull()
    page.setData({ open: false })
    expect(readOutlets()).toEqual([['a', ''], ['b', 'alternate']])
    expect(session.selectComponent('#alternative')).not.toBeNull()
  }
  finally {
    session.close()
  }
})
