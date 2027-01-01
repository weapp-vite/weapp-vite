import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { EncodedSourceMapLike } from '../../../../utils/sourcemap'
import type { TransformState } from './utils'
import * as t from '@weapp-vite/ast/babelTypes'
import { resolveWevuInternalImportModuleId, WE_VU_JSX_VUE_APIS, WE_VU_JSX_VUE_NAMESPACE, WE_VU_MODULE_ID, WE_VU_RUNTIME_APIS } from '../../../../constants'
import { WE_VU_RUNTIME_CAPABILITY_INSTALLERS } from '../../../../runtimeCapabilities'
import { generate, parse, traverse } from '../../../../utils/babel'
import { isEncodedSourceMapLike } from '../../../../utils/sourcemap'
import { ensureRuntimeImport } from '../scriptRuntimeImport'

/** 只接管 Vue SFC 与 JSX 编译产物使用的运行时接口，不把整个 Vue 入口替换为 Wevu。 */
const MOVED_VUE_RUNTIME_APIS = new Set<string>([...WE_VU_JSX_VUE_APIS.render, ...WE_VU_JSX_VUE_APIS.template, 'mergeModels', 'unref'])

const INTERNAL_RUNTIME_VALUE_EXPORTS = new Set([
  ...MOVED_VUE_RUNTIME_APIS,
  'addMutationRecorder',
  'batch',
  'computed',
  'createApp',
  'createWevuComponent',
  'createWevuScopedSlotComponent',
  ...Object.values(WE_VU_RUNTIME_CAPABILITY_INSTALLERS),
  'customRef',
  'defineAppSetup',
  'defineComponent',
  'effect',
  'effectScope',
  'endBatch',
  'getCurrentInstance',
  'getCurrentPageStackSnapshot',
  'getCurrentScope',
  'getCurrentSetupContext',
  'getDeepWatchStrategy',
  'getNavigationBarMetrics',
  'getReactiveVersion',
  'hasInjectionContext',
  'inject',
  'injectGlobal',
  'isNoSetData',
  'isProxy',
  'isRaw',
  'isReactive',
  'isReadonly',
  'isRef',
  'isShallowReactive',
  'isShallowRef',
  'markNoSetData',
  'markRaw',
  'mountRuntimeInstance',
  'nextTick',
  'normalizeClass',
  'normalizeJsxIsland',
  'normalizeSlots',
  'normalizeVNode',
  'onActivated',
  'onAddToFavorites',
  'onAttached',
  'onBeforeMount',
  'onBeforeUnmount',
  'onBeforeUpdate',
  'onDeactivated',
  'onDetached',
  'onError',
  'onErrorCaptured',
  'onHide',
  'onLaunch',
  'onLoad',
  'onMemoryWarning',
  'onMounted',
  'onMoved',
  'onPageNotFound',
  'onPageScroll',
  'onPullDownRefresh',
  'onReachBottom',
  'onReady',
  'onResize',
  'onRouteDone',
  'onSaveExitState',
  'onScopeDispose',
  'onServerPrefetch',
  'onShareAppMessage',
  'onShareTimeline',
  'onShow',
  'onTabItemTap',
  'onThemeChange',
  'onUnhandledRejection',
  'onUnload',
  'onUnmounted',
  'onUpdated',
  'prelinkReactiveTree',
  'provide',
  'provideGlobal',
  'reactive',
  'readonly',
  'ref',
  'registerApp',
  'registerComponent',
  'removeMutationRecorder',
  'resetWevuDefaults',
  'resolveLayoutBridge',
  'resolveLayoutHost',
  'resolvePropValue',
  'resolveRuntimePageLayoutName',
  'runSetupFunction',
  'setCurrentInstance',
  'setCurrentSetupContext',
  'setDeepWatchStrategy',
  'setGlobalProvidedValue',
  'setPageLayout',
  'setRuntimeSetDataVisibility',
  'setWevuDefaults',
  'shallowReactive',
  'shallowReadonly',
  'shallowRef',
  'startBatch',
  'stop',
  'syncRuntimePageLayoutState',
  'syncRuntimePageLayoutStateFromRuntime',
  'teardownRuntimeInstance',
  'toRaw',
  'toRef',
  'toRefs',
  'toValue',
  'touchReactive',
  'traverse',
  'triggerRef',
  'useAsyncDerivation',
  'useAsyncPullDownRefresh',
  'useBindModel',
  'useBoundingClientRect',
  'useChangeModel',
  'useDisposables',
  'useElementIntersectionObserver',
  'useIntersectionObserver',
  'useLayoutBridge',
  'useLayoutHosts',
  'useNativeInstance',
  'useNativePageRouter',
  'useNativeRouter',
  'useNavigationBarMetrics',
  'usePageLayout',
  'usePageScrollThrottle',
  'usePageStack',
  'useScrollOffset',
  'useSelectorFields',
  'useSelectorQuery',
  'useUpdatePerformanceListener',
  'version',
  'waitForLayoutHost',
  'watch',
  'watchEffect',
  'watchPostEffect',
  'watchSyncEffect',
])

