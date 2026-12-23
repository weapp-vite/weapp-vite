import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { readCiToolchain, supportedNodeMajors } from '../../.github/scripts/ci-toolchain.mjs'
import { consumerEntryPackages, createConsumerArtifact, resolveConsumerBuilderNodeMajor, verifyConsumerArtifact } from './manifest.mjs'

const packConsumerTarballs = vi.hoisted(() => vi.fn())
const environment = vi.hoisted(() => ({ nodeVersion: '24.22.1' }))

vi.mock('../../packages/weapp-vite/scripts/consumerTarballs.mjs', () => ({ packConsumerTarballs }))
vi.mock('node:process', async (importOriginal) => {
  const original = await importOriginal()
  return {
    default: {
      ...original.default,
      versions: {
        ...original.default.versions,
        get node() { return environment.nodeVersion },
      },
    },
  }
})

afterEach(() => {
  environment.nodeVersion = '24.22.1'
  vi.resetAllMocks()
})

it('binds every candidate archive to the builder identity and detects tampering', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'consumer-artifact-'))
  try {
    const identity = { commit: 'a'.repeat(40), os: process.platform, arch: process.arch, builderNodeMajor: resolveConsumerBuilderNodeMajor('previous'), packageManager: 'pnpm', lockfileHash: 'digest' }
    const expectedPackages = { 'weapp-vite': '1', 'wevu': '1', '@weapp-vite/react': '1' }
    await writeFile(path.join(directory, 'consumer-tarballs.json'), JSON.stringify({ schemaVersion: 1, packages: { 'weapp-vite': { file: 'vite.tgz', version: '1' }, 'wevu': { file: 'wevu.tgz', version: '1' }, '@weapp-vite/react': { file: 'react.tgz', version: '1' } } }))
    await writeFile(path.join(directory, 'vite.tgz'), 'candidate')
    await writeFile(path.join(directory, 'wevu.tgz'), 'runtime')
    await writeFile(path.join(directory, 'react.tgz'), 'react')
    await createConsumerArtifact(directory, directory, { pack: false, identity, expectedPackages })
    await expect(verifyConsumerArtifact(directory, directory, identity, expectedPackages)).resolves.toMatchObject({ identity })
    await expect(verifyConsumerArtifact(directory, directory, { ...identity, commit: 'b'.repeat(40) }, expectedPackages)).rejects.toThrow('identity')
    await expect(verifyConsumerArtifact(directory, directory, identity, { ...expectedPackages, missing: '1' })).rejects.toThrow('closure')
    await expect(verifyConsumerArtifact(directory, directory, identity, { ...expectedPackages, wevu: '2' })).rejects.toThrow('closure')
    await writeFile(path.join(directory, 'vite.tgz'), 'changed')
    await expect(verifyConsumerArtifact(directory, directory, identity, expectedPackages)).rejects.toThrow('content')
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
})

it.each([['previous', '24.22.1'], ['latest', '26.13.1']])('packs every declared consumer entry package on the frozen %s line before validating the closure', async (line, nodeVersion) => {
  environment.nodeVersion = nodeVersion
  const root = await mkdtemp(path.join(os.tmpdir(), 'consumer-artifact-pack-'))
  try {
    const identity = { commit: 'a'.repeat(40), os: process.platform, arch: process.arch, builderNodeMajor: resolveConsumerBuilderNodeMajor(line), packageManager: 'pnpm', lockfileHash: 'digest' }
    const expectedPackages = { 'weapp-vite': '1', 'wevu': '1', '@weapp-vite/react': '1' }
    packConsumerTarballs.mockImplementationOnce(async (_root, directory, entries) => {
      expect(entries).toEqual(consumerEntryPackages)
      await writeFile(path.join(directory, 'consumer-tarballs.json'), JSON.stringify({ schemaVersion: 1, packages: {
        'weapp-vite': { file: 'vite.tgz', version: '1' },
        'wevu': { file: 'wevu.tgz', version: '1' },
        '@weapp-vite/react': { file: 'react.tgz', version: '1' },
      } }))
      await Promise.all(['vite.tgz', 'wevu.tgz', 'react.tgz'].map(file => writeFile(path.join(directory, file), file)))
    })
    await createConsumerArtifact(root, root, { identity, expectedPackages, line })
    expect(packConsumerTarballs).toHaveBeenCalledWith(root, root, consumerEntryPackages)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('maps configured builder support lines from the frozen policy', () => {
  const supportedMajors = supportedNodeMajors(readCiToolchain())
  expect(resolveConsumerBuilderNodeMajor('previous')).toBe(String(supportedMajors.at(-2)))
  expect(resolveConsumerBuilderNodeMajor('latest')).toBe(String(supportedMajors.at(-1)))
  expect(() => resolveConsumerBuilderNodeMajor('default')).toThrow('Unsupported consumer builder Node line')
})

it.each([
  ['previous', '22.23.4'],
  ['previous', '26.13.1'],
  ['latest', '24.22.1'],
  ['latest', '22.23.4'],
])('rejects packing on Node %s line with Node %s before creating archives', async (line, nodeVersion) => {
  environment.nodeVersion = nodeVersion
  await expect(createConsumerArtifact('unused-root', 'unused-output', { line })).rejects.toThrow(`Consumer artifacts must be built on Node ${resolveConsumerBuilderNodeMajor(line)}`)
  expect(packConsumerTarballs).not.toHaveBeenCalled()
})
