import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBuildRealpathCache, resolveRealpath, withRealpathScope } from './realpathScope'

const directories: string[] = []

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'path-scope-'))
  directories.push(root)
  return root
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('synchronous path identity scope', () => {
  it('shares successful reads across nested traversals and releases on exception', () => {
    const root = fixture()
    const native = vi.spyOn(realpathSync, 'native')
    expect(() => withRealpathScope(() => {
      const first = resolveRealpath(root)
      expect(withRealpathScope(() => resolveRealpath(root))).toBe(first)
      expect(resolveRealpath(root)).toBe(first)
      expect(native).toHaveBeenCalledTimes(1)
      throw new Error('aborted traversal')
    })).toThrow('aborted traversal')
    resolveRealpath(root)
    expect(native).toHaveBeenCalledTimes(2)
  })

  it('never caches failed resolution, including creation in the same operation', () => {
    const file = path.join(fixture(), 'later.txt')
    withRealpathScope(() => {
      expect(() => resolveRealpath(file)).toThrow()
      writeFileSync(file, 'ready')
      expect(resolveRealpath(file)).toBe(realpathSync.native(file))
    })
  })

  it('observes symlink replacement between operations', () => {
    const root = fixture()
    const first = path.join(root, 'first')
    const second = path.join(root, 'second')
    const link = path.join(root, 'link')
    mkdirSync(first)
    mkdirSync(second)
    symlinkSync(first, link, 'junction')
    expect(withRealpathScope(() => resolveRealpath(link))).toBe(realpathSync.native(first))
    unlinkSync(link)
    symlinkSync(second, link, 'junction')
    expect(withRealpathScope(() => resolveRealpath(link))).toBe(realpathSync.native(second))
  })

  it('does not retain the synchronous scope during an async continuation', async () => {
    const root = fixture()
    const native = vi.spyOn(realpathSync, 'native')
    await withRealpathScope(async () => {
      resolveRealpath(root)
      await Promise.resolve()
      resolveRealpath(root)
      resolveRealpath(root)
    })
    expect(native).toHaveBeenCalledTimes(3)
  })

  it('isolates overlapping builds, ordinary reads and late continuations after close', async () => {
    const root = fixture()
    const first = path.join(root, 'first')
    const second = path.join(root, 'second')
    const link = path.join(root, 'link')
    mkdirSync(first)
    mkdirSync(second)
    symlinkSync(first, link, 'junction')
    const a = createBuildRealpathCache()
    const b = createBuildRealpathCache()
    const read = () => withRealpathScope(() => resolveRealpath(link))
    const initial = realpathSync.native(first)
    const next = realpathSync.native(second)
    const native = vi.spyOn(realpathSync, 'native')
    const resume = Promise.withResolvers<void>()
    a.begin()
    const late = a.wrap(async () => {
      expect(read()).toBe(initial)
      await Promise.resolve()
      expect(resolveRealpath(link)).toBe(initial)
      await resume.promise
      return read()
    })()
    await Promise.resolve()
    expect(a.wrap(read)()).toBe(initial)
    expect(native).toHaveBeenCalledTimes(1)
    unlinkSync(link)
    symlinkSync(second, link, 'junction')
    b.begin()
    a.wrap(() => withRealpathScope(() => {
      expect(read()).toBe(initial)
      expect(b.wrap(read)()).toBe(next)
      expect(read()).toBe(initial)
    }))()
    expect(read()).toBe(next)
    a.close()
    a.close()
    a.begin()
    resume.resolve()
    await expect(late).resolves.toBe(next)
    expect(a.wrap(read)()).toBe(next)
    expect(b.wrap(read)()).toBe(next)
    a.close()
    b.close()
  })

  it('does not cache missing files and discards previous generations', () => {
    const file = path.join(fixture(), 'created.ts')
    const cache = createBuildRealpathCache()
    const read = cache.wrap(() => resolveRealpath(file))
    cache.begin()
    expect(read).toThrow()
    writeFileSync(file, 'created')
    expect(read()).toBe(realpathSync.native(file))
    unlinkSync(file)
    cache.begin()
    expect(read).toThrow()
    cache.close()
  })
})
