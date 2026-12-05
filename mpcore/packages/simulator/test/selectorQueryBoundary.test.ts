import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { createHeadlessSession } from '../src/runtime'
import { HeadlessTestingNodeHandle } from '../src/view/nodeHandle'
import { cleanupTempDirs } from './helpers'
import { selectorQueryBoundaryFiles } from './helpers/selectorQueryBoundary'

const projectionFiles: Array<[string, string]> = [
  ['project.config.json', '{"miniprogramRoot":"."}'],
  ['app.json', '{"pages":["pages/index/index"]}'],
  ['app.js', 'App({})'],
  ['pages/index/index.js', `
    Page({
      query(all, single, scope) {
        const query = wx.createSelectorQuery()
        if (scope) query.in(this.selectComponent(scope))
        for (const selector of all) query.selectAll(selector).fields({ id: true })
        for (const selector of single) query.select(selector).fields({ id: true })
        const { promise, resolve } = Promise.withResolvers()
        query.exec(resolve)
        return promise
      },
      readCanvasDraw(component = this) {
        const { promise, resolve, reject } = Promise.withResolvers()
        wx.canvasToTempFilePath({
          canvasId: 'shared',
          component,
          success({ tempFilePath }) {
            const exported = JSON.parse(wx.getFileSystemManager().readFileSync(tempFilePath, 'utf8'))
            resolve(exported.snapshot.drawCalls)
          },
          fail: reject,
        })
        return promise
      },
      selectPageCanvas() {
        const { promise, resolve } = Promise.withResolvers()
        wx.createSelectorQuery().select('#page-canvas').fields({ context: true }, result => resolve(result.context)).exec()
        return promise
      },
      async drawCanvases() {
        const pageCanvas = wx.createCanvasContext('shared', this)
        pageCanvas.fillRect(1, 2, 3, 4)
        pageCanvas.draw()

        const { promise, resolve } = Promise.withResolvers()
        wx.createSelectorQuery().select('#panel >>> #panel-canvas').fields({ context: true, node: true }, ({ context, node }) => {
          context.fillRect(5, 6, 7, 8)
          node.getContext('2d').strokeRect(9, 10, 11, 12)
          context.draw(false, resolve)
        }).exec()
        await promise

        return Promise.all([this.readCanvasDraw(), this.readCanvasDraw(this.selectComponent('#panel'))])
      },
    })
  `],
  ['pages/index/index.json', '{"usingComponents":{"query-panel":"/components/panel"}}'],
  ['pages/index/index.wxml', `
    <view id="page-root">
      <query-panel id="panel" class="same">
        <view id="projected" class="same named-probe" slot="first"><text id="projected-text" class="leaf">Projected</text></view>
        <view id="projected-second" class="named-probe" slot="second">Second</view>
      </query-panel>
      <view id="page-node" class="same">Public</view>
      <canvas id="page-canvas" canvas-id="shared"></canvas>
    </view>
  `],
  ['components/panel.js', 'Component({ options: { multipleSlots: true } })'],
  ['components/panel.json', '{"component":true,"usingComponents":{"query-panel":"./child"}}'],
  ['components/panel.wxml', `
    <view id="panel-layout" class="same">
      <query-panel id="nested" class="same" />
      <canvas id="panel-canvas" canvas-id="shared"></canvas>
      ${'<view class="deep-hop">'.repeat(12)}
        <text id="deep-leaf">Deep</text>
      ${'</view>'.repeat(12)}
      <slot name="second" />
      <slot name="first" />
    </view>
  `],
  ['components/child.js', 'Component({})'],
  ['components/child.json', '{"component":true}'],
  ['components/child.wxml', `
    <view id="child-layout" class="same">
      <text id="child-leaf" class="leaf">Private</text>
      <view><text id="child-grandchild" class="leaf">Nested</text></view>
    </view>
  `],
]

const directories: string[] = []
const sessions: Array<{ close: () => void }> = []
afterEach(() => {
  for (const session of sessions.splice(0)) {
    session.close()
  }
  cleanupTempDirs(directories)
})

function launch(provider: 'node' | 'browser', files: Array<[string, string]>) {
  if (provider === 'browser') {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(files) })
    sessions.push(session)
    return session
  }

  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcore-selector-query-boundary-'))
  directories.push(projectPath)
  for (const [file, source] of files) {
    const target = path.join(projectPath, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, source)
  }
  const session = createHeadlessSession({ projectPath })
  sessions.push(session)
  return session
}

