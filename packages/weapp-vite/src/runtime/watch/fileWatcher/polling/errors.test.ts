import type { FileWatcher } from '../types'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPollingFileWatcher } from './index'

const control = vi.hoisted(() => ({
  failReaddir: false,
  missingReaddirOnce: false,
  hold: undefined as Promise<void> | undefined,
  holdEntered: undefined as (() => void) | undefined,
  failStatOnce: undefined as string | undefined,
  forgeDirectory: undefined as string | undefined,
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    async readdir(...args: Parameters<typeof actual.readdir>) {
      if (control.hold) {
        control.holdEntered?.()
        await control.hold
      }
      if (control.missingReaddirOnce) {
        control.missingReaddirOnce = false
        const error = new Error('directory disappeared') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      }
      if (control.failReaddir) {
        const error = new Error('permission denied') as NodeJS.ErrnoException
        error.code = 'EACCES'
        throw error
      }
      const entries = await actual.readdir(...args)
      if (control.forgeDirectory && path.resolve(String(args[0])) === path.resolve(control.forgeDirectory)) {
        return [...entries, {
          name: 'special.sock',
          parentPath: String(args[0]),
          isDirectory: () => false,
          isFile: () => false,
          isSymbolicLink: () => false,
        }] as typeof entries
      }
      return entries
    },
    async stat(...args: Parameters<typeof actual.stat>) {
      if (control.failStatOnce && path.resolve(String(args[0])) === path.resolve(control.failStatOnce)) {
        control.failStatOnce = undefined
        const error = new Error('file disappeared') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      }
      return actual.stat(...args)
    },
  }
})

const config = { inlineConfig: { server: { watch: { interval: 10 } } } } as never
const roots: string[] = []
const watchers: FileWatcher[] = []

