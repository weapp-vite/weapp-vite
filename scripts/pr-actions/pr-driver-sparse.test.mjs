import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const root = fileURLToPath(new URL('../..', import.meta.url))
const workflowDirectory = path.join(root, '.github/workflows')

/** 冻结驱动只用稀疏签出取回验证入口的静态依赖，缺文件会在执行 job 内以 ENOENT 暴露。 */
function readSparseDrivers() {
  const drivers = []
  for (const name of readdirSync(workflowDirectory).filter(file => file.endsWith('.yml'))) {
    const workflow = parse(readFileSync(path.join(workflowDirectory, name), 'utf8'))
    for (const [job, definition] of Object.entries(workflow.jobs ?? {})) {
      const steps = Array.isArray(definition?.steps) ? definition.steps : []
      for (const step of steps) {
        const directory = step.with?.path
        const sparse = step.with?.['sparse-checkout']
        if (typeof directory !== 'string' || !directory.startsWith('.tmp/') || typeof sparse !== 'string') {
          continue
        }
        drivers.push({
          name,
          job,
          patterns: sparse.split('\n').map(pattern => pattern.trim()).filter(Boolean),
          entries: driverEntries(steps, directory),
        })
      }
    }
  }
  return drivers
}

/** 驱动目录下被执行的文件既是 action 定义，也包括 run 步骤直接调用的脚本。 */
function driverEntries(steps, directory) {
  const entries = new Set()
  for (const step of steps) {
    const uses = step.uses
    if (typeof uses === 'string' && uses.startsWith(`./${directory}/`)) {
      const relative = uses.slice(directory.length + 3)
      addActionEntries(entries, path.posix.extname(relative) ? relative : `${relative}/action.yml`)
    }
    if (typeof step.run === 'string') {
      const pattern = new RegExp(`${escapeRegExp(directory)}/([\\w./-]+\\.(?:mjs|js|cjs))`, 'gu')
      for (const match of step.run.matchAll(pattern)) {
        entries.add(match[1])
      }
    }
  }
  return entries
}

/** composite 通过 *_ROOT 环境变量回到驱动根目录再调用脚本，需一并纳入闭包。 */
function addActionEntries(entries, file) {
  entries.add(file)
  if (!file.endsWith('.yml')) {
    return
  }
  const source = readFileSync(path.join(root, file), 'utf8')
  for (const match of source.matchAll(/\$[A-Z_]+_ROOT\/([^"'\s]+)/gu)) {
    entries.add(match[1])
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

function resolveModule(importer, specifier) {
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier))
  for (const candidate of [target, `${target}.mjs`, `${target}.js`, `${target}.cjs`, `${target}/index.mjs`]) {
    if (existsSync(path.join(root, candidate))) {
      return candidate
    }
  }
  throw new Error(`Cannot resolve ${specifier} from ${importer}`)
}

/** 只跟随相对导入；外部包与 node: 内置模块由 runner 环境负责, 不在稀疏清单范围。 */
function moduleClosure(entries) {
  const files = new Set()
  const queue = [...entries]
  while (queue.length > 0) {
    const file = queue.pop()
    if (files.has(file)) {
      continue
    }
    files.add(file)
    if (!/\.(?:mjs|js|cjs)$/u.test(file)) {
      continue
    }
    const source = readFileSync(path.join(root, file), 'utf8')
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/gu)) {
      queue.push(resolveModule(file, match[1]))
    }
  }
  if (files.has('.github/scripts/ci-toolchain.mjs')) {
    files.add('package.json')
    files.add('.node-version')
  }
  return files
}

function uncoveredFiles(patterns, files) {
  return [...files].filter(file => !patterns.some(pattern => file === pattern || file.startsWith(`${pattern}/`)))
}

describe('frozen driver sparse checkouts', () => {
  it('ships the full static dependency closure of every sparse driver', () => {
    const drivers = readSparseDrivers()
    expect(drivers.length).toBeGreaterThan(0)
    for (const driver of drivers) {
      expect(driver.entries.size, `${driver.name}: ${driver.job}`).toBeGreaterThan(0)
      expect(uncoveredFiles(driver.patterns, moduleClosure(driver.entries)), `${driver.name}: ${driver.job}`).toEqual([])
    }
  })

  it('detects a sparse driver that drops a transitive import', () => {
    const files = moduleClosure(new Set(['.github/scripts/validate-job-pr-context.mjs']))
    expect(files).toContain('scripts/nativeAddonPublication/targets.mjs')
    const incomplete = ['package.json', '.github', '.node-version', 'scripts/verification/documentPolicy.mjs']
    expect(uncoveredFiles(incomplete, files)).toEqual(['scripts/nativeAddonPublication/targets.mjs'])
  })
})
