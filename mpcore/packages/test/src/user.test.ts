import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestProject } from './project'

describe('component user interactions', () => {
  const cleanups: (() => Promise<void>)[] = []

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup()
    }
  })

  async function render(route = '/pages/index/index') {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcore-user-'))
    cleanups.push(async () => fs.rmSync(root, { force: true, recursive: true }))
    const files: Record<string, string> = {
      'project.config.json': JSON.stringify({ miniprogramRoot: '.' }),
      'app.json': JSON.stringify({ pages: ['pages/index/index', 'pages/native/index'] }),
      'app.js': 'App({})',
      'pages/index/index.json': JSON.stringify({ usingComponents: { outer: '/components/outer/index' } }),
      'pages/index/index.js': `Page({
        data: { projected: 0 },
        increment() { this.setData({ projected: this.data.projected + 1 }) },
      })`,
      'pages/index/index.wxml': `<outer>
        <button data-testid="projected" bindtap="increment">Projected {{projected}}</button>
      </outer>`,
      'pages/native/index.json': JSON.stringify({}),
      'pages/native/index.js': `Page({
        data: { submitted: false, left: '', picked: '' },
        submit() { this.setData({ submitted: true }) },
        leave(event) { this.setData({ left: (event.detail && event.detail.value) || '' }) },
        pick(event) { this.setData({ picked: String(event.detail.value) }) },
      })`,
      'pages/native/index.wxml': `<form bindsubmit="submit"><button data-testid="submit" form-type="submit">Submit</button></form>
        <textarea data-testid="native-input" bindblur="leave" />
        <picker data-testid="native-choice" bindchange="pick"><text>choice</text></picker>
        <text wx:if="{{left}}">left: {{left}}</text>
        <text wx:if="{{picked}}">picked: {{picked}}</text>
        <text wx:if="{{submitted}}">submitted</text>`,
      'components/outer/index.json': JSON.stringify({
        component: true,
        usingComponents: { counter: '/components/counter/index' },
      }),
      'components/outer/index.js': 'Component({})',
      'components/outer/index.wxml': `<view>
        <counter label="first" />
        <counter label="second" />
        <slot />
      </view>`,
      'components/counter/index.json': JSON.stringify({ component: true }),
      'components/counter/index.js': `Component({
        properties: { label: String },
        data: { count: 0, value: '', visible: true },
        methods: {
          increment() { this.setData({ count: this.data.count + 1 }) },
          edit(event) { this.setData({ value: event.detail.value }) },
          remove() { this.setData({ visible: false }) },
        },
      })`,
      'components/counter/index.wxml': `<view data-testid="{{label}}">
        <button wx:if="{{visible}}" bindtap="increment">Increase</button>
        <button bindtap="remove">Remove</button>
        <input aria-label="Value" bindinput="edit" />
        <text>{{label}} count: {{count}}</text>
        <text>{{label}} value: {{value}}</text>
      </view>`,
    }
    for (const [relativePath, source] of Object.entries(files)) {
      const filePath = path.join(root, relativePath)
      fs.mkdirSync(path.dirname(filePath), { recursive: true })
      fs.writeFileSync(filePath, source)
    }
    const project = createTestProject({ artifact: { projectPath: root } })
    cleanups.push(() => project.close())
    return await project.renderPage(route)
  }

  it('interacts with the selected nested instance while page queries remain isolated', async () => {
    const { page, screen, user } = await render()
    expect(await page.$('input')).toBeNull()
    expect(await page.$$('button')).toHaveLength(1)

    const first = screen.within(screen.getByTestId('first'))
    const second = screen.within(screen.getByTestId('second'))
    await user.tap(second.getByRole('button', { name: 'Increase' }))
    expect(screen.getByText('first count: 0')).toBeDefined()
    expect(screen.getByText('second count: 1')).toBeDefined()

    await user.input(first.getByRole('textbox', { name: 'Value' }), 'edited')
    expect(screen.getByText('first value: edited')).toBeDefined()
    expect(screen.getByText('second value:')).toBeDefined()

    await user.tap(screen.getByTestId('projected'))
    expect(screen.getByText('Projected 1')).toBeDefined()
    expect(screen.getByText('second count: 1')).toBeDefined()
  })

  it('keeps native interactions working when no declared binding exists', async () => {
    const { screen, user } = await render('/pages/native/index')
    await expect(user.input(screen.getByTestId('native-input'), 'typed')).resolves.toBeUndefined()

    await user.tap(screen.getByTestId('submit'))
    expect(screen.getByText('submitted')).toBeDefined()
  })

  it('dispatches native change and blur through the user helpers', async () => {
    const { screen, user } = await render('/pages/native/index')

    await user.change(screen.getByTestId('native-choice'), '2')
    expect(screen.getByText('picked: 2')).toBeDefined()

    // 不传值时 blur 只派发事件（detail 为空），传值时处理器拿到同一个值。
    await expect(user.blur(screen.getByTestId('native-input'))).resolves.toBeUndefined()
    await user.blur(screen.getByTestId('native-input'), 'left text')
    expect(screen.getByText('left: left text')).toBeDefined()
  })

  it('rejects a removed component node without interacting with its sibling', async () => {
    const { screen, user } = await render()
    const second = screen.within(screen.getByTestId('second'))
    const removed = second.getByRole('button', { name: 'Increase' })
    await user.tap(second.getByRole('button', { name: 'Remove' }))
    await expect(user.tap(removed)).rejects.toThrow('no longer available for interaction')
    // trigger() 只按 nodeId 查找运行时句柄；已移除节点的原生句柄同样不可用。
    await expect(user.trigger(removed, 'tap')).rejects.toThrow('no longer available for interaction')
    expect(screen.getByText('first count: 0')).toBeDefined()
    expect(screen.getByText('second count: 0')).toBeDefined()
  })
})
