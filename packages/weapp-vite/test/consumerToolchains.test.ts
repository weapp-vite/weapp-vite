import { describe, expect, it } from 'vitest'
import { resolveConsumerToolchain } from '../scripts/consumerToolchains.mjs'

describe('published consumer toolchain selection', () => {
  const versions = {
    'vite': { vitest: '5.1.0' },
    'vite-plus': { version: '1.2.3', core: '8.3.5', vitest: '5.0.1' },
  }

  it.each(['8.3.2', '8.4.0', '^8.4.0'])('pins the verification host for published range %s', (vite) => {
    expect(resolveConsumerToolchain('vite', { name: 'weapp-vite', dependencies: { vite } }, versions)).toEqual({
      dependencies: { vite: '8.4.3', vitest: '5.1.0' },
      overrides: { vite: '8.4.3' },
    })
  })

  it('pins the transitive host for the standalone CLI via overrides', () => {
    expect(resolveConsumerToolchain('wv', { name: 'weapp-vite', dependencies: { vite: '8.4.0' } }, versions))
      .toEqual({ dependencies: {}, overrides: { vite: '8.4.3' } })
  })

  it('keeps the Vite+ launcher, core alias and override on the same paired version', () => {
    const resolved = resolveConsumerToolchain('vite-plus', { name: 'weapp-vite', dependencies: { vite: '8.4.0' } }, versions)
    expect(resolved.dependencies).toEqual({ 'vite': 'npm:@voidzero-dev/vite-plus-core@8.3.5', 'vite-plus': '1.2.3', 'vitest': '5.0.1' })
    expect(resolved.overrides).toMatchObject({ 'vite': 'npm:@voidzero-dev/vite-plus-core@8.3.5', 'vitest': '5.0.1', '@vitest/browser-preview': '5.0.1' })
    expect(Object.keys(resolved.overrides)).toHaveLength(14)
  })

  it.each([undefined, '', ' ', 'catalog:', 'workspace:*', 'file:../vite', 'npm:other-vite@8.4.0', 'latest'])('rejects unpublished or unresolved Vite declarations: %s', (vite) => {
    expect(() => resolveConsumerToolchain('vite', { name: 'weapp-vite', dependencies: { vite } }, versions))
      .toThrow('published Vite version range')
  })

  it('rejects a different candidate manifest instead of falling back to a local engine', () => {
    expect(() => resolveConsumerToolchain('vite', { name: 'another-package', dependencies: { vite: '8.4.0' } }, versions))
      .toThrow('packed weapp-vite manifest')
  })

  it('rejects unpaired Vitest and Vite+ version ranges', () => {
    const manifest = { name: 'weapp-vite', dependencies: { vite: '8.4.0' } }
    expect(() => resolveConsumerToolchain('vite', manifest, { ...versions, vite: { vitest: '^5.1.0' } }))
      .toThrow('exact paired version')
    expect(() => resolveConsumerToolchain('vite-plus', manifest, { ...versions, 'vite-plus': { version: '^1.2.3', core: '8.3.5', vitest: '5.0.1' } }))
      .toThrow('launcher must use one exact paired version')
    expect(() => resolveConsumerToolchain('vite-plus', manifest, { ...versions, 'vite-plus': { version: '1.2.3', core: '^8.3.5', vitest: '5.0.1' } }))
      .toThrow('core must use one exact paired version')
  })
})
