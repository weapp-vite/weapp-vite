export { resolveWebRuntimeGlobalTargetDependencies, WEB_RUNTIME_DERIVED_GLOBAL_TARGETS, WEB_RUNTIME_GLOBAL_INSTALL_PREDICATE, WEB_RUNTIME_GLOBAL_TARGETS, WEB_RUNTIME_STREAM_TARGETS } from './webRuntimeGlobals'
export type { WebRuntimeDerivedGlobalTarget, WebRuntimeGlobalTarget } from './webRuntimeGlobals'

export const APP_PRELUDE_CHUNK_MARKER = '__wvAPR__'
export const APP_PRELUDE_GUARD_KEY = '__ai'
export const APP_PRELUDE_REQUIRE_MARKER = '__wvAPQ__'

export const REQUEST_GLOBAL_PRELUDE_MARKER = '__wvRGP__'
export const REQUEST_GLOBAL_PRELUDE_GUARD_KEY = '__ri'
export const REQUEST_GLOBAL_PASSIVE_BINDINGS_MARKER = '__wvRGL__'
export const REQUEST_GLOBAL_LOCAL_BINDINGS_MARKER = '__wvRGC__'
export const REQUEST_GLOBAL_BUNDLE_MARKER = '__wvRGB__'
export const REQUEST_GLOBAL_ACTUALS_KEY = '__ra'
export const REQUEST_GLOBAL_PLACEHOLDER_KEY = '__rp'
/** 标记 native 桥接已安装的全局值；HMR 重载时可替换自身旧实例，同时保留真实宿主实现。 */
export const REQUEST_GLOBAL_NATIVE_OWNER_KEY = '__wvRGN__'
/** 标记真实 Web Runtime installer，供编译器定位而不依赖压缩后的函数名或函数体。 */
export const REQUEST_GLOBAL_INSTALLER_MARKER = '__wvRGM__'

export const REQUEST_GLOBAL_MARK_PLACEHOLDER_HELPER = '__rM'
export const REQUEST_GLOBAL_LAZY_FUNCTION_HELPER = '__rF'
export const REQUEST_GLOBAL_LAZY_CONSTRUCTOR_HELPER = '__rC'
export const REQUEST_GLOBAL_USABLE_CONSTRUCTOR_HELPER = '__rU'
export const REQUEST_GLOBAL_EXPOSE_HELPER = '__rE'

export const REQUEST_GLOBAL_INSTALLER_HOST_REF = '__rh'
export const REQUEST_GLOBAL_CHUNK_MODULE_REF = '__rm'
export const REQUEST_GLOBAL_CHUNK_HOST_REF = '__rc'
export const REQUEST_GLOBAL_BUNDLE_HOST_REF = '__rb'
export const REQUEST_GLOBAL_SYNTHETIC_EXPORT_NAME = '__wvRGI__'

export const WEAPP_VITE_IMPORT_META_ENV_KEY = '__weappViteImportMetaEnv'
export const WEAPP_VITE_EXTERNAL_OUTPUT_DIRECTORY = 'weapp_vite_external'
/** Vite WASM 初始化器内部 URL 引用的保留 query 标记。 */
export const WEAPP_VITE_WASM_INIT_QUERY_MARKER = 'weapp-vite-wasm-init'
/** 微信 WXWebAssembly 主线程初始化入口最低基础库版本。 */
export const WX_WEBASSEMBLY_MIN_BASE_LIB_VERSION = '2.13.0'
/** 微信 WXWebAssembly Worker 初始化入口最低基础库版本。 */
export const WX_WEBASSEMBLY_WORKER_MIN_BASE_LIB_VERSION = '2.15.0'

/** root-portal 标签在微信小程序中的最低基础库版本。 */
export const ROOT_PORTAL_MIN_SDK_VERSION = '2.25.2'
/** root-portal 的 enable 属性最低基础库版本。 */
export const ROOT_PORTAL_ENABLE_MIN_SDK_VERSION = '2.26.1'
/** Vue Teleport 顶层目标在小程序中的等价目标。 */
export const ROOT_PORTAL_TOP_LEVEL_TARGETS = ['body', 'html', '#app', '#root'] as const

