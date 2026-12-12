import type { OutputBundle, OutputChunk } from 'rolldown'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import MagicString from 'magic-string'
import { describe, expect, it, vi } from 'vitest'
import { createChunkImporterIndex, ensureUniqueFileName, findChunkImporters, updateImporters } from './bundle'

function createChunk(fileName: string, overrides: Partial<OutputChunk> = {}): OutputChunk {
  return {
    type: 'chunk',
    fileName,
    code: '',
    name: fileName.replace(/\.js$/, '').replace(/\//g, '_'),
    modules: {},
    imports: [],
    dynamicImports: [],
    exports: [],
    isEntry: false,
    facadeModuleId: null,
    isDynamicEntry: false,
    moduleIds: [],
    map: null,
    sourcemapFileName: `${fileName}.map`,
    preliminaryFileName: fileName,
    ...overrides,
  }
}

describe('chunkStrategy bundle', () => {
  it('finds importers from imports, vite metadata and code fallback', () => {
    const bundle: OutputBundle = {
      'asset.txt': {
        type: 'asset',
        fileName: 'asset.txt',
        source: '',
      } as any,
      'pages/static.js': createChunk('pages/static.js', {
        imports: ['chunks/target.js'],
      }),
      'pages/dynamic.js': createChunk('pages/dynamic.js', {
        dynamicImports: ['chunks/target.js'],
      }),
      'pages/meta-set.js': createChunk('pages/meta-set.js', {
        viteMetadata: {
          importedChunks: new Set(['chunks/target.js']),
        } as any,
      } as any),
      'pages/meta-map.js': createChunk('pages/meta-map.js', {
        viteMetadata: {
          importedScripts: new Map([['chunks/target.js', true]]),
        } as any,
      } as any),
      'pages/meta-by-url.js': createChunk('pages/meta-by-url.js', {
        viteMetadata: {
          importedScriptsByUrl: ['chunks/target.js'],
        } as any,
      } as any),
      'pages/code.js': createChunk('pages/code.js', {
        code: `import "../chunks/target.js";`,
      }),
      'pages/miss.js': createChunk('pages/miss.js', {
        code: `import "./other.js";`,
      }),
    }

    const importers = findChunkImporters(bundle, 'chunks/target.js')
    expect(new Set(importers)).toEqual(new Set([
      'pages/static.js',
      'pages/dynamic.js',
      'pages/meta-set.js',
      'pages/meta-map.js',
      'pages/meta-by-url.js',
      'pages/code.js',
    ]))
  })

  it('reuses a chunk importer index across multiple importer lookups', () => {
    const bundle: OutputBundle = {
      'pages/home.js': createChunk('pages/home.js', {
        imports: ['chunks/a.js', 'chunks/b.js'],
      }),
      'pages/admin.js': createChunk('pages/admin.js', {
        dynamicImports: ['chunks/b.js'],
        viteMetadata: {
          importedScriptsByUrl: new Set(['chunks/c.js']),
        } as any,
      } as any),
      'pages/code.js': createChunk('pages/code.js', {
        code: `import "../chunks/c.js";`,
      }),
    }
    const index = createChunkImporterIndex(bundle)

    expect(new Set(findChunkImporters(bundle, 'chunks/a.js', index))).toEqual(new Set(['pages/home.js']))
    expect(new Set(findChunkImporters(bundle, 'chunks/b.js', index))).toEqual(new Set([
      'pages/home.js',
      'pages/admin.js',
    ]))
    expect(new Set(findChunkImporters(bundle, 'chunks/c.js', index))).toEqual(new Set([
      'pages/admin.js',
      'pages/code.js',
    ]))
  })

  it('does not treat target chunk itself as an importer when fallback specifier is "./"', () => {
    const target = 'weapp_shared_virtual/subpackages_item+subpackages_user/common.js'
    const bundle: OutputBundle = {
      [target]: createChunk(target, {
        code: 'const runtime = require("../../rolldown-runtime.js");',
      }),
      'subpackages/item/index.js': createChunk('subpackages/item/index.js', {
        imports: [target],
      }),
      'subpackages/user/index.js': createChunk('subpackages/user/index.js', {
        imports: [target],
      }),
    }

    const importers = findChunkImporters(bundle, target)
    expect(new Set(importers)).toEqual(new Set([
      'subpackages/item/index.js',
      'subpackages/user/index.js',
    ]))
  })

  it('ensures unique file name with and without directory segment', () => {
    const bundle: OutputBundle = {
      'a.js': createChunk('a.js'),
      'a.1.js': createChunk('a.1.js'),
      'chunks/a.js': createChunk('chunks/a.js'),
      'chunks/a.1.js': createChunk('chunks/a.1.js'),
    }

    expect(ensureUniqueFileName(bundle, 'missing.js')).toBe('missing.js')
    expect(ensureUniqueFileName(bundle, 'a.js')).toBe('a.2.js')
    expect(ensureUniqueFileName(bundle, 'chunks/a.js')).toBe('chunks/a.2.js')
  })

  it('updates importer code, arrays and vite metadata in multiple shapes', () => {
    const homeChunk = createChunk('pages/home.js', {
      code: `import "../chunks/shared.js";`,
      imports: ['chunks/shared.js', 'chunks/keep.js'],
      dynamicImports: ['chunks/lazy.js'],
      viteMetadata: {
        importedChunks: new Set(['chunks/shared.js']),
        importedScripts: ['chunks/external.js'],
      } as any,
    } as any)
    ;(homeChunk as any).implicitlyLoadedBefore = ['chunks/shared.js']
    ;(homeChunk as any).referencedFiles = ['chunks/ref.js']

    const adminChunk = createChunk('pages/admin.js', {
      imports: ['chunks/keep.js'],
      dynamicImports: undefined as any,
      viteMetadata: {
        importedChunks: new Map([['chunks/shared.js', { note: 'kept' }]]),
        importedScripts: new Map([['chunks/other.js', { note: 'untouched' }]]),
      } as any,
    } as any)

    const sameChunk = createChunk('pages/same.js', {
      code: `import "../chunks/shared.js";`,
      imports: ['chunks/shared.js'],
    })

    const bundle: OutputBundle = {
      'pages/home.js': homeChunk,
      'pages/admin.js': adminChunk,
      'pages/same.js': sameChunk,
      'asset.txt': {
        type: 'asset',
        fileName: 'asset.txt',
        source: '',
      } as any,
    }

    updateImporters(
      bundle,
      new Map([
        ['pages/home.js', 'chunks/shared.1.js'],
        ['pages/admin.js', 'chunks/shared.1.js'],
        ['pages/same.js', 'chunks/shared.js'],
        ['asset.txt', 'chunks/shared.1.js'],
        ['pages/missing.js', 'chunks/shared.1.js'],
      ]),
      'chunks/shared.js',
    )

    expect(homeChunk.code).toContain('../chunks/shared.1.js')
    expect(homeChunk.imports).toEqual(['chunks/shared.1.js', 'chunks/keep.js'])
    expect(homeChunk.dynamicImports).toEqual(['chunks/lazy.js'])
    expect((homeChunk as any).implicitlyLoadedBefore).toEqual(['chunks/shared.1.js'])
    expect((homeChunk as any).referencedFiles).toEqual(['chunks/ref.js'])
    expect((homeChunk as any).viteMetadata.importedChunks).toEqual(new Set(['chunks/shared.1.js']))
    expect((homeChunk as any).viteMetadata.importedScripts).toEqual(['chunks/external.js'])

    const adminMetaMap = (adminChunk as any).viteMetadata.importedChunks as Map<string, any>
    expect(Array.from(adminMetaMap.keys())).toEqual(['chunks/shared.1.js'])
    expect(adminMetaMap.get('chunks/shared.1.js')).toEqual({ note: 'kept' })
    expect(Array.from((adminChunk as any).viteMetadata.importedScripts.entries())).toEqual([
      ['chunks/other.js', { note: 'untouched' }],
    ])
    expect(adminChunk.dynamicImports).toEqual([])

    expect(sameChunk.code).toContain('../chunks/shared.js')
    expect(sameChunk.imports).toEqual(['chunks/shared.js'])
    expect(sameChunk.dynamicImports).toEqual([])
  })

  it('rewrites runtime calls without changing data or importer mappings', () => {
    const source = 'src/pages/home.ts'
    const code = [
      'const dep = require("../chunks/shared.js"); Page({})',
      'exports.label = "../chunks/shared.js";',
      'exports.backup = "../chunks/shared.js.backup";',
      String.raw`exports.escaped = "../chunks/sh\x61red.js";`,
      '// require("../chunks/shared.js")',
      'function local(require) { require("../chunks/shared.js"); require.async("../chunks/shared.js"); }',
      'loader.require("../chunks/shared.js");',
      'require[method]("../chunks/shared.js");',
    ].join('\n')
    const importerChunk = createChunk('pages/home.js', {
      code,
      imports: ['chunks/shared.js'],
      map: new MagicString(code).generateMap({
        hires: true,
        includeContent: true,
        source,
      }) as any,
    })
    const bundle: OutputBundle = {
      'pages/home.js': importerChunk,
      'chunks/shared.js': createChunk('chunks/shared.js'),
      'chunks/shared.copy.js': createChunk('chunks/shared.copy.js'),
    }

    updateImporters(
      bundle,
      new Map([['pages/home.js', 'chunks/shared.copy.js']]),
      'chunks/shared.js',
    )

    const generatedIndex = importerChunk.code.indexOf('Page({})')
    const generatedPrefix = importerChunk.code.slice(0, generatedIndex)
    const generatedLines = generatedPrefix.split('\n')
    const originalPosition = originalPositionFor(new TraceMap(importerChunk.map as any), {
      column: generatedLines[generatedLines.length - 1]?.length ?? 0,
      line: generatedLines.length,
    })
    expect(importerChunk.code).toBe(code.replace(
      'const dep = require("../chunks/shared.js")',
      'const dep = require("../chunks/shared.copy.js")',
    ))
    expect(originalPosition).toMatchObject({
      source,
      line: 1,
      column: code.indexOf('Page({})'),
    })
  })

  it('does not retarget a bare dependency in a chunk with only a matching metadata edge', () => {
    const code = 'const dependency = require("common.js"); exports.label = "./common.js";'
    const importer = createChunk('pkg/page.js', { code, imports: ['pkg/common.js'] })
    const bundle: OutputBundle = { 'pkg/page.js': importer }
    updateImporters(bundle, new Map([['pkg/page.js', 'pkg/common.copy.js']]), 'pkg/common.js')
    expect(importer.code).toBe(code)
    expect(importer.imports).toEqual(['pkg/common.copy.js'])
  })

  it('keeps a reused importer index in sync after importer updates', () => {
    const bundle: OutputBundle = {
      'pages/home.js': createChunk('pages/home.js', {
        imports: ['chunks/shared.js'],
      }),
      'pages/admin.js': createChunk('pages/admin.js', {
        viteMetadata: {
          importedScriptsByUrl: new Set(['chunks/shared.js']),
        } as any,
      } as any),
      'chunks/shared.js': createChunk('chunks/shared.js'),
      'chunks/shared.copy.js': createChunk('chunks/shared.copy.js'),
    }
    const index = createChunkImporterIndex(bundle)

    updateImporters(
      bundle,
      new Map([
        ['pages/home.js', 'chunks/shared.copy.js'],
        ['pages/admin.js', 'chunks/shared.copy.js'],
      ]),
      'chunks/shared.js',
      index,
    )

    expect(findChunkImporters(bundle, 'chunks/shared.js', index)).toEqual([])
    expect(new Set(findChunkImporters(bundle, 'chunks/shared.copy.js', index))).toEqual(new Set([
      'pages/home.js',
      'pages/admin.js',
    ]))
  })

  it('does not add unrelated importer index edges when importer code is unchanged', () => {
    const bundle: OutputBundle = {
      'pages/home.js': createChunk('pages/home.js', {
        imports: ['chunks/keep.js'],
        code: 'const keep = require("../chunks/keep.js")',
      }),
      'chunks/keep.js': createChunk('chunks/keep.js'),
      'chunks/shared.js': createChunk('chunks/shared.js'),
      'chunks/shared.copy.js': createChunk('chunks/shared.copy.js'),
    }
    const index = createChunkImporterIndex(bundle)

    updateImporters(
      bundle,
      new Map([
        ['pages/home.js', 'chunks/shared.copy.js'],
      ]),
      'chunks/shared.js',
      index,
    )

    expect(findChunkImporters(bundle, 'chunks/shared.copy.js', index)).toEqual([])
    expect(findChunkImporters(bundle, 'chunks/keep.js', index)).toEqual(['pages/home.js'])
  })

  it('does not parse importer code that lacks the moved literal', () => {
    // 不可解析的产物不应因与本次搬迁无关的引用者更新而中止构建。
    const importerChunk = createChunk('pages/home.js', {
      code: 'const =',
      imports: ['chunks/shared.js'],
    })
    const bundle: OutputBundle = {
      'pages/home.js': importerChunk,
      'chunks/shared.js': createChunk('chunks/shared.js'),
      'chunks/shared.copy.js': createChunk('chunks/shared.copy.js'),
    }

    expect(() => updateImporters(
      bundle,
      new Map([['pages/home.js', 'chunks/shared.copy.js']]),
      'chunks/shared.js',
    )).not.toThrow()

    expect(importerChunk.code).toBe('const =')
    expect(importerChunk.imports).toEqual(['chunks/shared.copy.js'])
  })

  it('indexes code-based importers without relying on per-target fallback scans', async () => {
    vi.resetModules()
    vi.doMock('./utils', () => ({
      containsImportSpecifier: () => true,
      createRelativeImport: () => '',
      replaceAll: (source: string) => source,
    }))

    try {
      const { findChunkImporters: findChunkImportersWithMock } = await import('./bundle')
      const bundle: OutputBundle = {
        'pages/a.js': createChunk('pages/a.js', {
          code: 'import "../chunks/target.js";',
        }),
      }

      expect(findChunkImportersWithMock(bundle, 'chunks/target.js')).toEqual(['pages/a.js'])
    }
    finally {
      vi.doUnmock('./utils')
      vi.resetModules()
    }
  })

  it('keeps code-only importers in sync for ESM and escaped CommonJS specifiers', () => {
    const home = createChunk('pages/home.js', {
      code: 'import "../chunks/shared.js"; export { value } from "../chunks/shared.js";',
    })
    const admin = createChunk('pages/admin.js', {
      code: String.raw`const label = "📦"; import( /* load */ "../chunks/sh\x61red.js"); require.async("../chunks/sh\x61red.js");`,
    })
    const bundle: OutputBundle = {
      'pages/home.js': home,
      'pages/admin.js': admin,
      'pages/ordinary.js': createChunk('pages/ordinary.js', {
        code: `export const text = 'require("../chunks/shared.js")'; // import "../chunks/shared.js"
function local(require) { return require("../chunks/shared.js"); }`,
      }),
      'chunks/shared.js': createChunk('chunks/shared.js'),
      'chunks/shared.copy.js': createChunk('chunks/shared.copy.js'),
    }
    const index = createChunkImporterIndex(bundle)

    expect(new Set(findChunkImporters(bundle, 'chunks/shared.js', index))).toEqual(new Set([
      'pages/home.js',
      'pages/admin.js',
    ]))

    updateImporters(
      bundle,
      new Map([
        ['pages/home.js', 'chunks/shared.copy.js'],
        ['pages/admin.js', 'chunks/shared.copy.js'],
      ]),
      'chunks/shared.js',
      index,
    )

    expect(home.code).toBe('import "../chunks/shared.copy.js"; export { value } from "../chunks/shared.copy.js";')
    expect(admin.code).toBe('const label = "📦"; import( /* load */ "../chunks/shared.copy.js"); require.async("../chunks/shared.copy.js");')
    expect(home.imports).toEqual(['chunks/shared.copy.js'])
    expect(home.dynamicImports).toEqual([])
    expect(admin.imports).toEqual([])
    expect(admin.dynamicImports).toEqual(['chunks/shared.copy.js'])
    expect(findChunkImporters(bundle, 'chunks/shared.js', index)).toEqual([])
    expect(new Set(findChunkImporters(bundle, 'chunks/shared.copy.js', index))).toEqual(new Set([
      'pages/home.js',
      'pages/admin.js',
    ]))
  })

  it('ensures unique name through filename-only branch when parsed dir is empty', async () => {
    vi.resetModules()
    vi.doMock('pathe', () => ({
      posix: {
        parse: () => ({ dir: '', name: 'entry', ext: '.js' }),
        join: (dir: string, file: string) => `${dir}/${file}`,
      },
    }))

    try {
      const { ensureUniqueFileName: ensureUniqueFileNameWithMock } = await import('./bundle')
      const bundle: OutputBundle = {
        'entry.js': createChunk('entry.js'),
        'entry.1.js': createChunk('entry.1.js'),
      }
      expect(ensureUniqueFileNameWithMock(bundle, 'entry.js')).toBe('entry.2.js')
    }
    finally {
      vi.doUnmock('pathe')
      vi.resetModules()
    }
  })
})
