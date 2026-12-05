import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readCiToolchain, validateCiToolchain } from '../.github/scripts/ci-toolchain.mjs'

describe('CI toolchain policy', () => {
  it('keeps the shared runner and runtime policy valid', () => {
    const policy = readCiToolchain()
    expect(policy.runners).toEqual({
      ubuntu: 'ubuntu-latest',
      windows: 'windows-latest',
      macos: 'macos-15',
    })
    expect(policy.nativeAddon.targets).toEqual([
      { id: 'darwin-arm64', runner: 'macos-15' },
      { id: 'darwin-x64', runner: 'macos-15-intel' },
      { id: 'linux-arm64-gnu', runner: 'ubuntu-24.04-arm' },
      { id: 'linux-x64-gnu', runner: 'ubuntu-latest' },
      { id: 'win32-arm64-msvc', runner: 'windows-11-arm' },
      { id: 'win32-x64-msvc', runner: 'windows-latest' },
    ])
    expect(policy.node.supportMajors).toEqual([24, 26])
    expect(policy.bun.matrix).toEqual(['1.4.2', 'latest'])
    expect(policy.parallel).toEqual({ default: 4, macos: 2 })
  })

  it('rejects a floating macOS label', () => {
    const policy = structuredClone(readCiToolchain())
    policy.runners.macos = 'macos-latest'
    expect(() => validateCiToolchain(policy)).toThrow('pinned runner label')
  })

  it('rejects support majors that break the positional wave order', () => {
    const policy = structuredClone(readCiToolchain())
    policy.node.supportMajors = [26, 24]
    expect(() => validateCiToolchain(policy)).toThrow('strictly ascending')
  })

  it('rejects version policy for a major that no CI wave runs', () => {
    const policy = structuredClone(readCiToolchain())
    policy.node.preferred[22] = '22.23.5'
    policy.node.minimum[22] = '22.23.4'
    expect(() => validateCiToolchain(policy)).toThrow('Node 22 policy is not a support major')
  })

  it('rejects incomplete native target runner coverage', () => {
    const policy = structuredClone(readCiToolchain())
    policy.nativeAddon.targets.pop()
    expect(() => validateCiToolchain(policy)).toThrow('cover every supported target')
  })

  it('keeps the reusable Node waves aligned with every support major', () => {
    const read = file => readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8')
    const workflow = read('reusable-node-command.yml')
    const consumer = read('reusable-consumer-platform.yml')
    const majors = readCiToolchain().node.supportMajors
    const declared = [...workflow.matchAll(/^\s+node_support_matrix_(\d+):$/gmu)].map(match => Number(match[1])).sort((left, right) => left - right)
    expect(declared).toEqual([...majors].sort((left, right) => left - right))
    for (const major of majors) {
      expect(workflow).toContain(`steps.node-support-plan.outputs.matrix_${major}`)
      expect(workflow).toContain(`SUPPORT_LATEST_${major}`)
      expect(consumer).toContain(`needs.prepare.outputs.node_support_matrix_${major}`)
    }
  })

  it('keeps the policy source in the repository', () => {
    expect(JSON.parse(readFileSync(new URL('../.github/ci-toolchain.json', import.meta.url), 'utf8')).version).toBe(1)
  })
})
