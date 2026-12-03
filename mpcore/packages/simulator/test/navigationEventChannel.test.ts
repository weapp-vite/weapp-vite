import type { HeadlessWx, HeadlessWxEmptyEventChannel, HeadlessWxEventChannel, HeadlessWxNavigateToSuccessResult } from '../src/host'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createBrowserHeadlessSession, createBrowserVirtualFiles } from '../src/browser'
import { createHeadlessSession } from '../src/runtime'
import { launch } from '../src/testing'
import { cleanupTempDirs } from './helpers'
import { navigationEventChannelFiles } from './helpers/navigationEventChannel'

const directories: string[] = []
afterEach(() => cleanupTempDirs(directories))

function createProject(files: Array<[string, string]>) {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcore-navigation-event-channel-'))
  directories.push(projectPath)
  fs.writeFileSync(path.join(projectPath, 'project.config.json'), '{"miniprogramRoot":"."}')
  for (const [name, source] of files) {
    const file = path.join(projectPath, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, source)
  }
  return projectPath
}

it('isolates the two same-route destinations and keeps the retained opener after returning', async () => {
  const program = await launch({ projectPath: createProject(navigationEventChannelFiles) })
  try {
    const home = (await program.currentPage())!
    await (await home.$('#open'))!.tap()
    const first = (await program.waitForCurrentPage('/pages/detail/index'))!
    expect(first.query).toEqual({ level: 'one' })
    await expect.poll(() => first.data('message')).toBe('A to B')
    expect(await home.data('sender')).toBe('connected')

    await (await first.$('#next'))!.tap()
    await expect.poll(async () => (await program.currentPage())?.query).toEqual({ level: 'two' })
    const second = (await program.currentPage())!
    expect(second.path).toBe(first.path)
    expect(second.pageId).not.toBe(first.pageId)
    await expect.poll(() => second.data('message')).toBe('B to C')

    await (await second.$('#back'))!.tap()
    await expect.poll(async () => (await program.currentPage())?.pageId).toBe(first.pageId)
    expect(await first.data('reply')).toBe('two')
    expect(await home.data('reply')).toBe('none')

    await (await first.$('#back'))!.tap()
    expect((await program.waitForCurrentPage('/pages/home/index'))?.pageId).toBe(home.pageId)
    expect(await home.data('reply')).toBe('one')
    expect(await first.data('reply')).toBe('two')
  }
  finally {
    await program.close()
  }
})

function createListenerSession(provider: 'node' | 'browser') {
  const files: Array<[string, string]> = [
    ['app.json', JSON.stringify({
      pages: ['pages/index/index', 'pages/tab/index'],
      tabBar: { list: [{ pagePath: 'pages/tab/index', text: 'Home' }] },
    })],
    ['app.js', 'App({ getWx() { return wx } })'],
    ['pages/tab/index.js', 'Page({})'],
    ['pages/tab/index.wxml', '<view/>'],
    ['pages/index/index.wxml', '<view/>'],
    ['pages/index/index.js', `Page({
      onLoad({ id }) {
        if (!id) return
        const channel = this.getOpenerEventChannel()
        if (!channel.emit) return
        getApp().inLoad = true
        channel.emit('opened', id, 1)
        getApp().inLoad = false
        channel.emit('initialValue', id, 42)
      },
      onUnload() {
        this.getOpenerEventChannel?.().emit?.('leaving', this.options.id)
        if (this.options.id && this.options.id === getApp().rejectUnload) {
          throw new Error(this.options.id + ' unload failed')
        }
      },
    })`],
  ]
  return provider === 'node'
    ? createHeadlessSession({ projectPath: createProject(files) })
    : createBrowserHeadlessSession({ files: createBrowserVirtualFiles(files) })
}

it.each(['node', 'browser'] as const)('%s delivers onLoad events to the right request and honors once and off', async (provider) => {
  const session = createListenerSession(provider)
  try {
    const root = session.reLaunch('/pages/index/index')
    const empty = root.getOpenerEventChannel()
    expect([empty.emit, empty.on, empty.once, empty.off]).toEqual([undefined, undefined, undefined, undefined])
    const wx = session.getApp()!.getWx() as HeadlessWx
    const invalid: string[] = []
    const valid: unknown[][] = []
    let success: HeadlessWxNavigateToSuccessResult | undefined
    const failed = Promise.withResolvers<void>()
    const opened = Promise.withResolvers<void>()
    wx.navigateTo({
      url: '/missing',
      events: { opened: () => invalid.push('opened') },
      success: () => invalid.push('success'),
      fail: () => invalid.push('fail'),
      complete() {
        invalid.push('complete')
        failed.resolve()
      },
    })
    wx.navigateTo({
      url: '/pages/index/index?id=accepted',
      events: { opened: (...args) => valid.push(['opened', ...args, session.getApp()!.inLoad]) },
      success(result) {
        success = result
        result.eventChannel.on('initialValue', (...args) => valid.push(['initialValue', ...args]))
        valid.push(['success'])
      },
      fail: () => valid.push(['fail']),
      complete() {
        valid.push(['complete'])
        opened.resolve()
      },
    })
    await Promise.all([failed.promise, opened.promise])
    expect(valid).toEqual([['opened', 'accepted', 1, true], ['initialValue', 'accepted', 42], ['success'], ['complete']])
    expect(success?.errMsg).toBe('navigateTo:ok')
    const sender = success!.eventChannel
    const receiver = session.getCurrentPages().at(-1)!.getOpenerEventChannel()
    if (!receiver.emit) {
      throw new Error('navigateTo target has no opener channel')
    }
    const received: unknown[][] = []
    const once: unknown[][] = []
    const removed = () => received.push(['removed'])
    sender.on('reply', (...args) => received.push(args))
    sender.once('reply', removed)
    sender.off('reply', removed)
    sender.once('reply', (...args) => once.push(args))
    receiver.emit('reply', 'first', 1)
    receiver.emit('reply', 'second', 2)
    sender.once('reply', removed)
    sender.off('reply')
    receiver.emit('reply', 'third', 3)
    session.navigateTo('/pages/index/index')
    receiver.emit('opened', 'while hidden', 4)
    session.navigateBack()
    expect(received).toEqual([['first', 1], ['second', 2]])
    expect(once).toEqual([['first', 1]])
    expect(valid.at(-1)).toEqual(['opened', 'while hidden', 4, false])
    expect(invalid).toEqual(['fail', 'complete'])

    const leaving: string[] = []
    sender.on('leaving', id => leaving.push(id))
    session.navigateBack()
    sender.emit('leaving', 'stale sender')
    receiver.emit('leaving', 'stale receiver')
    sender.on('leaving', id => leaving.push(id))
    receiver.emit('leaving', 'resubscribed')
    expect(leaving).toEqual(['accepted'])
  }
  finally {
    session.close()
  }
})

