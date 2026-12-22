import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { getNativeTarget } from './targets.mjs'
import { validateNativePublication } from './validate.mjs'

function gitHead(root) {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function validateSourceSha(sourceSha) {
  if (typeof sourceSha !== 'string' || !/^[a-f0-9]{40}$/.test(sourceSha)) {
    throw new TypeError('Native artifact source SHA must be a full lowercase commit SHA.')
  }
}

async function readBinary(root, target) {
  const binaryPath = path.join(root, target.packageDirectory, target.binaryName)
  const stats = await lstat(binaryPath)
  if (!stats.isFile() || stats.isSymbolicLink() || stats.size === 0) {
    throw new Error(`Native artifact must be a non-empty regular file: ${binaryPath}`)
  }
  return readFile(binaryPath)
}

/** 记录单个平台 native 二进制的来源提交、包版本和内容摘要。 */
export async function writeNativeArtifactReceipt({ root, targetId, sourceSha = gitHead(root) }) {
  const repositoryRoot = path.resolve(root)
  const target = getNativeTarget(targetId)
  validateSourceSha(sourceSha)
  const publication = await validateNativePublication({
    root: repositoryRoot,
    targetId,
    requireBinaries: true,
  })
  const bytes = await readBinary(repositoryRoot, target)
  const receipt = {
    schemaVersion: 1,
    sourceSha,
    target: target.id,
    packageName: target.packageName,
    version: publication.version,
    binary: {
      path: target.binaryName,
      sha256: sha256(bytes),
    },
  }
  const receiptPath = path.join(repositoryRoot, target.packageDirectory, 'repoctl-native-artifact.json')
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`)
  return receipt
}

/** 验证下载的 native 二进制回执与恢复来源、平台及目标包完全一致。 */
export async function verifyNativeArtifactReceipt({ root, targetId, sourceSha }) {
  const repositoryRoot = path.resolve(root)
  const target = getNativeTarget(targetId)
  validateSourceSha(sourceSha)
  const receiptPath = path.join(repositoryRoot, target.packageDirectory, 'repoctl-native-artifact.json')
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
  if (
    receipt.schemaVersion !== 1
    || receipt.sourceSha !== sourceSha
    || receipt.target !== target.id
    || receipt.packageName !== target.packageName
    || typeof receipt.version !== 'string'
    || receipt.binary?.path !== target.binaryName
    || typeof receipt.binary?.sha256 !== 'string'
    || !/^[a-f0-9]{64}$/.test(receipt.binary.sha256)
  ) {
    throw new Error(`Native artifact receipt does not match recovery source ${sourceSha} for ${target.id}.`)
  }

  const publication = await validateNativePublication({
    root: repositoryRoot,
    targetId,
    requireBinaries: true,
  })
  if (publication.version !== receipt.version) {
    throw new Error(`Native artifact receipt version does not match ${target.packageName}.`)
  }
  if (sha256(await readBinary(repositoryRoot, target)) !== receipt.binary.sha256) {
    throw new Error(`Native artifact digest does not match its receipt for ${target.id}.`)
  }
  return receipt
}

async function main() {
  const args = process.argv.slice(2)
  const targetArgument = args.find(argument => argument.startsWith('--target='))
  const rootArgument = args.find(argument => argument.startsWith('--root='))
  const targetId = targetArgument?.slice('--target='.length)
  if (!targetId) {
    throw new TypeError('Native artifact target is required with --target=<target>.')
  }
  const repositoryRoot = path.resolve(
    rootArgument?.slice('--root='.length) ?? fileURLToPath(new URL('../../', import.meta.url)),
  )
  const receipt = await writeNativeArtifactReceipt({ root: repositoryRoot, targetId })
  process.stdout.write(`Recorded ${receipt.target} native artifact from ${receipt.sourceSha}.\n`)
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
