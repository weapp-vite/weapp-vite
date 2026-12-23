import { appendFile, rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createReleasePlan, releaseCi, resolveCommandConfig } from 'repoctl'
import { nativeTargets } from '../../scripts/nativeAddonPublication/targets.mjs'
import { getStagedReleaseSourceCheckoutPath } from '../../scripts/repoctl-release-native-artifacts.mjs'
import { assertReleaseRecoveryInputs } from './release-recovery-inputs.mjs'

const platformPackages = new Set(nativeTargets.map(target => target.packageName))

async function isPublished(pkg, registryFetch) {
  const packagePath = pkg.name.replace('/', '%2f')
  const response = await registryFetch(`https://registry.npmjs.org/${packagePath}/${encodeURIComponent(pkg.version)}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) {
    return false
  }
  if (!response.ok) {
    throw new Error(`npm registry returned HTTP ${response.status} while checking ${pkg.name}@${pkg.version}`)
  }
  const manifest = await response.json()
  if (manifest.name !== pkg.name || manifest.version !== pkg.version) {
    throw new Error(`npm registry returned unexpected metadata for ${pkg.name}@${pkg.version}`)
  }
  return true
}

/** 使用 repoctl 正式计划确定待上传的平台精确版本，gate 本身不运行质量检查或发布。 */
export async function resolveNativePublicationGate({
  root = process.cwd(),
  env = process.env,
  registryFetch = globalThis.fetch,
  ...releaseOptions
} = {}) {
  assertReleaseRecoveryInputs(env)
  const mode = env.REPO_RELEASE_MODE || 'auto'
  const nativeRunId = env.REPO_RELEASE_NATIVE_RUN_ID
  const decision = (required, reason) => ({ required, build: required && !nativeRunId, reason })
  if (env.GITHUB_EVENT_NAME === 'schedule' || mode === 'nightly') {
    return decision(true, 'nightly requires all six native targets')
  }
  if (['oidc-audit', 'bootstrap'].includes(mode)) {
    return decision(false, `${mode} does not use the release native matrix`)
  }

  // 只在独立 gate job 中生成预览回执，不向正式发布阶段传递授权或跳过 verify。
  const options = {
    ...releaseOptions,
    cwd: root,
    config: releaseOptions.config ?? await resolveCommandConfig('release', root),
    env: { ...env, GITHUB_OUTPUT: undefined, GITHUB_STEP_SUMMARY: undefined },
    mode,
    dryRun: true,
  }
  let recoveryCheckout
  if (env.REPO_RELEASE_RECOVERY_SOURCE_SHA) {
    recoveryCheckout = await getStagedReleaseSourceCheckoutPath({
      sourceRoot: root,
      sourceSha: env.REPO_RELEASE_RECOVERY_SOURCE_SHA,
      runId: env.GITHUB_RUN_ID,
      runAttempt: env.GITHUB_RUN_ATTEMPT,
    })
  }
  try {
    let receipt = await releaseCi({ ...options, stage: 'plan' })
    if (!['publish', 'prerelease'].includes(receipt.action)) {
      return decision(false, `repoctl action ${receipt.action} does not upload packages`)
    }
    let candidates = receipt.candidates
    if (recoveryCheckout) {
      // 源码恢复的精确候选集由 repoctl 在 prepare 冻结，dry-run 保证不安装或执行历史脚本。
      await releaseCi({ ...options, stage: 'verify' })
      receipt = await releaseCi({ ...options, stage: 'prepare' })
      candidates = receipt.candidates
    }
    else if (mode === 'publish-unpublished') {
      candidates = candidates.filter(pkg => pkg.name === env.REPO_RELEASE_PACKAGE && pkg.version === env.REPO_RELEASE_VERSION)
    }
    else if (receipt.action === 'prerelease') {
      const plan = await createReleasePlan(options)
      if (plan.status === 'blocked') {
        throw new Error(`Native publication plan blocked: ${plan.blockers.map(item => item.detail).join('\n')}`)
      }
      const versions = new Map(plan.packages.filter(pkg => pkg.publishCandidate).map(pkg => [pkg.name, pkg.newVersion]))
      candidates = candidates.map(pkg => ({ ...pkg, version: versions.get(pkg.name) ?? pkg.version }))
    }
    const states = await Promise.all(candidates.filter(pkg => platformPackages.has(pkg.name)).map(async pkg => ({
      ...pkg,
      published: await isPublished(pkg, registryFetch),
    })))
    const missing = states.filter(pkg => !pkg.published)
    return missing.length
      ? decision(true, `${nativeRunId ? 'reuse artifacts for' : 'build'} unpublished native versions ${missing.map(pkg => `${pkg.name}@${pkg.version}`).join(', ')}`)
      : decision(false, 'no native platform versions need uploading')
  }
  finally {
    if (recoveryCheckout) {
      await rm(path.dirname(recoveryCheckout), { recursive: true, force: true })
    }
  }
}

async function main() {
  const result = await resolveNativePublicationGate()
  process.stdout.write(`Native publication gate ${JSON.stringify(result)}\n`)
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `required=${result.required}\nbuild=${result.build}\nreason=${result.reason.replaceAll('\n', ' ')}\n`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
