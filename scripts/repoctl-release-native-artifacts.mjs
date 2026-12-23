import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, realpath } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { verifyNativeArtifactReceipt } from './nativeAddonPublication/artifactReceipt.mjs'
import { nativeTargets } from './nativeAddonPublication/targets.mjs'
import { validateNativePublication } from './nativeAddonPublication/validate.mjs'

const repositoryRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)))

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function gitOutput(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
}

function assertIdentifier(value, name) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new TypeError(`${name} must be a decimal GitHub Actions identifier.`)
  }
}

/** 按 repoctl source recovery 的隔离目录身份定位本次 source checkout。 */
export async function getStagedReleaseSourceCheckoutPath({
  sourceRoot,
  sourceSha,
  runId,
  runAttempt,
  temporaryRoot = os.tmpdir(),
}) {
  const root = path.resolve(sourceRoot)
  if (typeof sourceSha !== 'string' || !/^[a-f0-9]{40}$/.test(sourceSha)) {
    throw new TypeError('A full lowercase release recovery source SHA is required.')
  }
  assertIdentifier(runId, 'GITHUB_RUN_ID')
  assertIdentifier(runAttempt, 'GITHUB_RUN_ATTEMPT')

  const gitDirectory = gitOutput(root, ['rev-parse', '--git-dir'])
  const stageDirectory = path.resolve(root, gitDirectory, 'repoctl-release-ci')
  const identity = JSON.stringify([stageDirectory, sourceSha, runId, runAttempt])
  const key = sha256(identity)
  const temporaryDirectory = await realpath(temporaryRoot)
  return path.join(temporaryDirectory, `repoctl-release-source-${key}`, 'checkout')
}

async function readPreparedReceipt(sourceRoot) {
  const gitDirectory = gitOutput(sourceRoot, ['rev-parse', '--git-dir'])
  const receiptPath = path.resolve(sourceRoot, gitDirectory, 'repoctl-release-ci', 'receipt.json')
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
  if (receipt.schemaVersion !== 1 || receipt.action !== 'publish' || receipt.publish !== true) {
    throw new Error('The repoctl receipt does not describe a prepared release publication.')
  }
  if (
    !Array.isArray(receipt.done)
    || !['plan', 'verify', 'prepare'].every(stage => receipt.done.includes(stage))
  ) {
    throw new Error('The repoctl receipt has not completed plan, verify and prepare.')
  }
  if (!Array.isArray(receipt.candidates)) {
    throw new TypeError('The repoctl receipt is missing its frozen release candidates.')
  }
  return receipt
}

async function copyVerifiedBinary(sourcePath, destinationPath, expectedHash) {
  const sourceStat = await lstat(sourcePath)
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink() || sourceStat.size === 0) {
    throw new Error(`Native release artifact is not a non-empty regular file: ${sourcePath}`)
  }

  const sourceBytes = await readFile(sourcePath)
  if (sha256(sourceBytes) !== expectedHash) {
    throw new Error(`Native release artifact changed while preparing: ${sourcePath}`)
  }

  await mkdir(path.dirname(destinationPath), { recursive: true })
  try {
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL)
  }
  catch (error) {
    if (error?.code !== 'EEXIST') {
      throw error
    }
    const destinationStat = await lstat(destinationPath)
    if (!destinationStat.isFile() || destinationStat.isSymbolicLink()) {
      throw new Error(`Existing native release artifact is not a regular file: ${destinationPath}`)
    }
    if (sha256(await readFile(destinationPath)) !== expectedHash) {
      throw new Error(
        `Existing isolated native release artifact has a different digest: ${destinationPath}`,
      )
    }
  }
}

/** 校验并注入当前恢复批次的全部 native addon，避免未跟踪二进制被 Git checkout 丢弃。 */
export async function prepareReleaseNativeArtifacts({
  sourceRoot = repositoryRoot,
  sourceSha = process.env.REPO_RELEASE_RECOVERY_SOURCE_SHA,
  runId = process.env.GITHUB_RUN_ID,
  runAttempt = process.env.GITHUB_RUN_ATTEMPT,
  temporaryRoot = os.tmpdir(),
} = {}) {
  const root = path.resolve(sourceRoot)
  const expectedSource = sourceSha?.trim()
  const checkoutRoot = await getStagedReleaseSourceCheckoutPath({
    sourceRoot: root,
    sourceSha: expectedSource,
    runId,
    runAttempt,
    temporaryRoot,
  })
  const [sourceDirectory, destinationDirectory] = await Promise.all([
    realpath(root),
    realpath(checkoutRoot),
  ])
  if (
    sourceDirectory === destinationDirectory
    || destinationDirectory.startsWith(`${sourceDirectory}${path.sep}`)
  ) {
    throw new Error(
      'Release artifacts must be copied into an isolated checkout outside the workflow workspace.',
    )
  }
  if (gitOutput(destinationDirectory, ['rev-parse', 'HEAD']) !== expectedSource) {
    throw new Error('The isolated release checkout does not match the requested recovery source.')
  }
  if (gitOutput(destinationDirectory, ['diff', '--quiet', 'HEAD']) !== '') {
    throw new Error('The isolated release checkout contains tracked source changes.')
  }

  const receipt = await readPreparedReceipt(root)
  const sourcePublication = await validateNativePublication({ root, requireBinaries: true })
  const destinationPublication = await validateNativePublication({ root: destinationDirectory })
  const receipts = []

  for (const target of nativeTargets) {
    const candidate = receipt.candidates.find(item => item.name === target.packageName)
    if (!candidate || candidate.version !== destinationPublication.version) {
      throw new Error(
        `The frozen release does not contain ${target.packageName}@${destinationPublication.version}.`,
      )
    }

    const relativePath = path.posix.join(target.packageDirectory, target.binaryName)
    const destinationPath = path.join(destinationDirectory, ...relativePath.split('/'))
    const artifact = await verifyNativeArtifactReceipt({
      root: sourceDirectory,
      targetId: target.id,
      sourceSha: expectedSource,
    })
    if (artifact.version !== candidate.version) {
      throw new Error(`Native artifact receipt version does not match ${target.packageName}.`)
    }
    const sourcePath = path.join(sourceDirectory, ...relativePath.split('/'))
    const sourceBytes = await readFile(sourcePath)
    const digest = artifact.binary.sha256
    if (sha256(sourceBytes) !== digest) {
      throw new Error(`Native release artifact digest differs from its receipt: ${sourcePath}`)
    }
    await copyVerifiedBinary(sourcePath, destinationPath, digest)
    receipts.push({ path: relativePath, sha256: digest })
  }

  await validateNativePublication({ root: destinationDirectory, requireBinaries: true })
  return {
    sourceSha: expectedSource,
    sourceVersion: sourcePublication.version,
    releaseVersion: destinationPublication.version,
    files: receipts,
  }
}

async function main() {
  const receipt = await prepareReleaseNativeArtifacts()
  process.stdout.write(
    `Prepared ${receipt.files.length} verified native release artifacts for ${receipt.sourceSha}.\n`,
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  }
  catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