describe.each(['node', 'browser'] as const)('SelectorQuery boundaries in %s', (provider) => {
  it('keeps page, component and deep queries distinct in the native reproduction', async () => {
    const session = launch(provider, selectorQueryBoundaryFiles)
    const page = session.reLaunch('/pages/index/index')

    page.query()
    await expect.poll(() => page.data).toMatchObject({
      pageResult: 'public',
      panelResult: 'private-panel',
      deepResult: 'private-panel,private-child',
    })

    const automation = new HeadlessTestingNodeHandle(session.renderCurrentPage().root)
    const child = await automation.getElementsByXpath('//*[@id="private-child"]')
    expect(await Promise.all(child.map(node => node.text()))).toEqual(['Child'])
  })

  it('follows declaration scope for ordinary selectors and crosses only explicit deep edges', async () => {
    const session = launch(provider, projectionFiles)
    const page = session.reLaunch('/pages/index/index')
    const ids = (...values: string[]) => values.map(id => ({ id }))

    await expect(page.query(
      ['query-panel', '.same', '#panel .leaf', '#panel > .same > .leaf'],
      ['#panel #child-leaf', '#panel-layout #projected-text'],
    )).resolves.toEqual([
      ids('panel'),
      ids('panel', 'projected', 'page-node'),
      ids('projected-text'),
      ids('projected-text'),
      null,
      null,
    ])

    await expect(page.query(
      ['query-panel', '.same', '#panel-layout >>> .leaf'],
      ['#panel', '#projected-text', '#nested #child-leaf', '#page-root >>> .leaf'],
      '#panel',
    )).resolves.toEqual([
      ids('nested'),
      ids('panel-layout', 'nested'),
      ids('child-leaf', 'child-grandchild'),
      null,
      null,
      null,
      null,
    ])

    await expect(page.query(
      ['#page-root > #page-node, #panel >>> .same > .leaf, #child-grandchild, #projected-text'],
      ['#panel >>> #nested > #child-layout', '#panel >>> #nested >>> #child-layout', '#panel-layout >>> .leaf'],
    )).resolves.toEqual([
      ids('child-leaf', 'projected-text', 'page-node'),
      null,
      { id: 'child-layout' },
      null,
    ])
  })

  it('returns no match for repeated deep edges without a matching anchor', async () => {
    const session = launch(provider, projectionFiles)
    const page = session.reLaunch('/pages/index/index')
    const path = '>>> .deep-hop >>> .deep-hop >>> .deep-hop >>> #deep-leaf'

    await expect(page.query([`#missing ${path}`, `#panel ${path}`], [])).resolves.toEqual([
      [],
      [{ id: 'deep-leaf' }],
    ])
  })

  it('uses declaration order for siblings projected into reordered named slots', async () => {
    const session = launch(provider, projectionFiles)
    const page = session.reLaunch('/pages/index/index')
    const automation = new HeadlessTestingNodeHandle(session.renderCurrentPage().root)
    const projected = await automation.$$('.named-probe')
    expect(await Promise.all(projected.map(node => node.attr('id')))).toEqual(['projected-second', 'projected'])

    await expect(page.query(
      ['#panel > .named-probe', '#panel > .named-probe + .named-probe'],
      [],
    )).resolves.toEqual([
      [{ id: 'projected' }, { id: 'projected-second' }],
      [{ id: 'projected-second' }],
    ])
  })

  it('exports the correct draw from each scope when a deep selector finds a duplicate canvas-id', async () => {
    const session = launch(provider, projectionFiles)
    const page = session.reLaunch('/pages/index/index')

    await expect(page.drawCanvases()).resolves.toEqual([
      [{ args: [1, 2, 3, 4], type: 'fillRect' }],
      [
        { args: [5, 6, 7, 8], type: 'fillRect' },
        { args: [9, 10, 11, 12], type: 'strokeRect' },
      ],
    ])
  })

  it('does not retarget a saved page canvas after replacing it with the same route', async () => {
    const session = launch(provider, projectionFiles)
    const route = '/pages/index/index'
    const origin = session.reLaunch(route)
    const saved = await origin.selectPageCanvas()
    saved.fillRect(1, 2, 3, 4)
    saved.draw()
    await expect(origin.readCanvasDraw()).resolves.toEqual([{ args: [1, 2, 3, 4], type: 'fillRect' }])
    saved.fillRect(5, 6, 7, 8)

    const replacement = session.redirectTo(route)
    expect(replacement).not.toBe(origin)
    const fresh = await replacement.selectPageCanvas()
    fresh.strokeRect(9, 10, 11, 12)
    fresh.draw()

    expect(() => saved.draw(true)).toThrow('Canvas with canvas-id "shared" was not found')
    await expect(replacement.readCanvasDraw()).resolves.toEqual([{ args: [9, 10, 11, 12], type: 'strokeRect' }])
  })
})
