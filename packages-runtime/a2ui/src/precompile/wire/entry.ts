import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { renderWireModule } from './template.ts'

export interface WireCompilerOptions {
  coreRoot: string
}

interface CorePackageJson {
  name?: unknown
  version?: unknown
}

export const wireCompilerContract = Object.freeze({
  packageName: '@a2ui/web_core',
  version: '0.17.0',
  packageJsonSha256: '609f2f9a2a39d96cec5f2c55b1f0daeb4e020d5e9187eb091da7f04883282847',
  schemaSha256: 'b260050b87d91e30977f58918d05023da974f3fe91f8289a0f5a8ca6f1852766',
  schemaPath: 'src/v1_0/schema/agent-to-renderer.js',
})

function sha256(content: string | Uint8Array<ArrayBufferLike>): string {
  return createHash('sha256').update(content).digest('hex')
}

async function readPinnedCore(coreRoot: string): Promise<void> {
  if (typeof coreRoot !== 'string' || coreRoot.trim() === '') {
    throw new TypeError('compileWire requires a nonempty coreRoot path')
  }
  const root = resolve(coreRoot)
  const packageJsonPath = resolve(root, 'package.json')
  const schemaPath = resolve(root, wireCompilerContract.schemaPath)
  const [packageJsonSource, schemaSource] = await Promise.all([
    readFile(packageJsonPath),
    readFile(schemaPath),
  ])
  const packageJson = JSON.parse(packageJsonSource.toString('utf8')) as CorePackageJson
  if (packageJson.name !== wireCompilerContract.packageName || packageJson.version !== wireCompilerContract.version) {
    throw new Error(
      `A2UI wire compiler requires ${wireCompilerContract.packageName}@${wireCompilerContract.version}; received ${packageJson.name ?? '(unknown)'}@${packageJson.version ?? '(unknown)'}`,
    )
  }
  if (sha256(packageJsonSource) !== wireCompilerContract.packageJsonSha256) {
    throw new Error('A2UI Core package metadata fingerprint changed; update and revalidate the wire compiler')
  }
  if (sha256(schemaSource) !== wireCompilerContract.schemaSha256) {
    throw new Error('A2UI 1.0 wire schema fingerprint changed; update and revalidate the wire compiler')
  }
}

export async function compileWire({ coreRoot }: WireCompilerOptions): Promise<string> {
  await readPinnedCore(coreRoot)
  return renderWireModule()
}
