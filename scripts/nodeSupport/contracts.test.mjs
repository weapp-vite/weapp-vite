import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { aggregateNodeSupport, createNodeSupportPlan, hash, minimumNodeVersions, nodeSupportMajors } from './contracts.mjs'

const identity = { commit: 'a'.repeat(40), repository: 'example/project', runId: '123', runAttempt: 1, os: 'linux', arch: 'x64', builderNode: '24.22.1', packageManager: 'pnpm@11.0.0' }
const minimums = { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' }
const reports = plan => plan.matrix.map(row => ({ identity: plan.identity, node: row.node, roles: row.roles, planHash: plan.planHash, status: 'passed', consumerHash: 'b'.repeat(64), dashboardHash: 'c'.repeat(64) }))

describe('complete Node support contracts with exact-version deduplication', () => {
  it('maps every support line minimum to its own logical role and execution', () => {
    expect(minimumNodeVersions('^22.23.4 || ^24.22.1 || >=26.12.1')).toEqual(minimums)
    const plan = createNodeSupportPlan(identity, minimums)
    expect(plan.roles).toHaveLength(2)
    expect(plan.roles.map(role => role.id)).toEqual(nodeSupportMajors.map(major => `minimum-${major}`))
    expect(plan.matrix).toHaveLength(2)
    expect(plan.matrix[0].roles).toEqual(['minimum-24'])
    expect(plan.matrix[1].roles).toEqual(['minimum-26'])
    expect(plan.roles.some(role => role.id.endsWith('-22'))).toBe(false)
    expect(aggregateNodeSupport(plan, reports(plan), identity.commit).logicalRoles).toHaveLength(2)
  })

  it('requires every support major in engines without fixing the range count', () => {
    expect(minimumNodeVersions(`^22.23.4 || ^24.22.1 || >=26.12.1 || >=${nodeSupportMajors.at(-1) + 2}.0.0`)).toMatchObject(minimums)
    expect(() => minimumNodeVersions('^22.23.4 || ^24.22.1')).toThrow(`Missing Node engines minimum for support major ${nodeSupportMajors.at(-1)}`)
    expect(() => minimumNodeVersions('^24.22.1 || ^24.22.1 || >=26.12.1')).toThrow('Duplicate Node major')
    expect(() => minimumNodeVersions('^24.22.1 || next')).toThrow('Unsupported Node engines contract')
  })

  it('rejects invalid support minimums and latest roles outside the plan contract', () => {
    expect(() => createNodeSupportPlan(identity, { 24: '24' })).toThrow('stable Node')
    expect(() => createNodeSupportPlan(identity, { 24: '24.22.1' })).toThrow('stable Node')
    const plan = createNodeSupportPlan(identity, minimums)
    const withLatest = structuredClone(plan)
    withLatest.roles.push({ id: 'latest-24', node: '24.23.0' })
    const { planHash, ...content } = withLatest
    expect(planHash).toBe(plan.planHash)
    withLatest.planHash = hash(content)
    expect(() => aggregateNodeSupport(withLatest, reports(plan), identity.commit)).toThrow('role inventory changed')
  })

  it('derives the plan waves and GitHub outputs from the CI toolchain majors', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const directory = mkdtempSync(join(tmpdir(), 'node-support-plan-'))
    try {
      const provenance = join(directory, 'provenance.json')
      const planFile = join(directory, 'plan.json')
      const githubOutput = join(directory, 'output')
      writeFileSync(provenance, JSON.stringify({ identity: { commit: 'a'.repeat(40), os: 'linux', arch: 'x64', packageManager: 'pnpm@11.0.0' } }))
      execFileSync(process.execPath, [join(root, 'scripts/nodeSupport/index.mjs'), 'plan', provenance, planFile], {
        cwd: root,
        env: { ...process.env, GITHUB_REPOSITORY: 'example/project', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1', GITHUB_OUTPUT: githubOutput },
      })
      const plan = JSON.parse(readFileSync(planFile, 'utf8'))
      expect(plan.roles.map(role => role.id)).toEqual(nodeSupportMajors.map(major => `minimum-${major}`))
      const waves = Object.fromEntries(readFileSync(githubOutput, 'utf8').trim().split('\n').map((line) => {
        const separator = line.indexOf('=')
        return [line.slice(0, separator), JSON.parse(line.slice(separator + 1))]
      }))
      // 每条支持线各输出一波；workflow 按较新支持线 → 上一条线串行消费。
      expect(Object.keys(waves)).toEqual(nodeSupportMajors.map(major => `matrix_${major}`))
      for (const major of nodeSupportMajors) {
        expect(waves[`matrix_${major}`].map(row => row.node)).toEqual(plan.matrix.filter(row => row.node.split('.')[0] === String(major)).map(row => row.node))
      }
    }
    finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('freezes only the current support line for PR plans', () => {
    const current = nodeSupportMajors.at(-1)
    const plan = createNodeSupportPlan(identity, minimums, [current])
    expect(plan.roles.map(role => role.id)).toEqual([`minimum-${current}`])
    expect(plan.matrix).toHaveLength(1)
    expect(aggregateNodeSupport(plan, reports(plan), identity.commit).logicalRoles).toHaveLength(1)
    expect(() => createNodeSupportPlan(identity, minimums, [nodeSupportMajors[0]])).toThrow('selection')
  })

  it('emits an empty wave when the previous support line is excluded', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const directory = mkdtempSync(join(tmpdir(), 'node-support-plan-current-'))
    try {
      const current = nodeSupportMajors.at(-1)
      const omitted = nodeSupportMajors.at(-2)
      const provenance = join(directory, 'provenance.json')
      const planFile = join(directory, 'plan.json')
      const githubOutput = join(directory, 'output')
      writeFileSync(provenance, JSON.stringify({ identity: { commit: 'a'.repeat(40), os: 'linux', arch: 'x64', packageManager: 'pnpm@11.0.0' } }))
      const env = { ...process.env, GITHUB_REPOSITORY: 'example/project', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1', GITHUB_OUTPUT: githubOutput, NODE_SUPPORT_INCLUDE_PREVIOUS: 'false' }
      execFileSync(process.execPath, [join(root, 'scripts/nodeSupport/index.mjs'), 'plan', provenance, planFile], { cwd: root, env })
      const plan = JSON.parse(readFileSync(planFile, 'utf8'))
      expect(plan.roles.map(role => role.id)).toEqual([`minimum-${current}`])
      const waves = Object.fromEntries(readFileSync(githubOutput, 'utf8').trim().split('\n').map((line) => {
        const separator = line.indexOf('=')
        return [line.slice(0, separator), JSON.parse(line.slice(separator + 1))]
      }))
      expect(Object.keys(waves)).toEqual(nodeSupportMajors.map(major => `matrix_${major}`))
      expect(waves[`matrix_${omitted}`]).toEqual([])
      expect(waves[`matrix_${current}`].map(row => row.node)).toEqual(plan.matrix.map(row => row.node))
    }
    finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it('rejects omitted roles, duplicates, foreign plans and missing executions', () => {
    const plan = createNodeSupportPlan(identity, minimums)
    const values = reports(plan)
    expect(() => aggregateNodeSupport(plan, values.slice(1), identity.commit)).toThrow('Missing')
    expect(() => aggregateNodeSupport(plan, [values[0], values[0]], identity.commit)).toThrow('duplicate')
    const changed = structuredClone(values)
    changed[0].roles.pop()
    expect(() => aggregateNodeSupport(plan, changed, identity.commit)).toThrow('roles')
    const wrongRole = reports(plan)
    wrongRole[1].roles = ['minimum-24']
    expect(() => aggregateNodeSupport(plan, wrongRole, identity.commit)).toThrow('roles')
    expect(() => aggregateNodeSupport(plan, values, 'd'.repeat(40))).toThrow('checkout')
  })
})
