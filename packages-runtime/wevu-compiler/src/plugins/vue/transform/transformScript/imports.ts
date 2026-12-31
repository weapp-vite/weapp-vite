import type { NodePath } from '@weapp-vite/ast/babelTraverse'
import type { TransformState } from './utils'
import * as t from '@weapp-vite/ast/babelTypes'
import { WE_VU_INTERNAL_REACTIVITY_APIS, WE_VU_MODULE_ID, WE_VU_RUNTIME_APIS } from '../../../../constants'
import { WE_VU_RUNTIME_CAPABILITY_INSTALLERS } from '../../../../runtimeCapabilities'
import { ensureRuntimeImport } from '../scriptRuntimeImport'

/** 只接管 Vue SFC 与 JSX 编译产物使用的运行时接口，不把整个 Vue 入口替换为 Wevu。 */
const MOVED_VUE_RUNTIME_APIS = new Set([
  'createCommentVNode',
  'createSlots',
  'createTextVNode',
  'createVNode',
  'Fragment',
  'guardReactiveProps',
  'isVNode',
  'mergeModels',
  'mergeProps',
  'normalizeProps',
  'normalizeStyle',
  'renderList',
  'renderSlot',
  'resolveComponent',
  'resolveDirective',
  'toDisplayString',
  'toHandlers',
  'unref',
  'useAttrs',
  'useCssModule',
  'useCssVars',
  'useModel',
  'useSlots',
  'useTemplateRef',
  'vModelCheckbox',
  'vModelDynamic',
  'vModelRadio',
  'vModelSelect',
  'vModelText',
  'vShow',
  'withDirectives',
  'withKeys',
  'withModifiers',
])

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
const ISLAND_VUE_APIS = new Set([...MOVED_VUE_RUNTIME_APIS, ...WE_VU_INTERNAL_REACTIVITY_APIS])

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
        if (!t.isImportSpecifier(specifier)) {
          return true
        }
        if (specifier.importKind === 'type') {
          state.transformed = true
          return false
        }
        if (!runtimeAPIs || !t.isIdentifier(specifier.imported)) {
          return true
        }
        const name = specifier.imported.name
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
