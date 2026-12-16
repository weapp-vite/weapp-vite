import assert from 'node:assert/strict'
// eslint-disable-next-line e18e/ban-dependencies -- 发布包引擎规格复用已有依赖，保持与 npm 一致的 semver 范围语义。
import { valid, validRange } from 'semver'
import vitePlusVersions from '../../create-weapp-vite/src/vitePlusVersions.json' with { type: 'json' }

// 消费方验证安装固定到 Rolldown 1.4 配套的 vite@8.4.3；8.4.4 起移除 stateful HMR 依赖的逐客户端会话 API。
const verificationVite = '8.4.3'

// Vite+ 的 launcher/core 必须使用同一批准版本。
export const consumerToolchainVersions = {
  'vite': { vitest: vitePlusVersions.vitest },
  'vite-plus': vitePlusVersions,
}

const VITE_PLUS_VITEST_PACKAGES = [
  'vitest',
  '@vitest/browser',
  '@vitest/browser-playwright',
  '@vitest/browser-preview',
  '@vitest/coverage-istanbul',
  '@vitest/coverage-v8',
  '@vitest/expect',
  '@vitest/mocker',
  '@vitest/pretty-format',
  '@vitest/snapshot',
  '@vitest/spy',
  '@vitest/ui',
  '@vitest/utils',
]

/** 从实际发布清单和显式配对配置生成消费依赖，避免宿主与编译器的版本来源漂移。 */
export function resolveConsumerToolchain(toolchain, candidateManifest, versions = consumerToolchainVersions) {
  assert(['wv', 'vite', 'vite-plus'].includes(toolchain), `Unknown consumer toolchain: ${toolchain}`)
  if (toolchain === 'wv') {
    return { dependencies: {}, overrides: { vite: verificationVite } }
  }
  assert.equal(candidateManifest.name, 'weapp-vite', 'Expected the packed weapp-vite manifest')
  const compilerVite = candidateManifest.dependencies?.vite
  assert(typeof compilerVite === 'string' && compilerVite.trim() && validRange(compilerVite), 'Packed weapp-vite must declare a published Vite version range')
  const pairing = versions[toolchain]
  assert(typeof pairing?.vitest === 'string' && valid(pairing.vitest), 'Consumer Vitest must use an exact paired version')
  if (toolchain === 'vite') {
    return { dependencies: { vite: verificationVite, vitest: pairing.vitest }, overrides: { vite: verificationVite } }
  }
  assert(typeof pairing.version === 'string' && valid(pairing.version), 'Vite+ launcher must use one exact paired version')
  assert(typeof pairing.core === 'string' && valid(pairing.core), 'Vite+ core must use one exact paired version')
  const vite = `npm:@voidzero-dev/vite-plus-core@${pairing.core}`
  const vitestOverrides = Object.fromEntries(VITE_PLUS_VITEST_PACKAGES.map(packageName => [packageName, pairing.vitest]))
  return {
    dependencies: { vite, 'vite-plus': pairing.version, 'vitest': pairing.vitest },
    overrides: { vite, ...vitestOverrides },
  }
}
