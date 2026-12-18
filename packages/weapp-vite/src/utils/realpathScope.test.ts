import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { beginBuildRealpathCache, invalidateBuildRealpath, resolveRealpath, withRealpathScope } from './realpathScope'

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

  it('reuses build-scoped realpath reads across async boundaries with idempotent nested releases and invalidation', async () => {
    const root = fixture()
    const first = path.join(root, 'first')
    const second = path.join(root, 'second')
    const link = path.join(root, 'link')
    const missing = path.join(root, 'missing.txt')
    mkdirSync(first)
    mkdirSync(second)
    symlinkSync(first, link, 'junction')
    const native = vi.spyOn(realpathSync, 'native')

    const releaseOuter = beginBuildRealpathCache()
    const releaseInner = beginBuildRealpathCache()
    try {
      const initial = withRealpathScope(() => resolveRealpath(link))
      await Promise.resolve()
      expect(resolveRealpath(link)).toBe(initial)
      expect(native).toHaveBeenCalledTimes(1)

      // 失败结果不缓存，后续创建文件可立即解析成功。
      expect(() => resolveRealpath(missing)).toThrow()
      writeFileSync(missing, 'created')
      expect(resolveRealpath(missing)).toBe(realpathSync.native(missing))

      // 重复调用同一个释放回调必须幂等，不能提前释放外层构建作用域。
      releaseInner()
      releaseInner()
      expect(resolveRealpath(link)).toBe(initial)

      // 软链改指并触发失效后应立即可见新目标。
      unlinkSync(link)
      symlinkSync(second, link, 'junction')
      invalidateBuildRealpath()
      expect(resolveRealpath(link)).toBe(realpathSync.native(second))
    }
    finally {
      releaseInner()
      releaseOuter()
      releaseOuter()
    }

    const callsBefore = native.mock.calls.length
    resolveRealpath(link)
    expect(native.mock.calls.length).toBe(callsBefore + 1)
  })
})
