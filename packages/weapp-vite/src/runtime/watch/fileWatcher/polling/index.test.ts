import type { FileWatcher, FileWatchOptions, FileWatchTargets } from '../types'
import { mkdir, mkdtemp, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it } from 'vitest'
import { createPollingFileWatcher } from './index'
import { createScanner } from './scan'

const config = { inlineConfig: { server: { watch: { interval: 10 } } } } as never
const roots: string[] = []
const watchers: FileWatcher[] = []

async function createRoot() {
  const root = await mkdtemp(path.join(tmpdir(), 'weapp-polling-watch-'))
  roots.push(root)
  return root
}

async function put(root: string, file: string, content = 'initial') {
  const absolute = path.join(root, file)
  await mkdir(path.dirname(absolute), { recursive: true })
  await writeFile(absolute, content)
  return absolute
}

function start(targets: FileWatchTargets, options: FileWatchOptions = {}) {
  const batches: FileWatchChangeBatch[] = []
  const watcher = createPollingFileWatcher(config, targets, {
    persistent: true,
    ignoreInitial: true,
    ...options,
  })
  watcher.onChange((batch) => {
    batches.push(batch)
  })
  watchers.push(watcher)
  return {
    watcher,
    batches,
    changes: () => batches.flat(),
    close: () => watcher.close(),
  }
}

type FileWatchChangeBatch = Awaited<ReturnType<Parameters<FileWatcher['onChange']>[0]>>[number][]

async function waitForChange(check: () => boolean, timeout = 4000) {
  await expect.poll(check, { timeout, interval: 20 }).toBe(true)
}

async function quiet(ms = 150) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

