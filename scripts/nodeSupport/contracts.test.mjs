import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { aggregateNodeSupport, createNodeSupportPlan, minimumNodeVersions, nodeSupportMajors } from './contracts.mjs'

const identity = { commit: 'a'.repeat(40), repository: 'example/project', runId: '123', runAttempt: 1, os: 'linux', arch: 'x64', builderNode: '24.22.1', packageManager: 'pnpm@11.0.0' }
const minimums = { 22: '22.23.4', 24: '24.22.1', 26: '26.12.1' }
const reports = plan => plan.matrix.map(row => ({ identity: plan.identity, node: row.node, roles: row.roles, planHash: plan.planHash, status: 'passed', consumerHash: 'b'.repeat(64), dashboardHash: 'c'.repeat(64) }))

describe('complete Node support contracts with exact-version deduplication', () => {
  it('maps four logical roles onto two executions only when resolved versions coincide', () => {
    expect(minimumNodeVersions('^22.23.4 || ^24.22.1 || >=26.12.1')).toEqual(minimums)
    const plan = createNodeSupportPlan(identity, minimums, { 22: 'v22.23.4', 24: '24.22.1', 26: '26.12.1' })
    expect(plan.roles).toHaveLength(4)
    expect(plan.matrix).toHaveLength(2)
    expect(plan.matrix[0].roles).toEqual(['minimum-24', 'latest-24'])
    expect(plan.matrix[1].roles).toEqual(['minimum-26', 'latest-26'])
    expect(plan.roles.some(role => role.id.endsWith('-22'))).toBe(false)
    expect(aggregateNodeSupport(plan, reports(plan), identity.commit).logicalRoles).toHaveLength(4)
  })

  it('requires every support major in engines without fixing the range count', () => {
    expect(minimumNodeVersions(`^22.23.4 || ^24.22.1 || >=26.12.1 || >=${nodeSupportMajors.at(-1) + 2}.0.0`)).toMatchObject(minimums)
    expect(() => minimumNodeVersions('^22.23.4 || ^24.22.1')).toThrow(`Missing Node engines minimum for support major ${nodeSupportMajors.at(-1)}`)
    expect(() => minimumNodeVersions('^24.22.1 || ^24.22.1 || >=26.12.1')).toThrow('Duplicate Node major')
    expect(() => minimumNodeVersions('^24.22.1 || next')).toThrow('Unsupported Node engines contract')
  })

  it('keeps different minimum/latest versions as distinct executions', () => {
    const plan = createNodeSupportPlan(identity, minimums, { 22: '22.24.0', 24: '24.23.0', 26: '26.13.1' })
    expect(plan.matrix).toHaveLength(4)
    expect(() => createNodeSupportPlan(identity, minimums, { 24: '26.13.1', 26: '26.13.1' })).toThrow('major')
    expect(() => createNodeSupportPlan(identity, minimums, { 24: '24' })).toThrow('stable Node')
    expect(() => createNodeSupportPlan(identity, minimums, { 24: '24.23.0', 26: '26.10.0' })).toThrow('below')
    expect(() => createNodeSupportPlan(identity, minimums, { 24: '24.22.0', 26: '26.13.1' })).toThrow('below')
  })

  it('derives the plan waves and GitHub outputs from the CI toolchain majors', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const directory = mkdtempSync(join(tmpdir(), 'node-support-plan-'))
    try {
      const provenance = join(directory, 'provenance.json')
      const planFile = join(directory, 'plan.json')
      const githubOutput = join(directory, 'output')
      writeFileSync(provenance, JSON.stringify({ identity: { commit: 'a'.repeat(40), os: 'linux', arch: 'x64', packageManager: 'pnpm@11.0.0' } }))
      const latest = Object.fromEntries(nodeSupportMajors.map(major => [`SUPPORT_LATEST_${major}`, minimums[major]]))
      execFileSync(process.execPath, [join(root, 'scripts/nodeSupport/index.mjs'), 'plan', provenance, planFile], {
        cwd: root,
        env: { ...process.env, GITHUB_REPOSITORY: 'example/project', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1', GITHUB_OUTPUT: githubOutput, ...latest },
      })
      const plan = JSON.parse(readFileSync(planFile, 'utf8'))
      expect(plan.roles.map(role => role.id)).toEqual([
        ...nodeSupportMajors.map(major => `minimum-${major}`),
        ...nodeSupportMajors.map(major => `latest-${major}`),
      ])
      const waves = Object.fromEntries(readFileSync(githubOutput, 'utf8').trim().split('\n').map((line) => {
        const separator = line.indexOf('=')
        return [line.slice(0, separator), JSON.parse(line.slice(separator + 1))]
      }))
      // 每条支持线各输出一波；workflow 按最新线（lts/*）→ 上一条线（lts/-1）串行消费。
      expect(Object.keys(waves)).toEqual(nodeSupportMajors.map(major => `matrix_${major}`))
      for (const major of nodeSupportMajors) {
        expect(waves[`matrix_${major}`].map(row => row.node)).toEqual(plan.matrix.filter(row => row.node.split('.')[0] === String(major)).map(row => row.node))
      }
    }
    finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('names the support line whose floating resolution is missing', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const directory = mkdtempSync(join(tmpdir(), 'node-support-plan-missing-'))
    try {
      const provenance = join(directory, 'provenance.json')
      writeFileSync(provenance, JSON.stringify({ identity: { commit: 'a'.repeat(40), os: 'linux', arch: 'x64', packageManager: 'pnpm@11.0.0' } }))
      const env = { ...process.env, GITHUB_REPOSITORY: 'example/project', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1' }
      for (const major of nodeSupportMajors) {
        delete env[`SUPPORT_LATEST_${major}`]
      }
      const omitted = nodeSupportMajors.at(-1)
      for (const major of nodeSupportMajors.slice(0, -1)) {
        env[`SUPPORT_LATEST_${major}`] = minimums[major]
      }
      const result = spawnSync(process.execPath, [join(root, 'scripts/nodeSupport/index.mjs'), 'plan', provenance, join(directory, 'plan.json')], { cwd: root, env, encoding: 'utf8' })
      expect(result.status).toBe(1)
      expect(result.stderr).toContain(`Missing SUPPORT_LATEST_${omitted}`)
    }
    finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('rejects omitted roles, duplicates, foreign plans and missing executions', () => {
    const plan = createNodeSupportPlan(identity, minimums, minimums)
    const values = reports(plan)
    expect(() => aggregateNodeSupport(plan, values.slice(1), identity.commit)).toThrow('Missing')
    expect(() => aggregateNodeSupport(plan, [values[0], values[0]], identity.commit)).toThrow('duplicate')
    const changed = structuredClone(values)
    changed[0].roles.pop()
    expect(() => aggregateNodeSupport(plan, changed, identity.commit)).toThrow('roles')
    const missingLatest26 = reports(plan)
    missingLatest26.find(report => report.roles.includes('latest-26')).roles = ['minimum-26']
    expect(() => aggregateNodeSupport(plan, missingLatest26, identity.commit)).toThrow('roles')
    expect(() => aggregateNodeSupport(plan, values, 'd'.repeat(40))).toThrow('checkout')
  })
})