/** 无头测试后端不支持所请求的自动化协议。 */
export const HEADLESS_PROTOCOL_UNSUPPORTED = 'HEADLESS_PROTOCOL_UNSUPPORTED'

export const DEFAULT_MCP_HOST = '127.0.0.1'
export const DEFAULT_MCP_PORT = 3088
export const DEFAULT_MCP_ENDPOINT = '/mcp'
export const DEFAULT_RUNTIME_REST_ENDPOINT = '/api/weapp/devtools'

export const WEAPP_VITE_LOGICAL_ENTRY_VIRTUAL_PREFIX = 'virtual:weapp-vite-logical-entry:'
export const WEAPP_VITE_LOGICAL_ENTRY_RESOLVED_PREFIX = 'weapp-vite:logical-entry:'
export const WEAPP_VITE_SIDECAR_VIRTUAL_PREFIX = 'virtual:weapp-vite-sidecar:'
export const WEAPP_VITE_SIDECAR_RESOLVED_PREFIX = 'weapp-vite:sidecar:'
export const WEAPP_VITE_SIDECAR_QUERY_MARKER = 'weapp-vite-sidecar'
export const WEAPP_VITE_SIDECAR_OWNER_QUERY_MARKER = 'weapp-vite-sidecar-owner'

export const WEAPP_VITE_RUNTIME_CONTRACT_VERSION = 1
export const WEAPP_VITE_RUNTIME_VIRTUAL_ID = 'virtual:weapp-vite/runtime'
export const WEAPP_VITE_RUNTIME_REACTIVITY_VIRTUAL_ID = `${WEAPP_VITE_RUNTIME_VIRTUAL_ID}/reactivity`
export const WEAPP_VITE_RUNTIME_TEMPLATE_VIRTUAL_ID = `${WEAPP_VITE_RUNTIME_VIRTUAL_ID}/template`
export const WEAPP_VITE_RUNTIME_VIRTUAL_IDS = {
  runtime: WEAPP_VITE_RUNTIME_VIRTUAL_ID,
  reactivity: WEAPP_VITE_RUNTIME_REACTIVITY_VIRTUAL_ID,
  template: WEAPP_VITE_RUNTIME_TEMPLATE_VIRTUAL_ID,
} as const

export const WEAPP_VITE_WEB_ENTRY_RESOLVED_MODULE_ID = '\0@weapp-vite/web/entry'
export const WEAPP_VITE_WEB_AUTO_ROUTES_RESOLVED_MODULE_ID = '\0@weapp-vite/web/auto-routes'
/** 旧版字符串模板按本次提交索引关联 dataset 值，不写入用户 dataset。 */
export const WEAPP_VITE_WEB_LEGACY_DATASET_COMMENT_PREFIX = 'weapp-dataset:'
/** 旧版字符串模板的片段结束边界，不进入用户 dataset。 */
export const WEAPP_VITE_WEB_LEGACY_FRAGMENT_END_COMMENT = 'weapp-legacy-fragment-end'

export const WEAPP_I18N_PUBLIC_MODULE_ID = 'weapp-vite/i18n'
export const WEAPP_I18N_VIRTUAL_MODULE_ID = 'virtual:weapp-vite/i18n'
export const WEAPP_I18N_RUNTIME_MARKER = '__WEAPP_VITE_I18N__'
export const WEAPP_I18N_LOCALE_DATA_KEY = '__wv_i18n_locale'
export const WEAPP_I18N_DIRECTORY = 'i18n'
export const WEAPP_I18N_JS_FILE = `${WEAPP_I18N_DIRECTORY}/locales.js`
export const WEAPP_I18N_WXS_FILE = `${WEAPP_I18N_DIRECTORY}/locales.wxs`

