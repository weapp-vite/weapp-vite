import type { EncodedSourceMapLike } from '../../utils/sourcemap'
import { describe, expect, it } from 'vitest'
import { rebaseSourceMapLocation, rebaseSourceMapLocationAny } from './sourcemap'

function createMap(sources: string[], overrides: Partial<EncodedSourceMapLike> = {}): EncodedSourceMapLike {
  return {
    version: 3,
    names: [],
    sources,
    mappings: 'AAAA',
    ...overrides,
  }
}

describe('rebaseSourceMapLocation', () => {
  it('returns the original map when there is nothing to rebase', () => {
    expect(rebaseSourceMapLocation(null, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')).toBeNull()

    const emptySources = createMap([])
    expect(rebaseSourceMapLocation(emptySources, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')).toBe(emptySources)

    const sameDirectory = createMap(['../../node_modules/acme/index.js'])
    expect(rebaseSourceMapLocation(sameDirectory, 'weapp-vendors/acme.js', 'weapp-vendors/other.js')).toBe(sameDirectory)
  })

  it('moves relative sources together with the localized map', () => {
    const map = createMap([
      '../../node_modules/acme-runtime/dist/index-abcdef.js',
      'src/local.ts',
    ])

    const rebased = rebaseSourceMapLocation(map, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')

    expect(rebased?.sources).toEqual([
      '../../../node_modules/acme-runtime/dist/index-abcdef.js',
      '../../weapp-vendors/src/local.ts',
    ])
    expect(map.sources).toEqual([
      '../../node_modules/acme-runtime/dist/index-abcdef.js',
      'src/local.ts',
    ])
  })

  it('keeps absolute and protocol sources untouched', () => {
    const sources = [
      '/workspace/src/index.ts',
      'webpack:///src/index.ts',
      'node:fs',
      'data:text/plain,source',
    ]
    const rebased = rebaseSourceMapLocation(createMap(sources), 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')

    expect(rebased?.sources).toEqual(sources)
  })

  it('rebases a relative sourceRoot instead of rewriting its sources', () => {
    const map = createMap(['a.ts', '../shared/b.ts'], { sourceRoot: '../src' })

    const rebased = rebaseSourceMapLocation(map, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')

    expect(rebased).not.toBe(map)
    expect(rebased?.sourceRoot).toBe('../../src')
    expect(rebased?.sources).toEqual(['a.ts', '../shared/b.ts'])
  })

  it('keeps a sourceRoot that is not a relative path', () => {
    const map = createMap(['a.ts'], { sourceRoot: 'webpack:///src' })

    expect(rebaseSourceMapLocation(map, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')).toBe(map)
  })
})

describe('rebaseSourceMapLocationAny', () => {
  it('rebases each section map of an indexed source map', () => {
    const firstSectionMap = createMap(['../../node_modules/acme/a.js'])
    const sectioned = {
      version: 3,
      file: 'acme.js',
      sections: [
        { offset: { line: 0, column: 0 }, map: firstSectionMap },
        { offset: { line: 10, column: 0 }, url: 'acme-part.js.map' },
        { offset: { line: 20, column: 0 }, map: createMap(['src/local.ts']) },
        { offset: { line: 30, column: 0 }, url: '/maps/acme-part.js.map' },
        { offset: { line: 40, column: 0 }, url: 'https://cdn.example.com/acme-part.js.map' },
      ],
    }

    const rebased = rebaseSourceMapLocationAny(
      sectioned,
      'weapp-vendors/acme.js',
      'pkg/weapp-vendors/acme.js',
    ) as typeof sectioned

    expect(rebased.sections[0].map?.sources).toEqual(['../../../node_modules/acme/a.js'])
    // 相对 url 以 `.map` 所在目录为基准，搬迁后需要按同一目录差值重算。
    expect(rebased.sections[1]).toEqual({ offset: { line: 10, column: 0 }, url: '../../weapp-vendors/acme-part.js.map' })
    expect(rebased.sections[2].map?.sources).toEqual(['../../weapp-vendors/src/local.ts'])
    expect(rebased.sections[3]).toEqual({ offset: { line: 30, column: 0 }, url: '/maps/acme-part.js.map' })
    expect(rebased.sections[4]).toEqual({ offset: { line: 40, column: 0 }, url: 'https://cdn.example.com/acme-part.js.map' })
    expect(firstSectionMap.sources).toEqual(['../../node_modules/acme/a.js'])
  })

  it('rebases a flat map and passes through values without a map', () => {
    const flat = createMap(['src/local.ts'])

    expect(rebaseSourceMapLocationAny(flat, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js'))
      .toMatchObject({ sources: ['../../weapp-vendors/src/local.ts'] })
    expect(rebaseSourceMapLocationAny(null, 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')).toBeNull()
    expect(rebaseSourceMapLocationAny('not a map', 'weapp-vendors/acme.js', 'pkg/weapp-vendors/acme.js')).toBeNull()
  })
})
