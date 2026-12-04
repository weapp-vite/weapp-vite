import fs from 'node:fs/promises'
import { expect, it } from 'vitest'
import YAML from 'yaml'
import { verificationTopologyVariant, workflowTopology } from './topology.mjs'

const root = new URL('../../', import.meta.url)
const readWorkflow = async file => YAML.parse(await fs.readFile(new URL(file, root), 'utf8'))
const variant = async () => verificationTopologyVariant(await readWorkflow('.github/workflows/validate-ci.yml'))

it('preserves every job, command, matrix and dependency of the actual verification variant', async () => {
  const current = await variant()
  const frozen = JSON.parse(await fs.readFile(new URL(`./${current}-topology.json`, import.meta.url), 'utf8'))
  for (const [file, expected] of Object.entries(frozen)) {
    expect(workflowTopology(await readWorkflow(file), current), file).toEqual(expected)
  }
})

function originalV1Context(value) {
  return value.replace(/\(inputs\.verification_topology == 'optimized-v2' && .*?\|\| needs\.pr-context\.outputs\.([a-z_]+)\)/gu, 'needs.pr-context.outputs.$1')
}

/** 去掉两种拓扑共用的包装后，剩余条件仍按 v2 选择的作业才是 v2 专属。 */
function selectsOnlyOptInTopology(condition) {
  const wrappers = ['!cancelled() && (inputs.verification_topology == \'optimized-v2\' || needs.pr-context.result == \'success\')', 'inputs.verification_topology != \'optimized-v2\' && ']
  let bare = originalV1Context(String(condition ?? '')).replace(/^\$\{\{ | \}\}$/gu, '')
  for (const wrapper of wrappers) {
    bare = bare.replaceAll(wrapper, '')
  }
  return bare.includes('inputs.verification_topology == \'optimized-v2\'')
}

it('keeps the reviewed v1 logical jobs, commands, matrices and artifact contracts executable by default', async () => {
  const inventory = JSON.parse(await fs.readFile(new URL('./optimized-v1-inventory.json', import.meta.url), 'utf8'))
  const ignoredInputs = new Set(['verification_topology', 'pr_context', 'pr_profile', 'resolve_node_support', 'prepare_consumer_batches', 'plan_artifact_name'])
  for (const [file, jobs] of Object.entries(inventory)) {
    const current = (await readWorkflow(file)).jobs
    for (const [id, expected] of Object.entries(jobs)) {
      const job = current[id]
      expect(job, `${file}:${id}`).toBeDefined()
      for (const key of ['uses', 'runs-on', 'needs', 'strategy']) {
        expect(job[key], `${file}:${id}:${key}`).toEqual(expected[key])
      }
      if (expected.with) {
        const actualInputs = Object.fromEntries(Object.entries(job.with).filter(([name]) => !ignoredInputs.has(name) || Object.hasOwn(expected.with, name)).map(([name, value]) => [name, typeof value === 'string' ? originalV1Context(value) : value]))
        expect(actualInputs, `${file}:${id}:v1 inputs`).toEqual(expected.with)
      }
      if (expected.if) {
        expect(originalV1Context(job.if), `${file}:${id}:v1 selection`).toContain(expected.if.replace(/^\$\{\{ | \}\}$/gu, ''))
      }
      if (expected.commands) {
        const commands = (job.steps ?? []).filter(step => step.run && !/inputs\.(?:resolve_node_support|prepare_consumer_batches)|inputs\.verification_topology == 'optimized-v2'/u.test(step.if ?? '')).map(step => originalV1Context(step.run))
        expect(commands, `${file}:${id}:v1 commands`).toEqual(expected.commands)
      }
    }
    for (const [id, job] of Object.entries(current)) {
      if (!Object.hasOwn(jobs, id)) {
        expect(selectsOnlyOptInTopology(job.if), `${file}:${id}:new jobs must remain opt in`).toBe(true)
      }
    }
  }
})

