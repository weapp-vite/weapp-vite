import type { RuntimePlatform } from '../wevu-runtime.utils'
import process from 'node:process'

import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { describe, expect, it } from 'vitest'
import { resolvePlatformMatrix } from '../utils/platform-matrix'
import { findWevuSemanticChunk, readWevuChunkDependencyGraph } from '../utils/wevu-vendor'
import {
  DIST_ROOT,
  filterSnapshotPages,
  formatMarkup,
  formatStyle,
  loadAppConfig,
  readPageOutput,
  resolvePages,
  runBuild,

} from '../wevu-runtime.utils'

const SELECTED_PLATFORM = typeof process.env.E2E_PLATFORM === 'string' && process.env.E2E_PLATFORM.length > 0
  ? process.env.E2E_PLATFORM as RuntimePlatform
  : undefined

const SUPPORTED_PLATFORMS: RuntimePlatform[] = [
  'weapp',
  'alipay',
  'tt',
]
const SHOULD_VALIDATE_RUNTIME_PLATFORM = !SELECTED_PLATFORM || SUPPORTED_PLATFORMS.includes(SELECTED_PLATFORM)

const PLATFORM_LIST = SHOULD_VALIDATE_RUNTIME_PLATFORM
  ? resolvePlatformMatrix<RuntimePlatform>(SUPPORTED_PLATFORMS, {
      localDefault: 'weapp',
    })
  : []

const PLATFORM_STYLE_EXT: Record<RuntimePlatform, string> = {
  weapp: 'wxss',
  alipay: 'acss',
  tt: 'ttss',
}

const SNAPSHOT_FILE_SUFFIX = new Map<RuntimePlatform, string>([
  ['weapp', 'weapp'],
  ['alipay', 'alipay'],
  ['tt', 'tt'],
])
const SNAPSHOT_CACHE = new Map<RuntimePlatform, Record<string, string>>()

function parseSnapshotExports(source: string) {
  const snapshotData: Record<string, string> = Object.create(null)
  const matches = source.matchAll(/exports\[`([^`]+)`\] = `([\s\S]*?)`;/g)
  for (const [, key, value] of matches) {
    snapshotData[key] = value
  }
  return snapshotData
}

function deserializeSnapshotValue(snapshotValue: string) {
  let normalized = snapshotValue.replace(/\r\n/g, '\n')
  if (normalized.startsWith('\n') && normalized.endsWith('\n')) {
    normalized = normalized.slice(1, -1)
  }
  if (normalized.startsWith('"') && normalized.endsWith('"')) {
    normalized = normalized.slice(1, -1)
  }
  return normalized
}

function normalizeStyleSnapshotValue(value: string) {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/^\/\*.*?\*\/\n?/gm, '')
    .replace(/\n{2,}/g, '\n')
    .replace(/\{([^{}]*)\}/g, (_, body: string) => {
      const declarations = body
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b))
      return declarations.length > 0 ? `{\n  ${declarations.join('\n  ')}\n}` : '{}'
    })
}

async function loadPlatformSnapshots(platform: RuntimePlatform) {
  const cached = SNAPSHOT_CACHE.get(platform)
  if (cached) {
    return cached
  }

  const suffix = SNAPSHOT_FILE_SUFFIX.get(platform)
  if (!suffix) {
    throw new Error(`Unsupported snapshot platform: ${platform}`)
  }

  const snapshotPath = path.join(
    import.meta.dirname,
    '__snapshots__',
    `wevu-runtime.platforms.test.ts.${suffix}.snap`,
  )
  const snapshotSource = await fs.readFile(snapshotPath, 'utf-8')
  const snapshotData = parseSnapshotExports(snapshotSource)
  SNAPSHOT_CACHE.set(platform, snapshotData)
  return snapshotData
}

async function expectPlatformSnapshot(platform: RuntimePlatform, key: string, value: string) {
  const snapshotData = await loadPlatformSnapshots(platform)
  const currentTestName = expect.getState().currentTestName
  const snapshotKey = `${currentTestName} > ${key} 1`
  expect(snapshotData[snapshotKey]).toBeDefined()
  const expectedValue = deserializeSnapshotValue(snapshotData[snapshotKey])
  const normalizedValue = key.endsWith('.style') ? normalizeStyleSnapshotValue(value) : value
  const normalizedExpectedValue = key.endsWith('.style') ? normalizeStyleSnapshotValue(expectedValue) : expectedValue
  expect(normalizedValue).toBe(normalizedExpectedValue)
}

const describeRuntimePlatforms = SHOULD_VALIDATE_RUNTIME_PLATFORM ? describe : describe.skip

describeRuntimePlatforms('wevu runtime platform outputs', { concurrent: false }, () => {
  it.each(PLATFORM_LIST)('builds and snapshots %s outputs', async (platform) => {
    const config = await loadAppConfig()
    const pages = filterSnapshotPages(resolvePages(config))

    await runBuild(platform)

    const appJsonPath = path.join(DIST_ROOT, 'app.json')
    expect(await fs.pathExists(appJsonPath)).toBe(true)

    const appStylePath = path.join(DIST_ROOT, `app.${PLATFORM_STYLE_EXT[platform]}`)
    if (await fs.pathExists(appStylePath)) {
      const appStyle = await fs.readFile(appStylePath, 'utf-8')
      const formattedAppStyle = await formatStyle(appStyle)
      if (formattedAppStyle.trim().length > 0) {
        await expectPlatformSnapshot(platform, `wevu-runtime::${platform}::app.style`, formattedAppStyle)
      }
    }

    for (const pagePath of pages) {
      const { template, style } = await readPageOutput(platform, pagePath)
      await expectPlatformSnapshot(platform, `wevu-runtime::${platform}::${pagePath}`, await formatMarkup(template))
      await expectPlatformSnapshot(platform, `wevu-runtime::${platform}::${pagePath}.style`, await formatStyle(style))

      if (pagePath === 'pages/root-guard/index') {
        const scriptPath = path.join(DIST_ROOT, `${pagePath}.js`)
        const scriptSource = await fs.readFile(scriptPath, 'utf-8')
        expect(scriptSource).toContain('props: { root: {')
        expect(scriptSource).toContain('allowNullPropInput: true')
        expect(scriptSource).toContain('__wevuPropsDerivedKeys: ["root"]')
        expect(scriptSource).toMatch(/try\s*\{\s*return/)
        expect(scriptSource).not.toContain('[wevu] 模板运行时表达式执行失败:')
        expect(scriptSource).toMatch(/catch(?:\s*\([^)]*\))?\s*\{[\s\S]*return\s*(?:""|''|``)\s*;/)
      }
    }

    const platformRuntimeChunk = await findWevuSemanticChunk(
      DIST_ROOT,
      code => code.includes('__wevu_runtime') && code.includes('__wevu_options'),
      `${platform} platform runtime`,
    )
    const runtimeGlobal = platform === 'alipay' ? 'my' : platform === 'tt' ? 'tt' : 'wx'
    const runtimeGraph = await readWevuChunkDependencyGraph(DIST_ROOT, platformRuntimeChunk)
    const runtimeGlobalPattern = new RegExp(`(?:\\.${runtimeGlobal}\\b|typeof\\s+${runtimeGlobal}\\b)`)
    expect(runtimeGraph.some(({ code }) => runtimeGlobalPattern.test(code))).toBe(true)
    expect(platformRuntimeChunk.code.includes('didMount')).toBe(platform === 'alipay')
    expect(platformRuntimeChunk.code.includes('didUnmount')).toBe(platform === 'alipay')
  })
})