export const WEAPP_VITE_STATEFUL_HMR_DIRECTORY = '__weapp_vite_hmr'
export const WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE = `${WEAPP_VITE_STATEFUL_HMR_DIRECTORY}/control.js`
export const WEAPP_VITE_STATEFUL_HMR_PRELOAD_FILE = `${WEAPP_VITE_STATEFUL_HMR_DIRECTORY}/preload.js`
export const WEAPP_VITE_STATEFUL_HMR_UPDATE_FILE = `${WEAPP_VITE_STATEFUL_HMR_DIRECTORY}/update.js`
export const WEAPP_VITE_STATEFUL_HMR_GLOBAL_STYLE_BASENAME = 'weapp-vite-global'
export const WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY = '__WEAPP_VITE_STATEFUL_HMR_CONTROL__'
export const WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY = '__WEAPP_VITE_STATEFUL_HMR_CLIENT__'
/** 客户端与原生入口共同使用的运行时能力门禁。 */
export const WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD = 'ensureRuntimeContract'
export const WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY = '__WEAPP_VITE_STATEFUL_HMR_BRIDGE__'
export const WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE = 'WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION'
export const WEAPP_VITE_STATEFUL_HMR_REGISTRATION_CONTRACT_VERSION = 1
/** 仅用于同一 Vite 宿主重启的私有配置载体，配置钩子消费后立即移除。 */
export const WEAPP_VITE_HOST_RESTART_CONFIG_KEY = '__weappViteHostRestart'
/** 配置文件重新加载产生新的插件模块时，仍沿同一宿主链接续 HMR 决策。 */
export const WEAPP_VITE_HMR_RUNTIME_SESSION_HANDOFF_KEY = 'weapp-vite:hmr-runtime-session'
/** classic 原生发布的内容代次，驱动宿主完整重载而不修改开发者工具设置。 */
export const WEAPP_VITE_CLASSIC_GENERATION_MARKER = '__WEAPP_VITE_CLASSIC_GENERATION__'
/** 原生输出发布者的内部只读观察接口所在插件。 */
export const WEAPP_VITE_OUTPUT_PUBLICATION_PLUGIN_NAME = 'weapp-vite:output-publication'
/** 库模块重新执行后，原生服务器交接仍使用同一个关闭资源记录。 */
export const WEAPP_VITE_DEV_SERVER_CLOSE_KEY = 'weapp-vite:dev-server-close'
/** classic 编译代的内部完成屏障，在构建和消费端之间共享观察归属。 */
export const WEAPP_VITE_CLASSIC_SETTLEMENT_KEY = 'weapp-vite:classic-settlement'

export const WEVU_ROUTER_MODULE_ID = 'wevu/router'
export const WEVU_DEFINE_PAGE_META_MACRO = 'definePageMeta'
export const WEVU_DEFINE_PAGE_MACRO = 'definePage'
export const WEVU_AUTO_ROUTES_MODULE_ID = 'wevu/router/auto-routes'
export const WEVU_AUTO_ROUTES_VIRTUAL_MODULE_ID = 'virtual:wevu-auto-routes'
export const WEVU_AUTO_ROUTES_RESOLVED_MODULE_ID = '\0wevu:auto-routes'

export const WEVU_BINDING_MANIFEST_KEY = '__wevuBindingManifest'
export const WEVU_PAGE_LAYOUT_SETTER_KEY = '__wevuSetPageLayout'
export const WEVU_WEB_APIS_NETWORK_DEFAULTS_KEY = '__wevuWebApisNetworkDefaults'
export const WEVU_PAGE_LAYOUT_NONE = '__wv_no_layout'
export const WEVU_PAGE_LAYOUT_NAME_KEY = '__wv_page_layout_name'
export const WEVU_PAGE_LAYOUT_PROPS_KEY = '__wv_page_layout_props'
export const WEVU_APP_SHELL_COMPONENT_BASE = '__weapp_vite_app_shell'
export const WEVU_APP_SHELL_TAG_NAME = 'weapp-app-shell'
/** 应用外壳的独立组件脚本入口，后缀保留其真实 App 源码所有者。 */
export const WEVU_APP_SHELL_VIRTUAL_PREFIX = '\0weapp-vite:app-shell:'

