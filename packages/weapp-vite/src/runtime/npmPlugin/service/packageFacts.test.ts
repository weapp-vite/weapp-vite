import { beforeEach, expect, it, vi } from 'vitest'
import { resolveNpmBuildCandidateDependenciesSync, withNpmPackageFacts } from './dependencies'

const lookup = vi.hoisted(() => vi.fn())
vi.mock('local-pkg', async original => ({
  ...await original<typeof import('local-pkg')>(),
  getPackageInfoSync: lookup,
}))

const manifest = { dependencies: { ordinary: '1', mini: '1' } }
const resolve = (cwd = '/app') => resolveNpmBuildCandidateDependenciesSync({}, manifest, cwd)

beforeEach(() => {
  lookup.mockReset().mockImplementation(name => ({
    packageJson: name === 'mini' ? { miniprogram: 'dist' } : {},
  }))
})

it('isolates package classification across roots, nested merges and the next merge', () => {
  withNpmPackageFacts(() => {
    expect(resolve()).toEqual(['mini'])
    expect(resolve()).toEqual(['mini'])
    expect(lookup).toHaveBeenCalledTimes(2)
    expect(resolve('/other')).toEqual(['mini'])
    expect(lookup).toHaveBeenCalledTimes(4)
    lookup.mockReturnValue({ packageJson: {} })
    expect(withNpmPackageFacts(() => resolve())).toEqual([])
    expect(resolve()).toEqual(['mini'])
  })
  expect(withNpmPackageFacts(() => resolve())).toEqual([])
  expect(lookup).toHaveBeenCalledTimes(8)
})

it('does not retain missing packages, lookup errors or facts after a failed merge', () => {
  lookup.mockImplementationOnce(() => {
    throw new Error('missing')
  }).mockReturnValueOnce(undefined)
  expect(() => withNpmPackageFacts(() => {
    expect(resolve()).toEqual([])
    expect(resolve()).toEqual(['mini'])
    throw new Error('merge failed')
  })).toThrow('merge failed')
  lookup.mockReturnValue({ packageJson: {} })
  expect(resolve()).toEqual([])
  expect(lookup).toHaveBeenCalledTimes(6)
})
