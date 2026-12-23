/* eslint-disable no-template-curly-in-string -- GitHub Actions 的冻结版本来源按字面量核验。 */
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line e18e/ban-dependencies -- setup-node 使用 semver 选择缓存和发行版本，回归须保持相同范围语义。
import { minVersion, satisfies } from 'semver'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { resolveNodeSelector } from '../.github/actions/setup-node/selector.mjs'

interface SetupStep {
  name?: string
  id?: string
  if?: string
  run?: string
  env?: Record<string, string>
  uses?: string
  with?: Record<string, unknown>
}

interface Workflow {
  jobs: Record<string, { steps?: SetupStep[], if?: string, with?: Record<string, unknown>, outputs?: Record<string, string>, strategy?: { matrix: Record<string, unknown> } }>
}

function workflow(name: string): Workflow {
  return parse(readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8')) as Workflow
}

function action(name: string) {
  return parse(readFileSync(new URL(`../.github/actions/${name}/action.yml`, import.meta.url), 'utf8')) as {
    inputs: Record<string, { default?: string, required?: boolean }>
    outputs: Record<string, { value: string }>
    runs: { steps: SetupStep[] }
  }
}

const manifest = JSON.parse(readFileSync(new URL('../packages/weapp-vite/package.json', import.meta.url), 'utf8')) as { engines: { node: string } }
const engine = manifest.engines.node
const policy = JSON.parse(readFileSync(new URL('../.github/ci-toolchain.json', import.meta.url), 'utf8')) as { node: { support: Record<string, { minimum: string, preferred: string }> } }
const supportMajors = Object.keys(policy.node.support).sort((left, right) => Number(left) - Number(right))
const supportMinimums = supportMajors.map(major => policy.node.support[major]!.minimum)
const fixedNodeVersion = readFileSync(new URL('../.node-version', import.meta.url), 'utf8').trim()
const frozenSetupSources = new Map([
  ['verify-consumer-node-support', '${{ inputs.node_version }}'],
  ['reusable-consumer-platform.yml/node-support-aggregate-v2', '${{ needs.prepare.outputs.node_version }}'],
  ['reusable-consumer-platform.yml/consumer-aggregate-v2', '${{ needs.prepare.outputs.node_version }}'],
  ['reusable-node-command.yml/run', '${{ steps.toolchain.outputs.node-version }}'],
])

function setupNodeSteps(target: string): SetupStep[] {
  if (target.includes('/')) {
    const [file, job] = target.split('/')
    return workflow(file!).jobs[job!]!.steps ?? []
  }
  return action(target).runs.steps
}

describe('ordinary CI Node setup before candidate installation', () => {
  it.each(supportMinimums)('preserves the independent exact %s lane', (minimum) => {
    expect(resolveNodeSelector(minimum)).toEqual({ version: minimum })
  })

  it('keeps the default exact and independent from floating major resolution', () => {
    expect(resolveNodeSelector('default')).toEqual({ version: fixedNodeVersion })
    expect(resolveNodeSelector(fixedNodeVersion)).toEqual({ version: fixedNodeVersion })
    expect(() => resolveNodeSelector('24\ncheck-latest=true')).toThrow('one line')
  })

  it('rejects an empty selector instead of silently pinning the repository baseline', () => {
    // 三个调用方 action 的 node-version 都是必填；空串只可能来自展开失败的表达式
    // （矩阵缺键、output 未产出），此前会静默钉到 .node-version，把配置错误伪装成基线运行。
    for (const selector of ['', '   ']) {
      expect(() => resolveNodeSelector(selector), JSON.stringify(selector)).toThrow('不能为空')
    }
  })

  it('forwards the matrix LTS aliases instead of remapping them locally', () => {
    // 矩阵写 lts/lts-1，具体发行版本由 actions/setup-node 自己解析，仓库只统一别名写法。
    for (const alias of ['lts', 'lts/*']) {
      expect(resolveNodeSelector(alias)).toEqual({ version: 'lts/*' })
    }
    for (const alias of ['lts-1', 'lts/-1']) {
      expect(resolveNodeSelector(alias)).toEqual({ version: 'lts/-1' })
    }
  })

  it('keeps repository and official alias spellings on their own side of the boundary', () => {
    // 两套拼写都能解析，但归属必须固定：仓库 composite/reusable 只写 lts/lts-1，
    // 直接调用 actions/setup-node 的 job（不 checkout 本仓库，跑不了选择器）只写 lts/*、lts/-1。
    // 否则同一个概念会出现两种写法，且拼错一侧不会有任何信号。
    const root = new URL('../.github/', import.meta.url)
    const files = [
      ...readdirSync(new URL('workflows/', root)).filter(file => file.endsWith('.yml')).map(file => new URL(`workflows/${file}`, root)),
      ...readdirSync(new URL('actions/', root), { recursive: true })
        .map(file => String(file).replaceAll('\\', '/'))
        .filter(file => file.endsWith('/action.yml'))
        .map(file => new URL(`actions/${file}`, root)),
    ]
    const allowed = { repo: new Set(['lts', 'lts-1']), official: new Set(['lts/*', 'lts/-1']) }
    const ownerOf = (uses: string): 'repo' | 'official' | undefined => {
      if (/^actions\/setup-node@/u.test(uses)) {
        return 'official'
      }
      if (/\.github\/actions\/(?:setup-node|setup-node-pnpm|setup-frozen-job)$/u.test(uses) || /\.github\/workflows\/reusable-[\w-]+\.yml$/u.test(uses)) {
        return 'repo'
      }
      return undefined
    }
    const collect = (value: unknown, sink: string[]): void => {
      if (typeof value === 'string') {
        if (/^(?:lts|lts-1|lts\/\*|lts\/-1)$/u.test(value.trim())) {
          sink.push(value.trim())
        }
        return
      }
      if (Array.isArray(value)) {
        for (const item of value) {
          collect(item, sink)
        }
        return
      }
      if (value && typeof value === 'object') {
        for (const item of Object.values(value)) {
          collect(item, sink)
        }
      }
    }
    const checked: string[] = []
    for (const file of files) {
      const parsed = parse(readFileSync(file, 'utf8')) as {
        jobs?: Record<string, { uses?: string, with?: Record<string, unknown>, strategy?: { matrix?: unknown }, steps?: SetupStep[] }>
        runs?: { steps?: SetupStep[] }
      }
      const sources: Array<{ uses: string, value: unknown, where: string }> = []
      for (const [jobId, job] of Object.entries(parsed.jobs ?? {})) {
        if (job.uses) {
          sources.push({ uses: job.uses, value: job.with, where: `${jobId}.with` })
          sources.push({ uses: job.uses, value: job.strategy?.matrix, where: `${jobId}.strategy.matrix` })
        }
        for (const [index, step] of (job.steps ?? []).entries()) {
          if (step.uses) {
            sources.push({ uses: step.uses, value: step.with, where: `${jobId}.steps[${index}]` })
          }
        }
      }
      for (const [index, step] of (parsed.runs?.steps ?? []).entries()) {
        if (step.uses) {
          sources.push({ uses: step.uses, value: step.with, where: `runs.steps[${index}]` })
        }
      }
      for (const { uses, value, where } of sources) {
        const owner = ownerOf(uses)
        if (!owner) {
          continue
        }
        const aliases: string[] = []
        collect(value, aliases)
        for (const alias of aliases) {
          const location = `${file.pathname.split('/.github/')[1]} :: ${where}`
          expect(allowed[owner], `${location} 传了 ${alias}（${uses}）`).toContain(alias)
          checked.push(`${owner}:${alias}`)
        }
      }
    }
    // 两侧都必须真的被覆盖到，否则这条守卫会被悄悄架空。
    expect(checked).toContain('repo:lts')
    expect(checked).toContain('repo:lts-1')
    expect(checked).toContain('official:lts/*')
    expect(checked).toContain('official:lts/-1')
  })

  it('rejects selectors outside the whitelist instead of forwarding them to setup-node', () => {
    // 未知输入此前会静默透传，拼写错误要等到 setup-node 才暴露，且能绕过策略表装上非支持线。
    // 裸 major 同样拒绝：仓库没有调用点传裸 major，钉 preferred 会让 check-latest 恒真并破坏浮动分层。
    for (const selector of ['LTS', 'LTS-1', 'lts--1', 'lts-2', 'lts/+1', 'lts/iron', 'node20', 'v24', 'latest', 'current', ...supportMajors]) {
      expect(() => resolveNodeSelector(selector), selector).toThrow('未知 Node 选择器')
    }
  })

  it('rejects exact versions below the policy minimum', () => {
    for (const major of supportMajors) {
      const { minimum } = policy.node.support[major]!
      const [majorPart, minorPart, patchPart] = minimum.split('.').map(Number)
      const below = patchPart > 0
        ? `${majorPart}.${minorPart}.${patchPart - 1}`
        : `${majorPart}.${Math.max(0, minorPart - 1)}.0`
      expect(() => resolveNodeSelector(below), below).toThrow('低于支持线')
    }
  })

  it('rejects exact versions whose major is not a registered support line', () => {
    for (const selector of ['20.0.0', '25.0.0', '28.1.0']) {
      expect(() => resolveNodeSelector(selector), selector).toThrow('不属于任何已登记的 CI 支持线')
    }
  })

  it('forbids workflow Node table lookups that the exported policy no longer provides', () => {
    // 导出只剩 support 单表与 minimumFloor；引用已删除的 minimum / preferred / default 表
    // 会静默展开为空再回退默认版本，把策略缺口伪装成一次正常的基线运行。
    const root = new URL('../.github/', import.meta.url)
    const files = [
      ...readdirSync(new URL('workflows/', root)).filter(file => file.endsWith('.yml')).map(file => new URL(`workflows/${file}`, root)),
      ...readdirSync(new URL('actions/', root), { recursive: true })
        .map(file => String(file).replaceAll('\\', '/'))
        .filter(file => file.endsWith('/action.yml'))
        .map(file => new URL(`actions/${file}`, root)),
    ]
    let floorReferences = 0
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      expect(text, file.href).not.toMatch(/ciToolchain\.node\.(?:minimum|preferred|default)\b/u)
      floorReferences += (text.match(/ciToolchain\.node\.minimumFloor/gu) ?? []).length
    }
    // 派生字段必须真的被消费，否则这条守卫与 minimumFloor 本身都会变成死代码。
    expect(floorReferences).toBeGreaterThan(0)
  })

  it('reads the fixed version from the action checkout rather than the measured working directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'ci-node-selector-'))
    try {
      const actionDirectory = join(root, 'driver/.github/actions/setup-node')
      const measuredDirectory = join(root, 'head')
      mkdirSync(actionDirectory, { recursive: true })
      mkdirSync(measuredDirectory)
      cpSync(new URL('../.github/actions/setup-node/selector.mjs', import.meta.url), join(actionDirectory, 'selector.mjs'))
      cpSync(new URL('../.github/ci-toolchain.json', import.meta.url), join(root, 'driver/.github/ci-toolchain.json'))
      writeFileSync(join(root, 'driver/.node-version'), '24.99.0\n')
      writeFileSync(join(measuredDirectory, '.node-version'), '24.1.0\n')
      const output = join(root, 'output')
      execFileSync(process.execPath, [join(actionDirectory, 'selector.mjs')], {
        cwd: measuredDirectory,
        env: { ...process.env, CI_NODE_VERSION: 'default', GITHUB_OUTPUT: output },
      })
      expect(readFileSync(output, 'utf8')).toBe('node-version=24.99.0\n')
    }
    finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('shares the selector across both composites without workspace-relative nested action lookup', () => {
    const node = action('setup-node')
    const pnpm = action('setup-node-pnpm')
    const setup = (steps: SetupStep[]) => steps.find(step => step.uses?.startsWith('actions/setup-node@'))!
    expect(setup(node.runs.steps).uses).toBe(setup(pnpm.runs.steps).uses)
    for (const [definition, script] of [[node, 'selector.mjs'], [pnpm, '../setup-node/selector.mjs']] as const) {
      // node-version 必填且无默认值：默认值会让「不传」与「显式钉仓库基线」无法区分，
      // 而钉基线是全仓唯一有结构语义的取值，必须每个调用点自报意图。
      expect(definition.inputs['node-version']!.default).toBeUndefined()
      expect(definition.inputs['node-version']!.required).toBe(true)
      expect(definition.runs.steps.find(step => step.id === 'selector')).toMatchObject({
        env: { CI_NODE_VERSION: '${{ inputs.node-version }}' },
        run: `node "$GITHUB_ACTION_PATH/${script}"`,
      })
      expect(setup(definition.runs.steps).with).toMatchObject({
        'node-version': '${{ steps.selector.outputs.node-version }}',
      })
      // 选择器不再产出 check-latest：别名与精确版本都不查最新，官方 action 默认也是 false。
      expect(setup(definition.runs.steps).with?.['check-latest']).toBeUndefined()
      expect(definition.runs.steps.some(step => step.uses?.startsWith('./'))).toBe(false)
    }
    expect(node.runs.steps.some(step => /pnpm|GITHUB_ENV|install|Freeze/u.test(`${step.uses ?? ''} ${step.run ?? ''} ${step.name ?? ''}`))).toBe(false)
    expect(pnpm.inputs['freeze-toolchain']!.default).toBe('true')
    expect(node.outputs['node-version']!.value).toBe('${{ steps.setup.outputs.node-version }}')
    expect(pnpm.outputs['node-version']!.value).toBe('${{ steps.toolchain.outputs.node-version }}')
    expect(pnpm.runs.steps.find(step => step.name === 'Freeze actual toolchain identity')!.if).toBe('inputs.freeze-toolchain == \'true\'')
    expect(pnpm.runs.steps.find(step => step.uses?.startsWith('pnpm/action-setup@'))!.with).toEqual({ package_json_file: '${{ inputs.package-json-file }}' })
    // 矩阵作业共用一份 composite；本地 action 前必须先 checkout 到 workspace。
    for (const [composite, jobs] of [
      ['run-consumer-node-support-v2', ['node-support-v2', 'node-support-v2-node-24']],
    ] as const) {
      expect(setupNodeSteps(composite).find(step => step.uses === './.github/actions/verify-consumer-node-support')!.with).toEqual({ node_version: '${{ inputs.node_version }}' })
      for (const job of jobs) {
        expect(workflow('reusable-consumer-platform.yml').jobs[job]!.steps).toEqual([
          { uses: 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1', with: { 'ref': '${{ (fromJSON(inputs.pr_context).checkoutSha) }}', 'persist-credentials': false } },
          { uses: `./.github/actions/${composite}`, with: expect.objectContaining({ node_version: '${{ matrix.node }}' }) },
        ])
      }
    }
    const scaffold = workflow('validate-ci-create-weapp-vite.yml').jobs.smoke!.steps!.find(step => step.uses === './.github/actions/setup-frozen-job')!
    expect(scaffold.with).toMatchObject({ 'node-version': '${{ matrix.node-version }}', 'cache': '', 'install-dependencies': 'false', 'freeze-toolchain': 'false' })
  })

  it('freezes only minimum support roles without resolving floating LTS versions', () => {
    const consumer = workflow('reusable-consumer-platform.yml')
    const run = workflow('reusable-node-command.yml').jobs.run!
    const prNodeSelector = `\${{ fromJSON(inputs.pr_context).isPr && 'lts' || 'lts-1' }}`
    const consumerBuildArtifact = `\${{ inputs.shared_build_artifact || format('consumer-{0}-build', inputs.runs_on) }}`
    const consumerBuildArtifactName = `\${{ inputs.shared_build_artifact == '' && format('consumer-{0}-build', inputs.runs_on) || '' }}`
    expect(consumer.jobs.prepare!.with).toMatchObject({ node_version: prNodeSelector, resolve_node_support: true, include_previous_node_support: '${{ !fromJSON(inputs.pr_context).isPr }}' })
    expect(consumer.jobs.contracts!.with).toMatchObject({ node_version: prNodeSelector, consume_build_artifact: consumerBuildArtifact })
    expect(consumer.jobs['dependency-compatibility']!.with).toMatchObject({ node_version: prNodeSelector, consume_build_artifact: consumerBuildArtifact })
    expect(consumer.jobs.prepare!.with?.build_artifact_name).toBe(consumerBuildArtifactName)
    const supportAction = action('run-consumer-node-support-v2')
    expect(supportAction.inputs.build_artifact.required).toBe(true)
    expect(supportAction.runs.steps.find(step => step.uses?.startsWith('actions/download-artifact'))?.with?.name).toBe('${{ inputs.build_artifact }}')
    for (const jobName of ['node-support-v2', 'node-support-v2-node-24'] as const) {
      expect(consumer.jobs[jobName]!.steps?.[1].with?.build_artifact).toBe(consumerBuildArtifact)
    }
    expect(workflow('validate-ci-policy.yml').jobs.policy!.strategy?.matrix['node-version']).toBe(`\${{ fromJSON(fromJSON(inputs.pr_context).isPr && '["lts"]' || '["lts","lts-1"]') }}`)
    expect(run.outputs).toMatchObject({
      node_version: '${{ steps.toolchain.outputs.node-version }}',
      node_support_matrix_26: '${{ steps.node-support-plan.outputs.matrix_26 }}',
      node_support_matrix_24: '${{ steps.node-support-plan.outputs.matrix_24 }}',
    })
    expect(consumer.jobs['node-support-v2']!.strategy?.matrix).toEqual({ include: '${{ fromJSON(needs.prepare.outputs.node_support_matrix_26) }}' })
    expect(consumer.jobs['node-support-v2-node-24']!.strategy?.matrix).toEqual({ include: '${{ fromJSON(needs.prepare.outputs.node_support_matrix_24) }}' })
    // 较新支持线的整波结束后才开始上一条线；PR 只验证较新支持线。
    expect(consumer.jobs['node-support-v2-node-24']!.if).toContain('!fromJSON(inputs.pr_context).isPr')
    expect(consumer.jobs['node-support-v2-node-24']!.needs).toEqual(['vm-admission', 'prepare', 'node-support-v2'])
    expect(consumer.jobs['node-support-aggregate-v2']!.needs).toEqual(['vm-admission', 'prepare', 'node-support-v2', 'node-support-v2-node-24'])
    expect(run.steps!.some(step => step.id?.startsWith('support-latest-'))).toBe(false)
    expect(run.steps!.some(step => step.uses === './.github/actions/setup-node' && String(step.with?.['node-version'] ?? '').startsWith('lts'))).toBe(false)
    expect(run.steps!.find(step => step.id === 'node-support-plan')).toMatchObject({
      if: 'inputs.resolve_node_support',
      env: {
        NODE_SUPPORT_INCLUDE_PREVIOUS: '${{ inputs.include_previous_node_support }}',
      },
      run: 'node scripts/nodeSupport/index.mjs plan .cache/node-support-tarballs/ci-provenance.json .tmp/consumer-plan/node-support.json',
    })
    for (const [source, version] of frozenSetupSources) {
      expect(setupNodeSteps(source).some(step => step.uses === './.github/actions/setup-node' && step.with?.['node-version'] === version)).toBe(true)
    }
  })

  it('keeps trusted comparison setup separate from measured manifests, locks and explicit installs', () => {
    for (const name of ['candidate-performance.yml', 'nightly-performance.yml']) {
      const steps = workflow(name).jobs.collect!.steps!
      expect(steps.find(step => step.uses === './driver/.github/actions/setup-node-pnpm')!.with).toEqual({
        'node-version': 'lts-1',
        'install-dependencies': 'false',
        'freeze-toolchain': 'false',
        'package-json-file': 'driver/package.json',
        'cache-dependency-path': 'driver/pnpm-lock.yaml',
      })
      expect(steps.filter(step => step.run?.startsWith('pnpm install')).map(step => step.run)).toEqual(Array.from({ length: 3 }).fill('pnpm install --frozen-lockfile --prefer-offline'))
    }
    const sizeSteps = workflow('validate-wevu-runtime-size.yml').jobs.measure!.steps!
    const driver = sizeSteps.find(step => step.name === 'Check out frozen validation driver independently of the PR head')!
    expect(driver.if).toBeUndefined()
    expect(driver.with?.['sparse-checkout']).toContain('.node-version')
    expect(sizeSteps.find(step => step.uses === './.tmp/pr-validation-driver/.github/actions/setup-node-pnpm')!.with).toMatchObject({
      'package-json-file': 'head/package.json',
      'cache-dependency-path': 'head/pnpm-lock.yaml\nbaseline/pnpm-lock.yaml\n',
      'install-dependencies': 'false',
      'freeze-toolchain': 'false',
    })
  })

  it('allows external setup only at explicit checkout-free or upstream-owned boundaries', () => {
    const upstream = new Set(['repoctl-snapshot-build.yml', 'repoctl-snapshot-publish.yml', 'release-intent-auto.yml'])
    const reporters = new Set(['ci-pr-status.yml', 'reusable-pr-context.yml'])
    let pnpmReferences = 0
    for (const name of readdirSync(new URL('../.github/workflows', import.meta.url)).filter(file => file.endsWith('.yml'))) {
      for (const [jobName, job] of Object.entries(workflow(name).jobs)) {
        for (const step of job.steps ?? []) {
          if (step.uses?.startsWith('pnpm/action-setup@')) {
            pnpmReferences++
          }
          if (!step.uses?.startsWith('actions/setup-node@')) {
            continue
          }
          if (upstream.has(name) || reporters.has(name)) {
            continue
          }
          expect(`${name}/${jobName}`).toBeOneOf(['release.yml/bootstrap-publish', 'release.yml/bootstrap-verify', 'validate-ci-create-weapp-vite.yml/prepare'])
          const selector = String(step.with?.['node-version'])
          // prepare 在 checkout 之前运行，无法使用本地 composite，只能由官方 action 解析 LTS 别名。
          if (selector === 'lts/*') {
            expect(`${name}/${jobName}`).toBe('validate-ci-create-weapp-vite.yml/prepare')
            continue
          }
          if (selector === 'lts/-1') {
            expect(`${name}/${jobName}`).toBeOneOf(['release.yml/bootstrap-publish', 'release.yml/bootstrap-verify'])
            continue
          }
          const minimum = minVersion(selector)!
          expect(satisfies(minimum, engine)).toBe(true)
        }
      }
    }
    expect(pnpmReferences).toBe(0)
  })

  it('keeps every literal Node version in workflows derived from the policy', () => {
    // workflow 不应出现策略外的字面版本：要么走 ciToolchain 派生，要么是支持线最低版本。
    // `.node-version` 的精确值不放行：基准版一律用 `default` 表达，避免在 workflow 里复制一份会漂移的数字。
    const root = new URL('../.github/workflows/', import.meta.url)
    const allowed = new Set<string>(supportMinimums)
    for (const name of readdirSync(root).filter(file => file.endsWith('.yml'))) {
      const document = workflow(name)
      const visit = (node: unknown): void => {
        if (Array.isArray(node)) {
          node.forEach(visit)
          return
        }
        if (!node || typeof node !== 'object') {
          return
        }
        const step = node as SetupStep
        if (typeof step.uses === 'string' && step.with?.['node-version'] !== undefined) {
          const selector = String(step.with['node-version'])
          if (/^\d+\.\d+\.\d+$/u.test(selector)) {
            expect(allowed, `${name} 的 ${selector} 既非策略派生也未豁免`).toContain(selector)
          }
        }
        for (const [key, value] of Object.entries(step)) {
          if (key !== 'uses' && key !== 'with') {
            visit(value)
          }
        }
      }
      visit(document.jobs)
    }
  })

  it('pins the checkout-free upstream toolchain to the policy minimum floor', () => {
    // release-intent-auto 不 checkout，无法运行期读取策略表；字面版本必须与最低支持线同源，
    // 策略升级后由本守卫显式失败，而不是让上游工具静默停留在旧下限。
    const floor = policy.node.support[supportMajors[0]!]!.minimum
    const selectors = Object.values(workflow('release-intent-auto.yml').jobs)
      .flatMap(job => job.steps ?? [])
      .filter(step => step.uses?.startsWith('actions/setup-node@'))
      .map(step => String(step.with?.['node-version']))
    expect(selectors.length).toBeGreaterThan(0)
    for (const selector of selectors) {
      expect(selector, 'release-intent-auto 应钉在策略最低支持线').toBe(floor)
    }
  })
})