export const WEVU_INLINE_HANDLER = '__weapp_vite_inline'
export const WEVU_MODEL_HANDLER = '__weapp_vite_model'
export const WEVU_NOOP_HANDLER = '__weapp_vite_noop'
export const WEVU_OWNER_HANDLER = '__weapp_vite_owner'
export const WEVU_RESERVED_METHOD_PREFIX = '__weapp_vite_'
export const WEVU_INLINE_MAP_KEY = '__weapp_vite_inline_map'
export const WEVU_SCOPED_SLOT_CREATOR_KEY = '__weapp_vite_createScopedSlotComponent'
export const WEVU_JSX_ISLAND_DATA_KEY = '__wv_jsx_islands'
export const WEVU_JSX_ISLAND_HANDLER = '__weapp_vite_jsx_island'
export const WEVU_JSX_ISLAND_HANDLER_MAP_KEY = '__wevuJsxIslandHandlers'
export const WEVU_JSX_ISLAND_TEMPLATE_NAME = '__wv_jsx_node'

export const WEVU_SLOT_OWNER_ID_KEY = '__wvOwnerId'
export const WEVU_SLOT_OWNER_ID_PROP = '__wvSlotOwnerId'
export const WEVU_SLOT_PROPS_KEY = '__wvSlotProps'
export const WEVU_SLOT_SCOPE_KEY = '__wvSlotScope'
export const WEVU_SLOT_OWNER_KEY = '__wvOwner'
export const WEVU_SLOT_OWNER_PROXY_KEY = '__wvOwnerProxy'
export const WEVU_SLOT_PROPS_DATA_KEY = '__wvSlotPropsData'
export const WEVU_SLOT_FUNCTION_TOKEN = '__wv_slot_function__'
export const WEVU_SLOT_NAMES_PROP = 'vueSlots'

export const WEVU_SLOT_OWNER_ATTR = '__wv-owner-id'
export const WEVU_SLOT_OWNER_ID_ATTR = WEVU_SLOT_OWNER_ID_PROP
export const WEVU_SLOT_PROPS_ATTR = WEVU_SLOT_PROPS_KEY
export const WEVU_SLOT_SCOPE_ATTR = WEVU_SLOT_SCOPE_KEY
export const WEVU_SLOT_NAMES_ATTR = 'vue-slots'
export const WEVU_SCOPED_SLOT_OWNER_STORE_KEY = '__wevuScopedSlotOwnerStore'
export const WEVU_SCOPED_SLOT_OWNER_SEED_KEY = '__wevuScopedSlotOwnerSeed'
export const WEVU_SCOPED_SLOT_OWNER_REQUIRED_KEY = '__wevuScopedSlotOwnerRequired'
export const WEVU_SLOT_FALLBACK_VIRTUAL_HOST_TAG_NAME = 'weapp-slot-wrapper'
export const WEVU_SLOT_FALLBACK_VIRTUAL_HOST_BASE = 'weapp_vite_internal/slot-wrapper/index'
export const WEVU_SLOT_FALLBACK_VIRTUAL_HOST_GLOBAL_PATH = `/${WEVU_SLOT_FALLBACK_VIRTUAL_HOST_BASE}`

export const WEVU_CLASS_STYLE_RUNTIME_MODULE = '__weapp_vite'
export const WEVU_CLASS_STYLE_RUNTIME_FILE = '__weapp_vite_class_style'
export const WEVU_TEMPLATE_REF_CLASS_PREFIX = '__wv-ref-'
export const WEVU_LAYOUT_HOST_ID_PREFIX = '__wv-layout-host-'
export const WEVU_LAYOUT_HOST_REF_PREFIX = '__wevu_layout_host_'
export const WEVU_LAYOUT_BIND_PREFIX = '__wv_layout_bind_'
export const WEVU_EXPRESSION_ERROR_IDENTIFIER = '__wv_expr_err'
export const WEVU_PAGE_LAYOUT_NEXT_NAME_IDENTIFIER = '__wv_next_layout_name'
export const WEVU_PAGE_LAYOUT_NEXT_PROPS_IDENTIFIER = '__wv_next_layout_props'
export const WEVU_PAGE_LAYOUT_CURRENT_NAME_IDENTIFIER = '__wv_current_layout_name'
export const WEVU_PAGE_LAYOUT_CURRENT_PROPS_IDENTIFIER = '__wv_current_layout_props'
export const WEVU_INTERNAL_KEY_IDENTIFIER = '__wv_key'

