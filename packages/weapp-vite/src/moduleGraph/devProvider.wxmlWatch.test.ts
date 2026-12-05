import type { Plugin } from 'vite'
import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { createRuntimeState } from '../runtime/runtimeState'
import { beginWxmlDependencies } from '../wxml/processing/dependencies'
import { createDevModuleGraphProvider } from './devProvider'
import { createModuleGraphService } from './service'

const { createServerMock } = vi.hoisted(() => ({
  createServerMock: vi.fn(),
}))

vi.mock('vite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vite')>()
  return { ...actual, createServer: createServerMock }
})

it('registers external WXML inputs on the host watcher and releases only its listener', async () => {
  const hostWatcher = Object.assign(new EventEmitter(), {
    add: vi.fn(),
    unwatch: vi.fn(),
    getWatched: vi.fn(() => ({})),
    options: {},
  })
  const server = {
    config: { root: '/project', server: { watch: {} }, experimental: {}, logger: { error: vi.fn() } },
    watcher: hostWatcher,
    moduleGraph: {},
    close: vi.fn(async () => {}),
  }
  createServerMock.mockResolvedValue(server)
  const runtimeState = createRuntimeState()
  const dependency = '/external/transform-rules.json'
  const lateDependency = '/external/late-rules.json'
  const unrelated = vi.fn()
  runtimeState.wxmlProcessing.listeners.add(unrelated)
  const onChange = vi.fn()
  const ctx = {
    moduleGraphService: createModuleGraphService(),
    runtimeState,
    configService: { cwd: '/project', outDir: '/project/dist' },
  } as any
  const initial = beginWxmlDependencies(ctx, 'main', false)
  initial.template('initial.wxml')(dependency)
  initial.commit()
  const provider = await createDevModuleGraphProvider(ctx, {}, onChange)
  try {
    expect(hostWatcher.add).toHaveBeenCalledWith(['/external'])
    expect(runtimeState.wxmlProcessing.listeners.size).toBe(2)
    hostWatcher.emit('all', 'change', dependency)
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ event: 'update', file: dependency })
    const plugin = createServerMock.mock.calls[0]![0].plugins[0] as Plugin
    const read = vi.fn(async () => '{}')
    await (plugin.hotUpdate as any).call({ environment: { name: 'client' } }, { type: 'update', file: dependency, read })
    expect(read).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledOnce()
    const replacement = beginWxmlDependencies(ctx, 'main', false)
    replacement.template('late.wxml')(lateDependency)
    replacement.commit()
    hostWatcher.emit('all', 'change', dependency)
    hostWatcher.emit('all', 'add', lateDependency)
    expect(onChange.mock.calls.map(([change]) => change)).toEqual([
      { event: 'update', file: dependency },
      { event: 'create', file: lateDependency },
    ])
    // 同一根外父目录只注册一次；根内文件不进入宿主补充目标。
    expect(hostWatcher.add.mock.calls.map(([targets]) => targets)).toEqual([['/external']])
  }
  finally {
    await provider.close()
  }
  await provider.close()
  expect(runtimeState.wxmlProcessing.listeners).toEqual(new Set([unrelated]))
  expect(hostWatcher.unwatch).toHaveBeenCalledWith(['/external'])
  expect(server.close).toHaveBeenCalledOnce()
  hostWatcher.emit('all', 'change', lateDependency)
  expect(onChange).toHaveBeenCalledTimes(2)
})
