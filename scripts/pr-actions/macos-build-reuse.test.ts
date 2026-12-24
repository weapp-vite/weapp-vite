import { describe, expect, it } from 'vitest'
import { expression, readWorkflowFixture } from '../workflowFixture.mjs'

describe('PR macOS ARM64 build smoke', () => {
  it('runs the only required macOS check directly on one hosted ARM64 runner', () => {
    const source = readWorkflowFixture('ci-pr.yml')
    const smoke = source.jobs.macos
    expect(smoke.needs).toBe('plan')
    expect(smoke.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(smoke.with).toMatchObject({
      pr_context: expression('needs.plan.outputs.pr_context'),
      pr_profile: 'ci',
      runs_on: 'macos-15',
      node_version: 'lts',
      timeout_minutes: 25,
      build_command: 'pnpm build:ci:macos',
      main_command: 'node --version',
    })
    expect(smoke['runs-on']).toBeUndefined()
    expect(smoke.steps).toBeUndefined()
    expect(smoke.if).toContain('fromJSON(needs.plan.outputs.pr_context).macosRequired == true')
  })

  it('keeps the legacy controller wait bounded while old workflow runs drain', () => {
    const controller = readWorkflowFixture('ci-pr-macos-controller.yml')
    expect(controller.jobs.route['timeout-minutes']).toBe(35)
  })
})
