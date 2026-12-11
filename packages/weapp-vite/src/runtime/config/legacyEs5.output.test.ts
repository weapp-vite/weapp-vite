import type { OutputChunk } from 'rolldown'
import type { CorePluginState } from '../../plugins/core/helpers'
import { Buffer } from 'node:buffer'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import MagicString from 'magic-string'
import { rolldown } from 'rolldown'
import { describe, expect, it } from 'vitest'
import { injectAppPreludeCode } from '../../plugins/core/lifecycle/emit/appPrelude'
import { REQUEST_GLOBAL_PRELUDE_MARKER } from '../../plugins/core/lifecycle/emit/constants'
import { createLegacyEs5Plugin } from './legacyEs5'

it.each(['custom', 'indexed', 'indexed-url'])('composes ES5 script asset maps using %s', async (kind) => {
  const source = 'globalThis.before = globalThis.settings?.value ?? 7;\nglobalThis.after = 42;'
  const originalMap = new MagicString(source).generateMap({ source: 'original.ts', hires: true })
  const mapFileName = 'maps/vendor.map'
  const build = await rolldown({
    input: 'entry.js',
    plugins: [{
      name: 'script-assets',
      resolveId: id => id,
      load: () => 'export const ready = true',
      generateBundle() {
        const map = kind === 'custom'
          ? originalMap
          : {
              version: 3,
              sections: [{ offset: { line: 0, column: 0 }, ...(kind === 'indexed' ? { map: originalMap } : { url: '../parts/vendor.map' }) }],
            }
        this.emitFile({ type: 'asset', fileName: 'vendor.js', source: `${source}\n//# sourceMappingURL=${mapFileName}` })
        this.emitFile({ type: 'asset', fileName: mapFileName, source: JSON.stringify(map) })
        if (kind === 'indexed-url') {
          this.emitFile({ type: 'asset', fileName: 'parts/vendor.map', source: originalMap.toString() })
        }
      },
    }, createLegacyEs5Plugin()],
  })
  try {
    const { output } = await build.generate({ format: 'cjs' })
    const vendor = output.find(item => item.fileName === 'vendor.js')
    const mapAsset = output.find(item => item.fileName === mapFileName)
    if (vendor?.type !== 'asset' || mapAsset?.type !== 'asset') {
      throw new Error('Expected the vendor script and its external map')
    }
    const code = String(vendor.source)
    expect(code).not.toContain('?.')
    const lines = code.split('\n')
    const line = lines.findIndex(line => line.includes('globalThis.after'))
    const column = lines[line]!.indexOf('globalThis.after')
    expect(originalPositionFor(new TraceMap(String(mapAsset.source)), { line: line + 1, column }))
      .toMatchObject({ line: 2, source: kind === 'indexed-url' ? '../parts/original.ts' : 'original.ts' })
  }
  finally {
    await build.close()
  }
})

it('preserves a sourceMappingURL lookalike inside a string when lowering an asset', async () => {
  const build = await rolldown({
    input: 'entry.js',
    plugins: [{
      name: 'script-with-map-like-string',
      resolveId: id => id,
      load: () => 'export const ready = true',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'vendor.js',
          source: 'globalThis.answer = `//# sourceMappingURL=fixture.map`',
        })
      },
    }, createLegacyEs5Plugin()],
  })
  try {
    const { output } = await build.generate({ format: 'cjs', minify: true })
    const vendor = output.find(item => item.fileName === 'vendor.js')
    const host = {}
    vm.runInNewContext(vendor?.type === 'asset' ? String(vendor.source) : '', host)
    expect(host).toMatchObject({ answer: '//# sourceMappingURL=fixture.map' })
  }
  finally {
    await build.close()
  }
})

it('lowers a script asset when its indexed map references a missing section', async () => {
  const warnings: string[] = []
  const build = await rolldown({
    input: 'entry.js',
    onwarn: (warning) => { warnings.push(warning.message) },
    plugins: [{
      name: 'script-with-missing-map-section',
      resolveId: id => id,
      load: () => 'export const ready = true',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'vendor.js',
          source: 'globalThis.answer = globalThis.settings?.value ?? 42;\n//# sourceMappingURL=vendor.js.map',
        })
        this.emitFile({
          type: 'asset',
          fileName: 'vendor.js.map',
          source: JSON.stringify({ version: 3, sections: [{ offset: { line: 0, column: 0 }, url: 'missing.map' }] }),
        })
      },
    }, createLegacyEs5Plugin()],
  })
  try {
    const { output } = await build.generate({ format: 'cjs' })
    const vendor = output.find(item => item.fileName === 'vendor.js')
    expect(vendor?.type).toBe('asset')
    const code = vendor?.type === 'asset' ? String(vendor.source) : ''
    expect(code).not.toMatch(/\?\.|\?\?|sourceMappingURL=/u)
    const host = {}
    vm.runInNewContext(code, host)
    expect(host).toMatchObject({ answer: 42 })
    expect(warnings.join('\n')).toContain('无法组合 vendor.js 的 ES5 源码映射')
  }
  finally {
    await build.close()
  }
})

