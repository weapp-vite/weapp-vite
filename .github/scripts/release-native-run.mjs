import { execFileSync } from 'node:child_process'
import { constants } from 'node:fs'
import { appendFile, copyFile, lstat, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { verifyNativeArtifactReceipt } from '../../scripts/nativeAddonPublication/artifactReceipt.mjs'
import { nativeTargets } from '../../scripts/nativeAddonPublication/targets.mjs'
import { assertReleaseRecoveryInputs } from './release-recovery-inputs.mjs'

const repository = 'weapp-vite/weapp-vite'

/** 仅复用主线 Release 同一次尝试中全部通过的构建，后续发布阶段允许失败。 */
export function selectNativeArtifacts({ runId, run, jobs, artifacts }) {
  if (
    String(run.id) !== runId
    || run.repository?.full_name !== repository
    || run.head_repository?.full_name !== repository
    || run.path !== '.github/workflows/release.yml'
    || run.head_branch !== 'main'
    || !/^[a-f0-9]{40}$/.test(run.head_sha)
    || !['push', 'workflow_dispatch'].includes(run.event)
    || run.status !== 'completed'
    || !['success', 'failure'].includes(run.conclusion)
  ) {
    throw new Error(`Invalid Release run ${runId} for native recovery`)
  }

  const releaseJobs = jobs.filter(job => job.name === 'Release')
  const [release] = releaseJobs
  const successfulStages = ['Release verify', 'Release confirm']
  if (
    releaseJobs.length !== 1
    || release.run_id !== run.id
    || release.run_attempt !== run.run_attempt
    || release.head_sha !== run.head_sha
    || release.status !== 'completed'
    || !['success', 'failure'].includes(release.conclusion)
    || successfulStages.some(name => !release.steps?.some(step => step.name === name && step.conclusion === 'success'))
  ) {
    throw new Error(`Release run ${runId} did not complete publication confirmation`)
  }

  return nativeTargets.map(({ id }) => {
    const builds = jobs.filter(job => job.name === `Build native addon (${id})`)
    const [build] = builds
    if (
      builds.length !== 1
      || build.run_id !== run.id
      || build.run_attempt !== run.run_attempt
      || build.head_sha !== run.head_sha
      || build.status !== 'completed'
      || build.conclusion !== 'success'
    ) {
      throw new Error(`Missing successful native job for ${id} in run ${runId}`)
    }
    const matches = artifacts.filter(item => item.name === `ast-native-${id}`)
    const [artifact] = matches
    if (
      matches.length !== 1
      || artifact.workflow_run?.id !== run.id
      || artifact.workflow_run?.head_sha !== run.head_sha
      || artifact.expired !== false
      || !Number.isSafeInteger(artifact.id)
      || !/^sha256:[a-f0-9]{64}$/.test(artifact.digest)
    ) {
      throw new Error(`Missing valid native artifact for ${id} in run ${runId}`)
    }
    return artifact.id
  })
}

async function selectRun(runId, sourceSha) {
  function api(suffix) {
    return JSON.parse(execFileSync('gh', ['api', `repos/${repository}/actions/runs/${runId}${suffix}`], { encoding: 'utf8' }))
  }
  const run = api('')
  const ids = selectNativeArtifacts({
    runId,
    run,
    jobs: api('/jobs?per_page=100').jobs,
    artifacts: api('/artifacts?per_page=100').artifacts,
  })
  // 手动恢复的 head 是工具提交，二进制来源由下载后的回执单独核对。
  execFileSync('git', ['merge-base', '--is-ancestor', run.head_sha, 'HEAD'])
  execFileSync('git', ['merge-base', '--is-ancestor', sourceSha, run.head_sha])
  await appendFile(process.env.GITHUB_OUTPUT, `ids=${ids.join(',')}\n`)
  process.stdout.write(`Selected ${ids.length} native artifacts from Release ${runId} at ${run.head_sha}.\n`)
}

/** 在临时目录验齐全部回执后，只复制已知的二进制和回执，不覆盖工作区受控文件。 */
export async function restoreNativeArtifacts({ root, downloadRoot, sourceSha }) {
  const manifest = 'packages/ast-native/package.json'
  const sourceManifest = path.join(root, manifest)
  const downloadedManifest = path.join(downloadRoot, manifest)
  const downloadedRootPackage = path.dirname(downloadedManifest)
  await mkdir(downloadedRootPackage, { recursive: true })
  const rootPackageStat = await lstat(downloadedRootPackage)
  if (!rootPackageStat.isDirectory() || rootPackageStat.isSymbolicLink()) {
    throw new Error(`Native artifact root package must be a real directory: ${downloadedRootPackage}`)
  }
  try {
    await copyFile(sourceManifest, downloadedManifest, constants.COPYFILE_EXCL)
  }
  catch (error) {
    if (error?.code !== 'EEXIST') {
      throw error
    }
    const downloadedStat = await lstat(downloadedManifest)
    if (!downloadedStat.isFile() || downloadedStat.isSymbolicLink()) {
      throw new Error(`Native artifact root manifest must be a regular file: ${downloadedManifest}`)
    }
    if (!(await readFile(sourceManifest)).equals(await readFile(downloadedManifest))) {
      throw new Error(`Existing native artifact root manifest differs from the release source: ${downloadedManifest}`)
    }
  }
  for (const target of nativeTargets) {
    const packagePath = path.join(downloadRoot, target.packageDirectory)
    const receiptPath = path.join(packagePath, 'repoctl-native-artifact.json')
    const [packageStat, receiptStat] = await Promise.all([lstat(packagePath), lstat(receiptPath)])
    if (!packageStat.isDirectory() || packageStat.isSymbolicLink()) {
      throw new Error(`Native artifact package must be a real directory: ${packagePath}`)
    }
    if (!receiptStat.isFile() || receiptStat.isSymbolicLink()) {
      throw new Error(`Native artifact receipt must be a regular file: ${receiptPath}`)
    }
    await verifyNativeArtifactReceipt({ root: downloadRoot, targetId: target.id, sourceSha })
  }
  for (const { packageDirectory, binaryName } of nativeTargets) {
    const destinationPackagePath = path.join(root, packageDirectory)
    const destinationPackageStat = await lstat(destinationPackagePath)
    if (!destinationPackageStat.isDirectory() || destinationPackageStat.isSymbolicLink()) {
      throw new Error(`Release source package must be a real directory: ${destinationPackagePath}`)
    }
    for (const name of [binaryName, 'repoctl-native-artifact.json']) {
      const file = path.join(packageDirectory, name)
      await copyFile(path.join(downloadRoot, file), path.join(root, file), constants.COPYFILE_EXCL)
    }
  }
  process.stdout.write(`Restored ${nativeTargets.length} verified native artifacts from ${sourceSha}.\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assertReleaseRecoveryInputs(process.env)
  const runId = process.env.REPO_RELEASE_NATIVE_RUN_ID
  const sourceSha = process.env.REPO_RELEASE_RECOVERY_SOURCE_SHA
  if (!runId) {
    throw new Error('Native artifact recovery requires a run ID')
  }
  if (process.argv[2] === 'select') {
    await selectRun(runId, sourceSha)
  }
  else if (process.argv[2] === 'restore') {
    await restoreNativeArtifacts({
      root: process.cwd(),
      downloadRoot: path.join(process.env.RUNNER_TEMP, 'release-native'),
      sourceSha,
    })
  }
  else {
    throw new Error('Expected select or restore')
  }
}
