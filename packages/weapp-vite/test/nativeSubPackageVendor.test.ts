import type { NativeChunk } from './utils/nativeFixture'
import { rm } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { buildFixture, createFixtureRoot, execute } from './utils/nativeFixture'

const VENDOR_PREFIX = 'weapp-vendors/request-globals-'
const SUB_PACKAGE_VENDOR_PREFIX = 'pkg/weapp-vendors/request-globals-'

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
})
