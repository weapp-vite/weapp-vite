import type * as RolldownExperimental from 'rolldown/experimental'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

interface PackageIdentity {
  name: string
  version: string
}

export interface ViteHostIdentity {
  kind: 'vite' | 'vite-plus'
  packagePath: string
  packageVersion: string
  experimentalPath: string
}

function readIdentity(file: string): PackageIdentity {
  const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!value || typeof value !== 'object'
    || !('name' in value) || typeof value.name !== 'string'
    || !('version' in value) || typeof value.version !== 'string') {
    throw new Error('[weapp-vite] Vite 宿主 package.json 缺少 name/version。')
  }
  return { name: value.name, version: value.version }
}

/** vp dev 进入内置 Vite CLI 后，插件自己的 vite 依赖可能仍指向另一套引擎。 */
function resolveCliHost() {
  const entry = process.argv[1]
  if (!entry || path.basename(entry) !== 'vite.js' || path.basename(path.dirname(entry)) !== 'bin') {
    return
  }
  // Bun 不提供 findPackageJSON。只认入口最近的包，不能穿过其他包绑定到上层 Vite。
  let directory = path.dirname(path.resolve(entry))
  while (path.basename(directory) !== 'node_modules') {
    const manifest = path.join(directory, 'package.json')
    try {
      const { name } = readIdentity(manifest)
      return name === 'vite' || name === '@voidzero-dev/vite-plus-core' ? manifest : undefined
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
    const parent = path.dirname(directory)
    if (parent === directory) {
      return
    }
    directory = parent
  }
}

/** classic 写出只依赖基础构建入口，不能要求覆盖安装的旧宿主同时导出实验接口。 */
function resolveHostPackage(importer?: string | URL) {
  const packagePath = (importer === undefined ? resolveCliHost() : undefined)
    ?? createRequire(importer ?? import.meta.url).resolve('vite/package.json')
  const identity = readIdentity(packagePath)
  const plus = identity.name === '@voidzero-dev/vite-plus-core'
  if (!plus && identity.name !== 'vite') {
    throw new Error(`[weapp-vite] 不支持的 Vite 宿主：${identity.name}@${identity.version}。`)
  }
  const kind: ViteHostIdentity['kind'] = plus ? 'vite-plus' : 'vite'
  const rolldown = plus ? '@voidzero-dev/vite-plus-core/rolldown' : 'rolldown'
  return { kind, packagePath, packageVersion: identity.version, rolldown }
}

/** 按宿主的真实导出解析引擎，不依赖扁平 node_modules 布局或版本号相等。 */
export function resolveViteHost(importer?: string | URL): ViteHostIdentity {
  const { kind, packagePath, packageVersion, rolldown } = resolveHostPackage(importer)
  const experimentalPath = createRequire(packagePath).resolve(`${rolldown}/experimental`)
  return { kind, packagePath, packageVersion, experimentalPath }
}

/** 基础运行时必须与创建 DevEngine 的宿主一致，包含嵌套安装和 Vite+ 私有工具链。 */
export function resolveHostRolldownRuntime(importer?: string | URL): string {
  const { packagePath, rolldown } = resolveHostPackage(importer)
  return createRequire(packagePath).resolve(`${rolldown}/experimental/runtime`)
}

/** 加载与宿主绑定的引擎；缺失能力时保留原始错误，禁止回退到另一套引擎。 */
export async function loadHostRolldown(importer?: string | URL): Promise<typeof RolldownExperimental> {
  let identity: ViteHostIdentity | undefined
  try {
    identity = resolveViteHost(importer)
    const runtime = await import(pathToFileURL(identity.experimentalPath).href) as typeof RolldownExperimental
    if (typeof runtime.dev !== 'function' || typeof runtime.scan !== 'function') {
      throw new TypeError('Rolldown 缺少 dev/scan 能力')
    }
    return runtime
  }
  catch (cause) {
    const host = identity ? `${identity.kind}@${identity.packageVersion}` : 'vite'
    throw new Error(`[weapp-vite] 无法加载 ${host} 配套的 Rolldown；请检查宿主依赖和 Vite+ alias 配置。`, { cause })
  }
}

/** 原生输出写出也绑定宿主引擎，避免 Vite+ 额外加载包内另一套 Rolldown。 */
export async function loadHostRolldownBuild(importer?: string | URL): Promise<typeof import('rolldown')> {
  const identity = resolveHostPackage(importer)
  const entry = createRequire(identity.packagePath).resolve(identity.rolldown)
  const runtime = await import(pathToFileURL(entry).href) as typeof import('rolldown')
  if (typeof runtime.rolldown !== 'function') {
    throw new TypeError(`[weapp-vite] ${identity.kind}@${identity.packageVersion} 缺少 Rolldown 原生写出能力。`)
  }
  return runtime
}
