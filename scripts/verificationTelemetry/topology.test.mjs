import fs from 'node:fs/promises'
import { expect, it } from 'vitest'
import YAML from 'yaml'
import { assertQualityPlatformEntries, workflowTopology } from './topology.mjs'

const root = new URL('../../', import.meta.url)
const readWorkflow = async file => YAML.parse(await fs.readFile(new URL(file, root), 'utf8'))
const readSnapshot = async () => JSON.parse(await fs.readFile(new URL('./candidate-topology.json', import.meta.url), 'utf8'))

it('preserves every job, command, matrix and dependency of the current workflow snapshot', async () => {
  const validate = await readWorkflow('.github/workflows/validate-ci.yml')
  expect(() => assertQualityPlatformEntries(validate)).not.toThrow()
  for (const [file, expected] of Object.entries(await readSnapshot())) {
    expect(workflowTopology(await readWorkflow(file)), file).toEqual(expected)
  }
})

it('rejects unknown or mixed quality platform entries instead of omitting a guard', () => {
  const workflow = uses => ({ jobs: Object.fromEntries(['build-pr', 'build-release-pr', 'build-full'].map(id => [id, { uses }])) })
  expect(() => assertQualityPlatformEntries(workflow('./.github/workflows/reusable-quality-platform.yml'))).not.toThrow()
  expect(() => assertQualityPlatformEntries(workflow('./.github/workflows/unknown.yml'))).toThrow('Unknown or mixed')
  const mixed = workflow('./.github/workflows/reusable-quality-platform.yml')
  mixed.jobs['build-full'].uses = './.github/workflows/reusable-node-command.yml'
  expect(() => assertQualityPlatformEntries(mixed)).toThrow('Unknown or mixed')
  delete mixed.jobs['build-pr']
  expect(() => assertQualityPlatformEntries(mixed)).toThrow('Unknown or mixed')
})

it('keeps the original coverage command and publishes only after the native merge threshold verdict', async () => {
  const manifest = JSON.parse(await fs.readFile(new URL('package.json', root), 'utf8'))
  expect(manifest.scripts['test:coverage']).toBe('vitest run --configLoader bundle --coverage.enabled --exclude \'**/.codex-tmp/**\'')
  const workflow = await readWorkflow('.github/workflows/reusable-quality-platform.yml')
  expect(workflow.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
  const merge = workflow.jobs['coverage-merge']
  expect(merge.needs).toEqual(['build', 'coverage'])
  expect(merge.if).toBe(`\${{ !cancelled() && inputs.run_coverage && needs.build.result == 'success' }}`)
  const steps = merge.steps
  const verdict = steps.findIndex(step => step.name === 'Merge native coverage with original thresholds')
  expect(verdict).toBeGreaterThanOrEqual(0)
  expect(steps[verdict].if).toBeUndefined()
  expect(steps[verdict]['continue-on-error']).toBeUndefined()
  expect(steps[verdict].run).toBe('node scripts/coverageShards/index.mjs merge --plan=.tmp/coverage-plan/plan.json --reports=.tmp/coverage-reports --output=coverage')
  const codecov = steps.findIndex(step => step.uses?.startsWith('codecov/'))
  expect(codecov).toBeGreaterThan(verdict)
  expect(steps[codecov].if).toBeUndefined()
  expect(steps[codecov]['continue-on-error']).toBeUndefined()
  const upload = steps.find(step => step.name === 'Upload complete coverage verdict')
  expect(upload.with.path).toBe('coverage')
  expect(upload.with['if-no-files-found']).toBe('error')
})

it.each(['command', 'environment', 'failure policy'])('detects a candidate native job bypass through its %s', async (change) => {
  const frozen = await readSnapshot()
  const expected = frozen['.github/workflows/reusable-quality-platform.yml']
  const workflow = { jobs: structuredClone(expected) }
  const merge = workflow.jobs['coverage-merge']
  if (change === 'command') {
    merge.steps.find(step => step.name === 'Merge native coverage with original thresholds').run = 'node --version'
  }
  else if (change === 'environment') {
    merge.env.BUILD_ARTIFACT_EXPECTED_COMMIT = 'unverified'
  }
  else {
    merge['continue-on-error'] = true
  }
  expect(workflowTopology(workflow)).not.toEqual(expected)
})

it('keeps every composite of the node support waves frozen with the shared consumer verification commands', async () => {
  const frozen = await readSnapshot()
  const shared = '.github/actions/verify-consumer-node-support/action.yml'
  expect(frozen[shared].using).toBe('composite')
  const commands = frozen[shared].steps.filter(step => step.run).map(step => step.run)
  expect(commands).toContain('node packages/weapp-vite/scripts/verify-dashboard-public-types.mjs')
  expect(commands).toContain('node packages/weapp-vite/scripts/verify-vite-host-install.mjs wv')
  for (const name of ['run-consumer-node-support-v2']) {
    const delegates = frozen[`.github/actions/${name}/action.yml`].steps.filter(step => step.uses === './.github/actions/verify-consumer-node-support')
    expect(delegates).toHaveLength(1)
    expect(delegates[0].with).toEqual({ node_version: `\${{ inputs.node_version }}` })
  }
})

it('removes the retired topology switch from every workflow, action and frozen entry', async () => {
  for (const directory of ['.github/workflows', '.github/actions']) {
    for (const file of await fs.readdir(new URL(directory, root), { recursive: true })) {
      const relative = file.replaceAll('\\', '/')
      if (!/\.ya?ml$/u.test(relative)) {
        continue
      }
      const source = await fs.readFile(new URL(`${directory}/${relative}`, root), 'utf8')
      expect(source, `${directory}/${relative}`).not.toMatch(/verification[-_]topology/iu)
    }
  }
  const frozen = await readSnapshot()
  expect(Object.keys(frozen)).not.toContain('.github/actions/run-consumer-node-support/action.yml')
  await expect(fs.access(new URL('.github/workflows/reusable-frozen-pr-context.yml', root))).rejects.toThrow()
  await expect(fs.access(new URL('.github/actions/run-consumer-node-support/action.yml', root))).rejects.toThrow()
})