afterEach(async () => {
  await Promise.allSettled(watchers.splice(0).map(watcher => watcher.close()))
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('polling file watcher', () => {
  it('publishes initial creates only when ignoreInitial is false', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const first = await put(root, 'src/a.txt')
    const second = await put(root, 'src/sub/b.txt')

    const initial = start(source, { ignoreInitial: false })
    expect(await initial.watcher.ready).toBe('ready')
    const initialFiles = initial.changes().filter(change => change.kind === 'file')
    expect(initialFiles.map(change => change.file).sort()).toEqual([first, second].sort())
    expect(initial.changes().every(change => change.event === 'create' && change.initial === true)).toBe(true)
    await initial.close()

    const silent = start(source)
    expect(await silent.watcher.ready).toBe('ready')
    await quiet()
    expect(silent.changes()).toEqual([])

    await writeFile(first, 'changed-after-ready')
    await waitForChange(() => silent.changes().some(change => change.file === first && change.event === 'update'))
  })

  it('detects create, update and delete after the initial scan', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    await put(root, 'src/existing.txt')
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')

    const created = await put(root, 'src/created.txt', 'one')
    await waitForChange(() => watcher.changes().some(change => change.file === created && change.event === 'create'))

    await writeFile(created, 'content-longer-than-before')
    await waitForChange(() => watcher.changes().some(change => change.file === created && change.event === 'update'))

    await unlink(created)
    await waitForChange(() => watcher.changes().some(change => change.file === created && change.event === 'delete'))
  })

  it('prunes ignored paths and applies the depth limit', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const kept = await put(root, 'src/keep.txt')
    const nested = await put(root, 'src/nested/keep.txt')
    const ignoredLog = await put(root, 'src/skip.log')
    const ignoredModules = await put(root, 'src/node_modules/dependency.txt')
    const tooDeep = await put(root, 'src/nested/deep/file.txt')
    let sawFileStats = false
    let sawStatsTimestamp = false
    const watcher = start(source, {
      ignoreInitial: false,
      depth: 1,
      ignored(file, stats) {
        sawFileStats ||= stats?.isFile?.() === true
        sawStatsTimestamp ||= typeof stats?.mtimeMs === 'number'
        return file.endsWith('.log') || file.split(/\//).includes('node_modules')
      },
    })
    expect(await watcher.watcher.ready).toBe('ready')
    const files = watcher.changes().filter(change => change.kind === 'file').map(change => change.file)
    expect(files).toContain(kept)
    expect(files).toContain(nested)
    expect(files).not.toContain(ignoredLog)
    expect(files).not.toContain(ignoredModules)
    expect(files).not.toContain(tooDeep)
    expect(sawFileStats).toBe(true)
    expect(sawStatsTimestamp).toBe(true)
  })

  it('discovers a missing target without reporting unrelated siblings', async () => {
    const root = await createRoot()
    const unrelated = await put(root, 'other.txt')
    const target = path.join(root, '.env')
    const watcher = start(target)
    expect(await watcher.watcher.ready).toBe('ready')
    await quiet()
    expect(watcher.changes()).toEqual([])

    await writeFile(unrelated, 'unrelated-change')
    await quiet()
    expect(watcher.changes().some(change => change.file === unrelated)).toBe(false)

    await writeFile(target, 'MODE=test')
    await waitForChange(() => watcher.changes().some(change => change.file === target && change.event === 'create'))
  })

  it('baselines dynamic targets and stops watching replaced ones', async () => {
    const root = await createRoot()
    const firstTarget = path.join(root, 'first')
    const secondTarget = path.join(root, 'second')
    const firstFile = await put(root, 'first/a.txt')
    const secondFile = await put(root, 'second/b.txt')
    const watcher = start(firstTarget)
    expect(await watcher.watcher.ready).toBe('ready')

    expect(await watcher.watcher.add(secondTarget)).toBe('ready')
    await quiet()
    expect(watcher.changes().some(change => change.file === secondFile)).toBe(false)

    await writeFile(secondFile, 'second-updated')
    await waitForChange(() => watcher.changes().some(change => change.file === secondFile && change.event === 'update'))
    const secondUpdates = watcher.changes().filter(change => change.file === secondFile && change.event === 'update').length

    expect(await watcher.watcher.updateTargets([firstTarget])).toBe('ready')
    await writeFile(secondFile, 'second-updated-again-and-longer')
    await quiet()
    expect(watcher.changes().filter(change => change.file === secondFile && change.event === 'update')).toHaveLength(secondUpdates)

    await writeFile(firstFile, 'first-updated')
    await waitForChange(() => watcher.changes().some(change => change.file === firstFile && change.event === 'update'))

    expect(await watcher.watcher.updateTargets([])).toBe('ready')
    const firstUpdates = watcher.changes().filter(change => change.file === firstFile && change.event === 'update').length
    await writeFile(firstFile, 'first-updated-again-and-longer')
    await quiet()
    expect(watcher.changes().filter(change => change.file === firstFile && change.event === 'update')).toHaveLength(firstUpdates)
  })

  it('coalesces rapid writes inside the stability window', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/rapid.txt', 'zero')
    const watcher = start(source, { stability: { threshold: 80, interval: 5 } })
    expect(await watcher.watcher.ready).toBe('ready')

    await writeFile(file, 'one')
    await writeFile(file, 'two')
    await waitForChange(() => watcher.changes().some(change => change.file === file && change.event === 'update'))
    await quiet(300)
    expect(watcher.changes().filter(change => change.file === file && change.event === 'update')).toHaveLength(1)
  })

  it('recovers a missing nested directory target while pruning sibling branches', async () => {
    const root = await createRoot()
    await put(root, 'other/sibling.txt')
    await put(root, 'missing/other.txt')
    await put(root, 'missing/otherdir/file.txt')
    const target = path.join(root, 'missing/nested')
    const watcher = start(target)
    expect(await watcher.watcher.ready).toBe('ready')
    await quiet()
    expect(watcher.changes()).toEqual([])

    const created = await put(root, 'missing/nested/page.txt', 'page')
    await waitForChange(() => watcher.changes().some(change => change.file === created && change.event === 'create'))
    expect(watcher.changes().some(change => change.file.includes('sibling'))).toBe(false)
  })

  it('drops a transient create removed inside the stability window', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    await mkdir(source, { recursive: true })
    const watcher = start(source, { stability: { threshold: 150, interval: 5 } })
    expect(await watcher.watcher.ready).toBe('ready')

    const transient = await put(root, 'src/transient.txt')
    await quiet(40)
    await unlink(transient)
    await quiet(300)
    expect(watcher.changes().some(change => change.file === transient)).toBe(false)
  })

  it('unsubscribes listeners and rejects target updates after close', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/a.txt')
    const changes: number[] = []
    const errors: unknown[] = []
    const watcher = createPollingFileWatcher(config, source, { persistent: true, ignoreInitial: true })
    watchers.push(watcher)
    const releaseChanges = watcher.onChange(batch => changes.push(batch.length))
    const releaseErrors = watcher.onError(error => errors.push(error))
    expect(await watcher.ready).toBe('ready')
    releaseChanges()
    releaseErrors()
    await writeFile(file, 'after-unsubscribe')
    await quiet(120)
    expect(changes).toEqual([])
    expect(errors).toEqual([])

    await watcher.close()
    expect(await watcher.add(source)).toBe('closed')
    expect(await watcher.updateTargets([source])).toBe('closed')
  })

  it('keeps a pending change when a new target is added inside the window', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const extra = path.join(root, 'extra')
    const file = await put(root, 'src/a.txt', 'one')
    await mkdir(extra)
    const watcher = start(source, { stability: { threshold: 20, interval: 30 } })
    expect(await watcher.watcher.ready).toBe('ready')

    await writeFile(file, 'two-after-ready')
    expect(await watcher.watcher.add(extra)).toBe('ready')
    await waitForChange(() => watcher.changes().some(change => change.file === file && change.event === 'update'))
  })

  it('keeps a pending change when targets are replaced with the same root', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/a.txt', 'one')
    const watcher = start(source, { stability: { threshold: 20, interval: 30 } })
    expect(await watcher.watcher.ready).toBe('ready')

    await writeFile(file, 'two-after-ready')
    expect(await watcher.watcher.updateTargets([source])).toBe('ready')
    await waitForChange(() => watcher.changes().some(change => change.file === file && change.event === 'update'))
  })

  it('skips symlink cycles instead of duplicating their subtree', async () => {
    const root = await createRoot()
    const nested = path.join(root, 'a')
    await mkdir(nested)
    try {
      await symlink(root, path.join(nested, 'loop'), process.platform === 'win32' ? 'junction' : 'dir')
    }
    catch {
      return
    }
    const scan = createScanner({}, () => [root])
    const result = await scan()
    expect(result.size).toBe(2)
    expect([...result.keys()].some(file => file.includes(`${path.sep}loop`))).toBe(false)
  })

  it('normalizes atomic replacement into one update', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/entry.txt', 'before')
    const watcher = start(source, { stability: { threshold: 30, interval: 20 } })
    expect(await watcher.watcher.ready).toBe('ready')

    const temporary = path.join(source, 'entry.tmp')
    await writeFile(temporary, 'atomic-save')
    await rename(temporary, file)
    await waitForChange(() => watcher.changes().some(change => change.file === file && change.event === 'update'))
    await quiet(200)
    expect(watcher.changes().filter(change => change.file === file)).toHaveLength(1)
  })

  it('reports file and directory topology for rename and directory recovery', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const page = await put(root, 'src/page.txt', 'page')
    const moved = path.join(source, 'moved.txt')
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')

    await rename(page, moved)
    await waitForChange(() => watcher.changes().some(change => change.file === page && change.event === 'delete'))
    await waitForChange(() => watcher.changes().some(change => change.file === moved && change.event === 'create'))

    const directory = path.join(source, 'nested')
    const nested = await put(root, 'src/nested/child.txt', 'child')
    await waitForChange(() => watcher.changes().some(change => change.file === nested && change.event === 'create'))

    await rm(directory, { recursive: true })
    await waitForChange(() => watcher.changes().some(change => change.file === nested && change.event === 'delete'))
    await waitForChange(() => watcher.changes().some(change => change.file === directory && change.event === 'delete' && change.kind === 'directory'))

    await put(root, 'src/nested/restored.txt', 'restored')
    await waitForChange(() => watcher.changes().some(change => change.file === path.join(directory, 'restored.txt') && change.event === 'create'))
  })

  it('scans a wide directory through the bounded FS window', async () => {
    const root = await createRoot()
    await mkdir(path.join(root, 'src'), { recursive: true })
    await Promise.all(Array.from({ length: 48 }, (_, index) => writeFile(path.join(root, 'src', `f${index}.txt`), String(index))))
    const scan = createScanner({}, () => [path.join(root, 'src')])
    const result = await scan()
    expect([...result.values()].filter(entry => entry.kind === 'file')).toHaveLength(48)
  })

  it('coalesces repeated saves in a large tree into one final update', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    for (let directory = 0; directory < 16; directory++) {
      for (let file = 0; file < 16; file++) {
        await put(root, `src/dir-${directory}/file-${file}.txt`, 'zero')
      }
    }
    const file = path.join(source, 'dir-0/file-0.txt')
    const watcher = start(source, { stability: { threshold: 80, interval: 10 } })
    expect(await watcher.watcher.ready).toBe('ready')

    for (let version = 1; version <= 8; version++) {
      await writeFile(file, `version-${version}`)
      await new Promise(resolve => setTimeout(resolve, 15))
    }
    await waitForChange(() => watcher.changes().some(change => change.file === file && change.event === 'update'), 8000)
    await quiet(300)
    expect(watcher.changes().filter(change => change.file === file && change.event === 'update')).toHaveLength(1)
  })

  it('prunes pending changes when their target is removed', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/pending.txt', 'zero')
    const watcher = start(source, { stability: { threshold: 120, interval: 10 } })
    expect(await watcher.watcher.ready).toBe('ready')
    await writeFile(file, 'pending-change')
    await quiet(40)
    expect(await watcher.watcher.updateTargets([])).toBe('ready')
    await quiet(300)
    expect(watcher.changes().some(change => change.file === file)).toBe(false)
  })

  it('unrefs the polling timer when persistent is false', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    await put(root, 'src/a.txt')
    const watcher = createPollingFileWatcher(config, source, { ignoreInitial: true, persistent: false })
    watchers.push(watcher)
    expect(await watcher.ready).toBe('ready')
    await watcher.close()
  })

  it('settles a queued add as closed when closed before reseeding', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const extra = path.join(root, 'extra')
    await mkdir(extra)
    await put(root, 'src/a.txt')
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')
    const adding = watcher.watcher.add(extra)
    const closing = watcher.watcher.close()
    await expect(adding).resolves.toBe('closed')
    await closing
  })

  it('closes idempotently and settles pending readiness as closed', async () => {
    const root = await createRoot()
    const source = path.join(root, 'src')
    const file = await put(root, 'src/a.txt')
    const watcher = start(source)
    const firstClose = watcher.watcher.close()
    expect(watcher.watcher.close()).toBe(firstClose)
    expect(await watcher.watcher.ready).toBe('closed')
    await firstClose

    await writeFile(file, 'after-close')
    await quiet()
    expect(watcher.changes()).toEqual([])
  })

  it('follows a symlinked directory under its logical watched path', async () => {
    const root = await createRoot()
    const outside = await createRoot()
    const source = path.join(root, 'src')
    await mkdir(source, { recursive: true })
    const outsideFile = await put(outside, 'target/file.txt')
    const linked = path.join(source, 'linked')
    try {
      await symlink(path.join(outside, 'target'), linked, process.platform === 'win32' ? 'junction' : 'dir')
    }
    catch {
      // 无符号链接权限的主机只跳过该场景，其他平台继续验证逻辑路径。
      return
    }
    try {
      await symlink(path.join(outside, 'missing-target'), path.join(source, 'dangling'), process.platform === 'win32' ? 'junction' : 'dir')
    }
    catch {}
    const watcher = start(source)
    expect(await watcher.watcher.ready).toBe('ready')

    await writeFile(outsideFile, 'through-symlink')
    await waitForChange(() => watcher.changes().some(change => change.file === path.join(linked, 'file.txt') && change.event === 'update'))
  })
})
