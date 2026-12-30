import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { it } from 'vitest'
import { parse } from 'yaml'
import { readWorkflowFixture } from '../workflowFixture.mjs'

interface WorkflowStep {
  'id'?: string
  'continue-on-error'?: boolean
  'timeout-minutes'?: number
  'name'?: string
  'if'?: string
  'uses'?: string
  'env'?: Record<string, unknown>
  'with'?: Record<string, unknown>
  'run'?: string
}

interface ReleaseWorkflow {
  on: { workflow_dispatch: { inputs: Record<string, { type: string, required: boolean }> } }
  concurrency?: Record<string, unknown>
  env?: Record<string, unknown>
  jobs?: {
    'native-publication-gate'?: {
      if?: string
      permissions?: Record<string, string>
      outputs?: Record<string, string>
      steps?: WorkflowStep[]
    }
    'native-addon-build'?: {
      'needs'?: string
      'if'?: string
      'runs-on'?: string
      'permissions'?: Record<string, string>
      'strategy'?: { 'max-parallel'?: number, 'matrix'?: { include?: Array<{ id?: string, runner?: string }> } }
      'steps'?: WorkflowStep[]
    }
    'release'?: {
      'needs'?: string | string[]
      'permissions'?: Record<string, string>
      'concurrency'?: Record<string, unknown>
      'timeout-minutes'?: number
      'if'?: string
      'runs-on'?: string
      'env'?: Record<string, unknown>
      'steps'?: WorkflowStep[]
    }
    'nightly'?: {
      steps?: WorkflowStep[]
    }
  }
}

function githubExpression(expression: string) {
  return '$' + `{{ ${expression} }}`
}

async function readReleaseWorkflow() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const content = await fs.readFile(path.join(rootDir, '.github/workflows/release.yml'), 'utf8')
  const workflow = parse(content) as ReleaseWorkflow
  return {
    content,
    workflow,
    nativeBuild: workflow.jobs?.['native-addon-build'],
    job: workflow.jobs?.release,
    steps: workflow.jobs?.release?.steps ?? [],
  }
}