export const WEVU_PROPS_KEY = '__wevuProps'
export const WEVU_SETUP_STATE_KEY = '__wevuSetupState'
export const WEVU_CURRENT_SETUP_STATE_KEY = '__wevuCurrentSetupState__'
export const WEVU_CSS_VARS_STYLE_KEY = '__wv_css_vars_style'
export const WEVU_CSS_MODULES_KEY = '__wevuCssModules'
export const WEVU_PROPS_ALIASES_KEY = '__wevuPropsAliases'
export const WEVU_PROPS_DERIVED_KEYS_KEY = '__wevuPropsDerivedKeys'
export const WEVU_ATTRS_KEY = '__wevuAttrs'
export const WEVU_COMPONENT_NAME_KEY = '__wevuComponentName'
export const WEVU_NATIVE_INSTANCE_KEY = '__wevuNativeInstance'
export const WEVU_RUNTIME_KEY = '__wevuRuntime'
export const WEVU_RUNTIME_OWNER_ID_KEY = '__wevuRuntimeOwnerId'
export const WEVU_RESOLVE_PUBLIC_INSTANCE_METHOD = '__weapp_vite_resolvePublicInstance'
export const WEVU_HOST_COMMIT_PROMISE_KEY = '__wevuHostCommitPromise'
/** 宿主按原生页面认领首次滚动恢复；函数返回可重复调用的释放回调。 */
export const WEVU_PAGE_SCROLL_RESTORATION_OWNER_KEY = '__wevuPageScrollRestorationOwner'
/** 宿主值为 1 时，实现带 routeEventId 的路由阶段契约；不代表微信 SDK 版本。 */
export const WEVU_ROUTE_EVENT_CONTRACT_KEY = '__wevuRouteEventContract'
export const WEVU_TEMPLATE_REFS_KEY = '__wevuTemplateRefs'
export const WEVU_LAYOUT_HOSTS_KEY = '__wevuLayoutHosts'
export const WEVU_FUNCTION_PROP_PATHS_KEY = '__wevuFunctionPropPaths'
export const WEVU_IS_PAGE_KEY = '__wevu_isPage'
/** 编译模板等待首份 setup 快照的内部标记。 */
export const WEVU_SETUP_READY_KEY = '__wevuSetupReady'
export const WEVU_SETUP_CONTEXT_INSTANCE_KEY = '__wevuSetupContextInstance'
export const WEVU_PROP_KEYS_KEY = '__wevuPropKeys'
export const WEVU_READY_CALLED_KEY = '__wevuReadyCalled'
export const WEVU_TEMPLATE_REFS_CALLBACKS_KEY = '__wevuTemplateRefsCallbacks'
export const WEVU_TEMPLATE_REFS_PENDING_KEY = '__wevuTemplateRefsPending'
export const WEVU_PENDING_PROP_VALUES_KEY = '__wevuPendingPropValues'
export const WEVU_ON_LOAD_CALLED_KEY = '__wevuOnLoadCalled'
export const WEVU_ROUTE_DONE_CALLED_KEY = '__wevuRouteDoneCalled'
export const WEVU_ROUTE_DONE_IN_TICK_KEY = '__wevuRouteDoneInTick'
export const WEVU_INITIAL_NAVIGATION_TIMEOUT_MARKER = '__wevu_initial_navigation_timeout__'
export const WEVU_PAGE_SCROLL_HOOK_DEPTH_KEY = '__wevuPageScrollHookDepth'
/** 宿主负责 pageScrollTo 的实际滚动事件，框架不再合成第二份通知。 */
export const WEVU_PAGE_SCROLL_EVENT_CONTRACT_KEY = '__wevuPageScrollEventContract'
export const WEVU_PAGE_HOOK_BRIDGES_KEY = '__wevuPageHookBridges'
/** 框架滚动观察器独立于用户 onPageScroll，不能改变选项式 hook 的优先级。 */
export const WEVU_PAGE_SCROLL_OBSERVERS_KEY = '__wevuPageScrollObservers'
export const WEVU_ON_BEFORE_UNMOUNT_HOOK = '__wevuOnBeforeUnmount'
export const WEVU_ON_BEFORE_UPDATE_HOOK = '__wevuOnBeforeUpdate'
export const WEVU_ON_UPDATED_HOOK = '__wevuOnUpdated'
export const WEVU_HOOKS_KEY = '__wevuHooks'
export const WEVU_EXPOSED_KEY = '__wevuExposed'
export const WEVU_PUBLIC_RUNTIME_KEY = '$wevu'
/** 宿主整体替换运行时方法快照，空快照清除旧方法，不写入同名输入属性。 */
export const WEVU_HOST_INSTALL_METHOD_KEY = '__wevuHostInstallMethod'
export const WEVU_RUNTIME_APP_KEY = '__wevuRuntimeApp'
export const WEVU_IS_APP_INSTANCE_KEY = '__wevuIsAppInstance'
export const WEVU_APP_PROVIDES_KEY = '__wevuAppProvides'
export const WEVU_PROVIDES_KEY = '__wevuProvides'
export const WEVU_PARENT_INSTANCE_KEY = '__wevuParentInstance'
/** 微信原生插槽在 setup 前同步关联逻辑父级的编译标记与内部事件。 */
export const WEVU_NATIVE_SLOT_CONTEXT_KEY = '__wevuNativeSlotContext'
export const WEVU_NATIVE_SLOT_PARENT_EVENT = '__wevu_native_slot_parent'
export const WEVU_NATIVE_SLOT_PARENT_METHOD = '__weapp_vite_nativeSlotParent'
/** 未投影的原生子节点通过声明地址关联同一模板内的真实宿主实例。 */
export const WEVU_NATIVE_DECLARATION_ADDRESS_PROP = '__wv_nativeDeclaration'
export const WEVU_NATIVE_DECLARATION_EVENT = '__wevu_native_declaration'
export const WEVU_NATIVE_DECLARATION_METHOD = '__weapp_vite_nativeDeclaration'
export const WEVU_NATIVE_SLOT_PARENT_DATASET_KEY = 'wevuNativeSlotParent'
export const WEVU_NATIVE_SLOT_PARENT_DATASET_ATTR = 'data-wevu-native-slot-parent'
export const WEVU_WATCH_STOPS_KEY = '__wevuWatchStops'
export const WEVU_EFFECT_SCOPE_KEY = '__wevuEffectScope'
export const WEVU_TEMPLATE_REF_MAP_KEY = '__wevuTemplateRefMap'
export const WEVU_LAYOUT_HOST_BRIDGE_KEY = '__wevuLayoutHostBridge'
export const WEVU_LAYOUT_BRIDGE_PAGE_KEYS = '__wevuLayoutBridgePageKeys'

