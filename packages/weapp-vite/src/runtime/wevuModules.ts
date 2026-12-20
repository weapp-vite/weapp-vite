import { normalizeViteId } from '../utils/viteId'

export const WEVU_RUNTIME_MODULE_IDS = [
  'wevu',
  'wevu/router',
  'wevu/store',
  'wevu/api',
  'wevu/fetch',
  'wevu/web-apis',
  'wevu/internal-runtime',
  'wevu/internal-reactivity',
  'wevu/internal-template',
  'wevu/native-dom',
] as const

export type WevuRuntimeModuleId = (typeof WEVU_RUNTIME_MODULE_IDS)[number]

export type WevuRuntimeModuleFamily
  = | 'api'
    | 'compiler'
    | 'fetch'
    | 'reactivity'
    | 'router'
    | 'runtime'
    | 'store'
    | 'template'
    | 'native-dom'
    | 'vue-demi'
    | 'web-apis'

const WEVU_ENTRY_MODULE_IDS: Record<string, WevuRuntimeModuleId> = {
  'api': 'wevu/api',
  'fetch': 'wevu/fetch',
  'index': 'wevu',
  'internal-reactivity': 'wevu/internal-reactivity',
  'internal-runtime': 'wevu/internal-runtime',
  'internal-template': 'wevu/internal-template',
  'native-dom': 'wevu/native-dom',
  'router': 'wevu/router',
  'store': 'wevu/store',
  'web-apis': 'wevu/web-apis',
}

const WEVU_STABLE_VENDOR_FILE_RE = /^weapp-vendors\/wevu-[^/]+\.js$/
const HASHED_MODULE_BASENAME_RE = /-[\w-]{8}$/
const WEVU_RUNTIME_MODULE_ID_BY_FAMILY: Partial<Record<WevuRuntimeModuleFamily, WevuRuntimeModuleId>> = {
  'api': 'wevu/api',
  'fetch': 'wevu/fetch',
  'reactivity': 'wevu/internal-reactivity',
  'router': 'wevu/router',
  'runtime': 'wevu/internal-runtime',
  'store': 'wevu/store',
  'template': 'wevu/internal-template',
  'native-dom': 'wevu/native-dom',
  'web-apis': 'wevu/web-apis',
}

function isWevuEntryModulePath(value: string) {
  return Object.prototype.hasOwnProperty.call(WEVU_ENTRY_MODULE_IDS, value)
}

function normalizeModuleId(id: string) {
  return normalizeViteId(id, {
    stripQuery: true,
    fileProtocolToPath: true,
    stripAtFsPrefix: true,
    stripLeadingNullByte: true,
  }).replaceAll('\\', '/')
}

const workspaceMarker = '/packages-runtime/wevu'
const nodeModulesMarker = '/node_modules/'

function wevuPackageEnd(normalized: string) {
  // 安装包内部也可能包含同名工作区目录，以最近的安装边界为准。
  const installed = normalized.lastIndexOf(nodeModulesMarker)
  if (installed >= 0) {
    const start = installed + nodeModulesMarker.length
    const end = start + 'wevu'.length
    return normalized.startsWith('wevu', start) && (end === normalized.length || normalized[end] === '/') ? end : -1
  }
  const workspace = normalized.lastIndexOf(`${workspaceMarker}/`)
  return workspace < 0 ? -1 : workspace + workspaceMarker.length
}

export function isWevuOwnedModuleId(id: string) {
  return (WEVU_RUNTIME_MODULE_IDS as readonly string[]).includes(id)
    || wevuPackageEnd(normalizeModuleId(id)) >= 0
}

export function resolveWevuPreservedModulePath(id: string) {
  const normalized = normalizeModuleId(id)
  const offset = wevuPackageEnd(normalized)
  if (offset < 0) {
    return undefined
  }
  if (normalized.startsWith('/src/', offset) && normalized.endsWith(workspaceMarker, offset)) {
    return normalized.slice(offset + '/src/'.length).replace(/\.[cm]?[jt]s$/, '')
  }
  if (!normalized.startsWith('/dist/', offset)) {
    return undefined
  }
  const modulePath = normalized
    .slice(offset + '/dist/'.length)
    .replace(/^dev\//, '')
    .replace(/\.[cm]?[jt]s$/, '')
  if (
    !isWevuEntryModulePath(modulePath)
    && HASHED_MODULE_BASENAME_RE.test(modulePath)
  ) {
    return undefined
  }
  return modulePath
}

export function resolveWevuRuntimeModuleId(id: string): WevuRuntimeModuleId | undefined {
  if ((WEVU_RUNTIME_MODULE_IDS as readonly string[]).includes(id)) {
    return id as WevuRuntimeModuleId
  }

  const modulePath = resolveWevuPreservedModulePath(id)
  if (!modulePath || modulePath.includes('/')) {
    return undefined
  }
  return WEVU_ENTRY_MODULE_IDS[modulePath]
}

export function resolveWevuRuntimeModuleFamily(id: string): WevuRuntimeModuleFamily | undefined {
  const bareModuleId = resolveWevuRuntimeModuleId(id)
  if (bareModuleId) {
    if (bareModuleId === 'wevu/internal-reactivity') {
      return 'reactivity'
    }
    if (bareModuleId === 'wevu/internal-template') {
      return 'template'
    }
    if (bareModuleId === 'wevu/internal-runtime' || bareModuleId === 'wevu') {
      return 'runtime'
    }
    return bareModuleId.slice('wevu/'.length) as WevuRuntimeModuleFamily
  }

  const modulePath = resolveWevuPreservedModulePath(id)
  if (!modulePath) {
    return undefined
  }
  if (modulePath === 'jsx-runtime' || modulePath.endsWith('/jsx-runtime')) {
    return undefined
  }
  if (modulePath.startsWith('reactivity/') || modulePath === 'scheduler') {
    return 'reactivity'
  }
  if (modulePath === 'runtime/template') {
    return 'template'
  }
  if (modulePath.startsWith('nativeDom/')) {
    return 'native-dom'
  }
  if (modulePath.startsWith('router/') || modulePath.startsWith('routerInternal/')) {
    return 'router'
  }
  if (modulePath.startsWith('store/')) {
    return 'store'
  }
  if (modulePath.startsWith('compiler/')) {
    return 'compiler'
  }
  if (modulePath === 'vue-demi') {
    return modulePath
  }
  if (modulePath === 'api' || modulePath === 'fetch' || modulePath === 'web-apis') {
    return modulePath
  }
  return 'runtime'
}

export function resolveWevuStableVendorFileName(id: string) {
  const family = resolveWevuRuntimeModuleFamily(id)
  return family ? `weapp-vendors/wevu-${family}.js` : undefined
}

export function isWevuStableVendorFileName(fileName: string) {
  return WEVU_STABLE_VENDOR_FILE_RE.test(fileName.replaceAll('\\', '/'))
}

export function resolveWevuRuntimeModuleIdFromStableVendorFileName(fileName: string) {
  const normalized = fileName.replaceAll('\\', '/')
  if (!isWevuStableVendorFileName(normalized)) {
    return undefined
  }
  const family = normalized
    .slice('weapp-vendors/wevu-'.length, -'.js'.length) as WevuRuntimeModuleFamily
  return WEVU_RUNTIME_MODULE_ID_BY_FAMILY[family]
}
