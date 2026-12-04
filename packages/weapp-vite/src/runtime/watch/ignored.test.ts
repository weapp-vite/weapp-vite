import type { Stats } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { compileIgnored } from './ignored'

describe('compileIgnored', () => {
  it('anchors relative strings to cwd and includes literal descendants', () => {
    const ignored = compileIgnored(['cache', '*.generated.ts'], '/project')
    expect(ignored('/project/cache')).toBe(true)
    expect(ignored('/project/cache/nested/file.ts')).toBe(true)
    expect(ignored('/project/output.generated.ts')).toBe(true)
    expect(ignored('/another/output.generated.ts')).toBe(false)
  })

  it('keeps literal matching relative without cwd and expands non-glob descendants', () => {
    const ignored = compileIgnored(['cache', '/project/output'])
    expect(ignored('cache/file.ts')).toBe(true)
    expect(ignored('/project/cache/file.ts')).toBe(false)
    expect(ignored('/project/output/nested/file.ts')).toBe(true)
  })

  it('normalizes strings before anymatch decides which entries are negative', () => {
    const patterns = ['**/*.generated.ts', '!**/keep.generated.ts']
    const withoutCwd = compileIgnored(patterns)
    const withCwd = compileIgnored(patterns, '/project')
    expect(withoutCwd('/project/keep.generated.ts')).toBe(false)
    expect(withCwd('/project/keep.generated.ts')).toBe(true)
  })

  it('uses strict is-glob literal expansion rather than picomatch scan classification', () => {
    const ignored = compileIgnored(['/project/file?.js', '/project/{}'])
    expect(ignored('/project/fileA.js/nested')).toBe(true)
    expect(ignored('/project/{}/nested')).toBe(true)
  })

  it('preserves anymatch callback path and stats without resolving cwd or dot segments', () => {
    const matcher = vi.fn(() => false)
    const ignored = compileIgnored(matcher, '/project')
    const stats = {} as Stats
    ignored('relative//nested/../input.ts/', stats)
    expect(matcher).toHaveBeenCalledExactlyOnceWith('relative/nested/../input.ts/', stats)
  })

  it('retains native RegExp test state across calls', () => {
    const ignored = compileIgnored(/\.skip$/g, undefined)
    expect(ignored('/project/one.skip')).toBe(true)
    expect(ignored('/project/one.skip')).toBe(false)
    expect(ignored('/project/one.skip')).toBe(true)
  })
})
