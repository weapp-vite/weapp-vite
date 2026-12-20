import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { affectedModels, baselineFile, checkResult, findDrift, indexModels } from './models.mjs'

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trimEnd()
  const commit = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`)
  const ancestor = git('merge-base', commit, 'HEAD')
  return [
    ...git('diff', '--no-renames', '--name-only', '-z', ancestor, '--').split('\0'),
    ...git('ls-files', '--others', '--exclude-standard', '-z', '--', 'packages', 'packages-runtime', 'scripts/tla').split('\0'),
  ]
}

function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { affected: { type: 'boolean' }, drift: { type: 'boolean' }, review: { type: 'boolean' }, base: { type: 'string' } },
  })
  if ([values.review, values.affected, values.drift].filter(Boolean).length > 1
    || (values.base !== undefined && !values.affected) || (values.review ? !positionals.length : positionals.length)) {
    throw new Error('用法：verify:tla | verify:tla:drift | verify:tla:affected [--base ref] | tla:review <模型路径...>')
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
  console.log(`[tla] drift=0 models=${models.length}`)
  if (values.drift) {
    return
  }
  const selected = values.affected ? affectedModels(models, changedFiles(values.base ?? 'origin/main')) : models
  console.log(`[tla] selected=${selected.length} skipped=${models.length - selected.length}`)
  if (!selected.length) {
    return
  }
  for (const { model, sources } of selected) {
    console.log(`[tla] ${model} ← ${sources.join(', ')}`)
  }
  const result = spawnSync(process.execPath, ['node_modules/tla/dist/cli.js', '-noTE', ...selected.map(item => item.model)], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  if (result.error) {
    throw result.error
  }
  process.stdout.write(result.stdout)
  process.stderr.write(result.stderr)
  checkResult(result.status, result.stdout, result.stderr, selected.length)
}

run()
