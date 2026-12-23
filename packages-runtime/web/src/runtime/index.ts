import { installWebHostGlobals } from './hostGlobals'
import { installMiniProgramGlobals } from './polyfill'

installWebHostGlobals()
installMiniProgramGlobals()

export type { ResolvedStyleUnitOptions } from '../shared/styleUnits/options'
export type { WebTabBarConfig, WebTabBarItem } from './appShell/tabBar'
export { ensureButtonDefined, setButtonFormConfig } from './button'
export type { ButtonFormConfig } from './button'
export { defineComponent } from './component'
export { bindRuntimeDataset } from './datasetBinding'
export { bindRuntimeEvent } from './eventBinding'
export { getRuntimeExecutionMode, setRuntimeExecutionMode } from './execution'
export {
  getRuntimeClipboard,
  getRuntimeDialogs,
  getRuntimeFetch,
  getRuntimeStorage,
  getWebRuntimeHost,
  openRuntimeUrl,
  resetWebRuntimeHost,
  setWebRuntimeHost,
} from './host'
export type { WebRuntimeClipboard, WebRuntimeDialogs, WebRuntimeHost, WebRuntimeStorage } from './host'
export { installWebHostGlobals } from './hostGlobals'
export { transformInlineStyleValue } from './inlineStyle'
export {
  createInputEventDetail,
  createScrollEventDetail,
  createSwitchEventDetail,
  createTextareaLineChangeDetail,
  createVideoProgressDetail,
  createVideoTimeUpdateDetail,
  ensureNativeComponentsDefined,
  resolveImageModeStyle,
  resolveVideoObjectFit,
} from './nativeComponents'
export { setNavigationBarMetrics } from './navigationBar'
export type { NavigationBarMetrics } from './navigationBar'
export { setPageLayout } from './pageLayout'
export {
  arrayBufferToBase64,
  authorize,
  base64ToArrayBuffer,
  canIUse,
  checkSession,
  chooseAddress,
  chooseFile,
  chooseImage,
  chooseLocation,
  chooseMedia,
  chooseMessageFile,
  chooseVideo,
  clearStorage,
  clearStorageSync,
  compressImage,
  compressVideo,
  createCanvasContext,
  createInnerAudioContext,
  createInterstitialAd,
  createRewardedVideoAd,
  createSelectorQuery,
  createVideoContext,
  createVKSession,
  createWorker,
  downloadFile,
  exitMiniProgram,
  getAccountInfoSync,
  getAppAuthorizeSetting,
  getAppBaseInfo,
  getBatteryInfo,
  getBatteryInfoSync,
  getClipboardData,
  getDeviceInfo,
  getEnterOptionsSync,
  getExtConfig,
  getExtConfigSync,
  getFileSystemManager,
  getFuzzyLocation,
  getImageInfo,
  getLaunchOptionsSync,
  getLocation,
  getLogManager,
  getMenuButtonBoundingClientRect,
  getNetworkType,
  getPerformance,
  getRealtimeLogManager,
  getSetting,
  getStorage,
  getStorageInfo,
  getStorageInfoSync,
  getStorageSync,
  getSystemInfo,
  getSystemInfoSync,
  getSystemSetting,
  getUpdateManager,
  getUserInfo,
  getUserProfile,
  getVideoInfo,
  getWindowInfo,
  hideHomeButton,
  hideKeyboard,
  hideLoading,
  hideNavigationBarLoading,
  hideShareMenu,
  hideTabBar,
  hideTabBarRedDot,
  hideToast,
  initializePageRoutes,
  loadSubPackage,
  login,
  makePhoneCall,
  navigateBack,
  navigateTo,
  navigateToMiniProgram,
  nextTick,
  offAppHide,
  offAppRoute,
  offAppRouteDone,
  offAppShow,
  offBeforeAppRoute,
  offBeforePageUnload,
  offError,
  offKeyboardHeightChange,
  offMemoryWarning,
  offNetworkStatusChange,
  offThemeChange,
  offUnhandledRejection,
  offWindowResize,
  onAppHide,
  onAppRoute,
  onAppRouteDone,
  onAppShow,
  onBeforeAppRoute,
  onBeforePageUnload,
  onError,
  onKeyboardHeightChange,
  onMemoryWarning,
  onNetworkStatusChange,
  onThemeChange,
  onUnhandledRejection,
  onWindowResize,
  openAppAuthorizeSetting,
  openCustomerServiceChat,
  openDocument,
  openLocation,
  openSetting,
  openVideoEditor,
  pageScrollTo,
  preloadSubpackage,
  previewImage,
  previewMedia,
  redirectTo,
  registerApp,
  registerComponent,
  registerPage,
  reLaunch,
  removeStorage,
  removeStorageSync,
  removeTabBarBadge,
  reportAnalytics,
  reportEvent,
  reportMonitor,
  request,
  requestPayment,
  requestSubscribeMessage,
  saveFile,
  saveFileToDisk,
  saveImageToPhotosAlbum,
  saveVideoToPhotosAlbum,
  scanCode,
  setBackgroundColor,
  setBackgroundTextStyle,
  setClipboardData,
  setEnableDebug,
  setKeepScreenOn,
  setNavigationBarColor,
  setNavigationBarTitle,
  setStorage,
  setStorageSync,
  setTabBarBadge,
  setTabBarItem,
  setTabBarStyle,
  showActionSheet,
  showLoading,
  showModal,
  showNavigationBarLoading,
  showShareMenu,
  showTabBar,
  showTabBarRedDot,
  showToast,
  startPullDownRefresh,
  stopPullDownRefresh,
  switchTab,
  updateShareMenu,
  uploadFile,
  vibrateShort,
} from './polyfill'
export type { KeyboardHeightChangeCallback, MemoryWarningCallback, SetEnableDebugOptions, SetKeepScreenOnOptions } from './polyfill'
export type { CreateInnerAudioContextOptions, InnerAudioContext, InnerAudioError } from './polyfill'
export type { MiniProgramPerformance, MiniProgramPerformanceEntry, MiniProgramPerformanceObserver, RealtimeLogManager, RealtimeTagLogManager } from './polyfill'
export type { AppHideCallback, AppHideOptions, AppLaunchOptions, AppShowCallback } from './polyfill'
export type { MiniProgramErrorCallback, ThemeChangeCallback, ThemeChangeEvent, UnhandledRejectionCallback, UnhandledRejectionEvent } from './polyfill'
export type { AppRouteCallback, AppRouteEvent, AppRouteOpenType, BeforePageUnloadCallback, BeforePageUnloadEvent } from './polyfill'
export {
  disposeWebRouting,
  getWebRoutingConfig,
  resolveWebRoutingConfig,
} from './polyfill/routeRuntime/history'
export type {
  ResolvedWebRoutingConfig,
  WebCustomRouteValue,
  WebRouteHistoryState,
  WebRouteTarget,
  WebRoutingConfig,
  WebRoutingMode,
} from './polyfill/routeRuntime/history'
export { createRenderContext } from './renderContext'
export type { RenderContext } from './renderContext'
export { setupRpx } from './rpx'
export type { RpxConfig } from './rpx'
export {
  configureWebSeo,
  resetWebDocumentHead,
  setupWebResourceHints,
  syncWebDocumentHead,
  updateWebDocumentTitle,
} from './seo'
export type { WebPageHead, WebResourceHint, WebResourceHintRelation, WebResourceHintsConfig, WebSeoConfig } from './seo'
export { injectStyle, removeStyle } from './style'
export { createTemplate, renderTemplate } from './template'
export type { TemplateInputOptions, TemplateRenderer, TemplateScope } from './template'
export { getWebViewportWidth, resolveWebViewportConfig, setupWebViewport } from './viewport'
export type { ResolvedWebViewportConfig, WebViewportConfig } from './viewport'
export { setRuntimeWarningOptions } from './warning'
export type { RuntimeWarningLevel, RuntimeWarningOptions } from './warning'
export {
  installWebModuleRegistration,
  registerWebWevuApp,
  registerWebWevuComponent,
  registerWebWevuComponentFactory,
} from './wevu'
export * from 'wevu/internal-runtime'
