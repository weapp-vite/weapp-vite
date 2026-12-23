/* eslint-disable no-template-curly-in-string -- fixture 需要保留 GitHub Actions 表达式字面量。 */
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { localFixture, writeLocalFixture } from './fixtures.mjs'
import { checkLocalAdmission, readLocalAdmission } from './local.mjs'
import { exitCode } from './report.mjs'

function failures(change) {
  const state = localFixture()
  change(state)
  const results = checkLocalAdmission(state)
  expect(exitCode(results)).toBe(1)
  return results.filter(row => row.status === 'fail')
}

describe('offline PR admission contract', () => {
  it('accepts the repository workflows and the centralized approval policy', () => {
    const results = checkLocalAdmission(localFixture())
    expect(results.length).toBeGreaterThan(50)
    expect(results.filter(row => row.status !== 'pass')).toEqual([])
  })

  it('validates merge protection after reading the base admission policy', async () => {
    const root = await writeLocalFixture()
    try {
      const { policy } = localFixture()
      delete policy.mergeProtection
      await writeFile(path.join(root, '.github', 'pr-admission.json'), JSON.stringify(policy))
      await expect(readLocalAdmission(root)).rejects.toBeInstanceOf(TypeError)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it.each([0, 3, '2', null])('rejects the invalid profile tier %j', async (tier) => {
    const root = await writeLocalFixture()
    try {
      const { alwaysPaths, profiles } = localFixture()
      profiles.ci.tier = tier
      await writeFile(path.join(root, '.github', 'pr-checks.json'), JSON.stringify({ alwaysPaths, profiles }))
      await expect(readLocalAdmission(root)).rejects.toBeInstanceOf(TypeError)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  async function readWithPrChecks(document) {
    const root = await writeLocalFixture()
    try {
      await writeFile(path.join(root, '.github', 'pr-checks.json'), JSON.stringify(document))
      return await readLocalAdmission(root)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  }

  it('expands registered path groups once for local admission', async () => {
    const state = await readWithPrChecks({
      alwaysPaths: ['.github/workflows/ci-pr.yml', '$shared'],
      pathGroups: { shared: ['.github/actions/**'], deps: ['package.json', 'pnpm-lock.yaml'] },
      profiles: { ci: { name: 'CI', paths: ['$deps', '$shared'] } },
    })
    expect(state.alwaysPaths).toEqual(['.github/workflows/ci-pr.yml', '.github/actions/**'])
    expect(state.profiles.ci.paths).toEqual(['package.json', 'pnpm-lock.yaml', '.github/actions/**'])
  })

  it.each([
    ['未知的', { alwaysPaths: ['$ghost'], pathGroups: { known: ['docs/**'] }, profiles: { ci: { name: 'CI' } } }],
    ['无效的', { alwaysPaths: ['$empty'], pathGroups: { empty: [] }, profiles: { ci: { name: 'CI' } } }],
    ['未被引用的', { alwaysPaths: ['.github/workflows/ci-pr.yml'], pathGroups: { ghost: ['docs/**'] }, profiles: { ci: { name: 'CI' } } }],
  ])('rejects %s path group declarations', async (message, document) => {
    await expect(readWithPrChecks(document)).rejects.toThrow(message)
  })

  it.each(['pull_request', ['pull_request'], { pull_request: null }])('detects another PR entry using on: %j', (on) => {
    expect(failures(({ workflows }) => {
      workflows['unexpected.yaml'] = { on, jobs: { build: { 'runs-on': 'ubuntu-latest' } } }
    })).toContainEqual(expect.objectContaining({ name: '唯一 PR 入口', actual: ['ci-pr.yml', 'unexpected.yaml'] }))
  })

  it.each(['pull_request_target', 'pull_request_review', 'pull_request_review_comment'])('detects an independent %s entry', (event) => {
    expect(failures(({ workflows }) => {
      workflows['unexpected.yml'] = { on: event }
    }).some(row => row.name.includes(event) || row.name === '唯一关闭事件入口')).toBe(true)
  })

  it.each(['pr-number', 'head-sha', 'base-sha', 'merge-sha'])('requires the pinned string input %s', (name) => {
    for (const change of [(input) => {
      input.required = false
    }, (input) => {
      input.type = 'number'
    }]) {
      expect(failures(({ workflows }) => {
        change(workflows['ci-pr.yml'].on.workflow_dispatch.inputs[name])
      })).toContainEqual(expect.objectContaining({ name: '原生触发事件' }))
    }
    expect(failures(({ workflows }) => {
      delete workflows['ci-pr.yml'].on.workflow_dispatch.inputs[name]
    })).toContainEqual(expect.objectContaining({ name: '原生触发事件' }))
  })

  it('rejects extra dispatch inputs and an unbound refresh title', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].on.workflow_dispatch.inputs.bypass = { required: false, type: 'boolean' }
      workflows['ci-pr.yml']['run-name'] = 'PR CI refresh'
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '原生触发事件' }),
      expect.objectContaining({ name: '原生重验标题绑定全部 pins' }),
    ]))
  })

  it.each([' && github.ref_type == \'branch\'', ' && github.ref_name == github.event.repository.default_branch'])('rejects removing dispatch ref restriction %s', (restriction) => {
    expect(failures(({ workflows }) => {
      const approval = workflows['ci-pr.yml'].jobs.approval
      approval.if = approval.if.replace(restriction, '')
    })).toContainEqual(expect.objectContaining({ name: '关闭事件跳过审批' }))
  })

  it.each(['ci-performance.yml', 'wevu-runtime-size.yml'])('does not promote %s diagnostics to native reports', (name) => {
    expect(failures(({ workflows }) => {
      const job = workflows['ci-pr-status.yml'].jobs.report
      job.if = job.if.replace('path == \'.github/workflows/ci-pr.yml\'', `path == '.github/workflows/${name}'`)
    })).toContainEqual(expect.objectContaining({ name: 'report 报告准入条件' }))
  })

  it.each(['checkout', 'discovery', 'environment'])('rejects preapproval %s execution', (change) => {
    expect(failures(({ workflows }) => {
      const step = workflows['ci-pr.yml'].jobs.approval.steps[0]
      if (change === 'checkout') {
        step.uses = 'actions/checkout@head'
      }
      else if (change === 'discovery') {
        step.run = 'node .github/scripts/native-pr-context.mjs'
      }
      else {
        step.env = { INPUT: '${{ inputs.head-sha }}' }
      }
    })).toContainEqual(expect.objectContaining({ name: '审批前不执行候选或发现逻辑' }))
  })

  it('rejects freezing target from a candidate instead of the control source', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.plan.steps.find(step => step.uses?.startsWith('actions/checkout@')).with.ref = '${{ inputs.merge-sha }}'
    })).toContainEqual(expect.objectContaining({ name: '冻结目标使用触发控制 SHA' }))
  })

  it('does not accept an unrelated Environment name', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.approval.environment = 'unprotected'
    })).toContainEqual(expect.objectContaining({ name: '审批 Environment' }))
  })

  it.each(['environment', 'checkout', 'permissions', 'command', 'plan', 'toolchain', 'plan-needs', 'version'])('rejects weakened automatic changeset %s boundaries', (field) => {
    const checks = failures(({ workflows }) => {
      const jobs = workflows['release-intent-auto.yml'].jobs
      const job = jobs.apply
      if (field === 'environment') {
        job.environment = 'unprotected'
      }
      if (field === 'checkout') {
        job.steps.push({ uses: 'actions/checkout@head', with: { ref: '${{ github.event.pull_request.head.sha }}' } })
      }
      if (field === 'permissions') {
        job.permissions['id-token'] = 'write'
      }
      if (field === 'command') {
        job.steps.at(-1).run += '\npnpm exec repo release snapshot --publish'
      }
      if (field === 'plan') {
        delete jobs.plan.environment
      }
      if (field === 'toolchain') {
        jobs.toolchain.uses = './.github/workflows/untrusted-toolchain.yml'
      }
      if (field === 'plan-needs') {
        delete jobs.plan.needs
      }
      if (field === 'version') {
        jobs.apply.env.REPOCTL_VERSION = '6.6.9'
      }
    })
    expect(checks.some(row => row.name.startsWith('自动 changeset'))).toBe(true)
  })

  it.each(['approval', 'plan', 'ci', 'documentation'])('detects a broken dependency boundary at %s', (job) => {
    expect(failures(({ workflows }) => {
      const target = workflows['ci-pr.yml'].jobs[job]
      if (job === 'approval') {
        target.needs = 'other'
      }
      else {
        delete target.needs
      }
    })).toContainEqual(expect.objectContaining({ name: job === 'approval' ? '审批任务不依赖其他任务' : job === 'plan' ? '冻结目标等待审批' : `${job} 等待冻结目标` }))
  })

  it('rejects an independent root job even if it is not registered as a validation', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.extra = { 'runs-on': 'ubuntu-latest', 'steps': [{ run: 'echo build' }] }
    })).toContainEqual(expect.objectContaining({ name: '单一审批后的任务清单' }))
  })

  it('keeps the advisory website preview outside the terminal verdict', () => {
    const { workflows } = localFixture()
    const preview = workflows['ci-pr.yml'].jobs['website-preview']
    expect(preview.needs).toEqual(['plan', 'deploy-website'])
    expect(workflows['ci-pr.yml'].jobs.verdict.needs).not.toContain('website-preview')
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.verdict.needs.push('website-preview')
    })).toContainEqual(expect.objectContaining({ name: 'verdict 等待全部冻结检查' }))
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs['website-preview'].needs = 'plan'
    })).toContainEqual(expect.objectContaining({ name: 'website-preview 复用已选中检查的产物' }))
  })

  it.each(['approval', 'plan', 'ci', 'documentation'])('rejects status functions that can run %s after a skipped or cancelled dependency', (job) => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs[job].if = '!cancelled()'
    })).toContainEqual(expect.objectContaining({ name: `${job} 不绕过跳过或取消的依赖` }))
  })

  it('rejects deferring a check that the entry does not declare or order', () => {
    // 策略声明升级为后置时，workflow 的 needs、if 与入口声明都必须同步，准入要在本地而不是运行时才发现。
    const names = failures(({ profiles }) => {
      profiles['ci-policy'].tier = 2
    }).map(row => row.name)
    expect(names).toContain('ci-policy 等待全部其他检查')
  })

  it('requires the exact terminal verdict node rather than another named always job', () => {
    expect(failures(({ workflows }) => {
      delete workflows['ci-pr.yml'].jobs.verdict
    })).toContainEqual(expect.objectContaining({ name: '单一审批后的任务清单' }))
    expect(failures(({ workflows }) => {
      const jobs = workflows['ci-pr.yml'].jobs
      jobs['alternate-verdict'] = jobs.verdict
      delete jobs.verdict
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '单一审批后的任务清单' }),
      expect.objectContaining({ name: 'alternate-verdict 不绕过跳过或取消的依赖' }),
    ]))
  })

  it('requires every frozen dependency exactly once on the terminal verdict', () => {
    for (const name of ['approval', 'plan', ...Object.keys(localFixture().profiles), 'documentation']) {
      expect(failures(({ workflows }) => {
        const job = workflows['ci-pr.yml'].jobs.verdict
        job.needs = job.needs.filter(dependency => dependency !== name)
      })).toContainEqual(expect.objectContaining({ name: 'verdict 等待全部冻结检查' }))
    }
    for (const extra of ['approval', 'unknown', 'ci']) {
      expect(failures(({ workflows }) => {
        workflows['ci-pr.yml'].jobs.verdict.needs.push(extra)
      })).toContainEqual(expect.objectContaining({ name: 'verdict 等待全部冻结检查' }))
    }
    expect(failures(({ workflows }) => {
      delete workflows['ci-pr.yml'].jobs.verdict.needs
    })).toContainEqual(expect.objectContaining({ name: 'verdict 等待全部冻结检查' }))
  })

  it.each([
    undefined,
    'always()',
    'always() && !cancelled()',
    'always() && needs.plan.result == \'success\'',
    '!cancelled() && needs.plan.result == \'success\'',
    'always() && !cancelled() && needs.plan.result != \'failure\'',
    'always() && !cancelled() && (needs.plan.result == \'success\' || true)',
    'always() && !cancelled() && needs.plan.result == \'success\'',
    'success()',
  ])('rejects a verdict condition that skips failed results or runs for a closing event: %s', (condition) => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.verdict.if = condition
    })).toContainEqual(expect.objectContaining({ name: 'verdict 在所有准入终态运行且跳过关闭事件' }))
  })

  it.each(['approval', 'plan', 'ci', 'documentation'])('does not extend the verdict status-function exception to %s', (name) => {
    expect(failures(({ workflows }) => {
      const jobs = workflows['ci-pr.yml'].jobs
      jobs[name].if = jobs.verdict.if
    })).toContainEqual(expect.objectContaining({ name: `${name} 不绕过跳过或取消的依赖` }))
  })

  it.each([
    ['name', 'verdict 绑定唯一汇总检查'],
    ['permissions', 'verdict 保持静态只读任务'],
    ['permission-inheritance', 'verdict 保持静态只读任务'],
    ['checkout', 'verdict 仅执行静态裁决脚本'],
    ['credentials', 'verdict 仅执行静态裁决脚本'],
    ['script', 'verdict 仅执行静态裁决脚本'],
    ['context', 'verdict 仅执行静态裁决脚本'],
    ['results', 'verdict 仅执行静态裁决脚本'],
    ['skip-step', 'verdict 仅执行静态裁决脚本'],
    ['continue-step', 'verdict 仅执行静态裁决脚本'],
    ['extra-step', 'verdict 仅执行静态裁决脚本'],
    ['checkout-unconditional', 'verdict 仅执行静态裁决脚本'],
    ['terminal-skip', 'verdict 仅执行静态裁决脚本'],
    ['terminal-cancel', 'verdict 仅执行静态裁决脚本'],
    ['terminal-result', 'verdict 仅执行静态裁决脚本'],
    ['terminal-status', 'verdict 仅执行静态裁决脚本'],
    ['terminal-swallow', 'verdict 仅执行静态裁决脚本'],
    ['terminal-env-status', 'verdict 仅执行静态裁决脚本'],
    ['cancel-status', 'verdict 仅执行静态裁决脚本'],
    ['cancel-swallow', 'verdict 仅执行静态裁决脚本'],
    ['cancel-step-missing', 'verdict 仅执行静态裁决脚本'],
    ['continue-job', 'verdict 不接受额外执行配置'],
    ['alternate-workflow', 'verdict 不接受额外执行配置'],
    ['environment', 'verdict 不接受额外执行配置'],
  ])('rejects weakened terminal verdict %s boundaries', (field, expected) => {
    expect(failures(({ workflows }) => {
      const job = workflows['ci-pr.yml'].jobs.verdict
      const checkout = job.steps[0]
      const verify = job.steps.find(step => step.id === 'snapshot')
      const terminal = job.steps.find(step => step.name === 'Require successful terminal result')
      const cancellation = job.steps.at(-1)
      if (field === 'name') {
        job.name = 'Other snapshot check'
      }
      if (field === 'permissions') {
        job.permissions = { contents: 'write' }
      }
      if (field === 'permission-inheritance') {
        delete job.permissions
      }
      if (field === 'checkout') {
        checkout.with.ref = '${{ fromJSON(needs.plan.outputs.pr_context).checkoutSha }}'
      }
      if (field === 'credentials') {
        checkout.with['persist-credentials'] = true
      }
      if (field === 'script') {
        verify.run = 'node .github/scripts/native-pr-context.mjs'
      }
      if (field === 'context') {
        verify.env.PR_FROZEN_CONTEXT = '{}'
      }
      if (field === 'results') {
        verify.env.PR_NEEDS_JSON = '{"ci":{"result":"success"}}'
      }
      if (field === 'skip-step') {
        verify.if = 'false'
      }
      if (field === 'continue-step') {
        verify['continue-on-error'] = true
      }
      if (field === 'extra-step') {
        job.steps.push({ run: 'echo bypass' })
      }
      if (field === 'checkout-unconditional') {
        delete checkout.if
      }
      if (field === 'terminal-skip') {
        terminal.if = 'false'
      }
      if (field === 'terminal-cancel') {
        cancellation.if = 'false'
      }
      if (field === 'terminal-result') {
        terminal.env.PR_VERDICT_RESULT = 'success'
      }
      if (field === 'terminal-status') {
        terminal.run = 'exit 0'
      }
      if (field === 'terminal-swallow') {
        terminal['continue-on-error'] = true
      }
      if (field === 'terminal-env-status') {
        terminal.env.PR_CANCELLED = '${{ cancelled() }}'
      }
      if (field === 'cancel-status') {
        cancellation.run = 'exit 0'
      }
      if (field === 'cancel-swallow') {
        cancellation['continue-on-error'] = true
      }
      if (field === 'cancel-step-missing') {
        job.steps.pop()
      }
      if (field === 'continue-job') {
        job['continue-on-error'] = true
      }
      if (field === 'alternate-workflow') {
        job.uses = './.github/workflows/validate-ci.yml'
      }
      if (field === 'environment') {
        job.environment = 'another-approval'
      }
    })).toContainEqual(expect.objectContaining({ name: expected }))
  })

  it('normalizes harmless verdict condition wrappers and dependency ordering', () => {
    const state = localFixture()
    const job = state.workflows['ci-pr.yml'].jobs.verdict
    job.if = `\${{ ${job.if.slice(3, -2).replaceAll(' && ', '\n && ')} }}`
    job.needs.reverse()
    expect(exitCode(checkLocalAdmission(state))).toBe(0)
  })

  it.each([
    ['selection', 'documentation 使用冻结的文档选择'],
    ['checkout', 'documentation 使用冻结的 merge checkout'],
    ['identity', 'documentation 校验冻结身份'],
    ['permissions', 'documentation 仅使用只读权限'],
    ['extra-step', 'documentation 验证步骤及顺序'],
    ['skip-identity', 'documentation identity 不跳过必需验证'],
    ['setup-delete', 'documentation setup 覆盖删除生成目标'],
    ['install-delete', 'documentation install 覆盖删除生成目标'],
    ['lifecycle', 'documentation 冻结安装不执行生命周期'],
    ['paths', 'documentation 仅传入冻结的文档和生成契约'],
    ['contracts', 'documentation 仅传入冻结的文档和生成契约'],
    ['continue-on-error', 'documentation 不放过验证失败'],
  ])('rejects weakened native documentation %s boundaries', (field, expected) => {
    const checks = failures(({ workflows }) => {
      const job = workflows['ci-pr.yml'].jobs.documentation
      const checkout = job.steps.find(step => step.uses?.startsWith('actions/checkout@'))
      const identity = job.steps.find(step => step.uses === './.github/actions/verify-frozen-job-context')
      const setup = job.steps.find(step => step.uses === './.github/actions/setup-node-pnpm')
      const install = job.steps.find(step => step.uses === './.github/actions/install-workspace-deps')
      const verify = job.steps.at(-1)
      if (field === 'selection') {
        job.if = 'true'
      }
      if (field === 'checkout') {
        checkout.with.ref = '${{ github.event.pull_request.head.sha }}'
      }
      if (field === 'identity') {
        identity.with.profile = 'ci'
      }
      if (field === 'permissions') {
        job.permissions = { contents: 'write' }
      }
      if (field === 'extra-step') {
        job.steps.push({ run: 'pnpm build:pkgs' })
      }
      if (field === 'skip-identity') {
        identity.if = 'false'
      }
      if (field === 'setup-delete' || field === 'install-delete') {
        const step = field === 'setup-delete' ? setup : install
        step.if = 'fromJSON(needs.plan.outputs.pr_context).documentationPaths[0] != null'
      }
      if (field === 'lifecycle') {
        install.with['ignore-scripts'] = 'false'
      }
      if (field === 'paths') {
        verify.env.PR_DOCUMENTATION_PATHS = '["README.md"]'
      }
      if (field === 'contracts') {
        delete verify.env.PR_DOCUMENTATION_CHECKS
      }
      if (field === 'continue-on-error') {
        verify['continue-on-error'] = true
      }
    })
    expect(checks).toContainEqual(expect.objectContaining({ name: expected }))
  })

  it('keeps closing a PR as a minimal cancellation event', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr-close.yml'].jobs.close.steps.push({ run: 'gh pr close 42' })
    })).toContainEqual(expect.objectContaining({ name: '关闭事件不访问仓库内容或执行候选代码' }))
    expect(failures(({ workflows }) => {
      workflows['ci-pr-close.yml'].on.pull_request_target = { types: ['closed'] }
    })).toContainEqual(expect.objectContaining({ name: '关闭事件不使用 pull_request_target 入口' }))
    expect(failures(({ workflows }) => {
      workflows['ci-pr-close.yml'].on.pull_request.types = ['opened', 'closed']
    })).toContainEqual(expect.objectContaining({ name: '关闭事件独立触发器' }))
    expect(failures(({ workflows }) => {
      workflows['ci-pr-close.yml'].concurrency['cancel-in-progress'] = false
    })).toContainEqual(expect.objectContaining({ name: '关闭 workflow 复用 PR 并发组取消旧运行' }))
  })

  it('rejects an explicit success condition that can still bypass a skipped approval', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.plan.if = 'success() || true'
    })).toContainEqual(expect.objectContaining({ name: '冻结目标不覆盖默认依赖条件' }))
  })

  it('rejects verdict wiring beyond the platform need limit', () => {
    expect(failures(({ workflows }) => {
      const { verdict, ...checks } = workflows['ci-pr.yml'].jobs
      verdict.needs = [...Object.keys(checks), ...Array.from({ length: 21 }, (_, index) => `edge-${index}`)]
    })).toContainEqual(expect.objectContaining({ name: 'verdict 槽位不超过平台上限' }))
  })

  it.each(['global-ci', 'pr-ci-${{ github.sha }}'])('rejects a concurrency group that does not isolate the PR: %s', (group) => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].concurrency.group = group
    })).toContainEqual(expect.objectContaining({ name: 'PR 并发隔离与旧运行取消' }))
  })

  it('requires new revisions to cancel older runs', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].concurrency['cancel-in-progress'] = false
    })).toContainEqual(expect.objectContaining({ name: 'PR 并发隔离与旧运行取消' }))
  })

  it('rejects full performance collection inside the approval graph', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.ci.uses = './.github/workflows/nightly-performance.yml'
    })).toContainEqual(expect.objectContaining({ name: '完整性能验收不纳入 PR 审批' }))
  })

  it.each(['failure', 'cancelled'])('detects a native report source guard changed to %s', (conclusion) => {
    expect(failures(({ workflows }) => {
      const step = workflows['ci-pr-status.yml'].jobs.report.steps.find(step => step.id === 'source')
      step.if = step.if.replace('conclusion == \'success\'', `conclusion == '${conclusion}'`)
    })).toContainEqual(expect.objectContaining({ name: '原生报告来源仅消费成功运行' }))
  })

  it('detects a native report source guard that drops the success requirement', () => {
    expect(failures(({ workflows }) => {
      const step = workflows['ci-pr-status.yml'].jobs.report.steps.find(step => step.id === 'source')
      step.if = step.if.replace('conclusion == \'success\'', '')
    })).toContainEqual(expect.objectContaining({ name: '原生报告来源仅消费成功运行' }))
  })

  it('rejects publishing manual statuses for PR CI refresh runs', () => {
    expect(failures(({ workflows }) => {
      const step = workflows['ci-pr-status.yml'].jobs.report.steps.find(step => /manual PR statuses/iu.test(step.name ?? ''))
      step.if = step.if.replace('.github/workflows/ci-pr.yml', '.github/workflows/other.yml')
    })).toContainEqual(expect.objectContaining({ name: '手动状态回写排除 PR CI refresh' }))
  })

  it('rejects gating the overview back to successful ci-pr runs', () => {
    expect(failures(({ workflows }) => {
      const job = workflows['ci-pr-status.yml'].jobs.report
      job.if = job.if.replace(
        'github.event.workflow_run.event == \'pull_request\' || github.event.workflow_run.event == \'workflow_dispatch\'',
        'github.event.workflow_run.event == \'pull_request\' && github.event.workflow_run.conclusion == \'success\'',
      )
    })).toContainEqual(expect.objectContaining({ name: 'report 报告准入条件' }))
  })

  it('detects a new report runner and an additional workflow_run listener', () => {
    expect(failures(({ workflows }) => {
      workflows['ci-pr-status.yml'].jobs.extra = { 'runs-on': 'ubuntu-latest' }
      workflows['extra-report.yml'] = { on: { workflow_run: { workflows: ['PR CI'], types: ['requested'] } } }
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '原生报告任务清单' }),
      expect.objectContaining({ name: '原生完成报告入口' }),
    ]))
  })

  it('checks guards on every reporting job as well as the native job', () => {
    expect(failures(({ workflows }) => {
      delete workflows['ci-pr-status.yml'].jobs.performance.if
    })).toContainEqual(expect.objectContaining({ name: 'performance 报告准入条件' }))
  })

  it('accepts whitespace and expression wrappers without evaluating YAML code', () => {
    const state = localFixture()
    const approval = state.workflows['ci-pr.yml'].jobs.approval
    approval.if = `\${{  ${approval.if.replaceAll(' && ', '\n && ')} }}`
    expect(exitCode(checkLocalAdmission(state))).toBe(0)
    expect(failures(({ workflows }) => {
      workflows['ci-pr.yml'].jobs.approval.if = 'process.exit(42)'
    })).toContainEqual(expect.objectContaining({ name: '关闭事件跳过审批' }))
  })
})
