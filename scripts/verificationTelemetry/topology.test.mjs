import fs from 'node:fs/promises'
import { expect, it } from 'vitest'
import YAML from 'yaml'
import { refreshTopology } from './refreshTopology.mjs'
import { assertQualityPlatformEntries, assertTopologyCoverage, workflowTopology } from './topology.mjs'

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

it('keeps the snapshot regenerable from the current workflows', async () => {
  await expect(refreshTopology({ check: true })).resolves.toBeTruthy()
})

it('keeps the frozen snapshot aligned with everything the PR entry reaches', async () => {
  const read = async (file) => {
    try {
      return await fs.readFile(new URL(file, root), 'utf8')
    }
    catch (error) {
      if (error.code === 'ENOENT') {
        return null
      }
      throw error
    }
  }
  await expect(assertTopologyCoverage({
    snapshot: await readSnapshot(),
    entry: '.github/workflows/ci-pr.yml',
    read,
  })).resolves.toBeUndefined()
})

it('rejects stale or unregistered files instead of silently leaving them outside the guard', async () => {
  const files = new Map([
    ['.github/workflows/ci-pr.yml', 'jobs:\n  a:\n    uses: ./.github/workflows/reusable-a.yml\n'],
    ['.github/workflows/reusable-a.yml', 'jobs:\n  a:\n    steps: []\n'],
  ])
  const read = async file => files.get(file) ?? null
  const frozen = {
    '.github/workflows/ci-pr.yml': { jobs: {} },
    '.github/workflows/reusable-a.yml': { jobs: {} },
  }
  await expect(assertTopologyCoverage({ snapshot: frozen, entry: '.github/workflows/ci-pr.yml', read })).resolves.toBeUndefined()
  // 新增的 reusable workflow 未登记时必须失败，而不是悄悄留在快照之外。
  files.set('.github/workflows/reusable-b.yml', 'jobs:\n  b:\n    steps: []\n')
  files.set('.github/workflows/ci-pr.yml', 'jobs:\n  a:\n    uses: ./.github/workflows/reusable-a.yml\n  b:\n    uses: ./.github/workflows/reusable-b.yml\n')
  await expect(assertTopologyCoverage({ snapshot: frozen, entry: '.github/workflows/ci-pr.yml', read })).rejects.toThrow('must be frozen')
  // 脱离引用图的陈旧键同样失败，避免快照继续保护已删除或改名的文件。
  await expect(assertTopologyCoverage({
    snapshot: { ...frozen, '.github/workflows/gone.yml': {} },
    entry: '.github/workflows/ci-pr.yml',
    read,
  })).rejects.toThrow('not reachable')
})

it('rejects unknown or mixed quality platform entries instead of omitting a guard', () => {
  const workflow = uses => ({ jobs: Object.fromEntries(['build', 'build-release-pr'].map(id => [id, { uses }])) })
  expect(() => assertQualityPlatformEntries(workflow('./.github/workflows/reusable-quality-platform.yml'))).not.toThrow()
  expect(() => assertQualityPlatformEntries(workflow('./.github/workflows/unknown.yml'))).toThrow('Unknown or mixed')
  const mixed = workflow('./.github/workflows/reusable-quality-platform.yml')
  mixed.jobs['build-release-pr'].uses = './.github/workflows/reusable-node-command.yml'
  expect(() => assertQualityPlatformEntries(mixed)).toThrow('Unknown or mixed')
  delete mixed.jobs.build
  expect(() => assertQualityPlatformEntries(mixed)).toThrow('Unknown or mixed')
})

it('keeps the original coverage command and publishes only after the native merge threshold verdict', async () => {
  const manifest = JSON.parse(await fs.readFile(new URL('package.json', root), 'utf8'))
  expect(manifest.scripts['test:coverage']).toBe('vitest run --configLoader bundle --coverage.enabled --exclude \'**/.codex-tmp/**\'')
  const workflow = await readWorkflow('.github/workflows/reusable-quality-platform.yml')
  expect(workflow.jobs.coverage.strategy.matrix.shard).toEqual([1, 2, 3, 4])
  const merge = workflow.jobs['coverage-merge']
  expect(merge.needs).toEqual(['build', 'coverage'])
  expect(merge.if).toBe(`\${{ !cancelled() && inputs.run_coverage && (inputs.shared_build_artifact != '' || needs.build.result == 'success') }}`)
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

/** 本地 composite 必须先由 checkout 落到 workspace，GitHub 才能在 job 起始时解析 action.yml。 */
function localActionsBeforeCheckout(workflow) {
  const violations = []
  for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
    let checkedOut = false
    for (const step of job.steps ?? []) {
      const uses = step.uses ?? ''
      if (uses.startsWith('actions/checkout@')) {
        checkedOut = true
      }
      if (uses.startsWith('./.github/actions/') && !checkedOut) {
        violations.push(`${id} ${uses}`)
      }
    }
  }
  return violations
}

it('loads every local composite action only after the workspace checkout', async () => {
  const violations = []
  for (const file of await fs.readdir(new URL('.github/workflows', root))) {
    if (/\.ya?ml$/u.test(file)) {
      for (const entry of localActionsBeforeCheckout(await readWorkflow(`.github/workflows/${file}`))) {
        violations.push(`${file} ${entry}`)
      }
    }
  }
  expect(violations).toEqual([])
  expect(localActionsBeforeCheckout({ jobs: { sample: { steps: [{ uses: './.github/actions/run-consumer-node-support-v2' }] } } }))
    .toEqual(['sample ./.github/actions/run-consumer-node-support-v2'])
  expect(localActionsBeforeCheckout({ jobs: { sample: { steps: [{ uses: 'actions/checkout@v7' }, { uses: './.github/actions/run-consumer-node-support-v2' }] } } }))
    .toEqual([])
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
