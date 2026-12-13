import type { MiniProgramComponentRenderResult, MiniProgramRenderResult } from './types'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { toBeInTheMiniProgram, toHaveAttribute, toHaveDataset, toHaveTextContent } from './matchers'
import { createTestProject } from './project'

function writeFile(root: string, filePath: string, source: string) {
  const target = path.join(root, filePath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, source)
}

/** 产物与 weapp-vite 编译结果一致：内联事件使用 `__weapp_vite_inline` 与 `data-wi-*`。 */
function createFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcore-locator-'))
  writeFile(root, 'project.config.json', JSON.stringify({ miniprogramRoot: 'dist' }))
  writeFile(root, 'dist/app.json', JSON.stringify({ pages: ['pages/kitchen/index'] }))
  writeFile(root, 'dist/app.js', 'App({})\n')
  writeFile(root, 'dist/pages/kitchen/index.json', JSON.stringify({
    usingComponents: {
      alpha: '/components/alpha/index',
      beta: '/components/beta/index',
      emitter: '/components/emitter/index',
      panel: '/components/panel/index',
    },
  }))
  writeFile(root, 'dist/pages/kitchen/index.js', `
const INLINE_MAP = {
  i0: { keys: [], fn(ctx) { ctx.hostClick() } },
  i1: { keys: [], fn(ctx) { ctx.increment() } },
}
Page({
  data: {
    count: 0,
    hostClicks: 0,
    inputDetail: '',
    items: [0, 1, 2, 3, 4, 5],
    popupOpen: false,
    seeded: '',
    selected: -1,
  },
  onLoad() {
    this.setData({ seeded: wx.getStorageSync('seed') || 'missing' })
  },
  increment() { this.setData({ count: this.data.count + 1 }) },
  hostClick() { this.setData({ hostClicks: this.data.hostClicks + 1 }) },
  recordInput(event) { this.setData({ inputDetail: event.detail.value }) },
  selectItem(event) { this.setData({ selected: Number(event.currentTarget.dataset.index) }) },
  openPopup() { this.setData({ popupOpen: true }) },
  closePopup() { this.setData({ popupOpen: false }) },
  __weapp_vite_inline(event) {
    const dataset = (event.currentTarget && event.currentTarget.dataset)
      || (event.target && event.target.dataset)
      || {}
    const id = dataset.wiTap || dataset.wiClick
    const entry = INLINE_MAP[id]
    if (entry) {
      entry.fn(this, {}, event)
    }
  },
})
`)
  writeFile(root, 'dist/pages/kitchen/index.wxml', `
<view>
  <button data-kind="primary" data-testid="plain" bindtap="increment">Plain {{count}}</button>
  <text data-testid="plain-text" title="Plain title">Plain {{count}}</text>
  <label for="name-input" data-testid="name-label">Name</label>
  <input id="name-input" data-testid="name-input" placeholder="Type here" bindinput="recordInput" />
  <text data-testid="input-detail">{{inputDetail}}</text>
  <view wx:for="{{items}}" wx:key="*this">
    <button data-index="{{index}}" data-testid="item" bindtap="selectItem">Item {{index}}</button>
  </view>
  <text data-testid="selected">Selected {{selected}}</text>
  <button data-testid="open" bindtap="openPopup">Open</button>
  <view wx:if="{{popupOpen}}" data-testid="popup">
    <text>Popup</text>
    <button data-testid="confirm" bindtap="closePopup">Confirm</button>
  </view>
  <view data-testid="no-binding"><text>Static</text></view>
  <view data-testid="no-tap-branch"><button data-testid="no-tap-child" bindtap="increment">Child</button></view>
  <view class="card primary" data-testid="card"><text>Card</text></view>
  <text data-testid="mixed-case">Hello World</text>
  <text data-testid="multiline">Hello
    Multiline</text>
  <image data-testid="avatar" alt="Profile" title="Avatar title" />
  <input data-testid="display-input" value="prefilled" />
  <textarea data-testid="notes">  Multiline Notes  </textarea>
  <input type="checkbox" data-testid="agree" checked aria-label="Agree" />
  <button data-testid="hidden-button" aria-hidden="true" bindtap="increment">Hidden</button>
  <view aria-hidden="true">
    <button data-testid="nested-hidden-button" bindtap="increment">Nested Hidden</button>
  </view>
  <panel bindclick="__weapp_vite_inline" data-testid="host-anchor" data-wi-click="i0" />
  <emitter data-testid="emitter" />
  <text data-testid="host-clicks">Host clicks {{hostClicks}}</text>
  <text data-testid="seeded">Seeded {{seeded}}</text>
  <label for="scoped-field" data-testid="scoped-label">Scoped Label</label>
  <label for="alpha-only" data-testid="alpha-only-label">Alpha Only</label>
  <view data-testid="scoped-form">
    <input id="scoped-field" data-testid="scoped-field" />
  </view>
  <view data-testid="nest-outer">
    <view data-testid="nest-inner"><text>Inner</text></view>
  </view>
  <view aria-hidden="true">
    <view data-testid="hidden-scope">
      <button data-testid="hidden-scope-button" bindtap="increment">Hidden Scope</button>
    </view>
  </view>
  <text id="labelled-by" data-testid="labelled-by">Labelled By</text>
  <input data-testid="labelled-input" aria-labelledby="labelled-by" />
  <label data-testid="wrapped-label">Wrapped<input data-testid="wrapped-field" /></label>
  <label data-testid="multi-label">Multi<input data-testid="multi-first" /><input data-testid="multi-second" /></label>
  <label for="for-target" data-testid="for-wraps">For Target<input data-testid="for-wrapped" /></label>
  <input id="for-target" data-testid="for-target" />
  <label for="hidden-field" data-testid="hidden-field-label">Hidden Field</label>
  <input id="hidden-field" type="hidden" data-testid="hidden-field" />
  <label data-testid="mixed-label">Mixed<text data-testid="mixed-hint">Hint</text><input data-testid="mixed-input" /></label>
  <label for="for-view" data-testid="for-view-label">For View</label>
  <view id="for-view" data-testid="for-view">For View Target</view>
  <view data-testid="aria-view" aria-label="Aria View" />
  <label data-testid="aria-label-self" aria-label="Self Label">Self Text</label>
  <text id="self-by" data-testid="self-by-text">Self By</text>
  <label data-testid="aria-labelledby-self" aria-labelledby="self-by">Self Ignored</label>
  <text id="priority-by" data-testid="priority-by-text">By Priority</text>
  <input data-testid="priority-labelledby" aria-labelledby="priority-by" aria-label="Aria Loser" />
  <label for="priority-aria-label" data-testid="priority-for-loser">For Loser</label>
  <input id="priority-aria-label" data-testid="priority-aria-wins" aria-label="Aria Winner" />
  <label for="priority-for" data-testid="priority-for-label">For Priority</label>
  <label data-testid="priority-nested">Nested Priority<input id="priority-for" data-testid="priority-by-for" /></label>
  <alpha data-testid="alpha" />
  <beta data-testid="beta" />
</view>
`)
  writeFile(root, 'dist/components/panel/index.json', JSON.stringify({ component: true }))
  writeFile(root, 'dist/components/panel/index.js', `
const INLINE_MAP = {
  i1: { keys: [], fn(ctx) { ctx.increment() } },
}
Component({
  data: { count: 0 },
  methods: {
    increment() { this.setData({ count: this.data.count + 1 }) },
    __weapp_vite_inline(event) {
      const dataset = (event.currentTarget && event.currentTarget.dataset)
        || (event.target && event.target.dataset)
        || {}
      const entry = INLINE_MAP[dataset.wiTap]
      if (entry) {
        entry.fn(this, {}, event)
      }
    },
  },
})
`)
  writeFile(root, 'dist/components/panel/index.wxml', `
<view>
  <button data-testid="panel-button" bindtap="__weapp_vite_inline" data-wi-tap="i1">Panel {{count}}</button>
</view>
`)
  writeFile(root, 'dist/components/emitter/index.json', JSON.stringify({ component: true }))
  writeFile(root, 'dist/components/emitter/index.js', `
Component({
  data: { value: 7 },
  methods: {
    fire() { this.triggerEvent('ping', { value: this.data.value }) },
  },
})
`)
  writeFile(root, 'dist/components/emitter/index.wxml', '<button data-testid="emit" bindtap="fire">Emit</button>')
  for (const name of ['alpha', 'beta']) {
    const label = name === 'alpha' ? 'Alpha' : 'Beta'
    const extra = name === 'alpha' ? '\n  <input id="alpha-only" data-testid="alpha-only-input" />' : ''
    writeFile(root, `dist/components/${name}/index.json`, JSON.stringify({ component: true }))
    writeFile(root, `dist/components/${name}/index.js`, 'Component({ data: {} })\n')
    writeFile(root, `dist/components/${name}/index.wxml`, `
<view>
  <label for="dup-field">${label} Label</label>
  <input id="dup-field" data-testid="${name}-input" />
  <text id="dup-labelled">${label} By</text>
  <input aria-labelledby="dup-labelled" data-testid="${name}-by" />${extra}
</view>
`)
  }
  return root
}

