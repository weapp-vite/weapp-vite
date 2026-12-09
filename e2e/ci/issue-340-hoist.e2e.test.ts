import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { describe, expect, it } from 'vitest'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { findWevuRuntimeChunk, readWevuChunkDependencyGraph } from '../utils/wevu-vendor'

const CLI_PATH = path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js')
const APP_ROOT = path.resolve(import.meta.dirname, '../../e2e-apps/issue-340-hoist')
const DIST_ROOT = path.join(APP_ROOT, 'dist')

async function runBuild() {
  await fs.remove(DIST_ROOT)

  await runWeappViteBuildWithLogCapture({
    cliPath: CLI_PATH,
    projectRoot: APP_ROOT,
    platform: 'weapp',
    cwd: APP_ROOT,
    label: 'ci:issue-340-hoist',
    skipNpm: true,
  })
}

describe('e2e app: issue-340-hoist (build)', { concurrent: false }, () => {
  it('keeps cross-subpackage source imports stable when sharedStrategy is hoist', async () => {
    await runBuild()

    const sharedSeed = /['"]issue-340-hoist['"]/
    const shared = await findWevuRuntimeChunk(DIST_ROOT, code => sharedSeed.test(code), 'issue #340 shared source')
    expect(path.relative(DIST_ROOT, shared.path)).not.toMatch(/^subpackages\//)

    for (const [entry, message] of [
      ['subpackages/item/login-required/index.js', 'item-login-required:issue-340-hoist:shared'],
      ['subpackages/user/register/form.js', 'user-register-form:issue-340-hoist:shared'],
    ]) {
      const entryPath = path.join(DIST_ROOT, entry)
      const code = await fs.readFile(entryPath, 'utf8')
      expect(code).toContain(message)
      const graph = await readWevuChunkDependencyGraph(DIST_ROOT, { path: entryPath, code })
      expect(graph.filter(chunk => sharedSeed.test(chunk.code)).map(chunk => chunk.path)).toEqual([shared.path])
      const packageRoot = entry.split('/').slice(0, 2).join('/')
      expect(graph.map(chunk => path.relative(DIST_ROOT, chunk.path)).filter(file => file.startsWith('subpackages/')).every(file => file.startsWith(`${packageRoot}/`))).toBe(true)
    }
  })
})
