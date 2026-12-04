import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '../..')

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return entries
    .filter(entry => entry.isFile() && /\.(?:ts|mts|cts|js|mjs|cjs)$/.test(entry.name))
    .map(entry => path.join(entry.parentPath, entry.name))
}

it('keeps chokidar out of the first-party runtime and workspace patches', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'packages/weapp-vite/package.json'), 'utf8')) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
    optionalDependencies?: Record<string, string>
  }
  for (const group of [manifest.dependencies, manifest.devDependencies, manifest.peerDependencies, manifest.optionalDependencies]) {
    expect(group?.chokidar).toBeUndefined()
  }

  const workspace = await readFile(path.join(root, 'pnpm-workspace.yaml'), 'utf8')
  expect(workspace).not.toMatch(/chokidar@/)
  await expect(readFile(path.join(root, 'patches/chokidar@6.0.0.patch'))).rejects.toMatchObject({ code: 'ENOENT' })

  // 只扫描第一方运行时 src；Vite 内嵌 watcher、dist 与第三方传递依赖不在本约束内。
  const runtimeRoots = [path.join(root, 'packages/weapp-vite/src')]
  for (const entry of await readdir(path.join(root, 'packages-runtime'), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      runtimeRoots.push(path.join(root, 'packages-runtime', entry.name, 'src'))
    }
  }
  for (const directory of runtimeRoots) {
    for (const file of await sourceFiles(directory).catch(() => [] as string[])) {
      const source = await readFile(file, 'utf8')
      expect(source, file).not.toMatch(/from ['"]chokidar['"]|require\(['"]chokidar['"]\)|import\(['"]chokidar['"]\)/)
    }
  }
})
