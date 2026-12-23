import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { selectCiPlatforms } from '../.github/scripts/ci-platforms.mjs'
import { exportCiToolchain, readCiToolchain, supportedNodeMajors, validateCiToolchain } from '../.github/scripts/ci-toolchain.mjs'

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
    expect(policy.node).toEqual({
      declaredOnlyMajors: [22],
      support: {
        24: { minimum: '24.22.1', preferred: '24.22.3' },
        26: { minimum: '26.12.1', preferred: '26.13.1' },
      },
    })
    expect(policy.bun.matrix).toEqual(['1.4.2'])
    expect(policy.parallel).toEqual({ default: 4, macos: 2 })
  })

  it('derives one complete hosted PR matrix before selecting a trusted worker lane', () => {
    const policy = readCiToolchain()
    const context = selectCiPlatforms({ isPr: true, ciToolchain: policy })
    const { matrices, nativeAddon } = context.ciToolchain
    expect(context.platformLane).toBe('all')
    expect(matrices.os).toEqual(['ubuntu-latest', 'windows-latest', 'macos-15'])
    expect(matrices.quality.map(row => [row.os, row.build_command, row.lint_command, row.run_types, row.run_coverage, row.run_weapi_compat])).toEqual([
      ['ubuntu-latest', 'pnpm build:ci', 'pnpm lint', true, true, true],
      ['windows-latest', 'pnpm build:ci:windows', '', false, false, false],
      ['macos-15', 'pnpm build:ci:macos', '', false, false, false],
    ])
    expect(matrices.miniapp.map(row => [row.os, row['build-command']])).toEqual([
      ['ubuntu-latest', 'pnpm build:pkgs:ci'],
      ['windows-latest', 'pnpm build:pkgs:ci:windows'],
      ['macos-15', 'pnpm build:pkgs:ci:macos'],
    ])
    expect(nativeAddon.targets).toEqual(policy.nativeAddon.targets)
    expect(policy.nativeAddon.targets).toContainEqual({ id: 'darwin-arm64', runner: 'macos-15' })
    expect(policy.nativeAddon.targets).toContainEqual({ id: 'darwin-x64', runner: 'macos-15-intel' })
  })

  it('gates weapi compatibility by scope except manual full or merge group', () => {
    const policy = readCiToolchain()
    const run = context => selectCiPlatforms({ ciToolchain: policy, ...context }).ciToolchain.matrices.quality[0].run_weapi_compat
    expect(run({ isPr: true, event: 'pull_request', scopes: { weapiCompat: false } })).toBe(false)
    expect(run({ isPr: true, event: 'pull_request', scopes: {} })).toBe(true)
    expect(run({ isPr: true, event: 'native_refresh', scopes: { weapiCompat: false } })).toBe(false)
    expect(run({ isPr: true, event: 'merge_group', scopes: { weapiCompat: false } })).toBe(false)
    expect(run({ isPr: true, event: 'workflow_dispatch', scopes: { weapiCompat: false } })).toBe(true)
    expect(run({ isPr: false, event: 'schedule', scopes: { weapiCompat: false } })).toBe(true)
  })

  it('exports the derived Node fields without a default version', () => {
    const exported = exportCiToolchain(readCiToolchain())
    // 只导出单表 support：不再派生 preferred/minimum 两份副本，避免重新引入交叉漂移。
    expect(exported.node).toEqual({
      declaredOnlyMajors: [22],
      minimumFloor: '24.22.1',
      support: {
        24: { minimum: '24.22.1', preferred: '24.22.3' },
        26: { minimum: '26.12.1', preferred: '26.13.1' },
      },
    })
  })

  it('rejects a floating macOS label', () => {
    const policy = structuredClone(readCiToolchain())
    policy.runners.macos = 'macos-latest'
    expect(() => validateCiToolchain(policy)).toThrow('pinned runner label')
  })

  it('requires at least two support lines before the LTS-1 alias can resolve', () => {
    const policy = structuredClone(readCiToolchain())
    delete policy.node.support[24]
    expect(() => validateCiToolchain(policy)).toThrow('at least two unique majors')
  })

  it('requires support lines to be adjacent even LTS majors', () => {
    const gap = structuredClone(readCiToolchain())
    delete gap.node.support[26]
    gap.node.support[28] = { minimum: '28.0.0', preferred: '28.1.0' }
    expect(() => validateCiToolchain(gap)).toThrow('consecutive even LTS lines')
    const odd = structuredClone(readCiToolchain())
    delete odd.node.support[26]
    odd.node.support[25] = { minimum: '25.12.1', preferred: '25.13.1' }
    expect(() => validateCiToolchain(odd)).toThrow('consecutive even LTS lines')
  })

  it('rejects a support line without both versions', () => {
    const policy = structuredClone(readCiToolchain())
    delete policy.node.support[24].preferred
    expect(() => validateCiToolchain(policy)).toThrow('Incomplete Node 24 policy')
  })

  it('rejects a declared-only major that also owns a CI wave', () => {
    const policy = structuredClone(readCiToolchain())
    policy.node.declaredOnlyMajors.push(24)
    expect(() => validateCiToolchain(policy)).toThrow('must not be support majors')
  })

  it('rejects a declared-only major that the engine no longer declares', () => {
    const policy = structuredClone(readCiToolchain())
    policy.node.declaredOnlyMajors.push(20)
    expect(() => validateCiToolchain(policy)).toThrow('must exist in the root package engine')
  })

  it('rejects incomplete native target runner coverage', () => {
    const policy = structuredClone(readCiToolchain())
    policy.nativeAddon.targets.pop()
    expect(() => validateCiToolchain(policy)).toThrow('cover every supported target')
  })

  it('keeps the reusable Node plan aligned with every support major', () => {
    const read = file => readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), 'utf8')
    const workflow = read('reusable-node-command.yml')
    const consumer = read('reusable-consumer-platform.yml')
    const majors = supportedNodeMajors(readCiToolchain())
    // 冻结计划按支持线分波输出；每个 major 都必须声明对应输出并消费，但不再解析浮动 LTS 版本。
    const declared = [...workflow.matchAll(/^\s+node_support_matrix_(\d+):$/gmu)].map(match => Number(match[1])).sort((left, right) => left - right)
    expect(declared).toEqual([...majors].sort((left, right) => left - right))
    for (const major of majors) {
      expect(workflow).toContain(`steps.node-support-plan.outputs.matrix_${major}`)
      expect(consumer).toContain(`needs.prepare.outputs.node_support_matrix_${major}`)
    }
    expect(workflow).not.toContain('SUPPORT_LATEST_')
    const planRun = workflow.match(/run: node scripts\/nodeSupport\/index\.mjs plan [^\n]*/u)?.[0]
    expect(planRun, '缺少 node-support plan 命令').toBeDefined()
  })

  it('keeps the policy source in the repository', () => {
    expect(JSON.parse(readFileSync(new URL('../.github/ci-toolchain.json', import.meta.url), 'utf8')).version).toBe(1)
  })
})
