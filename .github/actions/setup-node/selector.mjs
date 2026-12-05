import { appendFileSync, readFileSync, realpathSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/** 固定版本来自当前 action 所属 checkout，不能读取被测工程的工作目录。 */
export function resolveNodeSelector(requested = '', fixed = readFileSync(new URL('../../../.node-version', import.meta.url), 'utf8').trim()) {
  const policy = JSON.parse(readFileSync(new URL('../../ci-toolchain.json', import.meta.url), 'utf8'))
  const preferred = policy.node.preferred
  const selector = String(requested).trim()
  if (!selector || selector === 'default') {
    return { version: fixed, checkLatest: false }
  }
  // lts/lts-1 指策略支持线中最高和次高的 major，不依赖远端 LTS 命名或当前时间。
  const ltsOffset = selector === 'lts' || selector === 'lts/*'
    ? 1
    : selector === 'lts-1' || selector === 'lts/-1'
      ? 2
      : 0
  if (ltsOffset > 0) {
    const supportMajors = [...(policy.node.supportMajors ?? [])].sort((left, right) => Number(left) - Number(right))
    const major = String(supportMajors.at(-ltsOffset))
    if (!Object.hasOwn(preferred, major)) {
      throw new Error(`Node.js selector ${selector} has no supported LTS lane`)
    }
    return { version: `^${preferred[major]}`, checkLatest: true }
  }
  if (Object.hasOwn(preferred, selector)) {
    return { version: `^${preferred[selector]}`, checkLatest: true }
  }
  if (/[\r\n]/u.test(selector)) {
    throw new Error('Node.js selector must fit on one line')
  }
  return { version: selector, checkLatest: false }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const selected = resolveNodeSelector(process.env.CI_NODE_VERSION)
  appendFileSync(process.env.GITHUB_OUTPUT, `node-version=${selected.version}\ncheck-latest=${selected.checkLatest}\n`)
}
