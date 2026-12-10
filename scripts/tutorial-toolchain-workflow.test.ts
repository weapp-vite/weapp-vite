import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface WorkflowStep {
  uses?: string
  with?: Record<string, unknown>
}

interface Workflow {
  jobs: Record<string, { steps: WorkflowStep[] }>
}

describe('tutorial CI toolchain', () => {
  it('checks the latest supported LTS-1 patch instead of accepting a stale runner cache', () => {
    const workflow = parse(readFileSync(new URL('../.github/workflows/validate-ci-tutorial-e2e.yml', import.meta.url), 'utf8')) as Workflow
    const setup = workflow.jobs['tutorial-e2e']!.steps.filter(step => step.uses === './.github/actions/setup-frozen-job')

    expect(setup).toHaveLength(1)
    expect(setup[0]?.with).toEqual({
      'context': `\${{ inputs.pr_context }}`,
      'profile': 'ci-tutorial-e2e',
      'node-version': 'lts-1',
      'install-dependencies': 'false',
      'freeze-toolchain': 'false',
    })
  })
})