export const WEAPP_REACT_ROOT_DATA_KEY = 'root'
export const WEAPP_REACT_SLOTS_DATA_KEY = 'slots'
export const WEAPP_REACT_DYNAMIC_ISLAND_DATA_KEY = 'islands'
export const WEAPP_REACT_EVENT_DATASET_KEY = 'sid'
export const WEAPP_REACT_TAP_OWNER_KEY = 'reactTapOwner'
export const WEAPP_REACT_EVENT_METHOD_NAME = '__weapp_vite_react_event'
export const WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME = '__weapp_vite_react_capture_event'
export const WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME = '__weapp_vite_react_bubble_event'
export const WEAPP_REACT_RUNTIME_MARKER = '__weapp_vite_react_runtime__'
export const WEAPP_REACT_SLOT_PREFIX = 'react-slot-'
export const WEAPP_VITE_REACT_RENDERER_DEFINE = '__WEAPP_VITE_REACT_RENDERER__'

export const WEAPP_VITE_INJECTED_API_IDENTIFIER = '__weappViteInjectedApi__'
export const WEAPP_VITE_WEB_AUTHORIZE_DECISION_KEY = '__weappViteWebAuthorizeDecision'
export const WEAPP_VITE_WEB_OPEN_SETTING_AUTH_KEY = '__weappViteWebOpenSettingAuth'
export const WEAPP_VITE_WEB_OPEN_APP_AUTHORIZE_SETTING_KEY = '__weappViteWebOpenAppAuthorizeSetting'
export const WEAPP_VITE_WEB_USER_INFO_KEY = '__weappViteWebUserInfo'
export const WEAPP_VITE_WEB_USER_PROFILE_KEY = '__weappViteWebUserProfile'
export const WEAPP_VITE_WEB_CHECK_SESSION_KEY = '__weappViteWebCheckSession'
export const WEAPP_VITE_WEB_GET_USER_PROFILE_DECISION_KEY = '__weappViteWebGetUserProfileDecision'
export const WEAPP_VITE_WEB_FUZZY_LOCATION_KEY = '__weappViteWebFuzzyLocation'
export const WEAPP_VITE_WEB_CHOOSE_LOCATION_KEY = '__weappViteWebChooseLocation'
export const WEAPP_VITE_WEB_CHOOSE_ADDRESS_KEY = '__weappViteWebChooseAddress'
export const WEAPP_VITE_WEB_REQUEST_SUBSCRIBE_MESSAGE_KEY = '__weappViteWebRequestSubscribeMessage'
export const WEAPP_VITE_WEB_VIDEO_INFO_KEY = '__weappViteWebVideoInfo'
export const WEAPP_VITE_WEB_COMPRESS_VIDEO_KEY = '__weappViteWebCompressVideo'
export const WEAPP_VITE_WEB_OPEN_VIDEO_EDITOR_KEY = '__weappViteWebOpenVideoEditor'
export const WEAPP_VITE_WEB_EXT_CONFIG_KEY = '__weappViteWebExtConfig'
export const WEAPP_VITE_WEB_UPDATE_MANAGER_KEY = '__weappViteWebUpdateManager'
export const WEAPP_VITE_WEB_ANALYTICS_EVENTS_KEY = '__weappViteWebAnalyticsEvents'
export const WEAPP_VITE_WEB_SCAN_CODE_RESULT_KEY = '__weappViteWebScanCodeResult'
export const WEAPP_VITE_WEB_ACTION_SHEET_SELECT_INDEX_KEY = '__weappViteWebActionSheetSelectIndex'

