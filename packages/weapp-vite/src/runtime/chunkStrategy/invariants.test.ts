import type { OutputBundle, OutputChunk } from 'rolldown'
import { describe, expect, it } from 'vitest'
import { SHARED_CHUNK_VIRTUAL_PREFIX } from './constants'
import { assertBundleInvariants, collectBundleInvariantViolations } from './invariants'

function createChunk(fileName: string, imports: string[] = []): OutputChunk {
  return {
    type: 'chunk',
    fileName,
    code: '',
    name: fileName,
    modules: {},
    imports,
    dynamicImports: [],
    exports: [],
    isEntry: false,
    facadeModuleId: null,
    isDynamicEntry: false,
    moduleIds: [],
    map: null,
    sourcemapFileName: `${fileName}.map`,
    preliminaryFileName: fileName,
  }
}

describe('chunkStrategy post-emit bundle invariants', () => {
  it('passes on a valid multi-subpackage + independent bundle', () => {
    const bundle: OutputBundle = {
      'common.js': createChunk('common.js'),
      'pages/index.js': createChunk('pages/index.js', ['common.js']),
      'pkgA/pages/a.js': createChunk('pkgA/pages/a.js', ['common.js', 'pkgA/weapp-shared/common.js']),
      'pkgA/weapp-shared/common.js': createChunk('pkgA/weapp-shared/common.js'),
      'indep/pages/i.js': createChunk('indep/pages/i.js', ['indep/helper.js']),
      'indep/helper.js': createChunk('indep/helper.js'),
      'pages/index.json': {
        type: 'asset',
        fileName: 'pages/index.json',
        name: 'pages/index.json',
        source: JSON.stringify({
          usingComponents: {
            card: '/components/card/index',
            asyncComp: '/pkgA/components/async/index',
          },
          componentPlaceholder: {
            asyncComp: 'view',
          },
        }),
      } as any,
      'components/card/index.js': createChunk('components/card/index.js'),
    }

    expect(() => assertBundleInvariants(bundle, {
      subPackageRoots: ['pkgA'],
      independentRoots: ['indep'],
      checkUsingComponents: true,
    })).not.toThrow()
  })

  it('catches missing-import-target, dangling-virtual-shared-chunk, cross-subpackage-leak, independent-subpackage-leak, and missing-using-component', () => {
    const virtualShared = `${SHARED_CHUNK_VIRTUAL_PREFIX}/pkgA+pkgB/common.js`
    const bundle: OutputBundle = {
      [virtualShared]: createChunk(virtualShared),
      'common.js': createChunk('common.js'),
      'pkgA/pages/a.js': createChunk('pkgA/pages/a.js', [virtualShared, 'pkgB/internal.js', 'missing.js']),
      'pkgB/internal.js': createChunk('pkgB/internal.js'),
      'indep/pages/i.js': createChunk('indep/pages/i.js', ['common.js']),
      'pages/home.json': {
        type: 'asset',
        fileName: 'pages/home.json',
        name: 'pages/home.json',
        source: JSON.stringify({
          usingComponents: {
            ghost: './components/ghost/index',
          },
        }),
      } as any,
    }

    const violations = collectBundleInvariantViolations(bundle, {
      subPackageRoots: ['pkgA', 'pkgB'],
      independentRoots: ['indep'],
      checkUsingComponents: true,
    })
    const codes = new Set(violations.map(v => v.code))
    expect(codes).toEqual(new Set([
      'dangling-virtual-shared-chunk',
      'cross-subpackage-leak',
      'missing-import-target',
      'independent-subpackage-leak',
      'missing-using-component',
    ]))
    expect(() => assertBundleInvariants(bundle, {
      subPackageRoots: ['pkgA', 'pkgB'],
      independentRoots: ['indep'],
      checkUsingComponents: true,
    })).toThrow(/Bundle invariant violations/)
  })
})