it('keeps the original coverage command and gates publication on the variant threshold verdict', async () => {
  const manifest = JSON.parse(await fs.readFile(new URL('package.json', root), 'utf8'))
  expect(manifest.scripts['test:coverage']).toBe('vitest run --configLoader bundle --coverage.enabled --exclude \'**/.codex-tmp/**\'')
  if (await variant() === 'baseline') {
    const workflow = await readWorkflow('.github/workflows/reusable-node-command.yml')
    const steps = workflow.jobs.run.steps
    const run = steps.findIndex(step => step.name === 'Run command')
    const verdict = steps.findIndex(step => step.name === 'Finalize original coverage threshold verdict')
    expect(run).toBeGreaterThanOrEqual(0)
    expect(verdict).toBeGreaterThan(run)
    expect(steps[verdict].if).toBe('success() && inputs.verification_telemetry')
    expect(steps[verdict].run).toContain('--command-succeeded')
    expect(steps.find(step => step.name === 'Freeze baseline verification evidence plans')).toBeDefined()
    const coverageUploads = steps.filter(step => step.name?.startsWith('Upload baseline') && step.with?.name?.startsWith('coverage-'))
    expect(coverageUploads).toHaveLength(3)
    expect(coverageUploads.every(step => step.with['include-hidden-files'] === true && step.with['if-no-files-found'] === 'error')).toBe(true)
  }
  else {
    const workflow = await readWorkflow('.github/workflows/reusable-quality-platform.yml')
    expect(workflow.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    const merge = workflow.jobs['coverage-merge']
    expect(merge.needs).toEqual(['pr-context', 'build', 'coverage'])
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
  }
})

it('rejects unknown or mixed topology implementations instead of omitting a guard', () => {
  const workflow = uses => ({ jobs: Object.fromEntries(['build-pr', 'build-release-pr', 'build-full'].map(id => [id, { uses }])) })
  expect(verificationTopologyVariant(workflow('./.github/workflows/reusable-node-command.yml'))).toBe('baseline')
  expect(verificationTopologyVariant(workflow('./.github/workflows/reusable-quality-platform.yml'))).toBe('candidate')
  expect(() => verificationTopologyVariant(workflow('./.github/workflows/unknown.yml'))).toThrow('Unknown or mixed')
  const mixed = workflow('./.github/workflows/reusable-node-command.yml')
  mixed.jobs['build-full'].uses = './.github/workflows/reusable-quality-platform.yml'
  expect(() => verificationTopologyVariant(mixed)).toThrow('Unknown or mixed')
  delete mixed.jobs['build-pr']
  expect(() => verificationTopologyVariant(mixed)).toThrow('Unknown or mixed')
})

it.each(['command', 'environment', 'failure policy'])('detects a candidate native job bypass through its %s', async (change) => {
  const frozen = JSON.parse(await fs.readFile(new URL('./candidate-topology.json', import.meta.url), 'utf8'))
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
  expect(workflowTopology(workflow, 'candidate')).not.toEqual(expected)
})

it.each(['command', 'environment', 'failure policy', 'telemetry'])('detects a baseline native job bypass through its %s', async (change) => {
  const frozen = JSON.parse(await fs.readFile(new URL('./baseline-topology.json', import.meta.url), 'utf8'))
  const expected = frozen['.github/workflows/reusable-node-command.yml']
  const workflow = { jobs: structuredClone(expected) }
  const job = workflow.jobs.run
  if (change === 'command') {
    job.steps.find(step => step.name === 'Run command').run = 'node --version'
  }
  else if (change === 'environment') {
    job.env.BUILD_ARTIFACT_EXPECTED_COMMIT = 'unverified'
  }
  else if (change === 'telemetry') {
    job.env.WEAPP_VITE_VERIFICATION_TELEMETRY = '0'
  }
  else {
    job['continue-on-error'] = true
  }
  expect(workflowTopology(workflow, 'baseline')).not.toEqual(expected)
})

it('keeps every composite of the node support waves frozen with the shared consumer verification commands', async () => {
  const frozen = JSON.parse(await fs.readFile(new URL('./candidate-topology.json', import.meta.url), 'utf8'))
  const shared = '.github/actions/verify-consumer-node-support/action.yml'
  expect(frozen[shared].using).toBe('composite')
  const commands = frozen[shared].steps.filter(step => step.run).map(step => step.run)
  expect(commands).toContain('node packages/weapp-vite/scripts/verify-dashboard-public-types.mjs')
  expect(commands).toContain('node packages/weapp-vite/scripts/verify-vite-host-install.mjs wv')
  for (const name of ['run-consumer-node-support', 'run-consumer-node-support-v2']) {
    const delegates = frozen[`.github/actions/${name}/action.yml`].steps.filter(step => step.uses === './.github/actions/verify-consumer-node-support')
    expect(delegates).toHaveLength(1)
    expect(delegates[0].with).toEqual({ node_version: `\${{ inputs.node_version }}` })
  }
})

it('tells default-topology jobs from v2-only jobs by their own condition instead of the shared wrapper', async () => {
  const { jobs } = await readWorkflow('.github/workflows/reusable-consumer-platform.yml')
  expect(selectsOnlyOptInTopology(jobs['node-support-node-24'].if)).toBe(false)
  expect(selectsOnlyOptInTopology(jobs['node-support-v2'].if)).toBe(true)
  expect(selectsOnlyOptInTopology(jobs['consumer-batches-v2'].if)).toBe(true)
})
