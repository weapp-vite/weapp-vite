import type { WevuVendorChunk } from '../utils/wevu-vendor'
import type { RuntimePlatform } from '../wevu-runtime.utils'
/* eslint-disable e18e/ban-dependencies -- e2e 测试需要 execa 驱动 CLI 构建。 */
import { fs } from '@weapp-core/shared/node'
import { execa } from 'execa'
import path from 'pathe'
import { afterAll, describe, expect, it } from 'vitest'
import { resolvePlatformMatrix } from '../utils/platform-matrix'
import { findWevuSemanticChunk, readWevuChunkDependencyGraph } from '../utils/wevu-vendor'
import { CLI_PATH } from '../wevu-runtime.utils'

type DependencyMode = 'dependencies' | 'devDependencies'
interface FixturePackageJson {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  [key: string]: unknown
}

const FIXTURE_ROOT = path.resolve(import.meta.dirname, '../../e2e-apps/wevu-runtime-e2e')
const TEMP_ROOT = path.resolve(import.meta.dirname, '../../.tmp')
const PLATFORM_LIST = resolvePlatformMatrix<RuntimePlatform>([
  'weapp',
  'tt',
  'alipay',
], {
  localDefault: 'weapp',
})
const tempRoots: string[] = []

async function createFixtureWithWevu(mode: DependencyMode) {
  await fs.ensureDir(TEMP_ROOT)
  const tempRoot = await fs.mkdtemp(path.join(TEMP_ROOT, `wevu-runtime-e2e-${mode}-`))
  tempRoots.push(tempRoot)
  await fs.copy(FIXTURE_ROOT, tempRoot)

  const packageJsonPath = path.join(tempRoot, 'package.json')
  const packageJson = await fs.readJson(packageJsonPath) as FixturePackageJson
  const dependencies = { ...(packageJson.dependencies ?? {}) } as Record<string, string>
  const devDependencies = { ...(packageJson.devDependencies ?? {}) } as Record<string, string>

  delete dependencies.wevu
  delete devDependencies.wevu

  if (mode === 'dependencies') {
    dependencies.wevu = 'workspace:*'
  }
  else {
    devDependencies.wevu = 'workspace:*'
  }

  const nextPackageJson = {
    ...packageJson,
    dependencies: Object.keys(dependencies).length > 0 ? dependencies : undefined,
    devDependencies: Object.keys(devDependencies).length > 0 ? devDependencies : undefined,
  }
  await fs.writeJson(packageJsonPath, nextPackageJson, { spaces: 2 })

  return tempRoot
}

async function runBuild(appRoot: string, platform: RuntimePlatform) {
  const distRoot = path.join(appRoot, 'dist')
  await fs.remove(distRoot)

  const result = await execa('node', [CLI_PATH, 'build', appRoot, '--platform', platform, '--skipNpm'], {
    all: true,
    reject: false,
  })

  expect(result.exitCode).toBe(0)
  const output = result.all ?? `${result.stdout}\n${result.stderr}`
  expect(output).not.toContain('未安装 wevu')

  const runtimeScript = await findWevuSemanticChunk(
    distRoot,
    code => code.includes('__wevu_runtime') && code.includes('__wevu_options'),
    `${platform} platform runtime`,
  )
  expect(await fs.pathExists(runtimeScript.path)).toBe(true)
  return {
    runtimeScript,
    runtimeGraph: await readWevuChunkDependencyGraph(distRoot, runtimeScript),
  }
}

function assertPlatformTreeShaking(runtimeScript: WevuVendorChunk, runtimeGraph: WevuVendorChunk[], platform: RuntimePlatform) {
  const globalKey = platform === 'alipay' ? 'my' : platform === 'tt' ? 'tt' : 'wx'
  // 宏经过 DCE 后无需留下 env 对象；检查真正执行的宿主访问和注册语义。
  expect(runtimeGraph.some(({ code }) => new RegExp(`(?:\\.${globalKey}\\b|typeof\\s+${globalKey}\\b)`).test(code))).toBe(true)
  expect(runtimeScript.code.includes('didMount')).toBe(platform === 'alipay')
  expect(runtimeScript.code.includes('didUnmount')).toBe(platform === 'alipay')
}

describe('wevu runtime dependency modes (platform tree-shaking)', { concurrent: false }, () => {
  afterAll(async () => {
    await Promise.all(tempRoots.map(root => fs.remove(root)))
  })

  it.each<DependencyMode>(['devDependencies', 'dependencies'])(
    'inlines wevu runtime when it is declared in %s',
    async (mode) => {
      const appRoot = await createFixtureWithWevu(mode)
      for (const platform of PLATFORM_LIST) {
        const { runtimeScript, runtimeGraph } = await runBuild(appRoot, platform)
        const commonScript = runtimeScript.code
        expect(commonScript).not.toMatch(/require\([`'"](?:\/node_modules\/)?wevu[`'"]\)/)
        assertPlatformTreeShaking(runtimeScript, runtimeGraph, platform)
      }
    },
  )
})
