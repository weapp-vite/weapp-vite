import { describe, expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { HeadlessTestingNodeHandle } from '../src/view/nodeHandle'
import { nativeScrollFiles } from '../test/helpers/nativeScroll'
import { renderedSelectorsFiles } from '../test/helpers/renderedSelectors'
import { assertSelectorMeasurements } from '../test/helpers/selectorMeasurements'

describe('rendered selector parity in the browser', () => {
  it('returns rendered scroll-view IDs and typed datasets in measurement callbacks', async () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(nativeScrollFiles) })
    try {
      const page = session.reLaunch('/pages/index/index')
      const commit = Promise.withResolvers<void>()
      page.setData({ top: 50 }, commit.resolve)
      await commit.promise
      assertSelectorMeasurements(await page.measureNodes())
    }
    finally {
      session.close()
    }
  })

  it.each([
    ['box-sizing:border-box; border:none', 'border-width:0; border-style:solid'],
    ['position:relative', 'box-sizing:border-box; border:1px solid'],
    ['box-sizing:content-box; border:1px solid', ''],
  ])('keeps both scroll offsets with viewport "%s" and content "%s"', async (viewportSpacing, contentSpacing) => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(nativeScrollFiles) })
    try {
      const page = session.reLaunch('/pages/index/index')
      const commit = Promise.withResolvers<void>()
      page.setData({
        top: 900,
        left: 900,
        width: 240,
        height: 300,
        viewportSpacing,
        contentSpacing,
      }, commit.resolve)
      await commit.promise
      expect(page.measure('#scroller')).toMatchObject({ scrollTop: 200, scrollLeft: 140 })
    }
    finally {
      session.close()
    }
  })

  it('excludes floated boxes from the inferred vertical scroll range', async () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(nativeScrollFiles) })
    try {
      const page = session.reLaunch('/pages/index/index')
      const commit = Promise.withResolvers<void>()
      page.setData({ top: 900, stackChildStyle: 'float:left' }, commit.resolve)
      await commit.promise
      expect(page.measure('#px-stack')).toMatchObject({ scrollTop: 0 })
    }
    finally {
      session.close()
    }
  })

  it('queries style attributes and structural selectors after a page update', async () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles([
      ['app.json', '{"pages":["pages/index/index"]}'],
      ['app.js', 'App({})'],
      ['pages/index/index.js', 'Page({data:{color:"#1f2937",label:"two words"},update(){this.setData({color:"#0f766e",label:"changed words"})}})'],
      ['pages/index/index.wxml', '<view class="list"><text style="color:{{color}}">first</text><text title="{{label}}">{{label}}</text></view>'],
    ]) })
    const preview = document.createElement('div')
    document.body.append(preview)
    const render = () => {
      const tree = session.renderCurrentPage()
      preview.innerHTML = tree.wxml
      return new HeadlessTestingNodeHandle(tree.root)
    }
    try {
      const page = session.reLaunch('/pages/index/index')
      let root = render()
      expect(await (await root.$('[style*="#1f2937"]'))?.text()).toBe('first')
      expect(await (await root.$('.list > text:nth-child(2)[title="two words"]'))?.text()).toBe('two words')
      expect(preview.querySelector('[title="two words"]')?.textContent).toBe('two words')
      page.update()
      root = render()
      expect(await root.$('[style*="#1f2937"]')).toBeNull()
      expect(await (await root.$('[style*="#0f766e"] + text[title="changed words"]'))?.text()).toBe('changed words')
      expect(preview.querySelector('[title="changed words"]')?.textContent).toBe('changed words')
      await expect(root.$('[title=')).rejects.toThrow()
    }
    finally {
      session.close()
      preview.remove()
    }
  })

  it('queries dynamic loop ancestors after actual component button events', async () => {
    const session = createBrowserHeadlessSession({ files: createBrowserVirtualFiles(renderedSelectorsFiles()) })
    const preview = document.createElement('div')
    document.body.append(preview)
    const render = () => {
      const tree = session.renderCurrentPage()
      preview.innerHTML = tree.wxml
      return new HeadlessTestingNodeHandle(tree.root, {
        callMethod: (scopeId, method, event) => session.callScopeMethod(scopeId, method, event),
        createPageHandle: () => ({ data: async () => session.getCurrentPages().at(-1)?.data }),
        createScopeHandle: () => null,
        ownerScopeId: () => null,
      })
    }
    try {
      session.reLaunch('/pages/index/index')
      await (await (await render().$('emitter'))!.$('#emit-direct-payload'))!.tap()
      expect(await (await render().$('#emit-record-0 .emit-label'))?.text()).toBe('payload-1')
      expect(preview.querySelector('#emit-record-0 .emit-label')?.textContent).toBe('payload-1')
      await (await (await render().$('emitter'))!.$('#emit-direct-payload'))!.tap()
      const root = render()
      expect(await (await root.$('#emit-record-0 > .emit-label'))?.text()).toBe('payload-2')
      expect(await (await root.$('#emit-record-0 + #emit-record-1 .emit-label'))?.text()).toBe('payload-1')
      expect(preview.querySelector('#emit-record-0 + #emit-record-1 .emit-label')?.textContent).toBe('payload-1')
      await (await (await render().$('emitter'))!.$('#emit-native'))!.tap()
      expect(await (await render().$('#native-result'))?.text()).toBe('tap:undefined:number')
      expect(preview.querySelector('#native-result')?.textContent).toBe('tap:undefined:number')
    }
    finally {
      session.close()
      preview.remove()
    }
  })
})