// JSX 动态岛的 setup 和渲染必须共享响应式依赖图，否则 Vue ref 的更新不会触发宿主 setData。
const ISLAND_VUE_APIS = new Set([...MOVED_VUE_RUNTIME_APIS, ...WE_VU_JSX_VUE_APIS.reactivity, ...WE_VU_JSX_VUE_APIS.instance])

/** 只处理当前导入绑定的静态成员，保留同名参数、计算属性和 Vue 的其他出口。 */
function moveNamespaceMembers(path: NodePath<t.ImportDeclaration>, specifier: t.ImportNamespaceSpecifier, program: t.Program, apis: Set<string>, namespaceModule = WE_VU_JSX_VUE_NAMESPACE) {
  const binding = path.scope.getBinding(specifier.local.name)
  if (!binding) {
    return
  }
  const aliases = new Map<string, string>()
  function runtimeMember(name: string) {
    let alias = aliases.get(name)
    if (!alias) {
      alias = path.scope.generateUid(name)
      aliases.set(name, alias)
      ensureRuntimeImport(program, name, alias)
    }
    return t.identifier(alias)
  }
  let moved = 0
  let namespace = false
  for (const reference of binding.referencePaths) {
    const member = reference.parentPath
    if (!member || (!member.isMemberExpression() && !member.isOptionalMemberExpression()) || member.node.object !== reference.node) {
      // 别名、传参和解构会读取未知成员，必须保留完整的命名空间身份。
      namespace = true
      continue
    }
    const { computed, property } = member.node
    const name = computed && t.isStringLiteral(property) ? property.value : !computed && t.isIdentifier(property) ? property.name : undefined
    if (!name) {
      namespace = true
      continue
    }
    if (!apis.has(name)) {
      continue
    }
    member.replaceWith(t.inherits(runtimeMember(name), member.node))
    moved++
  }
  if (namespace) {
    path.node.source = t.stringLiteral(namespaceModule)
    return false
  }
  if (aliases.size) {
    return moved === binding.referencePaths.length
  }
}

/**
 * 组合函数与 JSX 入口共享运行时绑定，不运行组件、宏或类型擦除转换。
 * @internal
 */
