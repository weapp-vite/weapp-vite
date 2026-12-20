import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { resolvePrCheckPolicy } from '../../.github/scripts/pr-check-policy.mjs'
import { matchesFilters, profilePaths } from '../../.github/scripts/pr-context.mjs'
import { affectedModels, baselineFile, checkResult, findDrift, indexModels } from '../tla/models.mjs'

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

it('rejects partial checks even if the checker exits successfully', () => {
  const pass = 'Model checking completed. No error has been found.'
  expect(() => checkResult(0, pass, '', 2)).toThrow(/1\/2/u)
  expect(() => checkResult(0, pass, 'tla-ts checks 1 of the 2 functions', 1)).toThrow(/跳过/u)
  expect(() => checkResult(1, pass, '', 1)).toThrow(/退出码 1/u)
})
