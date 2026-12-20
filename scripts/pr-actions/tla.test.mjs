import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters, profilePaths } from '../../.github/scripts/pr-context.mjs'
import { behavior, loadMachine } from '../tla/machine.mjs'
import { affectedModels, baselineFile, checkResult, findDrift, indexModels } from '../tla/models.mjs'
import { runProbe } from '../tla/probes.mjs'
import { projectTrace, replay } from '../tla/replay.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const models = indexModels(root)

it('routes every model and linked implementation into approved CI policy checks', () => {
  const policy = resolvePrCheckPolicy(JSON.parse(readFileSync(path.join(root, '.github/pr-checks.json'), 'utf8')))
  const filters = profilePaths('ci-policy', policy.prProfiles['ci-policy'], policy.alwaysPaths)
  for (const file of [baselineFile, ...models.flatMap(({ model, sources }) => [model, ...sources])]) {
    expect(matchesFilters([file], filters), file).toBe(true)
  }
})

it('selects both watcher models once without turning a review receipt into a full run', () => {
  const watcher = 'packages/weapp-vite/src/runtime/watcher'
  const changed = [baselineFile, `${watcher}Plugin.ts`, `${watcher}/controllerClose.ts`]
  expect(affectedModels(models, changed).map(item => item.model)).toEqual([
    `${watcher}/watcherService.tla.ts`,
    `${watcher}/watcherServiceSession.tla.ts`,
  ])
  expect(affectedModels(models, ['packages-runtime/wevu/src/scheduler.tla.ts']).map(item => item.model)).toEqual(['packages-runtime/wevu/src/scheduler.tla.ts'])
  expect(affectedModels(models, ['README.md'])).toEqual([])
  expect(affectedModels(models, ['scripts/tla/verify.mjs'])).toEqual(models)
  expect(affectedModels(models, ['pnpm-workspace.yaml'])).toEqual(models)
})

it('detects source, model and inventory drift but ignores checkout line endings', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tla-drift-'))
  try {
    const source = 'packages/demo/src/work.ts'
    const model = 'packages/demo/src/work.tla.ts'
    const header = `/**\n * 对应源码：\n * - \`${source}\`\n *\n */\n`
    mkdirSync(path.dirname(path.join(dir, source)), { recursive: true })
    writeFileSync(path.join(dir, model), header)
    writeFileSync(path.join(dir, source), 'start()\n')
    const initial = indexModels(dir)
    const reviewed = { [model]: initial[0].digest }
    expect(findDrift(initial, {})).toEqual([model])
    expect(findDrift(initial, { ...reviewed, removed: 'old' })).toEqual(['removed'])
    writeFileSync(path.join(dir, source), 'start()\r\n')
    expect(findDrift(indexModels(dir), reviewed)).toEqual([])
    writeFileSync(path.join(dir, source), 'stop()\n')
    expect(findDrift(indexModels(dir), reviewed)).toEqual([model])
    writeFileSync(path.join(dir, source), 'start()\n')
    writeFileSync(path.join(dir, model), `${header}let active = false`)
    expect(findDrift(indexModels(dir), reviewed)).toEqual([model])
    rmSync(path.join(dir, source))
    expect(() => indexModels(dir)).toThrow(/work\.ts/u)
    writeFileSync(path.join(dir, model), '/** no sources */')
    expect(() => indexModels(dir)).toThrow(/对应源码/u)
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('blocks a new model without a production comparison even after source review', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'tla-uncovered-'))
  try {
    const source = 'packages/demo/src/task.ts'
    const model = 'packages/demo/src/task.tla.ts'
    const script = path.join(root, 'scripts/tla/verify.mjs')
    mkdirSync(path.join(cwd, 'packages/demo/src'), { recursive: true })
    mkdirSync(path.join(cwd, 'scripts/tla'), { recursive: true })
    writeFileSync(path.join(cwd, source), 'export const task = false')
    writeFileSync(path.join(cwd, model), `/**\n * 对应源码：\n * - \`${source}\`\n *\n */\nlet closed = false\nexport function close() { closed = true }\nexport function valid() { return !closed }`)
    execFileSync(process.execPath, [script, '--review', model], { cwd })
    const result = spawnSync(process.execPath, [script, '--drift'], { cwd, encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(`缺少生产实现对照：${model}`)
  }
  finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it('does not count a guarded no-op as exercising a production scenario', async () => {
  const machine = await loadMachine(path.join(root, 'packages-runtime/wevu/src/scheduler.tla.ts'))
  await expect(runProbe(async ({ initial, step }) => {
    step(initial, 'startFlush', [])
  }, machine)).rejects.toThrow(/未推进任何模型状态/u)
})

it('distinguishes equal-size graphs with opposite action effects, not comment changes', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tla-behavior-'))
  try {
    const model = path.join(dir, 'flag.tla.ts')
    const source = `let flag = false
export function set(value: boolean) { flag = value }
export function valid() { return !flag }`
    writeFileSync(model, source)
    const initial = behavior(await loadMachine(model))
    expect(initial.states).toBe(2)
    writeFileSync(model, `// formatting only\n${source}`)
    expect(behavior(await loadMachine(model))).toEqual(initial)
    writeFileSync(model, source.replace('flag = value', 'flag = !value'))
    const inverted = behavior(await loadMachine(model))
    expect(inverted.states).toBe(initial.states)
    expect(inverted.edges).toBe(initial.edges)
    expect(inverted.digest).not.toBe(initial.digest)
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('replays numbered TLC steps, rejects a changed argument and detects the first divergent state', async () => {
  const machine = await loadMachine(path.join(root, 'packages-runtime/wevu/src/scheduler.tla.ts'))
  const first = [1, machine.initial]
  const second = [2, { ...machine.initial, j1InQueue: true, totalEnqueued: 1, isFlushPending: true, currentFlushOwner: 'queued' }]
  const call = { name: 'queueJob', parameters: ['job_1'], context: { job_1: 'j1' } }
  const trace = { counterexample: { state: [first, second], action: [[first, call, second], [second, call, second]] } }
  expect(replay(machine, projectTrace(trace))).toEqual(second[1])
  call.context.job_1 = 'j2'
  expect(() => replay(machine, trace)).toThrow(/轨迹分歧/u)
  call.context.job_1 = 'j3'
  expect(() => replay(machine, trace)).toThrow(/参数越界/u)
  call.name = 'restore'
  expect(() => replay(machine, trace)).toThrow(/未知动作/u)
  trace.counterexample.action = []
  expect(() => replay(machine, trace)).toThrow(/缺边/u)
})

it('projects only declared model scalars from a liveness trace, without serializing interpreter objects', () => {
  const heap = {
    globalEnv: 2,
    envs: { pages: [[{ b: { '<<120>>': { value: { type: 'number', value: { k: 'int', i: 3 } } } } }, { declRec: 1 }]] },
    objs: { unrelated: 'internal data' },
  }
  const first = [1, { heap }]
  const trace = projectTrace({ counterexample: { state: [first], action: [[first, { name: 'step' }, first]] } })
  expect(trace.counterexample.state).toEqual([[1, { x: 3 }]])
  expect(trace.counterexample.action[0][2]).toEqual([1, { x: 3 }])
})

it('rejects partial checks even if the checker exits successfully', () => {
  const pass = 'Model checking completed. No error has been found.'
  expect(() => checkResult(0, pass, '', 2)).toThrow(/1\/2/u)
  expect(() => checkResult(0, pass, 'tla-ts checks 1 of the 2 functions', 1)).toThrow(/跳过/u)
  expect(() => checkResult(1, pass, '', 1)).toThrow(/退出码 1/u)
})
