import { appendFileSync, readFileSync, realpathSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/**
 * 选择器只接受三类输入，其余一律拒绝，避免拼写错误静默透传给 actions/setup-node：
 * 1. `default` —— 精确钉住 `.node-version`
 * 2. `lts` 与 `lts-1` —— 支持线别名，保持浮动
 * 3. 精确 semver —— 原样透传，用于策略 minimum 与跨作业冻结的当轮解析结果
 *
 * 空串一律拒绝：三个调用方 action 的 `node-version` 都是必填，仓库内没有任何调用点靠
 * 默认值取版本。此前空串等价于 `default`，一旦某个表达式展开为空（矩阵缺键、output 未
 * 产出）就会静默钉到仓库基线，把配置错误伪装成一次正常的基线运行。
 *
 * 别名必须保持浮动：node-support 计划靠 `lts`/`lts-1` 当轮解析出的实际主版本
 * 与策略表比对来发现 LTS 换代（见 scripts/nodeSupport/contracts.mjs）。若在此把别名
 * 钉回策略表，漂移探测会失效，支持线换代将被静默忽略。
 *
 * 不接受裸 major：仓库没有任何调用点传裸 major，且钉 preferred 会让 check-latest 恒真，
 * 破坏「别名浮动、精确版本钉死」的分层。裸 major 落到未知输入分支被拒绝。
 *
 * 拼写分层：`lts` / `lts-1` 是仓库短名，只用于本仓库的 composite 与 reusable workflow；
 * `lts/*` / `lts/-1` 是 actions/setup-node 的官方语法，只用于直接调用官方 action 的地方
 * （那些 job 不 checkout 本仓库，跑不了本选择器）。两套拼写都能解析，但脚本
 * scripts/ci-node-minimum.test.ts 会按调用点归属强制各用各的，避免同一个概念出现两种写法。
 *
 * 本文件被 setup-node-pnpm 以 `$GITHUB_ACTION_PATH/../setup-node/selector.mjs` 引用，而不是
 * `uses: ./.github/actions/setup-node`：跨 checkout 的 driver 副本（`./driver/`、`./candidate/`、
 * `.tmp/pr-driver/`）必须运行**该 action 自己所属 ref** 的选择器与策略表，而 `uses:` 解析的是
 * 运行时 workspace，会指到被测 ref 的实现，破坏可信 driver 边界。改动目录结构时必须同步这条引用。
 */
const LTS_ALIASES = new Map([
  ['lts', 'lts/*'],
  ['lts/*', 'lts/*'],
  ['lts-1', 'lts/-1'],
  ['lts/-1', 'lts/-1'],
])

const EXACT_VERSION = /^(\d+)\.\d+\.\d+$/u

function compareVersions(left, right) {
  const a = left.split('.').map(Number)
  const b = right.split('.').map(Number)
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) {
      return a[index] - b[index]
    }
  }
  return 0
}

/** 固定版本来自当前 action 所属 checkout，不能读取被测工程的工作目录。 */
export function resolveNodeSelector(requested = '', fixed = readFileSync(new URL('../../../.node-version', import.meta.url), 'utf8').trim()) {
  const policy = JSON.parse(readFileSync(new URL('../../ci-toolchain.json', import.meta.url), 'utf8'))
  const support = policy.node.support
  const selector = String(requested).trim()

  // 换行会污染 GITHUB_OUTPUT，必须在任何解析之前拒绝。
  if (/[\r\n]/u.test(selector)) {
    throw new Error('Node.js selector must fit on one line')
  }
  if (!selector) {
    throw new Error('Node.js selector 不能为空：调用方必须显式传 default、lts、lts-1 或精确版本')
  }
  if (selector === 'default') {
    return { version: fixed }
  }
  if (LTS_ALIASES.has(selector)) {
    return { version: LTS_ALIASES.get(selector) }
  }
  const exact = EXACT_VERSION.exec(selector)
  if (exact) {
    const major = exact[1]
    const floor = support[major]?.minimum
    if (!floor) {
      // 精确版本也可能是 lts/lts-1 当轮解析后回填的结果；此时主版本不在策略表即说明 LTS 已换代。
      throw new Error(`Node ${selector} 不属于任何已登记的 CI 支持线（若来自 lts/lts-1 的当轮解析，说明 LTS 已换代，先更新 ci-toolchain.json 的 node.support）`)
    }
    if (compareVersions(selector, floor) < 0) {
      throw new Error(`Node ${selector} 低于支持线 ${major} 的策略下限 ${floor}`)
    }
    return { version: selector }
  }
  throw new Error(`未知 Node 选择器：${selector}（可用 default、lts、lts-1 或精确版本）`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const selected = resolveNodeSelector(process.env.CI_NODE_VERSION)
  appendFileSync(process.env.GITHUB_OUTPUT, `node-version=${selected.version}\n`)
}
