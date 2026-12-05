/* eslint-disable no-template-curly-in-string -- GitHub Actions 表达式需要按字面量核验。 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from 'yaml'
import { checkDocumentationAdmission } from './documentation.mjs'
import { validateMergeProtectionPolicy } from './mergeProtection.mjs'
import { checkReleaseIntentAdmission } from './releaseIntent.mjs'
import { check } from './report.mjs'

const list = value => value === undefined ? [] : Array.isArray(value) ? value : [value]
const sorted = value => [...value].sort()
function expression(value) {
  return typeof value === 'string'
    ? value.replace(/^\s*\$\{\{|\}\}\s*$/gu, '').replace(/'[^']*'|"[^"]*"|\s+/gu, match => match.trim() ? match : '')
    : value
}

// 只核对已约定的保护表达式，不执行仓库 YAML 中的代码。
const reportGuards = {
  'comment': `contains(fromJSON('["CI Performance","Wevu Runtime Size"]'), github.event.workflow_run.name) && github.event.workflow_run.event == 'workflow_dispatch'`,
  'report-v2': `github.event_name == 'workflow_run'
    && ((github.event.workflow_run.path == '.github/workflows/ci-performance.yml'
    && github.event.workflow_run.event == 'workflow_dispatch')
    || (github.event.workflow_run.path == '.github/workflows/nightly-performance.yml'
    && (github.event.workflow_run.event == 'workflow_dispatch' || github.event.workflow_run.event == 'schedule')))`,
  'native-pr-report': `(github.event_name == 'workflow_run'
    && github.event.workflow_run.path == '.github/workflows/ci-pr.yml'
    && (github.event.workflow_run.event == 'pull_request' || github.event.workflow_run.event == 'workflow_dispatch')
    && github.event.workflow_run.conclusion == 'success')
    || (github.event_name == 'workflow_dispatch'
    && github.ref_type == 'branch'
    && github.ref_name == github.event.repository.default_branch)`,
}

/** 统一处理 Actions 允许的字符串、数组和映射触发语法，避免漏掉简写入口。 */
function events(value) {
  if (typeof value === 'string' || Array.isArray(value)) {
    return Object.fromEntries(list(value).map(name => [name, null]))
  }
  if (!value || typeof value !== 'object') {
    throw new TypeError('workflow 缺少有效的 on 配置')
  }
  return value
}

export async function readLocalAdmission(root) {
  const github = path.join(root, '.github')
  const policy = JSON.parse(await readFile(path.join(github, 'pr-admission.json'), 'utf8'))
  if (!policy || typeof policy.environment !== 'string' || !policy.environment
    || !Array.isArray(policy.reviewers) || policy.reviewers.length === 0 || policy.reviewers.some(value => typeof value !== 'string' || !value)
    || new Set(policy.reviewers).size !== policy.reviewers.length
    || typeof policy.preventSelfReview !== 'boolean' || typeof policy.canAdminsBypass !== 'boolean'
    || !Number.isSafeInteger(policy.waitTimer) || policy.waitTimer < 0
    || policy.deploymentBranchPolicy !== null || typeof policy.forkApprovalPolicy !== 'string') {
    throw new TypeError('无效的 .github/pr-admission.json 审批配置')
  }
  validateMergeProtectionPolicy(policy.mergeProtection)
  const profiles = JSON.parse(await readFile(path.join(github, 'pr-checks.json'), 'utf8'))
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || Object.keys(profiles).length === 0) {
    throw new TypeError('无效的 .github/pr-checks.json 检查清单')
  }
  const directory = path.join(github, 'workflows')
  const workflows = {}
  for (const name of sorted((await readdir(directory)).filter(name => /\.ya?ml$/u.test(name)))) {
    workflows[name] = parse(await readFile(path.join(directory, name), 'utf8'))
  }
  return { policy, profiles, workflows }
}

