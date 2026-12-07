import type { CompilerContext } from '@/context'
import os from 'node:os'
import { fs as fsExtra } from '@weapp-core/shared/fs'
import path from 'pathe'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import logger from '@/logger'
import * as invalidateEntryModule from '@/plugins/utils/invalidateEntry'
import { createRuntimeState } from '@/runtime/runtimeState'
import { createMockFileWatcher } from '../helpers/mockFileWatcher'

const fileWatcherState = vi.hoisted(() => ({ watch: vi.fn() }))

vi.mock('@/runtime/watch/fileWatcher', async importOriginal => ({
  ...await importOriginal<typeof import('@/runtime/watch/fileWatcher')>(),
  createFileWatcher: fileWatcherState.watch,
}))

const { watch: createFileWatcherMock } = fileWatcherState
let watcherMock: ReturnType<typeof createMockFileWatcher>

const originalNodeEnv = process.env.NODE_ENV
const originalVitest = process.env.VITEST

function createContext(rootDir: string): CompilerContext {
  const runtimeState = createRuntimeState()
  return {
    runtimeState,
    configService: {
      isDev: true,
      absoluteSrcRoot: rootDir,
      relativeCwd(target: string) {
        const relative = path.relative(rootDir, target).replace(/\\/g, '/')
        return relative || '.'
      },
    },
  } as unknown as CompilerContext
}

describe('ensureSidecarWatcher logging', () => {
  beforeEach(() => {
    watcherMock = createMockFileWatcher()
    createFileWatcherMock.mockReset().mockReturnValue(watcherMock)
    process.env.NODE_ENV = 'development'
    delete process.env.VITEST
  })

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv
    if (originalVitest === undefined) {
      delete process.env.VITEST
    }
    else {
      process.env.VITEST = originalVitest
    }
  })

  it('logs add, change and unlink events', async () => {
    const rootDir = await fsExtra.mkdtemp(path.join(os.tmpdir(), 'sidecar-logs-'))
    const ctx = createContext(rootDir)
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {})
    const invalidateSpy = vi.spyOn(invalidateEntryModule, 'invalidateEntryForSidecar').mockResolvedValue()

    try {
      invalidateEntryModule.ensureSidecarWatcher(ctx, rootDir)
      expect(createFileWatcherMock).toHaveBeenCalledTimes(1)

      const targetPath = path.join(rootDir, 'foo.wxss')

      infoSpy.mockClear()
      watcherMock.send({ event: 'create', file: targetPath, kind: 'file' })
      expect(infoSpy).toHaveBeenCalledWith('[watch:create] foo.wxss')

      infoSpy.mockClear()
      watcherMock.send({ event: 'update', file: targetPath, kind: 'file' })
      expect(infoSpy).toHaveBeenCalledWith('[watch:update] foo.wxss')

      infoSpy.mockClear()
      watcherMock.send({ event: 'delete', file: targetPath, kind: 'file' })
      expect(infoSpy).toHaveBeenCalledWith('[watch:delete] foo.wxss')
    }
    finally {
      await Promise.all([...ctx.runtimeState.watcher.sidecarWatcherMap.values()].map(sidecar => sidecar.close()))
      infoSpy.mockRestore()
      invalidateSpy.mockRestore()
      await fsExtra.remove(rootDir)
    }
  })

  it('logs physical rename notifications', async () => {
    const rootDir = await fsExtra.mkdtemp(path.join(os.tmpdir(), 'sidecar-rename-'))
    const ctx = createContext(rootDir)
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {})
    try {
      invalidateEntryModule.ensureSidecarWatcher(ctx, rootDir)

      const targetPath = path.join(rootDir, 'foo.wxss')
      infoSpy.mockClear()
      watcherMock.send({ event: 'create', file: targetPath, kind: 'file', source: 'rename' })
      await Promise.resolve()
      expect(infoSpy).toHaveBeenCalledWith('[watch:rename->create] foo.wxss')

      infoSpy.mockClear()
      watcherMock.send({ event: 'delete', file: targetPath, kind: 'file', source: 'rename' })
      await Promise.resolve()
      expect(infoSpy).toHaveBeenCalledWith('[watch:rename->delete] foo.wxss')
    }
    finally {
      await Promise.all([...ctx.runtimeState.watcher.sidecarWatcherMap.values()].map(sidecar => sidecar.close()))
      infoSpy.mockRestore()
      await fsExtra.remove(rootDir)
    }
  })
})