afterEach(async () => {
  control.failReaddir = false
  control.missingReaddirOnce = false
  control.hold = undefined
  control.holdEntered = undefined
  control.failStatOnce = undefined
  control.forgeDirectory = undefined
  await Promise.allSettled(watchers.splice(0).map(watcher => watcher.close()))
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function createSource() {
  const root = await mkdtemp(path.join(tmpdir(), 'weapp-polling-error-'))
  roots.push(root)
  const source = path.join(root, 'src')
  await mkdir(source, { recursive: true })
  await writeFile(path.join(source, 'entry.txt'), 'initial')
  return { root, source, file: path.join(source, 'entry.txt') }
}

function start(source: string) {
  const errors: unknown[] = []
  const batches: number[] = []
  const watcher = createPollingFileWatcher(config, source, { persistent: true, ignoreInitial: true })
  watcher.onChange(batch => batches.push(batch.length))
  watcher.onError(error => errors.push(error))
  watchers.push(watcher)
  return { watcher, errors, batches }
}

describe('polling file watcher errors', () => {
  it('rejects readiness with the original initial scan error', async () => {
    const { source } = await createSource()
    control.failReaddir = true
    const watcher = start(source)
    await expect(watcher.watcher.ready).rejects.toMatchObject({
      message: 'permission denied',
      code: 'EACCES',
    })
    expect(watcher.errors).toEqual([])
  })

  it('ignores a directory disappearing between stat and readdir', async () => {
    const { source, file } = await createSource()
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')

    control.missingReaddirOnce = true
    await new Promise(resolve => setTimeout(resolve, 120))
    expect(watcher.errors).toEqual([])

    await writeFile(file, 'kept-polling-after-missing-directory')
    await expect.poll(() => watcher.batches.length, { timeout: 4000, interval: 20 }).toBeGreaterThan(0)
  })

  it('stops after an in-flight poll when closed', async () => {
    const { source } = await createSource()
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    control.hold = release.promise
    control.holdEntered = entered.resolve
    await entered.promise
    let settled = false
    const closing = watcher.watcher.close().then(() => {
      settled = true
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    // close 是资源释放屏障：当前扫描结束前不能提前完成。
    expect(settled).toBe(false)
    release.resolve()
    control.hold = undefined
    control.holdEntered = undefined
    await closing
    await new Promise(resolve => setTimeout(resolve, 80))
    expect(watcher.batches).toEqual([])
    expect(watcher.errors).toEqual([])
  })

  it('settles a queued target update as closed when closed during its scan', async () => {
    const { root, source } = await createSource()
    const extra = path.join(root, 'extra')
    await mkdir(extra)
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    control.hold = release.promise
    control.holdEntered = entered.resolve
    const adding = watcher.watcher.add(extra)
    await entered.promise
    let settled = false
    const closing = watcher.watcher.close().then(() => {
      settled = true
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(settled).toBe(false)
    release.resolve()
    control.hold = undefined
    control.holdEntered = undefined
    await expect(adding).resolves.toBe('closed')
    await closing
    expect(settled).toBe(true)
  })

  it('waits for an in-flight initial scan before close settles', async () => {
    const { source } = await createSource()
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    control.hold = release.promise
    control.holdEntered = entered.resolve
    const watcher = start(source)
    await entered.promise
    let settled = false
    const closing = watcher.watcher.close().then(() => {
      settled = true
    })
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(settled).toBe(false)
    expect(await watcher.watcher.ready).toBe('closed')
    release.resolve()
    control.hold = undefined
    control.holdEntered = undefined
    await closing
    expect(watcher.errors).toEqual([])
    expect(watcher.batches).toEqual([])
  })

  it('drains a failing initial scan during close without an unhandled rejection', async () => {
    const { source } = await createSource()
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    control.hold = release.promise
    control.holdEntered = entered.resolve
    control.failReaddir = true
    const watcher = start(source)
    await entered.promise
    const rejections: unknown[] = []
    const onUnhandled = (error: unknown) => rejections.push(error)
    process.on('unhandledRejection', onUnhandled)
    try {
      const closing = watcher.watcher.close()
      expect(await watcher.watcher.ready).toBe('closed')
      release.resolve()
      control.hold = undefined
      control.holdEntered = undefined
      await closing
      await new Promise(resolve => setTimeout(resolve, 50))
      expect(rejections).toEqual([])
    }
    finally {
      process.off('unhandledRejection', onUnhandled)
      control.failReaddir = false
    }
  })

  it('skips a file that disappears between listing and stat', async () => {
    const { source, file } = await createSource()
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')
    control.failStatOnce = file
    await new Promise(resolve => setTimeout(resolve, 120))
    expect(watcher.errors).toEqual([])
    await writeFile(file, 'recovered-after-file-race')
    await expect.poll(() => watcher.batches.length, { timeout: 4000, interval: 20 }).toBeGreaterThan(0)
  })

  it('ignores non-file non-directory directory entries', async () => {
    const { source, file } = await createSource()
    control.forgeDirectory = source
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')
    await writeFile(file, 'after-special-entry')
    await expect.poll(() => watcher.batches.length, { timeout: 4000, interval: 20 }).toBeGreaterThan(0)
    expect(watcher.errors).toEqual([])
  })

  it('reports a repeated runtime scan error once and keeps polling after recovery', async () => {
    const { source, file } = await createSource()
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')

    control.failReaddir = true
    await expect.poll(() => watcher.errors.length, { timeout: 4000, interval: 20 }).toBe(1)
    await new Promise(resolve => setTimeout(resolve, 120))
    expect(watcher.errors).toHaveLength(1)
    expect(watcher.errors[0]).toMatchObject({ message: 'permission denied', code: 'EACCES' })

    control.failReaddir = false
    await writeFile(file, 'recovered-after-scan-error')
    await expect.poll(() => watcher.batches.length, { timeout: 4000, interval: 20 }).toBeGreaterThan(0)

    // 恢复后的再次失败仍必须报告；只抑制连续失败期间的重试噪声。
    control.failReaddir = true
    await expect.poll(() => watcher.errors.length, { timeout: 4000, interval: 20 }).toBe(2)
  })
})