describe.each([false, true])('legacy ES5 final output, minify=%s', (minify) => {
  it.each([true, 'inline', 'hidden'] as const)('preserves final source maps: %s', async (sourcemap) => {
    const source = 'globalThis.result = globalThis.input?.value;'
    const build = await rolldown({
      input: 'app.js',
      plugins: [{ name: 'source', resolveId: id => id, load: () => source }, createLegacyEs5Plugin()],
    })
    try {
      const { output } = await build.generate({ format: 'cjs', sourcemap, minify })
      const chunk = output.find(item => item.type === 'chunk') as OutputChunk
      expect(chunk.code).not.toContain('?.')
      const lines = chunk.code.split('\n')
      const line = lines.findIndex(value => value.includes('globalThis.result'))
      const position = originalPositionFor(new TraceMap(chunk.map!), { line: line + 1, column: lines[line]!.indexOf('globalThis.result') })
      expect(position.source).toMatch(/app\.js$/u)
      expect(position.line).toBe(1)
      if (sourcemap === 'inline') {
        expect(chunk.code).toContain('sourceMappingURL=data:application/json')
        const payload = chunk.code.slice(chunk.code.lastIndexOf('base64,') + 'base64,'.length).trim()
        expect(JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))).toEqual(JSON.parse(JSON.stringify(chunk.map)))
      }
      else {
        const asset = output.find(item => item.type === 'asset' && item.fileName.endsWith('.map'))
        expect(asset?.type === 'asset' && JSON.parse(String(asset.source))).toEqual(JSON.parse(JSON.stringify(chunk.map)))
        expect(chunk.code.includes('sourceMappingURL=')).toBe(sourcemap !== 'hidden')
      }
    }
    finally {
      await build.close()
    }
  })

  it.each(['require', 'entry', 'inline'] as const)('lowers late web runtime and user prelude in %s mode', async (mode) => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'weapp-es5-output-'))
    const build = await rolldown({
      input: { 'app': 'app.js', 'weapp-vendors/request-globals-runtime': 'installer.js' },
      plugins: [
        createLegacyEs5Plugin(),
        {
          name: 'prelude-fixture',
          resolveId: id => id,
          load: id => id === 'installer.js'
            ? 'export const installWebRuntimeGlobals = () => ({ URL: function URL() {} });'
            : 'globalThis.result = globalThis.preludeValue;',
          generateBundle(_options, bundle) {
            const installer = 'weapp-vendors/request-globals-runtime.js'
            this.emitFile({ type: 'asset', fileName: 'fixture.json', source: '{"untouched":true}' })
            this.emitFile({ type: 'asset', fileName: 'binary.js', source: new TextEncoder().encode('globalThis.binaryPreludeValue = (() => ({ value: 42 }))()?.value;') })
            const app = bundle['app.js'] as OutputChunk
            app.code = `const runtime = require('./${installer}');\n${app.code}`
            const installers = new Map([[installer, 'installWebRuntimeGlobals']])
            injectAppPreludeCode(bundle, 'globalThis.preludeValue = ({ nested: { value: 42 } })?.nested?.value;', { enabled: true, mode }, { ctx: { scanService: { subPackageMap: new Map() } }, entriesMap: new Map() } as unknown as CorePluginState, { enabled: true, installerChunks: installers, mode: 'explicit', targets: ['URL'] }, asset => this.emitFile(asset))
          },
        },
      ],
    })
    try {
      const { output } = await build.write({ dir: directory, format: 'cjs', entryFileNames: '[name].js', minify })
      const files = new Map(await Promise.all(output.map(async item => [item.fileName, await readFile(path.join(directory, item.fileName), 'utf8')] as const)))
      for (const [name, source] of files) {
        if (name.endsWith('.js')) {
          expect(source).not.toMatch(/\?\.|=>|\b(?:const|let)\s/u)
          if (minify) {
            expect(source).not.toMatch(/\n[ \t]+\S/u)
          }
        }
      }
      expect(files.get('fixture.json')).toBe('{"untouched":true}')
      expect([...files.values()].join('\n')).toContain(REQUEST_GLOBAL_PRELUDE_MARKER)
      const context = vm.createContext({})
      const cache = new Map<string, { exports: object }>()
      const load = (name: string): object => {
        if (cache.has(name)) {
          return cache.get(name)!.exports
        }
        const module = { exports: {} }
        cache.set(name, module)
        vm.runInContext(`(function(require, exports) {${files.get(name)}\n})`, context)(
          (id: string) => load(id.replace(/^\.\//u, '')),
          module.exports,
        )
        return module.exports
      }
      load('app.js')
      vm.runInContext(files.get('binary.js')!, context)
      expect(context.result).toBe(42)
      expect(context.binaryPreludeValue).toBe(42)
      expect(typeof context.URL).toBe('function')
    }
    finally {
      await build.close()
      await rm(directory, { recursive: true, force: true })
    }
  })
})
