import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const websiteRoot = path.join(repoRoot, 'website')
const configPath = path.join(repoRoot, 'scripts/docs/ecosystem-docs.json')
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/**
 * 从生态仓固定提交下载文档包，按 manifest 校验后合并到主仓 website。
 * 文档内容以生态仓为准，主仓只负责构建与发布。
 */
async function findBundleRoot(extractDir, bundlePath) {
  const entries = await readdir(extractDir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }
    const candidate = path.join(extractDir, entry.name, bundlePath)
    const manifest = await readFile(path.join(candidate, 'manifest.json')).catch(() => null)
    if (manifest) {
      return candidate
    }
  }
  throw new Error(`Cannot locate ${bundlePath}/manifest.json in downloaded archive`)
}

async function downloadTarball(config, ref) {
  const override = process.env.REPO_ECOSYSTEM_DOCS_TARBALL
  if (override) {
    return {
      bytes: await readFile(override),
      label: override,
    }
  }
  const url = `https://codeload.github.com/${config.repository}/tar.gz/${encodeURIComponent(ref)}`
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok) {
    throw new Error(`Failed to fetch ecosystem docs (${response.status}): ${url}`)
  }
  return {
    bytes: Buffer.from(await response.arrayBuffer()),
    label: `${config.repository}@${ref}`,
  }
}

function targetPath(file) {
  const relative = file.replace(/^website\//, '')
  // 交互组件放到独立子目录，供 theme/index.ts 通过 import.meta.glob 注册，避免覆盖主仓组件。
  if (relative.startsWith('.vitepress/components/')) {
    return path.join(websiteRoot, '.vitepress/components/ecosystem', relative.slice('.vitepress/components/'.length))
  }
  return path.join(websiteRoot, relative)
}

export async function fetchEcosystemDocs() {
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  const ref = process.env.REPO_ECOSYSTEM_DOCS_REF || config.commit
  const temp = await mkdtemp(path.join(tmpdir(), 'weapp-ecosystem-docs-'))
  try {
    const { bytes, label } = await downloadTarball(config, ref)
    const archive = path.join(temp, 'ecosystem-docs.tar.gz')
    const extractDir = path.join(temp, 'extract')
    await mkdir(extractDir, { recursive: true })
    await writeFile(archive, bytes)
    // --force-local 避免 Windows 下 GNU tar 将盘符 "C:" 误判为远程主机。
    await execFileAsync('tar', ['--force-local', '-xzf', archive, '-C', extractDir])
    const bundleRoot = await findBundleRoot(extractDir, config.bundlePath)
    const manifest = JSON.parse(await readFile(path.join(bundleRoot, 'manifest.json'), 'utf8'))
    if (manifest.schemaVersion !== 1 || manifest.site !== 'website') {
      throw new Error('Unsupported ecosystem docs manifest')
    }
    for (const file of manifest.files) {
      if (!/^(?:website\/|sidebar\.json$)/.test(file.path) || file.path.includes('..')) {
        throw new Error(`Unsafe ecosystem docs path: ${file.path}`)
      }
      const bytes = await readFile(path.join(bundleRoot, file.path)).catch(() => null)
      if (!bytes || sha256(bytes) !== file.sha256) {
        throw new Error(`Ecosystem docs checksum mismatch: ${file.path}`)
      }
    }
    let copied = 0
    for (const file of manifest.files) {
      if (file.path === 'sidebar.json') {
        const generated = path.join(websiteRoot, '.ecosystem-docs')
        await mkdir(generated, { recursive: true })
        await copyFile(path.join(bundleRoot, file.path), path.join(generated, 'sidebar.json'))
        copied += 1
        continue
      }
      const target = targetPath(file.path)
      await mkdir(path.dirname(target), { recursive: true })
      await copyFile(path.join(bundleRoot, file.path), target)
      copied += 1
    }
    console.log(`Fetched ${copied} ecosystem docs files from ${label}`)
  }
  finally {
    await rm(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await fetchEcosystemDocs()
}