it.each(['node', 'browser'] as const)('%s closes a canceled channel even when its target stays on the stack', async (provider) => {
  const session = createListenerSession(provider)
  try {
    session.reLaunch('/pages/index/index')
    const wx = session.getApp()!.getWx() as HeadlessWx
    const callbacks: string[] = []
    let retained: HeadlessWxEventChannel | HeadlessWxEmptyEventChannel | undefined
    wx.onAppRoute(({ query }) => {
      if (query.id === 'canceled') {
        retained = session.getCurrentPages().at(-1)!.getOpenerEventChannel()
        queueMicrotask(() => session.navigateTo('/pages/index/index'))
      }
    })
    const settled = Promise.withResolvers<void>()
    wx.navigateTo({
      url: '/pages/index/index?id=canceled',
      events: { opened: id => callbacks.push(id) },
      success: () => callbacks.push('success'),
      fail: () => callbacks.push('fail'),
      complete() {
        callbacks.push('complete')
        settled.resolve()
      },
    })
    await settled.promise
    expect(session.getCurrentPages().at(-2)?.options).toEqual({ id: 'canceled' })
    retained!.emit!('opened', 'stale')
    expect(callbacks).toEqual(['canceled', 'fail', 'complete'])
  }
  finally {
    session.close()
  }
})

it.each(['node', 'browser'] as const)('%s opens the first page with wx.navigateTo and delivers its own callbacks', async (provider) => {
  const session = createListenerSession(provider)
  try {
    // 浏览器只能从 App 实例访问 wx；Node 在 App 启动前就提供 getWx。
    const wx: HeadlessWx = 'getWx' in session ? session.getWx() : session.bootstrap().getWx()
    expect(session.getCurrentPages()).toEqual([])
    const events: unknown[] = []
    const settled = Promise.withResolvers<void>()
    wx.navigateTo({
      url: '/pages/index/index?id=cold',
      events: { opened: id => events.push(['opened', id]) },
      success(result) {
        events.push(result.errMsg)
        result.eventChannel.on('initialValue', (...args) => events.push(args))
      },
      fail: error => events.push(error.message),
      complete() {
        events.push('complete')
        settled.resolve()
      },
    })
    await settled.promise
    expect(session.getCurrentPages().map(page => page.options)).toEqual([{ id: 'cold' }])
    expect(events).toEqual([['opened', 'cold'], 'navigateTo:ok', ['cold', 42], 'complete'])
  }
  finally {
    session.close()
  }
})

describe.each(['node', 'browser'] as const)('%s opener lifetime after a failed unload', (provider) => {
  it.each([
    ['navigateBack', 'top', ['middle', 'top']],
    ['reLaunch', 'middle', ['middle', 'top']],
    ['switchTab', 'top', []],
  ] as const)('%s closes only the channels whose pages were removed', async (method, rejectUnload, remaining) => {
    const session = createListenerSession(provider)
    try {
      session.reLaunch('/pages/tab/index')
      const app = session.getApp()!
      const wx = app.getWx() as HeadlessWx
      const channels: HeadlessWxEventChannel[] = []
      const replies: string[] = []
      for (const id of ['middle', 'top']) {
        const opened = Promise.withResolvers<HeadlessWxNavigateToSuccessResult>()
        wx.navigateTo({
          url: `/pages/index/index?id=${id}`,
          events: { reply: () => replies.push(id) },
          success: opened.resolve,
          fail: opened.reject,
        })
        const { eventChannel } = await opened.promise
        channels.push(eventChannel)
        eventChannel.emit('reply')
      }
      expect(replies).toEqual(['middle', 'top'])
      replies.length = 0
      app.rejectUnload = rejectUnload
      expect(() => method === 'navigateBack' ? session.navigateBack() : session[method]('/pages/tab/index'))
        .toThrow(`${rejectUnload} unload failed`)
      expect(session.getCurrentPages().map(page => page.options.id ?? page.route)).toEqual(['pages/tab/index', ...remaining])
      for (const channel of channels) {
        channel.emit('reply')
      }
      expect(replies).toEqual(remaining)
    }
    finally {
      session.getApp()!.rejectUnload = undefined
      session.close()
    }
  })
})
