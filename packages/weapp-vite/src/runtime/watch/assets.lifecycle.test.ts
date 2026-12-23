import type { CompilerContext } from '../../context'
import type { FileWatchChange } from './fileWatcher'
import { setImmediate as nextTurn } from 'node:timers/promises'
import path from 'pathe'
import { beforeEach, expect, it, vi } from 'vitest'
import { watchAssetSources } from './assets'
import { createAssetSourceSession } from './assetSession'

const state = vi.hoisted(() => ({
  onChange: undefined as ((changes: FileWatchChange[]) => void) | undefined,
  onError: undefined as ((error: unknown) => void) | undefined,
  scan: vi.fn<() => Promise<string[]>>(),
  close: vi.fn<() => Promise<void>>(),
}))

vi.mock('./fileWatcher', () => ({
  createFileWatcher: () => ({
    ready: Promise.resolve('ready'),
    onChange(listener: (changes: FileWatchChange[]) => void) {
      state.onChange = listener
      return () => {}
    },
    onError(listener: (error: unknown) => void) {
      state.onError = listener
      return () => {}
    },
    close: state.close,
  }),
}))

vi.mock('../../plugins/asset/sources', () => ({
  createAssetSourcePlan: (config: CompilerContext['configService']) => ({
    roots: [config.absoluteSrcRoot],
    matchesPath: () => true,
    ignoresDirectory: () => false,
    scan: state.scan,
  }),
}))

beforeEach(() => {
  state.scan.mockReset().mockResolvedValue([])
  state.close.mockReset().mockResolvedValue()
})

it.each(['complete', 'fail'] as const)('drains a pending asset scan when backend close fails and the scan will %s', async (outcome) => {
  const root = path.resolve('asset-lifecycle-fixture')
  const src = path.join(root, 'src')
  const file = path.join(src, 'image.png')
  const closeFailure = new Error('backend unsubscribe failed')
  const scanFailure = new Error('asset scan failed')
  const scanStarted = Promise.withResolvers<void>()
  const scan = Promise.withResolvers<string[]>()
  const closeStarted = Promise.withResolvers<void>()
  const onChange = vi.fn()
  const onError = vi.fn()
  const watcher = watchAssetSources({
    cwd: root,
    absoluteSrcRoot: src,
    outDir: path.join(root, 'dist'),
    inlineConfig: {},
  } as CompilerContext['configService'], { onChange, onError })
  await watcher.ready
  state.scan.mockImplementationOnce(() => {
    scanStarted.resolve()
    return scan.promise
  })
  state.onChange!([{ event: 'update', file, kind: 'file' }])
  await scanStarted.promise
  state.close.mockImplementationOnce(async () => {
    closeStarted.resolve()
    throw closeFailure
  })
  const closing = watcher.close()
  let settled = false
  const result = closing.catch((error: unknown) => {
    settled = true
    return error
  })
  await closeStarted.promise
  await nextTurn()
  expect(settled).toBe(false)
  expect(watcher.close()).toBe(closing)
  if (outcome === 'fail') {
    scan.reject(scanFailure)
  }
  else {
    scan.resolve([file])
  }
  const failure = await result
  if (outcome === 'fail') {
    expect(failure).toBeInstanceOf(AggregateError)
    expect((failure as AggregateError).errors).toEqual(expect.arrayContaining([closeFailure, scanFailure]))
    expect((failure as AggregateError).errors).toHaveLength(2)
  }
  else {
    expect(failure).toBe(closeFailure)
  }
  expect(onChange).not.toHaveBeenCalled()
  expect(onError).not.toHaveBeenCalled()
  expect(state.close).toHaveBeenCalledOnce()
})

it('rejects watchAssetSources.close with backend errors emitted after session close settled without firing onError', async () => {
  const root = path.resolve('asset-lifecycle-late-error-fixture')
  const src = path.join(root, 'src')
  const backendClose = Promise.withResolvers<void>()
  const lateError = new Error('late backend error during slow close')
  const onChange = vi.fn()
  const onError = vi.fn()
  const watcher = watchAssetSources({
    cwd: root,
    absoluteSrcRoot: src,
    outDir: path.join(root, 'dist'),
    inlineConfig: {},
  } as CompilerContext['configService'], { onChange, onError })
  await watcher.ready
  state.close.mockImplementationOnce(() => backendClose.promise)
  const closing = watcher.close()
  // 等待 session.close() 在空闲队列下先收敛，再模拟慢速 backend close 期间上报错误。
  await nextTurn()
  state.onError!(lateError)
  backendClose.resolve()
  await expect(closing).rejects.toBe(lateError)
  expect(onError).not.toHaveBeenCalled()
})

it('forwards direct session.fail calls after session.close settled to onError instead of dropping them silently', async () => {
  const root = path.resolve('asset-session-post-close-fail-fixture')
  const src = path.join(root, 'src')
  const lateError = new Error('direct fail after session settled')
  const onChange = vi.fn()
  const onError = vi.fn()
  const session = createAssetSourceSession({
    cwd: root,
    absoluteSrcRoot: src,
    outDir: path.join(root, 'dist'),
    inlineConfig: {},
  } as CompilerContext['configService'], { onChange, onError })
  session.start()
  await session.ready
  await session.close()
  session.fail(lateError)
  expect(onError).toHaveBeenCalledWith(lateError)
})
