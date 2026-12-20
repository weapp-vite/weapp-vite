import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { affectedModels, baselineFile, checkResult, findDrift, indexModels } from './models.mjs'
import { probes, runProbe } from './probes.mjs'

const semanticFile = 'scripts/tla/semantics.json'

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trimEnd()
  const commit = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`)
  const ancestor = git('merge-base', commit, 'HEAD')
  return [
    ...git('diff', '--no-renames', '--name-only', '-z', ancestor, '--').split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z', '--', 'packages', 'packages-runtime', 'scripts/tla').split('\0'),
  ]
}

async function checkModel(model, directory) {
  const raw = path.join(directory, 'counterexample.raw')
  const result = spawnSync(process.execPath, ['node_modules/tla/dist/cli.js', '-noTE', '-dumpTrace', 'json', raw, model], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  if (result.error) {
    throw result.error
  }
  process.stdout.write(result.stdout)
  process.stderr.write(result.stderr)
  if (existsSync(raw)) {
    const { projectTrace } = await import('./replay.mjs')
    const trace = path.join(directory, `${model.replaceAll('/', '-')}.json`)
    try {
      writeFileSync(trace, JSON.stringify(projectTrace(JSON.parse(readFileSync(raw, 'utf8')))))
    }
    finally {
      unlinkSync(raw)
    }
    throw new Error(`[tla] 反例回放：pnpm tla:replay ${model} ${path.relative('.', trace)}`)
  }
  checkResult(result.status, result.stdout, result.stderr, 1)
  const count = /^\d+ states generated, (\d+) distinct states found,/mu.exec(result.stdout)
  return Number(count?.[1])
}

async function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      affected: { type: 'boolean' },
      drift: { type: 'boolean' },
      review: { type: 'boolean' },
      base: { type: 'string' },
      semantic: { type: 'boolean' },
      accept: { type: 'boolean' },
    },
  })
  if ([values.review, values.affected, values.drift, values.semantic, values.accept].filter(Boolean).length > 1
    || (values.base !== undefined && !values.affected) || ((values.review || values.accept) ? !positionals.length : positionals.length)) {
    throw new Error('用法：verify:tla | verify:tla:drift | verify:tla:semantic | verify:tla:affected [--base ref] | tla:review[:semantic] <模型路径...>')
  }
  const models = indexModels()
  const reviewed = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {}
  if (values.review) {
    for (const model of positionals) {
      const entry = models.find(item => item.model === model)
      if (entry) {
        reviewed[model] = entry.digest
      }
      else if (Object.hasOwn(reviewed, model)) {
        delete reviewed[model]
      }
      else {
        throw new Error(`未知模型：${model}`)
      }
    }
    writeFileSync(baselineFile, `${JSON.stringify(reviewed, Object.keys(reviewed).sort(), 2)}\n`)
    return
  }
  const drift = findDrift(models, reviewed)
  if (drift.length) {
    throw new Error(`发现 ${drift.length} 项漂移，请核对源码、模型和回归后再运行 pnpm tla:review：\n${drift.join('\n')}`)
  }
  for (const { model } of models) {
    if (typeof probes.get(model) !== 'function') {
      throw new TypeError(`缺少生产实现对照：${model}`)
    }
  }
  console.log(`[tla] drift=0 models=${models.length}`)
  if (values.drift) {
    return
  }
  const baseline = existsSync(semanticFile) ? JSON.parse(readFileSync(semanticFile, 'utf8')) : {}
  const { behavior, loadMachine } = await import('./machine.mjs')
  if (values.accept) {
    for (const model of positionals) {
      if (models.some(item => item.model === model)) {
        baseline[model] = behavior(await loadMachine(model))
      }
      else if (Object.hasOwn(baseline, model)) {
        delete baseline[model]
      }
      else {
        throw new Error(`未知模型：${model}`)
      }
    }
    const sorted = Object.fromEntries(Object.keys(baseline).sort().map(model => [model, baseline[model]]))
    writeFileSync(semanticFile, `${JSON.stringify(sorted, null, 2)}\n`)
    return
  }
  const inventory = new Set(models.map(item => item.model))
  for (const model of [...Object.keys(baseline), ...probes.keys()]) {
    if (!inventory.has(model)) {
      throw new Error(`失效的语义基线或回放关联：${model}`)
    }
  }
  const selected = values.affected ? affectedModels(models, changedFiles(values.base ?? 'origin/main')) : models
  console.log(`[tla] selected=${selected.length} skipped=${models.length - selected.length}`)
  if (!selected.length) {
    return
  }
  mkdirSync('.tmp/tla', { recursive: true })
  const directory = mkdtempSync(path.resolve('.tmp/tla/run-'))
  const evidence = {}
  for (const { model, sources } of selected) {
    console.log(`[tla] ${model} ← ${sources.join(', ')}`)
    const checkedStates = values.semantic ? undefined : await checkModel(model, directory)
    const machine = await loadMachine(model)
    const current = behavior(machine)
    if (!values.semantic && checkedStates !== current.states) {
      throw new Error(`${model}: TLC 状态数 ${checkedStates} 与回放状态数 ${current.states} 不一致`)
    }
    const probe = probes.get(model)
    if (current.digest !== baseline[model]?.digest || current.states !== baseline[model].states || current.edges !== baseline[model].edges) {
      throw new Error(`${model}: 模型语义漂移 ${JSON.stringify(baseline[model])} → ${JSON.stringify(current)}`)
    }
    const actions = await runProbe(probe, machine)
    console.log(`[tla] 真实实现回放通过：${model} (${actions.length} 步)`)
    evidence[model] = { ...current, probe: probe.name, actions, checkedStates }
  }
  writeFileSync(path.join(directory, 'summary.json'), JSON.stringify(evidence, null, 2))
}

await run()
