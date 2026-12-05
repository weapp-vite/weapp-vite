import type { NativeChunk } from './utils/nativeFixture'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { WEAPP_VITE_INJECTED_API_IDENTIFIER } from '@weapp-core/constants'
import { describe, expect, it } from 'vitest'
import { buildFixture, createFixtureRoot, execute } from './utils/nativeFixture'

const VENDOR_PREFIX = 'weapp-vendors/request-globals-'
const SUB_PACKAGE_VENDOR_PREFIX = 'pkg/weapp-vendors/request-globals-'

async function readVendorSourceMap(root: string, vendorCode: string, vendorFileName: string) {
  const match = vendorCode.match(/\/\/[#@]\s*sourceMappingURL=(\S+)/u)
  expect(match).not.toBeNull()
  const mapFileName = path.posix.normalize(path.posix.join(path.posix.dirname(vendorFileName), match![1]))
  const mapDir = path.posix.dirname(mapFileName)
  const source = await readFile(path.join(root, 'dist', mapFileName), 'utf8')
  return {
    mapFileName,
    mapDir,
    map: JSON.parse(source) as { sources: string[] },
  }
}

/** 只按 emitted 文件的 sourceMappingURL 解析源码路径，避免用内存态掩盖发布结果。 */
async function expectSourceMapResolvesTo(root: string, mapDir: string, sources: string[], expectedSource: string) {
  expect(sources.length).toBeGreaterThan(0)
  for (const source of sources) {
    const resolved = path.resolve(root, 'dist', mapDir, source)
    await expect(readFile(resolved, 'utf8')).resolves.toBe(expectedSource)
  }
}

describe('native sub-package vendor localization', () => {
  it('emits vendor chunks used only by one sub-package inside that sub-package', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'globalThis.__mainVendorProbe = typeof atob',
        subPackagePageSource: 'globalThis.__pkgVendorProbe = typeof fetch',
      })

      const subPackageVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith(SUB_PACKAGE_VENDOR_PREFIX))
      expect(subPackageVendorFiles.length).toBeGreaterThan(0)
      // 主包页面使用的 atob 仍保留在主包 vendor，混合场景不能整批下沉。
      expect([...files.keys()].some(fileName => fileName.startsWith(VENDOR_PREFIX))).toBe(true)
      const rootVendorFilesWithFetch = [...files.entries()]
        .filter(([fileName, code]) => fileName.startsWith(VENDOR_PREFIX) && code.includes('fetch'))
        .map(([fileName]) => fileName)
      expect(rootVendorFilesWithFetch).toEqual([])

      const pkgPageCode = files.get('pkg/pages/index/index.js')
      expect(pkgPageCode).toContain(`require("../../${VENDOR_PREFIX}`)
      expect(pkgPageCode).not.toContain(`require("../../../${VENDOR_PREFIX}`)

      const pkgPageChunk = chunks.find(chunk => chunk.fileName === 'pkg/pages/index/index.js')
      expect(pkgPageChunk?.imports.some(fileName => fileName.startsWith(SUB_PACKAGE_VENDOR_PREFIX))).toBe(true)
      expect(pkgPageChunk?.imports.some(fileName => fileName.startsWith(VENDOR_PREFIX))).toBe(false)

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__mainVendorProbe).toBe('function')
      expect((executed.context as any).__pkgVendorProbe).toBe('function')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('localizes generic packaged runtime vendors consumed by one sub-package', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-generic-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const rootVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith('weapp-vendors/acme-'))
      expect(rootVendorFiles).toEqual([])
      const subPackageVendorFiles = [...files.keys()].filter(fileName => fileName.startsWith('pkg/weapp-vendors/acme-'))
      expect(subPackageVendorFiles.length).toBe(1)

      const pkgPageCode = files.get('pkg/pages/index/index.js')
      expect(pkgPageCode).toContain('require("../../weapp-vendors/acme-')
      expect(pkgPageCode).not.toContain('require("../../../weapp-vendors/acme-')

      const executed = execute(files, ['pages/index/index.js', 'pkg/pages/index/index.js'])
      expect((executed.context as any).__pkgAcmeProbe).toBe('acme-runtime')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('keeps platform api rewrite when a generic vendor is localized', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-platform-vendor-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: true,
        injectWeapi: { enabled: true, replaceWx: true },
        subPackagePlatformVendor: true,
        subPackagePageSource: `const { platform } = require('wx-probe')
          globalThis.__pkgPlatform = platform
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/wx-probe-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!
      // 下沉后仍由 generateBundle 完成平台 API 改写，不能把原始 wx 调用落盘。
      expect(vendorCode).not.toContain('wx.getSystemInfoSync')
      expect(vendorCode).toContain(`var ${WEAPP_VITE_INJECTED_API_IDENTIFIER} =`)
      expect(vendorCode).toContain(`${WEAPP_VITE_INJECTED_API_IDENTIFIER}.getSystemInfoSync()`)

      const { mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      expect(map.sources).toEqual(['../../../node_modules/wx-probe/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, 'exports.platform = wx.getSystemInfoSync().platform')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)

  it('rebases localized vendor source map sources to the sub-package directory', async () => {
    const root = await createFixtureRoot('weapp-native-subpackage-vendor-sourcemap-')
    const chunks: NativeChunk[] = []
    try {
      const files = await buildFixture(root, false, chunks, {
        appSource: 'App({})',
        normalSubPackage: true,
        pageSource: 'Page({})',
        sourceMap: true,
        stableVendor: true,
        subPackagePageSource: `import { acmeProbe } from 'acme-runtime'
          globalThis.__pkgAcmeProbe = acmeProbe
          Page({ data: {} })`,
      })

      const vendorFileName = [...files.keys()].find(fileName => fileName.startsWith('pkg/weapp-vendors/acme-runtime-'))
      expect(vendorFileName).toBeDefined()
      const vendorCode = files.get(vendorFileName!)!

      const { mapFileName, mapDir, map } = await readVendorSourceMap(root, vendorCode, vendorFileName!)
      expect(mapFileName).toBe(`${vendorFileName}.map`)
      // 原目录的 `../../` 在新目录会指向 dist/node_modules，必须整体外移一层。
      expect(map.sources).not.toContain('../../node_modules/acme-runtime/dist/index-abcdef.js')
      expect(map.sources).toEqual(['../../../node_modules/acme-runtime/dist/index-abcdef.js'])
      await expectSourceMapResolvesTo(root, mapDir, map.sources, `export const acmeProbe = 'acme-runtime'`)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 600_000)
})
