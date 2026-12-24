import { describe, expect, it } from 'vitest'
import { expression, readWorkflowFixture } from '../workflowFixture.mjs'

describe('PR macOS ARM64 build smoke', () => {
  it('runs one hosted macOS workspace build and keeps other platform workflows out of the worker', () => {
    const worker = readWorkflowFixture('ci-pr-macos-worker.yml')
    expect(Object.keys(worker.jobs).sort()).toEqual(['macos-build-smoke', 'plan'])

    const smoke = worker.jobs['macos-build-smoke']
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
    expect(smoke.with).not.toHaveProperty('build_artifact_name')
    expect(smoke.with).not.toHaveProperty('consume_build_artifact')
  })

  it('keeps the source workflow and controller wait bounded to the same PR lane budget', () => {
    const source = readWorkflowFixture('ci-pr.yml')
    const controller = readWorkflowFixture('ci-pr-macos-controller.yml')
    expect(source.jobs.macos['timeout-minutes']).toBe(35)
    expect(controller.jobs.route['timeout-minutes']).toBe(35)
  })
})
