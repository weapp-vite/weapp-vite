import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

function resolveExport(host, specifier) {
  try {
    return host.resolve(specifier)
  }
  catch (error) {
    if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED' && error.code !== 'MODULE_NOT_FOUND') {
      throw error
    }
  }
}

/** 从已安装编译器追踪真实宿主，独立判定应验证的交付路径，不从启动日志反推能力。 */
export async function probeConsumerHmrHost(compilerPackage) {
  const manifest = createRequire(compilerPackage).resolve('vite/package.json')
  const { name, version } = JSON.parse(await readFile(manifest, 'utf8'))
  assert(typeof version === 'string' && (name === 'vite' || name === '@voidzero-dev/vite-plus-core'), `Unsupported compiler host: ${name}@${version}`)
  const host = createRequire(manifest)
  const experimental = name === 'vite' ? 'rolldown/experimental' : '@voidzero-dev/vite-plus-core/rolldown/experimental'
  const entry = resolveExport(host, experimental)
  if (!entry) {
    return 'experimental'
  }
  // 已导出的引擎如果在执行时损坏，不能让验证脚本把加载异常当成旧宿主通过。
  const { dev, scan, DevEngine } = await import(pathToFileURL(entry).href)
  if (typeof dev !== 'function' || typeof scan !== 'function') {
    return 'experimental'
  }
  if (typeof DevEngine !== 'function' || typeof DevEngine.prototype?.renderPatch !== 'function') {
    return 'renderPatch'
  }
  if (!resolveExport(host, `${experimental}/runtime`)) {
    return 'experimental/runtime'
  }
}