describe('mini-program locator', () => {
  const cleanups: (() => Promise<void>)[] = []
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup()
    }
    for (const tempDir of tempDirs.splice(0)) {
      fs.rmSync(tempDir, { force: true, recursive: true })
    }
  })

  async function render() {
    const projectPath = createFixture()
    const project = createTestProject({ artifact: { projectPath } })
    cleanups.push(async () => {
      try {
        await project.close()
      }
      finally {
        fs.rmSync(projectPath, { force: true, recursive: true })
      }
    })
    const result = await project.renderPage('/pages/kitchen/index')
    cleanups.push(() => result.close())
    return result
  }

  it('clicks a component host anchor through its descendant inline tap binding', async () => {
    const result = await render()
    const anchor = result.getByTestId('host-anchor')
    expect(await anchor.count()).toBe(1)

    await anchor.click()
    expect(result.screen.getByTestId('panel-button').text()).toBe('Panel 1')

    await result.user.tap(result.screen.getByTestId('host-anchor'))
    expect(result.screen.getByTestId('panel-button').text()).toBe('Panel 2')
    expect(result.screen.getByText('Host clicks 0')).toBeDefined()
  })

  it('clicks an ordinary node with its own binding and keeps the user regression path', async () => {
    const result = await render()
    const plain = result.getByTestId('plain')
    await plain.click()
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 1')

    await result.user.tap(result.screen.getByTestId('plain'))
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 2')
    expect(result.screen.getByText('Host clicks 0')).toBeDefined()

    // 旧的页面查询作用域保持不变：组件内部节点不会被 page.$ 匹配。
    expect(await result.page.$('[data-testid="panel-button"]')).toBeNull()
    expect(await result.page.$$('[data-testid="panel-button"]')).toHaveLength(0)
    expect(await result.page.$('[data-testid="plain"]')).not.toBeNull()
  })

  it('updates an input and exposes page data while collecting page-level component events', async () => {
    const result = await render()
    await result.getByTestId('name-input').setValue('edited')

    expect(result.screen.getByText('edited')).toBeDefined()
    expect(await result.page.data('inputDetail')).toBe('edited')

    await result.getByTestId('emit').click()
    expect(result.emitted('ping')).toEqual([{ value: 7 }])
  })

  it('keeps tap() and input() identical to click() and setValue()', async () => {
    const result = await render()

    await result.getByTestId('plain').tap()
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 1')

    const input = result.getByTestId('name-input')
    await input.setValue('first')
    await input.input('second')
    await input.fill('third')
    expect(await result.page.data('inputDetail')).toBe('third')
  })

  it('passes trigger() detail directly while user.trigger keeps the full event object', async () => {
    const result = await render()

    await result.getByTestId('name-input').trigger('input', { value: 'triggered' })
    expect(await result.page.data('inputDetail')).toBe('triggered')

    await result.user.trigger(result.screen.getByTestId('name-input'), 'input', { detail: { value: 'legacy' } })
    expect(await result.page.data('inputDetail')).toBe('legacy')
  })

  it('dispatches trigger() on the matched node instead of redirecting to a descendant binding', async () => {
    const result = await render()
    const branch = result.getByTestId('no-tap-branch')

    // 原生派发在无绑定的 view 上不报错，但不能再命中后代按钮的 bindtap。
    await branch.trigger('tap')
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 0')
    await result.user.trigger(result.screen.getByTestId('no-tap-branch'), 'tap')
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 0')
  })

  it('does not redirect ordinary nodes to a descendant binding', async () => {
    const result = await render()
    const branch = result.getByTestId('no-tap-branch')

    // 普通 view 不是组件宿主锚点：locator 动作报错，user.* 回落到节点自身，都不会触发内部按钮。
    await expect(branch.click()).rejects.toThrow(/No tap binding was found on <view .*data-testid="no-tap-branch".*>; descendant bindings are resolved only for component host anchors/u)
    await result.user.tap(result.screen.getByTestId('no-tap-branch'))
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 0')
  })

  it('narrows repeated anchors with count, first, last and nth', async () => {
    const result = await render()
    const items = result.getByTestId('item')
    expect(await items.count()).toBe(6)

    await items.nth(2).click()
    expect(result.screen.getByText('Selected 2')).toBeDefined()

    await items.last().click()
    expect(result.screen.getByText('Selected 5')).toBeDefined()

    await items.first().click()
    expect(result.screen.getByText('Selected 0')).toBeDefined()
  })

  it('rejects an ambiguous action with candidates instead of taking the first hit', async () => {
    const result = await render()
    const items = result.getByTestId('item')

    await expect(items.click()).rejects.toThrow(/Found 6 elements for getByTestId\("item"\).*Narrow it with nth\(i\), first\(\) or last\(\).*Candidates:.*Item 4.*1 more/su)
    expect(result.screen.getByText('Selected -1')).toBeDefined()
  })

  it('waits for an attached popup and for it to detach after confirmation', async () => {
    const result = await render()
    const popup = result.getByTestId('popup')

    await result.getByTestId('open').click()
    await popup.waitFor()
    await popup.getByRole('button', { name: 'Confirm' }).click()
    await popup.waitFor({ state: 'detached' })

    expect(await result.getByTestId('popup').count()).toBe(0)
    expect(result.screen.queryByText('Popup')).toBeNull()
  })

  it('explains a missing tap binding instead of dispatching on the anchor', async () => {
    const result = await render()
    const anchor = result.getByTestId('no-binding')

    await expect(anchor.click()).rejects.toThrow(/No tap binding was found on <view .*data-testid="no-binding".*>; descendant bindings are resolved only for component host anchors/u)
    expect(result.screen.getByText('Static')).toBeDefined()
  })

  it('reports query, hit count and logical-tree errors on timeout', async () => {
    const result = await render()
    await expect(result.getByTestId('missing').waitFor({ timeout: 50 })).rejects.toThrow(/Timed out after 50ms waiting for getByTestId\("missing"\).*Matched 0 element\(s\)/u)
    await expect(result.getByLabel('missing').waitFor({ timeout: 20 })).rejects.toThrow(/getByLabel\("missing"\)/u)
    await expect(result.getByPlaceholder('missing').waitFor({ timeout: 20 })).rejects.toThrow(/getByPlaceholder\("missing"\)/u)
  })

  it('supports chained queries, readers and sync matchers with locators', async () => {
    const result = await render()
    const panel = result.getByTestId('host-anchor')

    expect((await panel.getByRole('button', { name: /Panel/u }).text())).toBe('Panel 0')
    expect(await panel.getByRole('button', { name: /Panel/u }).count()).toBe(1)
    expect(await result.getByAttribute('data-kind', 'primary').attr('data-testid')).toBe('plain')
    expect(await result.getBySelector('[data-testid="plain"]').count()).toBe(1)
    expect(await result.getByText('Static').count()).toBe(1)

    const plain = result.getByTestId('plain')
    expect(await plain.textContent()).toBe(await plain.text())
    expect(await plain.getAttribute('data-kind')).toBe(await plain.attr('data-kind'))
    expect(await toBeInTheMiniProgram(plain)).toMatchObject({ pass: true })
    expect(await toHaveTextContent(plain, /Plain/u)).toMatchObject({ pass: true })
    expect(await toHaveAttribute(plain, 'data-testid', 'plain')).toMatchObject({ pass: true })
    expect(await toHaveDataset(plain, { kind: 'primary', testid: 'plain' })).toMatchObject({ pass: true })

    // 存在性断言按命中数返回结果（不抛错），因此 `expect(locator).not.toBeInTheMiniProgram()` 可用于断言缺失。
    expect(await toBeInTheMiniProgram(result.getByTestId('missing'))).toMatchObject({ pass: false })
    await expect(toBeInTheMiniProgram(result.getByTestId('item'))).rejects.toThrow(/Found 6 elements/u)
  })

  it('scopes chained queries to descendants instead of the parent itself', async () => {
    const result = await render()
    const outer = result.getByTestId('nest-outer')

    expect(await outer.getByTestId('nest-outer').count()).toBe(0)
    expect(await outer.getByTestId('nest-inner').count()).toBe(1)
    expect(await outer.getByTestId('nest-inner').getByText('Inner').count()).toBe(1)
  })

  it('keeps component-internal nodes out of selector queries', async () => {
    const result = await render()

    // 目标节点经扁平逻辑树可达，但 selector 复用 page.$ 作用域，不会穿透组件边界；链式 selector 同样只收窄页面层候选。
    expect(await result.getByTestId('alpha-only-input').count()).toBe(1)
    expect(await result.getBySelector('[data-testid="alpha-only-input"]').count()).toBe(0)
    expect(await result.getByTestId('alpha').getBySelector('[data-testid="alpha-only-input"]').count()).toBe(0)
  })

  it('matches label, placeholder, alt, title and display value queries', async () => {
    const result = await render()

    expect(await result.getByLabelText('Name').attr('data-testid')).toBe('name-input')
    expect(await result.getByLabel('Name').getAttribute('data-testid')).toBe('name-input')
    expect(await result.getByPlaceholderText('Type here').attr('data-testid')).toBe('name-input')
    expect(await result.getByPlaceholder('Type here').getAttribute('placeholder')).toBe('Type here')
    expect(await result.getByAltText('Profile').attr('data-testid')).toBe('avatar')
    expect(await result.getByTitle('Avatar title').attr('data-testid')).toBe('avatar')
    expect(await result.getByDisplayValue('prefilled').attr('data-testid')).toBe('display-input')
    expect(await result.getByDisplayValue('Multiline Notes').attr('data-testid')).toBe('notes')
    expect(await result.getByDisplayValue('  Multiline Notes  ').count()).toBe(0)
    // textarea 回退文本在查询层已去首尾空白，identity normalizer 也无法匹配带空白的 matcher。
    expect(await result.getByDisplayValue('  Multiline Notes  ', { normalizer: value => value }).count()).toBe(0)
    expect(await result.getByLabelText('name', { exact: false }).count()).toBe(1)
    expect(await result.getByRole('textbox', { name: 'Name' }).attr('data-testid')).toBe('name-input')
    expect(await result.getByRole('textbox', { name: 'Type here' }).count()).toBe(0)
    expect(await result.getByRole('textbox', { name: 'Labelled By' }).attr('data-testid')).toBe('labelled-input')
    expect(await result.getByRole('textbox', { name: 'Wrapped' }).attr('data-testid')).toBe('wrapped-field')
    expect(result.screen.getByLabelText('Name').getAttribute('data-testid')).toBe('name-input')
    expect(result.screen.queryByPlaceholderText('Missing')).toBeNull()
  })

  it('only associates label text with labelable controls', async () => {
    const result = await render()

    // 嵌套 label 只关联可标注控件：提示文本与 label[for] 指向的 view 都不是候选。
    expect(await result.getByLabelText(/Hint/u).count()).toBe(1)
    expect(await result.getByLabelText(/For View/u).count()).toBe(0)
    // input[type=hidden] 与 HTML 一致不可标注：label[for] 指向它也不产生关联。
    expect(await result.getByLabelText('Hidden Field').count()).toBe(0)
    expect(result.screen.queryByLabelText('Hidden Field')).toBeNull()
    expect(result.screen.queryByLabelText(/Hint/u)?.getAttribute('data-testid')).toBe('mixed-input')
    // aria-label / aria-labelledby 对任意节点生效，且与 label 关联各自独立匹配、不会互相遮蔽。
    expect(await result.getByLabelText('Aria View').attr('data-testid')).toBe('aria-view')
    expect(await result.getByLabelText('Aria Winner').attr('data-testid')).toBe('priority-aria-wins')
    expect(await result.getByLabelText('For Loser').attr('data-testid')).toBe('priority-aria-wins')
    // 无 for 的 label 只关联第一个可标注后代；带 for 的 label 不隐式标注嵌套控件。
    expect(await result.getByLabelText('Multi').count()).toBe(1)
    expect(await result.getByLabelText('Multi').attr('data-testid')).toBe('multi-first')
    expect(await result.getByLabelText('For Target').count()).toBe(1)
    expect(await result.getByLabelText('For Target').attr('data-testid')).toBe('for-target')
    // aria 名称对任意节点生效，包括 label 自身（Testing Library 同样包含它们）。
    expect(await result.getByLabelText('Self Label').attr('data-testid')).toBe('aria-label-self')
    expect(await result.getByLabelText('Self By').attr('data-testid')).toBe('aria-labelledby-self')
    expect(result.screen.queryByLabelText('Self Label')?.getAttribute('data-testid')).toBe('aria-label-self')
  })

  it('resolves locator accessible names in the documented priority order', async () => {
    const result = await render()

    expect(await result.getByRole('textbox', { name: 'By Priority' }).attr('data-testid')).toBe('priority-labelledby')
    expect(await result.getByRole('textbox', { name: 'Aria Winner' }).attr('data-testid')).toBe('priority-aria-wins')
    expect(await result.getByLabelText('For Priority').attr('data-testid')).toBe('priority-by-for')
    // 同一控件可同时被 label[for] 与嵌套 label 关联：label 查询对任一文本命中，accessible name 仍只取 label[for]。
    expect(await result.getByLabelText('Nested Priority').attr('data-testid')).toBe('priority-by-for')
    expect(result.screen.queryByLabelText('Nested Priority')?.getAttribute('data-testid')).toBe('priority-by-for')
    expect(await result.getByRole('textbox', { name: 'For Priority' }).attr('data-testid')).toBe('priority-by-for')
    expect(await result.getByRole('textbox', { name: 'Nested Priority' }).count()).toBe(0)
    expect(await result.getByRole('textbox', { name: 'Aria Loser' }).count()).toBe(0)
  })

  it('resolves labels and hidden ancestors outside a chained scope', async () => {
    const result = await render()

    const form = result.getByTestId('scoped-form')
    expect(await form.getByRole('textbox', { name: 'Scoped Label' }).count()).toBe(1)
    expect(await form.getByLabelText('Scoped Label').count()).toBe(1)

    const hiddenScope = result.getByTestId('hidden-scope')
    expect(await hiddenScope.getByRole('button', { name: 'Hidden Scope' }).count()).toBe(0)
    expect(await hiddenScope.getByRole('button', { name: 'Hidden Scope', includeHidden: true }).count()).toBe(1)
  })

  it('resolves duplicate ids to the nearest label owner', async () => {
    const result = await render()

    expect(await result.getByRole('textbox', { name: 'Alpha Label' }).attr('data-testid')).toBe('alpha-input')
    expect(await result.getByRole('textbox', { name: 'Beta Label' }).attr('data-testid')).toBe('beta-input')
    expect(await result.getByLabelText('Alpha By').attr('data-testid')).toBe('alpha-by')
    expect(await result.getByRole('textbox', { name: 'Beta By' }).attr('data-testid')).toBe('beta-by')
  })

  it('associates a page-level label with a node inside a component through the flattened tree', async () => {
    const result = await render()

    expect(await result.getByLabelText('Alpha Only').attr('data-testid')).toBe('alpha-only-input')
    expect(await result.getByRole('textbox', { name: 'Alpha Only' }).attr('data-testid')).toBe('alpha-only-input')
  })

  it('includes query options in locator errors', async () => {
    const result = await render()
    const normalizer = (value: string) => value

    await expect(result.getByRole('button', { name: 'Missing', exact: false }).waitFor({ timeout: 20 }))
      .rejects
      .toThrow(/getByRole\("button", \{ name: "Missing", exact: false \}\)/u)
    await expect(result.getByText('Missing', { normalizer }).element())
      .rejects
      .toThrow(/getByText\("Missing", \{ normalizer: \[function\] \}\)/u)
    await expect(result.getByTestId('item').nth(0).getByRole('button', { name: 'Missing' }).waitFor({ timeout: 20 }))
      .rejects
      .toThrow(/getByTestId\("item"\)\.nth\(0\) -> getByRole\("button", \{ name: "Missing" \}\)/u)
  })

  it('applies text matcher options and role state filters', async () => {
    const result = await render()

    expect(await result.getByText('hello world', { normalizer: text => text.toLowerCase() }).attr('data-testid')).toBe('mixed-case')
    expect(result.screen.getByText('hello w', { exact: false }).text()).toBe('Hello World')
    expect(await result.getByText('Hello Multiline').attr('data-testid')).toBe('multiline')
    expect(await result.getByRole('checkbox', { name: 'Agree', checked: true }).attr('data-testid')).toBe('agree')
    expect(await result.getByRole('checkbox', { name: 'Agree', checked: false }).count()).toBe(0)
    expect(await result.getByRole('button', { name: 'Hidden' }).count()).toBe(0)
    expect(await result.getByRole('button', { name: 'Hidden', includeHidden: false }).count()).toBe(0)
    expect(await result.getByRole('button', { name: 'Hidden', includeHidden: true }).count()).toBe(1)
    expect(await result.getByRole('button', { name: 'Hidden', hidden: false }).count()).toBe(0)
    expect(await result.getByRole('button', { name: 'Hidden', hidden: true }).count()).toBe(1)
    expect(await result.getByRole('button', { name: 'Hidden', hidden: false, includeHidden: true }).count()).toBe(1)
    expect(await result.getByRole('button', { name: 'Nested Hidden' }).count()).toBe(0)
    expect(await result.getByRole('button', { name: 'Nested Hidden', includeHidden: true }).count()).toBe(1)
    expect(await result.getByRole('button', { name: 'Nested Hidden', hidden: true }).count()).toBe(1)
  })

  it('accepts regular expressions for test ids and exposes elements()', async () => {
    const result = await render()

    expect(await result.getByTestId(/^plain$/u).attr('data-testid')).toBe('plain')
    expect(await result.getByTestId(/^item$/u).elements()).toHaveLength(6)
    expect(await result.getByTestId('missing').elements()).toEqual([])
    expect(await result.getByTestId('item').nth(1).elements()).toHaveLength(1)
  })

  it('waits for a single element through findElement()', async () => {
    const result = await render()

    const plain = await result.getByTestId('plain').findElement()
    expect(plain.getAttribute('data-testid')).toBe('plain')
    await expect(result.getByTestId('missing').findElement({ timeout: 20 })).rejects.toThrow(/Timed out after 20ms/u)
    await expect(result.getByTestId('item').findElement({ timeout: 20 })).rejects.toThrow(/Found 6 elements/u)

    const first = await result.getByTestId('item').findElement({ strict: false, timeout: 20 })
    expect(first.getAttribute('data-index')).toBe('0')
  })

  it('refreshes the logical snapshot before element() and elements() reads', async () => {
    const result = await render()

    await result.page.setData({ count: 42 })
    expect(result.screen.getByTestId('plain-text').text()).toBe('Plain 0')
    expect((await result.getByTestId('plain-text').element()).textContent).toBe('Plain 42')

    await result.page.setData({ count: 7 })
    const [plainText] = await result.getByTestId('plain-text').elements()
    expect(plainText?.textContent).toBe('Plain 7')

    const started = Date.now()
    await expect(result.getByTestId('missing').element()).rejects.toThrow(/Unable to find a single element for getByTestId\("missing"\)/u)
    expect(Date.now() - started).toBeLessThan(1_000)
    await expect(result.getByTestId('item').element()).rejects.toThrow(/requires a single target/u)
  })

  it('waits for text() and attr() readers and rejects ambiguous reads', async () => {
    const result = await render()

    // 未出现时读取不立即失败；节点出现后同一读取完成。
    const pending = result.getByTestId('popup').getByText('Popup').text()
    await result.page.setData({ popupOpen: true })
    await expect(pending).resolves.toBe('Popup')

    expect(await result.getByTestId('open').attr('data-testid')).toBe('open')
    await expect(result.getByTestId('item').text()).rejects.toThrow(/requires a single target/u)
  })

  it('exposes Vue Test Utils style read helpers on nodes', async () => {
    const result = await render()
    const card = result.screen.getByTestId('card')
    const plain = result.screen.getByTestId('plain')

    expect(card.classes()).toEqual(['card', 'primary'])
    expect(card.classes('primary')).toBe(true)
    expect(card.classes('missing')).toBe(false)
    expect(plain.text()).toBe(plain.textContent)
    expect(plain.exists()).toBe(plain.isConnected)
    expect(plain.exists()).toBe(true)
  })

  it('seeds storage and observes the session before the first page onLoad', async () => {
    const projectPath = createFixture()
    tempDirs.push(projectPath)
    const order: string[] = []
    const project = createTestProject({
      artifact: { projectPath },
      configureSession: (session) => {
        order.push('configured')
        session.callWxMethod('setStorageSync', 'seed', 'hello')
      },
      onSessionCreated: (session) => {
        order.push('created')
        expect(typeof session.send).toBe('function')
      },
    })
    cleanups.push(() => project.close())

    const result = await project.renderPage('/pages/kitchen/index')

    expect(order).toEqual(['created', 'configured'])
    expect(result.screen.getByText('Seeded hello')).toBeDefined()
  })

  it('reads the initial properties through props() and keeps them symmetric with setProps()', async () => {
    const projectPath = createFixture()
    tempDirs.push(projectPath)
    const project = createTestProject({ artifact: { projectPath } })
    cleanups.push(() => project.close())

    const result: MiniProgramComponentRenderResult = await project.renderComponent('components/emitter/index')
    expect(result.props()).toEqual({})
    expect(result.props('value')).toBeUndefined()
    await result.setProps({ value: 3 })
    expect(result.props()).toEqual({ value: 3 })
    expect(result.props('value')).toBe(3)
  })

  it('returns the same locator surface from component rendering', async () => {
    const projectPath = createFixture()
    tempDirs.push(projectPath)
    const project = createTestProject({ artifact: { projectPath } })
    cleanups.push(() => project.close())

    const result: MiniProgramComponentRenderResult = await project.renderComponent('components/emitter/index', { events: ['ping'] })
    const surface: MiniProgramRenderResult = result
    expect(await surface.getByTestId('emit').count()).toBe(1)
    await surface.getByTestId('emit').click()
    expect(result.emitted('ping')).toEqual([{ value: 7 }])
    expect(result.emitted()).toEqual({ ping: [{ value: 7 }] })
  })
})
