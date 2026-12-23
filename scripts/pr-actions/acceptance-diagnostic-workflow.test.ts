/* eslint-disable no-template-curly-in-string -- GitHub Actions 表达式必须按字面量核验。 */
import { expect, it } from 'vitest'
import { frozenJobCondition, frozenWorkflowText, readWorkflowFixture } from '../workflowFixture.mjs'

interface Workflow {
  on: { workflow_dispatch: { inputs: { scope: { default: string, options: string[] } } } }
  concurrency: { group: string }
  jobs: Record<string, {
    if: string
    strategy: { 'fail-fast': boolean, 'matrix': { 'node-version': string[] } }
    uses: string
    with: Record<string, string | number>
  }>
}

const workflow = readWorkflowFixture('ci-acceptance.yml') as Workflow
const nodeSelector = `\${{ fromJSON(inputs.pr_context).isPr && 'lts' || 'lts-1' }}`

it('isolates manual Windows acceptance diagnostics from the complete compatibility run', () => {
  expect(workflow.on.workflow_dispatch.inputs.scope).toMatchObject({
    default: 'full',
    options: ['full', 'windows-runtime-diagnostic'],
  })
  expect(workflow.concurrency.group).toBe('acceptance-${{ inputs.scope || \'full\' }}-${{ inputs.pr-number || github.ref }}')
  expect(workflow.jobs.compatibility?.needs).toBe('vm-admission')
  expect(workflow.jobs.compatibility?.if).toBe(frozenJobCondition('github.event_name != \'workflow_dispatch\' || inputs.scope == \'full\'', 'ci-acceptance').replace('${{ ', '${{ needs.vm-admission.result == \'success\' && '))
  expect(workflow.jobs['windows-runtime-diagnostic']?.if).toBe(frozenJobCondition('github.event_name == \'workflow_dispatch\' && inputs.scope == \'windows-runtime-diagnostic\'', 'ci-acceptance'))
})

it('rebuilds dependencies and retains coverage and the original test timeout on the selected Windows Node line', () => {
  const job = workflow.jobs['windows-runtime-diagnostic']!
  expect(job.uses).toBe('./.github/workflows/reusable-node-command.yml')
  // 不再套单元素矩阵：调用方拿不到 reusable workflow 解析出的精确版本，artifact 名里只能出现别名，
  // 矩阵一旦扩到两条线，两个 artifact 就只有别名不同、从名字看不出实际装的版本。
  expect(job.strategy).toBeUndefined()
  expect(job.with).toMatchObject({
    runs_on: 'windows-latest',
    node_version: nodeSelector,
    build_command: 'pnpm exec turbo run build --filter=@weapp-agent/mini-program...',
    artifact_name: frozenWorkflowText(`acceptance-runtime-windows-node-${nodeSelector}-\${{ needs.pr-context.outputs.checkout_sha }}`, 'ci-acceptance'),
    artifact_path: '.tmp/acceptance-runtime-report.json',
  })
  expect(String(job.with.main_command).trim().split('\n')).toEqual([
    'pnpm --filter @weapp-agent/mini-program typecheck',
    'pnpm --filter @weapp-agent/mini-program exec vitest run --configLoader bundle --coverage.enabled --maxWorkers=50% test/acceptance.test.ts --reporter=default --reporter=json --outputFile=../../.tmp/acceptance-runtime-report.json',
  ])
})