/**
 * Binding Manifest 支持的更新粒度。
 */
export type WevuBindingUpdateMode = 'exact-path' | 'top-level' | 'snapshot-fallback'

/**
 * Binding Manifest 中的源码位置。
 */
export interface WevuBindingSourcePositionV1 {
  offset: number
  line: number
  column: number
}

/**
 * Binding Manifest 中的源码范围。
 */
export interface WevuBindingSourceSpanV1 {
  start: WevuBindingSourcePositionV1
  end: WevuBindingSourcePositionV1
}

/**
 * 运行时更新和诊断所需的最小绑定记录。
 */
export interface WevuRuntimeBindingRecordV1 {
  id: string
  outputPath: string
  /** 仅在绑定源码归属不同于清单默认文件时记录。 */
  sourceFile?: string
  updateMode?: WevuBindingUpdateMode
  sourceRoots?: string[]
  sourceLocation?: WevuBindingSourceSpanV1
}

/**
 * 编译器和运行时共享的精简 Binding Manifest。
 */
export interface WevuRuntimeBindingManifestV1 {
  version: 1
  sourceFile: string
  bindings: WevuRuntimeBindingRecordV1[]
  features?: {
    scopedSlots?: true
  }
}

/** Wevu 原生编译结果携带的注册委托。 */
export const WEVU_NATIVE_DOM_COMPONENT_KEY = '__wevuNativeDomComponent'
/** auto 模式的模板分支可见性，仅由后端选择写入。 */
export const WEVU_LEGACY_RENDERER_KEY = '__wevuLegacyRenderer'
/** 原生编译结果的静态运行时入口。 */
export const WEVU_NATIVE_DOM_MODULE_ID = 'wevu/native-dom'