export function transformJsxDependencyImports(source: string, filename: string, sourceMap: boolean, namespaceModule: string): { code: string, map: (EncodedSourceMapLike & { version: 3 }) | null } | null {
  if (!/['"]vue['"]/.test(source) || !source.includes('from')) {
    return null
  }
  // JSX 文件由入口编译器处理；普通 TS 中的尖括号断言不能按 JSX 解析。
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'decorators-legacy'] })
  let changed = false
  traverse(ast, {
    ImportDeclaration(path) {
      const { node } = path
      if (node.source.value !== 'vue' || node.importKind === 'type' || !node.specifiers.length) {
        return
      }
      node.specifiers = node.specifiers.filter((spec) => {
        if (t.isImportNamespaceSpecifier(spec)) {
          const remove = moveNamespaceMembers(path, spec, ast.program, ISLAND_VUE_APIS, namespaceModule)
          changed ||= remove !== undefined
          return !remove
        }
        if (!t.isImportSpecifier(spec) || spec.importKind === 'type') {
          return true
        }
        const name = t.isIdentifier(spec.imported) ? spec.imported.name : spec.imported.value
        if (!ISLAND_VUE_APIS.has(name)) {
          return true
        }
        ensureRuntimeImport(ast.program, name, spec.local.name)
        changed = true
        return false
      })
      if (!node.specifiers.length) {
        path.remove()
      }
    },
    ExportNamedDeclaration(path) {
      const { node } = path
      if (node.source?.value !== 'vue' || node.exportKind === 'type' || !node.specifiers.length) {
        return
      }
      if (node.specifiers.some(spec => t.isExportNamespaceSpecifier(spec))) {
        node.source = t.stringLiteral(namespaceModule)
        changed = true
        return
      }
      node.specifiers = node.specifiers.filter((spec) => {
        if (!t.isExportSpecifier(spec) || spec.exportKind === 'type') {
          return true
        }
        const name = t.isIdentifier(spec.local) ? spec.local.name : spec.local.value
        if (!ISLAND_VUE_APIS.has(name)) {
          return true
        }
        const id = resolveWevuInternalImportModuleId(name)
        path.insertAfter(t.exportNamedDeclaration(null, [spec], t.stringLiteral(id)))
        changed = true
        return false
      })
      if (!node.specifiers.length) {
        path.remove()
      }
    },
    ExportAllDeclaration({ node }) {
      if (node.source.value === 'vue' && node.exportKind !== 'type') {
        node.source = t.stringLiteral(namespaceModule)
        changed = true
      }
    },
  })
  if (!changed) {
    return null
  }
  const { code, map } = generate(ast, { sourceMaps: sourceMap, sourceFileName: filename, retainLines: true }, source)
  return { code, map: isEncodedSourceMapLike(map) ? map : null }
}

export function createImportVisitors(program: t.Program, state: TransformState, jsxIslands = false) {
  // 单独导出的子组件没有页面清单。上游可能从 vue 或 wevu 导入 createVNode，
  // 两种写法都会落到同一 Wevu 渲染器，不能按导入顺序决定 ref 的归属。
  const rendersJsx = jsxIslands || program.body.some(node =>
    t.isImportDeclaration(node) && node.importKind !== 'type'
    && (node.source.value === 'vue' || node.source.value === WE_VU_MODULE_ID)
    && node.specifiers.some(specifier => t.isImportSpecifier(specifier)
      && specifier.importKind !== 'type' && t.isIdentifier(specifier.imported, { name: 'createVNode' })),
  )
  const vueAPIs = rendersJsx ? ISLAND_VUE_APIS : MOVED_VUE_RUNTIME_APIS
  return {
    ImportDeclaration(path: NodePath<t.ImportDeclaration>) {
      const { node } = path
      if (node.importKind === 'type') {
        state.transformed = true
        path.remove()
        return
      }

      const source = node.source.value
      const runtimeAPIs = source === 'vue'
        ? vueAPIs
        : source === WE_VU_MODULE_ID ? INTERNAL_RUNTIME_VALUE_EXPORTS : undefined

      const remaining = node.specifiers.filter((specifier) => {
        if (rendersJsx && source === 'vue' && t.isImportNamespaceSpecifier(specifier)) {
          const remove = moveNamespaceMembers(path, specifier, program, vueAPIs)
          state.transformed ||= remove !== undefined
          return !remove
        }
        if (!t.isImportSpecifier(specifier)) {
          return true
        }
        if (specifier.importKind === 'type') {
          state.transformed = true
          return false
        }
        if (!runtimeAPIs) {
          return true
        }
        const name = t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value
        if (source === 'vue' && name === WE_VU_RUNTIME_APIS.defineComponent) {
          state.defineComponentAliases.add(specifier.local.name)
        }
        else if (runtimeAPIs.has(name)) {
          ensureRuntimeImport(program, name, specifier.local.name)
        }
        else {
          return true
        }
        state.transformed = true
        return false
      })

      if (!remaining.length && (runtimeAPIs || node.specifiers.length)) {
        path.remove()
      }
      else if (remaining.length !== node.specifiers.length) {
        node.specifiers = remaining
      }
    },
  }
}