it('keeps the repoctl-managed release workflow aligned with the current contract', async () => {
  const { content, workflow, nativeBuild, job, steps } = await readReleaseWorkflow()
  const gate = workflow.jobs?.['native-publication-gate']
  const checkoutStep = steps.find(step => step.uses?.startsWith('actions/checkout@'))
  const pnpmSetupStep = steps.find(step => step.uses === './.github/actions/setup-node-pnpm')

  assert.match(content, /^# repoctl-managed: release\/v2/)
  assert.equal(workflow.concurrency, undefined)
  assert.deepEqual(job?.concurrency, {
    'group': `npm-release-${githubExpression('github.ref')}`,
    'cancel-in-progress': false,
  })
  assert.equal(gate?.if, githubExpression('github.repository == \'weapp-vite/weapp-vite\''))
  assert.deepEqual(gate?.permissions, { contents: 'read' })
  assert.deepEqual(gate?.outputs, {
    required: githubExpression('steps.gate.outputs.required'),
    build: githubExpression('steps.gate.outputs.build'),
    reason: githubExpression('steps.gate.outputs.reason'),
  })
  const gateCheckout = gate?.steps?.find(step => step.name === 'Check out release tooling and history')
  const gateDecision = gate?.steps?.find(step => step.id === 'gate')
  assert.match(gateCheckout?.uses ?? '', /^actions\/checkout@[\da-f]{40}$/)
  assert.deepEqual(gateCheckout?.with, {
    'ref': githubExpression('github.sha'),
    'fetch-depth': 0,
    'persist-credentials': false,
  })
  assert.equal(gateDecision?.run, 'node .github/scripts/release-native-publication-gate.mjs')
  assert.deepEqual(gateDecision?.env, {
    GITHUB_TOKEN: githubExpression('github.token'),
    REPO_RELEASE_MODE: githubExpression('inputs.mode || \'auto\''),
    REPO_RELEASE_NATIVE_RUN_ID: githubExpression('inputs.native-run-id'),
    REPO_RELEASE_PACKAGE: githubExpression('inputs.package'),
    REPO_RELEASE_VERSION: githubExpression('inputs.version'),
    REPO_RELEASE_RECOVERY_SOURCE_SHA: githubExpression('inputs.source-sha'),
  })
  const planningInstall = gate?.steps?.find(step => step.name === 'Install planning dependencies without lifecycle scripts')
  assert.equal(planningInstall?.run, 'pnpm install --frozen-lockfile --ignore-scripts')
  assert.ok(gate?.steps && planningInstall && gateDecision)
  assert.ok(gate.steps.indexOf(planningInstall) < gate.steps.indexOf(gateDecision))
  assert.equal(job?.if, githubExpression(`!cancelled() && github.repository == 'weapp-vite/weapp-vite' && github.event_name != 'schedule' && inputs.mode != 'nightly' && inputs.mode != 'oidc-audit' && inputs.mode != 'bootstrap' && needs.native-publication-gate.result == 'success' && (needs.native-addon-build.result == 'success' || (needs.native-addon-build.result == 'skipped' && needs.native-publication-gate.outputs.build != 'true'))`))
  assert.equal(job?.['runs-on'], 'ubuntu-latest')
  assert.deepEqual(job?.needs, ['native-publication-gate', 'native-addon-build'])
  assert.equal(nativeBuild?.needs, 'native-publication-gate')
  assert.equal(nativeBuild?.['runs-on'], githubExpression(`matrix.id == 'darwin-arm64' && github.event_name == 'push' && github.ref == 'refs/heads/main' && fromJSON('{"group":"weapp-vite-macos-ci","labels":"wv-macos-vm-ci"}') || matrix.runner`))
  assert.deepEqual(nativeBuild?.permissions, { contents: 'read' })
  assert.equal(nativeBuild?.if, githubExpression('needs.native-publication-gate.result == \'success\' && needs.native-publication-gate.outputs.build == \'true\''))
  assert.equal(nativeBuild?.strategy?.['max-parallel'], 2)
  const ciToolchain = JSON.parse(await fs.readFile(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.github/ci-toolchain.json'), 'utf8')) as {
    nativeAddon: { targets: Array<{ id: string, runner: string }> }
    parallel: { macos: number }
  }
  assert.equal(nativeBuild?.strategy?.['max-parallel'], ciToolchain.parallel.macos)
  assert.deepEqual(nativeBuild?.strategy?.matrix?.include, ciToolchain.nativeAddon.targets)
  const nativeToolingCheckout = nativeBuild?.steps?.find(step => step.name === 'Check out native artifact receipt tooling')
  const nativeReceipt = nativeBuild?.steps?.find(step => step.name === 'Record native artifact source and digest')
  const nativeUpload = nativeBuild?.steps?.find(step => step.name === 'Upload the target package')
  assert.match(nativeToolingCheckout?.uses ?? '', /^actions\/checkout@[\da-f]{40}$/)
  assert.deepEqual(nativeToolingCheckout?.with, {
    'ref': githubExpression('github.sha'),
    'path': 'release-tools',
    'sparse-checkout': 'scripts/nativeAddonPublication',
    'persist-credentials': false,
  })
  assert.equal(nativeReceipt?.run, `node release-tools/scripts/nativeAddonPublication/artifactReceipt.mjs --target=${githubExpression('matrix.id')} --root="$GITHUB_WORKSPACE"`)
  assert.ok(nativeBuild?.steps && nativeToolingCheckout && nativeReceipt && nativeUpload)
  assert.ok(nativeBuild.steps.indexOf(nativeToolingCheckout) < nativeBuild.steps.indexOf(nativeReceipt))
  assert.ok(nativeBuild.steps.indexOf(nativeReceipt) < nativeBuild.steps.indexOf(nativeUpload))
  assert.equal(workflow.env?.npm_config_registry, 'https://registry.npmjs.org')
  assert.equal(workflow.env?.pnpm_config_registry, undefined)
  assert.ok(pnpmSetupStep)
  assert.equal(pnpmSetupStep.with?.['node-version'], 'lts-1')
  assert.equal(pnpmSetupStep.with?.['install-dependencies'], 'false')
  assert.equal(pnpmSetupStep.with?.['freeze-toolchain'], 'false')
  assert.equal(pnpmSetupStep.with?.['registry-url'], undefined)
  assert.equal(job?.permissions?.['id-token'], 'write')
  assert.equal(workflow.env?.NPM_CONFIG_PROVENANCE, true)
  assert.equal(workflow.env?.NODE_AUTH_TOKEN, undefined)
  assert.equal(job?.env?.NODE_AUTH_TOKEN, undefined)
  for (const step of steps) {
    assert.equal(step.env?.NODE_AUTH_TOKEN, undefined)
  }
  const githubToken = githubExpression('github.token')
  assert.equal(workflow.env?.LEFTHOOK, 0)
  assert.equal(workflow.env?.HUSKY, undefined)
  assert.doesNotMatch(content, /REPOCTL_APP_|REPOCTL_RELEASE_TOKEN|CHANGESETS_RELEASE_TOKEN|create-github-app-token/)
  assert.equal(job?.env?.GITHUB_TOKEN, undefined)
  assert.equal(workflow.env?.GITHUB_TOKEN, undefined)
  // 源码恢复 checkout 不持久化凭据，最终 hook 通过 GitHub CLI 显式配置同一令牌。
  assert.equal(checkoutStep?.with?.token, githubToken)
  assert.notEqual(checkoutStep?.with?.['persist-credentials'], false)
  const gitCredentials = steps.find(step => step.name === 'Configure Git credentials for release hooks')
  assert.equal(gitCredentials?.run, 'gh auth setup-git --hostname github.com')
  assert.deepEqual(gitCredentials?.env, { GH_TOKEN: githubToken })
  assert.ok(steps.indexOf(gitCredentials!) < steps.findIndex(step => step.id === 'release-finalize'))
  assert.equal(job?.env?.VSCE_PAT, undefined)
  assert.equal(workflow.env?.VSCE_PAT, undefined)
  assert.equal(job?.env?.REPO_RELEASE_MODE, githubExpression('inputs.mode || \'auto\''))
  assert.equal(job?.env?.REPO_RELEASE_PACKAGE, githubExpression('inputs.package'))
  assert.equal(job?.env?.REPO_RELEASE_VERSION, githubExpression('inputs.version'))
  assert.equal(job?.env?.REPO_RELEASE_DRY_RUN, githubExpression('inputs.dry-run'))
  assert.equal(job?.env?.REPO_RELEASE_RECOVERY_SOURCE_SHA, githubExpression('inputs.source-sha'))
  assert.equal(job?.env?.REPO_RELEASE_NATIVE_REQUIRED, githubExpression('needs.native-publication-gate.outputs.required'))
  assert.equal(job?.env?.REPO_RELEASE_ACKNOWLEDGE_HOOKS, githubExpression('inputs.acknowledge-marketplace-hook && \'release:vscode-marketplace\' || \'\''))

  const recoveryValidation = steps.find(step => step.name === 'Validate release recovery inputs')
  assert.equal(recoveryValidation?.run, 'node .github/scripts/release-recovery-inputs.mjs')
  assert.ok(steps.indexOf(recoveryValidation!) < steps.findIndex(step => step.name === 'Install Dependencies'))

  const nativeDownload = steps.find(step => step.name === 'Download native addon packages')
  assert.equal(nativeDownload?.if, githubExpression('inputs.native-run-id == \'\' && needs.native-publication-gate.outputs.build == \'true\''))
  assert.match(nativeDownload?.uses ?? '', /^actions\/download-artifact@[\da-f]{40}$/)
  assert.deepEqual(nativeDownload?.with, { 'pattern': 'ast-native-*', 'path': 'packages', 'merge-multiple': false })

  const timeoutPreparation = steps.find(step => step.name === 'Prepare GNU timeout for current and historical release checks')
  assert.equal(timeoutPreparation?.run, 'bash .github/scripts/prepare-release-timeout.sh')
  assert.ok(steps.indexOf(timeoutPreparation!) < steps.findIndex(step => step.name === 'Release plan'))

  const coverage = steps.find(step => step.name === 'Check stable release inputs')!
  assert.equal(steps.indexOf(coverage), steps.findIndex(step => step.id === 'release-plan') + 1)
  assert.equal(coverage.if, githubExpression(`github.ref == 'refs/heads/main' && inputs.source-sha == '' && contains(fromJSON('["auto","prepare","publish"]'), env.REPO_RELEASE_MODE)`))
  assert.equal(coverage.env?.STABLE_INPUT_MODE, githubExpression(`steps.release-plan.outputs.publish == 'true' && 'publish' || 'plan'`))
  assert.equal(coverage.run, 'bash .github/scripts/release-stage.sh stable-inputs')
  assert.equal(coverage['continue-on-error'], undefined)
  const preflight = steps.find(step => step.name === 'Release preflight')
  assert.ok(steps.indexOf(coverage) < steps.indexOf(preflight!))
  const verify = steps.find(step => step.id === 'release-verify')
  assert.equal(preflight?.id, 'release-preflight')
  assert.equal(preflight?.run, 'bash .github/scripts/release-stage.sh preflight')
  assert.equal(preflight?.if, githubExpression('steps.release-plan.outputs.run == \'true\''))
  assert.ok(steps.indexOf(preflight!) < steps.indexOf(verify!))
  assert.equal(preflight?.env, undefined)

  const stages = ['plan', 'verify', 'prepare', 'upload', 'confirm', 'finalize']
  const releaseSteps = steps.filter(step => step.id?.startsWith('release-') && stages.some(stage => step.id === `release-${stage}`))
  assert.deepEqual(releaseSteps.map(step => step.id), stages.map(stage => `release-${stage}`))
  for (const [index, step] of releaseSteps.entries()) {
    assert.equal(step.run, `bash .github/scripts/release-stage.sh ${stages[index]}`)
    assert.deepEqual(step.env, {
      GITHUB_TOKEN: githubToken,
      VSCE_PAT: githubExpression('secrets.VSCE_PAT'),
    }, 'Release credentials must remain scoped to the six release stages')
    assert.equal(step['continue-on-error'], undefined)
    assert.equal(step.if, index === 0
      ? undefined
      : githubExpression(index < 3 ? 'steps.release-plan.outputs.run == \'true\'' : 'steps.release-prepare.outputs.publish == \'true\''))
  }
  for (const step of steps.filter(step => !releaseSteps.includes(step))) {
    assert.equal(step.env?.GITHUB_TOKEN, undefined)
    assert.equal(step.env?.VSCE_PAT, undefined)
  }

  const summaryStep = steps.find(step => step.name === 'Preserve npm publish progress')
  assert.equal(summaryStep?.if, 'always()')
  assert.match(summaryStep?.uses ?? '', /^actions\/upload-artifact@[\da-f]{40}$/)
  assert.deepEqual(String(summaryStep?.with?.path).trim().split(/\r?\n/), [
    'pnpm-publish-summary.json',
    'repoctl-publish-progress.json',
    'repoctl-release-progress.json',
    'repoctl-ci-progress.json',
  ])
  assert.equal(summaryStep?.with?.['if-no-files-found'], 'ignore')
  assert.equal(summaryStep?.with?.['retention-days'], 14)
  assert.equal(summaryStep?.with?.name, `npm-publish-progress-${githubExpression('github.run_id')}`)
  assert.equal(summaryStep?.with?.overwrite, true)
  assert.ok(steps.indexOf(summaryStep!) > steps.indexOf(releaseSteps.at(-1)!))
  const repoctlConfig = await createJiti(import.meta.url).import<typeof import('../../repoctl.config').default>('../../repoctl.config.ts', { default: true })
  assert.deepEqual(repoctlConfig.commands.release.qualityScripts, [
    'test:release',
    'check:changeset:frontmatter',
    'check:weapp-core-constants-dependency-range',
    'check:rolldown:single-version',
    'lint',
    'ci:release',
    'test:packages',
    'test:types',
  ])
  assert.equal(repoctlConfig.commands.upgrade.noOverwrite, true)
})

it('uses only validated native artifact IDs and checks the restored files before planning', async () => {
  const { workflow, job, steps } = await readReleaseWorkflow()
  const input = workflow.on.workflow_dispatch.inputs['native-run-id']
  assert.equal(input?.type, 'string')
  assert.equal(input.required, false)
  assert.equal(job?.permissions?.actions, 'read')
  assert.equal(job?.env?.REPO_RELEASE_NATIVE_RUN_ID, githubExpression('inputs.native-run-id'))
  const current = steps.find(step => step.name === 'Download native addon packages')!
  const select = steps.find(step => step.id === 'native-source')!
  const download = steps.find(step => step.name === 'Download selected native artifacts')!
  const restore = steps.find(step => step.name === 'Verify and restore native binaries')!
  assert.equal(current.if, githubExpression('inputs.native-run-id == \'\' && needs.native-publication-gate.outputs.build == \'true\''))
  for (const step of [select, download, restore]) {
    assert.equal(step.if, githubExpression('inputs.native-run-id != \'\' && needs.native-publication-gate.outputs.required == \'true\''))
    assert.equal(step['continue-on-error'], undefined)
  }
  assert.equal(select.run, 'node .github/scripts/release-native-run.mjs select')
  assert.deepEqual(select.env, { GH_TOKEN: githubExpression('github.token') })
  assert.equal(download.uses, current.uses)
  assert.deepEqual(download.with, {
    'github-token': githubExpression('github.token'),
    'run-id': githubExpression('inputs.native-run-id'),
    'artifact-ids': githubExpression('steps.native-source.outputs.ids'),
    'path': `${githubExpression('runner.temp')}/release-native/packages`,
    'merge-multiple': false,
    'digest-mismatch': 'error',
  })
  assert.equal(restore.run, 'node .github/scripts/release-native-run.mjs restore')
  assert.ok(steps.indexOf(select) < steps.indexOf(download))
  assert.ok(steps.indexOf(download) < steps.indexOf(restore))
  assert.ok(steps.indexOf(restore) < steps.findIndex(step => step.id === 'release-plan'))
})

it('gives quality and publication separate 45-minute shared budgets within a 120-minute job', async () => {
  const { job, steps } = await readReleaseWorkflow()
  const quality = steps.find(step => step.name === 'Start quality deadline')!
  const publication = steps.find(step => step.name === 'Start publication deadline')!
  assert.equal(job?.['timeout-minutes'], 120)
  assert.equal(job?.env?.REPOCTL_RELEASE_BUDGET_SECONDS, 2700)
  for (const deadline of [quality, publication]) {
    assert.match(deadline.run ?? '', /REPOCTL_RELEASE_DEADLINE_EPOCH=.*date \+%s.*REPOCTL_RELEASE_BUDGET_SECONDS/)
    assert.match(deadline.run ?? '', />> "\$GITHUB_ENV"/)
  }
  assert.equal(quality.if, undefined)
  assert.equal(publication.if, githubExpression('steps.release-plan.outputs.run == \'true\''))
  assert.equal(steps.indexOf(quality) + 1, steps.findIndex(step => step.id === 'release-plan'))
  assert.equal(steps.indexOf(publication) - 1, steps.findIndex(step => step.id === 'release-verify'))
  assert.equal(steps.indexOf(publication) + 1, steps.findIndex(step => step.id === 'release-prepare'))
  assert.equal(steps.filter(step => step.run?.includes('REPOCTL_RELEASE_DEADLINE_EPOCH=')).length, 2)
})

it('keeps release caches optional and scoped to a frozen toolchain and lockfile identity', async () => {
  const { job, steps } = await readReleaseWorkflow()
  const identity = steps.find(step => step.name === 'Record release cache toolchain')
  const restore = steps.find(step => step.id === 'release-cache')
  const save = steps.find(step => step.uses?.startsWith('actions/cache/save@'))
  assert.equal(job?.env?.TURBO_CACHE, 'local:rw')
  for (const command of ['node --print process.platform', 'node --print process.arch', 'node --version', 'pnpm --version']) {
    assert.ok(identity?.run?.includes(command))
  }
  const prefix = `release-turbo-v2-${githubExpression('env.REPOCTL_RELEASE_PLATFORM')}-${githubExpression('env.REPOCTL_RELEASE_ARCH')}-node-${githubExpression('env.REPOCTL_RELEASE_NODE_VERSION')}-pnpm-${githubExpression('env.REPOCTL_RELEASE_PNPM_VERSION')}-${githubExpression('hashFiles(\'pnpm-lock.yaml\')')}-`
  assert.match(restore?.uses ?? '', /^actions\/cache\/restore@[\da-f]{40}$/)
  assert.match(save?.uses ?? '', /^actions\/cache\/save@[\da-f]{40}$/)
  assert.equal(String(restore?.with?.['restore-keys']).trim(), prefix)
  assert.equal(restore?.with?.key, `${prefix}${githubExpression('github.sha')}-${githubExpression('github.run_id')}-${githubExpression('github.run_attempt')}`)
  // prepare 会更新锁文件；save 必须沿用 restore 时冻结的身份。
  assert.equal(save?.with?.key, githubExpression('steps.release-cache.outputs.cache-primary-key'))
  for (const step of [restore, save]) {
    assert.equal(step?.['continue-on-error'], true)
    assert.equal(step?.['timeout-minutes'], 2)
    assert.equal(step?.with?.path, '.turbo/cache')
  }
  assert.match(save?.if ?? '', /success\(\)/)
  assert.match(save?.if ?? '', /steps\.release-plan\.outputs\.run == 'true'/)
  assert.match(save?.if ?? '', /steps\.release-cache\.outputs\.cache-primary-key != ''/)
  assert.match(save?.if ?? '', /contains\(fromJSON\('\["refs\/heads\/main", "refs\/heads\/alpha", "refs\/heads\/beta", "refs\/heads\/rc", "refs\/heads\/next"\]'\), github\.ref\)/)
  assert.match(save?.if ?? '', /github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'/)
  assert.ok(steps.indexOf(identity!) < steps.indexOf(restore!))
  assert.ok(steps.indexOf(save!) > steps.findIndex(step => step.id === 'release-finalize'))
})

it('stages nightly native artifacts outside the checkout and validates them before publishing', async () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const workflow = parse(await fs.readFile(path.join(rootDir, '.github/workflows/release.yml'), 'utf8')) as ReleaseWorkflow
  const steps = workflow.jobs?.nightly?.steps ?? []
  const download = steps.find(step => step.name === 'Download native addon packages')
  const cleanCheck = steps.find(step => step.name === 'Verify native artifact staging left the checkout clean')
  const publish = steps.find(step => step.name === 'Publish nightly packages')
  const helper = await fs.readFile(path.join(rootDir, 'scripts/repoctl-nightly-native-artifacts.mjs'), 'utf8')

  assert.deepEqual(download?.with, {
    'pattern': 'ast-native-*',
    'path': `${githubExpression('runner.temp')}/nightly-native-artifacts/packages`,
    'merge-multiple': false,
  })
  assert.ok(steps.indexOf(download!) < steps.indexOf(cleanCheck!))
  assert.ok(steps.indexOf(cleanCheck!) < steps.indexOf(publish!))
  assert.match(cleanCheck?.run ?? '', /git status --porcelain --untracked-files=all/)
  assert.equal(publish?.env?.REPOCTL_NIGHTLY_NATIVE_ARTIFACT_ROOT, `${githubExpression('runner.temp')}/nightly-native-artifacts`)
  assert.match(helper, /verifyNativeArtifactReceipt/)
  assert.match(helper, /仅把 native 二进制加入 repoctl 的 Git archive/)
})

it('pins repoctl to the checkpoint conflict fix and exercises its guarded 409 retry', async () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8')) as {
    devDependencies?: Record<string, string>
  }
  const regression = await fs.readFile(path.join(rootDir, 'scripts/release/repoctl-github-checkpoint.test.ts'), 'utf8')

  assert.equal(packageJson.devDependencies?.repoctl, '6.7.3')
  assert.match(regression, /retries finalize after a branch conflict only when the original checkpoint blob is unchanged/)
  assert.match(regression, /stops after a 409 when another writer advanced the release checkpoint/)
})

it('keeps the agent CLI on the stable release line', async () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const packageJson = JSON.parse(
    await fs.readFile(path.join(rootDir, 'packages/agent-cli/package.json'), 'utf8'),
  ) as { private?: boolean, version?: string }

  assert.equal(packageJson.private, false)
  assert.match(packageJson.version ?? '', /^\d+\.\d+\.\d+$/)
})

it('runs release guards in the gated policy job before publishing', async () => {
  const workflow = readWorkflowFixture('ci-policy.yml') as { jobs?: Record<string, { with?: { build_command?: string, main_command?: string } }> }
  const inputs = workflow.jobs?.policy?.with
  // 冷环境必须先准备正式包入口，工具契约不能隐式依赖其他 job 的 dist。
  assert.equal(inputs?.build_command, 'pnpm exec turbo run build --filter=weapp-ide-cli... --filter=\'weapp-vite^...\' --concurrency=4')
  const commands = inputs?.main_command ?? ''
  assert.match(commands, /^\s*pnpm test:release\s*$/m)
  assert.match(commands, /^\s*pnpm test:pr-actions\s*$/m)
})