/** 必需检查始终给出终态；只有批准且成功规划、未取消的路径能执行候选步骤。 */
function checkVerdictAdmission(job, profiles, add) {
  const admitted = 'github.event_name == \'pull_request\' || (github.event_name == \'workflow_dispatch\' && github.ref_type == \'branch\' && github.ref_name == github.event.repository.default_branch)'
  const candidate = '${{ success() && !cancelled() && needs.approval.result == \'success\' && needs.plan.result == \'success\' }}'
  add('verdict 绑定唯一汇总检查', 'PR snapshot checks', job.name)
  add('verdict 等待全部冻结检查', sorted(['approval', 'plan', ...Object.keys(profiles), 'documentation']), sorted(list(job.needs)))
  add('verdict 在所有准入终态运行且跳过关闭事件', expression(`always() && (${admitted})`), expression(job.if))
  add('verdict 保持静态只读任务', {
    runner: 'ubuntu-latest',
    minutes: 5,
    permissions: { contents: 'read' },
  }, { runner: job['runs-on'], minutes: job['timeout-minutes'], permissions: job.permissions })
  add('verdict 不接受额外执行配置', sorted(['name', 'needs', 'if', 'runs-on', 'timeout-minutes', 'permissions', 'steps']), sorted(Object.keys(job)))
  add('verdict 仅执行静态裁决脚本', [
    { uses: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', if: candidate, with: { 'ref': '${{ github.sha }}', 'persist-credentials': false } },
    { uses: './.github/actions/setup-node', if: candidate, with: { 'node-version': 'lts-1' } },
    {
      id: 'snapshot',
      name: 'Check frozen snapshot results',
      if: candidate,
      env: { PR_FROZEN_CONTEXT: '${{ needs.plan.outputs.pr_context }}', PR_NEEDS_JSON: '${{ toJSON(needs) }}' },
      run: 'node .github/scripts/native-pr-verdict.mjs',
    },
    {
      name: 'Require successful terminal result',
      if: 'always()',
      env: { PR_APPROVAL_RESULT: '${{ needs.approval.result }}', PR_PLAN_RESULT: '${{ needs.plan.result }}', PR_VERDICT_RESULT: '${{ steps.snapshot.outcome }}' },
      run: 'test "$PR_APPROVAL_RESULT" = success\ntest "$PR_PLAN_RESULT" = success\ntest "$PR_VERDICT_RESULT" = success\n',
    },
    { name: 'Reject cancelled run', if: 'cancelled()', run: 'exit 1' },
  ], job.steps)
}

/** 核对审批入口及依赖边界；新增任务必须显式登记，不能成为审批前的独立根节点。 */
export function checkLocalAdmission({ policy, profiles, workflows }) {
  const results = []
  const add = (name, expected, actual) => results.push(check(name, expected, actual))
  const triggers = Object.fromEntries(Object.entries(workflows).map(([name, workflow]) => [name, events(workflow?.on)]))
  const listeners = event => sorted(Object.keys(triggers).filter(name => Object.hasOwn(triggers[name], event)))
  add('唯一 PR 入口', ['ci-pr.yml'], listeners('pull_request'))
  add('可信 pull_request_target 入口', ['ci-pr.yml'], listeners('pull_request_target'))
  checkReleaseIntentAdmission(workflows['release-intent-auto.yml'], policy, add, expression)
  for (const event of ['pull_request_review', 'pull_request_review_comment']) {
    add(`${event} 不另行启动检查`, [], listeners(event))
  }
  const pr = workflows['ci-pr.yml'] ?? {}
  add('原生入口名称', 'PR CI', pr.name)
  add('原生重验标题绑定全部 pins', '${{ github.event_name == \'workflow_dispatch\' && format(\'PR CI refresh #{0} head={1} base={2} merge={3}\', inputs.pr-number, inputs.head-sha, inputs.base-sha, inputs.merge-sha) || github.event.pull_request.title }}', pr['run-name'])
  add('原生触发事件', {
    pull_request: { types: ['opened', 'synchronize', 'reopened'] },
    pull_request_target: { types: ['closed'] },
    workflow_dispatch: { inputs: Object.fromEntries(['pr-number', 'head-sha', 'base-sha', 'merge-sha'].map(name => [name, { required: true, type: 'string' }])) },
  }, triggers['ci-pr.yml'])
  add('PR 并发隔离与旧运行取消', {
    'group': 'pr-ci-${{ github.event.pull_request.number || inputs.pr-number }}',
    'cancel-in-progress': true,
  }, pr.concurrency)
  const jobs = pr.jobs ?? {}
  const { approval = {}, plan = {}, ...validations } = jobs
  add('单一审批后的任务清单', sorted([...Object.keys(profiles), 'documentation', 'verdict']), sorted(Object.keys(validations)))
  add('审批 Environment', policy.environment, typeof approval.environment === 'object' ? approval.environment?.name : approval.environment)
  add('关闭事件跳过审批', expression('github.event_name == \'pull_request\' || (github.event_name == \'workflow_dispatch\' && github.ref_type == \'branch\' && github.ref_name == github.event.repository.default_branch)'), expression(approval.if))
  add('审批为唯一根任务', [], list(approval.needs))
  add('审批任务不调用其他 workflow', undefined, approval.uses)
  add('审批前不执行候选或发现逻辑', true, Array.isArray(approval.steps) && approval.steps.length === 1
  && !approval.steps[0].uses && /^echo "[^"\r\n$`]*"$/u.test(approval.steps[0].run ?? '')
  && Object.keys(approval.steps[0]).every(key => ['name', 'run'].includes(key)))
  const controlCheckout = plan.steps?.find(step => step.uses?.startsWith('actions/checkout@'))
  add('冻结目标使用触发控制 SHA', { 'ref': '${{ github.sha }}', 'persist-credentials': false }, controlCheckout?.with)
  add('冻结目标等待审批', ['approval'], list(plan.needs))
  add('冻结目标不覆盖默认依赖条件', undefined, plan.if)
  checkVerdictAdmission(jobs.verdict ?? {}, profiles, add)
  const orderedCheck = 'ci-dimina'
  const orderedDependencies = sorted(['plan', 'documentation', ...Object.keys(profiles).filter(name => name !== orderedCheck)])
  for (const [name, job] of Object.entries(jobs)) {
    if (name === 'verdict') {
      continue
    }
    add(`${name} 不绕过跳过或取消的依赖`, false, /\b(?:always|cancelled|failure)\s*\(/u.test(job.if ?? ''))
    if (name === 'approval' || name === 'plan') {
      continue
    }
    if (name === orderedCheck) {
      add('ci-dimina 等待全部其他检查', orderedDependencies, sorted(list(job.needs)))
      add('ci-dimina 仅在全部其他检查成功后执行', expression(`needs.plan.result == 'success' && !contains(needs.*.result, 'failure') && !contains(needs.*.result, 'cancelled') && fromJSON(needs.plan.outputs.pr_context).selections['${orderedCheck}']`), expression(job.if))
    }
    else {
      add(`${name} 等待冻结目标`, ['plan'], list(job.needs))
    }
    if (name === 'documentation') {
      checkDocumentationAdmission(pr, job, add, expression)
      continue
    }
    add(`${name} 使用登记的验证流程`, `./.github/workflows/validate-${name}.yml`, job.uses)
    if (name !== orderedCheck) {
      add(`${name} 使用冻结的检查选择`, expression(`fromJSON(needs.plan.outputs.pr_context).selections['${name}']`), expression(job.if))
    }
    add(`${name} 验证流程存在`, true, Boolean(workflows[`validate-${name}.yml`]?.on?.workflow_call))
  }
  add('完整性能验收不纳入 PR 审批', [], Object.entries(jobs)
    .filter(([name, job]) => /nightly-performance/u.test(name) || /nightly-performance/u.test(job.uses ?? ''))
    .map(([name]) => name))
  const reporters = Object.keys(triggers).filter((name) => {
    const run = triggers[name].workflow_run
    return run && list(run.workflows).some(workflow => workflow === pr.name || /[*?[]/u.test(workflow))
  })
  add('原生完成报告入口', ['ci-performance-comment.yml'], sorted(reporters))
  const report = workflows['ci-performance-comment.yml'] ?? {}
  add('报告仅监听完成事件', ['completed'], list(triggers['ci-performance-comment.yml']?.workflow_run?.types))
  add('原生报告任务清单', sorted(Object.keys(reportGuards)), sorted(Object.keys(report.jobs ?? {})))
  for (const [name, guard] of Object.entries(reportGuards)) {
    add(`${name} 报告准入条件`, expression(guard), expression(report.jobs?.[name]?.if))
  }
  return results
}
