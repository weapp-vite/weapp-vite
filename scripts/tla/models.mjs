import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { globSync } from 'tinyglobby'

export const baselineFile = 'scripts/tla/reviewed.json'

/** 从模型头部读取唯一的源码清单，组合模型可与单模块模型共享源码。 */
export function indexModels(root = '.') {
  const paths = globSync(['packages/**/*.tla.ts', 'packages-runtime/**/*.tla.ts'], {
    cwd: root,
    ignore: ['**/node_modules/**', '**/dist/**'],
    followSymbolicLinks: false,
  }).sort()
  if (!paths.length) {
    throw new Error('没有发现 TLA-ts 模型')
  }
  const read = file => readFileSync(`${root}/${file}`, 'utf8').replaceAll('\r\n', '\n')
  return paths.map((model) => {
    const text = read(model)
    const sections = text.split('*/', 1)[0].split(' * 对应源码：\n')
    if (sections.length !== 2) {
      throw new Error(`${model}: 必须且只能有一段对应源码`)
    }
    const lines = sections[1].split('\n *\n', 1)[0].split('\n')
    const sources = lines.map((line) => {
      const file = /^ \* - `(packages(?:-runtime)?\/[\w-]+\/src\/(?:[\w-]+\/)*[\w.-]+\.ts)`$/u.exec(line)?.[1]
      if (!file || file.endsWith('.tla.ts') || file.endsWith('.test.ts')) {
        throw new Error(`${model}: 无效的对应源码 ${line}`)
      }
      return file
    })
    if (!sources.length || new Set(sources).size !== sources.length) {
      throw new Error(`${model}: 对应源码缺失或重复`)
    }
    const hash = createHash('sha256').update(text)
    for (const file of sources) {
      hash.update('\0').update(read(file))
    }
    return { model, sources, digest: hash.digest('hex') }
  })
}

export function findDrift(models, reviewed) {
  const current = new Map(models.map(item => [item.model, item.digest]))
  return [...new Set([...current.keys(), ...Object.keys(reviewed)])]
    .filter(model => current.get(model) !== reviewed[model])
}

/** tla 可能只检查部分导出仍返回成功；升级时需核对完成标志和警告格式。 */
export function checkResult(status, stdout, stderr, expected) {
  const completed = stdout.match(/^Model checking completed\. No error has been found\./gmu)?.length ?? 0
  if (status !== 0 || completed !== expected || /tla-ts (?:checks \d+ of the|can't check any export|calls no )/u.test(`${stdout}\n${stderr}`)) {
    throw new Error(`模型未完整验证或存在跳过导出：${completed}/${expected}，退出码 ${status}`)
  }
}

export function affectedModels(models, changed) {
  if (changed.some(file => file === 'package.json' || file === 'pnpm-lock.yaml' || file === 'pnpm-workspace.yaml'
    || file === '.github/workflows/validate-ci-policy.yml' || file === '.github/pr-checks.json'
    || (file.startsWith('scripts/tla/') && file !== baselineFile))) {
    return models
  }
  const files = new Set(changed)
  return models.filter(({ model, sources }) => files.has(model) || sources.some(file => files.has(file)))
}
