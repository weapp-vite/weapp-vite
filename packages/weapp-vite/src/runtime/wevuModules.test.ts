import { describe, expect, it } from 'vitest'
import {
  isWevuOwnedModuleId,
  isWevuStableVendorFileName,
  resolveWevuPreservedModulePath,
  resolveWevuRuntimeModuleFamily,
  resolveWevuRuntimeModuleId,
  resolveWevuRuntimeModuleIdFromStableVendorFileName,
  resolveWevuStableVendorFileName,
} from './wevuModules'

describe('wevu module identity', () => {
  it('recognizes workspace source and preserved package modules', () => {
    expect(resolveWevuRuntimeModuleId(
      '/project/packages-runtime/wevu/src/internal-runtime.ts',
    )).toBe('wevu/internal-runtime')
    expect(resolveWevuRuntimeModuleId(
      '/project/node_modules/.pnpm/wevu@1.0.0/node_modules/wevu/dist/dev/internal-reactivity.mjs',
    )).toBe('wevu/internal-reactivity')
    expect(resolveWevuRuntimeModuleFamily(
      '/project/packages-runtime/wevu/dist/runtime/app.mjs',
    )).toBe('runtime')
    expect(resolveWevuRuntimeModuleFamily(
      'C:\\project\\node_modules\\wevu\\dist\\dev\\runtime\\template.mjs?import',
    )).toBe('template')
    expect(resolveWevuRuntimeModuleFamily(
      '/project/node_modules/wevu/dist/router/createRouter.mjs',
    )).toBe('router')
  })

  it.each([
    'jsx-runtime',
    'weapp/jsx-runtime',
    'alipay/jsx-runtime',
    'tt/jsx-runtime',
    'miniprogram/jsx-runtime',
  ])('does not classify the type-only %s entry as runtime code', (modulePath) => {
    const bareId = `wevu/${modulePath}`
    const sourceId = `/project/packages-runtime/wevu/src/${modulePath}.ts`
    const distId = `/project/node_modules/wevu/dist/${modulePath}.mjs`

    expect(resolveWevuRuntimeModuleFamily(bareId)).toBeUndefined()
    expect(resolveWevuRuntimeModuleFamily(sourceId)).toBeUndefined()
    expect(resolveWevuRuntimeModuleFamily(distId)).toBeUndefined()
    expect(resolveWevuStableVendorFileName(sourceId)).toBeUndefined()
    expect(resolveWevuStableVendorFileName(distId)).toBeUndefined()
  })

  it('keeps legacy hashed chunks on the legacy resolver path', () => {
    expect(resolveWevuPreservedModulePath(
      '/project/node_modules/wevu/dist/dev/watch-B46crqgs.mjs',
    )).toBeUndefined()
    expect(resolveWevuRuntimeModuleFamily(
      '/project/node_modules/wevu/dist/ref-Cs1oSrNU.mjs',
    )).toBeUndefined()
    expect(resolveWevuRuntimeModuleFamily(
      '/project/node_modules/wevu/dist/watch-abcdefgh.mjs',
    )).toBeUndefined()
    expect(resolveWevuRuntimeModuleFamily(
      '/project/node_modules/wevu/dist/internal-template.mjs',
    )).toBe('template')
  })

  it('recognizes hashed wevu ownership without claiming adjacent packages', () => {
    expect(isWevuOwnedModuleId('wevu')).toBe(true)
    expect(isWevuOwnedModuleId('wevu/router')).toBe(true)
    expect(isWevuOwnedModuleId('/project/node_modules/wevu')).toBe(true)
    expect(isWevuOwnedModuleId('/project/node_modules/wevu-extra/dist/index.mjs')).toBe(false)
    expect(isWevuOwnedModuleId(
      '/project/node_modules/wevu/dist/runtime-BD3I133J.mjs',
    )).toBe(true)
    expect(isWevuOwnedModuleId(
      '/project/node_modules/.pnpm/wevu@6.25.1/node_modules/wevu/dist/dev/watch-B46crqgs.mjs',
    )).toBe(true)
    expect(isWevuOwnedModuleId(
      '/project/packages-runtime/wevu/dist/src-BD3I133J.mjs',
    )).toBe(true)
    expect(isWevuOwnedModuleId(
      '/project/node_modules/.pnpm/@wevu+web-apis@1.0.0/node_modules/@wevu/web-apis/dist/index.mjs',
    )).toBe(false)
    expect(isWevuOwnedModuleId(
      '/project/node_modules/.pnpm/dayjs@1.11.23/node_modules/dayjs/dayjs.min.js',
    )).toBe(false)
    expect(isWevuOwnedModuleId(
      '/project/node_modules/wevu/node_modules/dayjs/index.js',
    )).toBe(false)
    expect(isWevuOwnedModuleId(
      '/project/packages-runtime/wevu/node_modules/dayjs/index.js',
    )).toBe(false)
  })

  it('resolves installed wevu from its own root inside a workspace package', () => {
    const id = '/repo/packages-runtime/wevu/node_modules/wevu/dist/index.mjs'
    expect(isWevuOwnedModuleId(id)).toBe(true)
    expect(resolveWevuPreservedModulePath(id)).toBe('index')
    expect(resolveWevuRuntimeModuleId(id)).toBe('wevu')
    expect(resolveWevuStableVendorFileName(id)).toBe('weapp-vendors/wevu-runtime.js')
    expect(resolveWevuRuntimeModuleId(
      '/repo/packages-runtime/wevu/src/node_modules/wevu/dist/dev/api.mjs?import',
    )).toBe('wevu/api')
  })

  it('ignores non-wevu packages whose paths contain /wevu/dist/', () => {
    const externalIds = [
      '/project/node_modules/@scope/wevu/dist/index.mjs',
      '/project/node_modules/.pnpm/@scope+wevu@1.0.0/node_modules/@scope/wevu/dist/api.mjs',
      '/workspace/packages/wevu/dist/runtime.mjs',
      '/repo/node_modules/@scope/pkg/packages-runtime/wevu/dist/index.mjs',
      '/repo/node_modules/@scope/pkg/packages-runtime/wevu/src/internal-runtime.ts',
      '/repo/packages-runtime/wevu/node_modules/@scope/wevu/dist/index.mjs',
    ]
    for (const id of externalIds) {
      expect(isWevuOwnedModuleId(id)).toBe(false)
      expect(resolveWevuPreservedModulePath(id)).toBeUndefined()
      expect(resolveWevuRuntimeModuleId(id)).toBeUndefined()
      expect(resolveWevuRuntimeModuleFamily(id)).toBeUndefined()
      expect(resolveWevuStableVendorFileName(id)).toBeUndefined()
    }
  })

  it('returns stable vendor names for every preserved module family', () => {
    expect(resolveWevuStableVendorFileName(
      '/project/node_modules/wevu/dist/dev/internal-runtime.mjs',
    )).toBe('weapp-vendors/wevu-runtime.js')
    expect(resolveWevuStableVendorFileName(
      '/project/packages-runtime/wevu/src/reactivity/watch.ts',
    )).toBe('weapp-vendors/wevu-reactivity.js')
    expect(isWevuStableVendorFileName('weapp-vendors/wevu-template.js')).toBe(true)
    expect(isWevuStableVendorFileName('common.js')).toBe(false)
    expect(resolveWevuRuntimeModuleIdFromStableVendorFileName(
      'weapp-vendors/wevu-runtime.js',
    )).toBe('wevu/internal-runtime')
    expect(resolveWevuRuntimeModuleIdFromStableVendorFileName(
      'weapp-vendors/wevu-reactivity.js',
    )).toBe('wevu/internal-reactivity')
    expect(resolveWevuRuntimeModuleIdFromStableVendorFileName('common.js')).toBeUndefined()
  })
})
