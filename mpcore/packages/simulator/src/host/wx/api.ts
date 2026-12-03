import type { WEVU_PAGE_SCROLL_EVENT_CONTRACT_KEY, WEVU_ROUTE_EVENT_CONTRACT_KEY } from '@weapp-core/constants'
import type { HeadlessPageInstance } from '../../runtime/pageInstance'
import type { HeadlessWxAccountInfo, HeadlessWxLoginOption } from './account'
import type {
  HeadlessWxAnimation,
  HeadlessWxAnimationStepOption,
  HeadlessWxAppBaseInfoResult,
  HeadlessWxAppHideCallback,
  HeadlessWxAppShowCallback,
  HeadlessWxCallbackOption,
  HeadlessWxCanvasContext,
  HeadlessWxCreateIntersectionObserverOption,
  HeadlessWxDeviceInfoResult,
  HeadlessWxGetAppBaseInfoOption,
  HeadlessWxGetClipboardDataOption,
  HeadlessWxGetClipboardDataResult,
  HeadlessWxGetLocationOption,
  HeadlessWxGetLocationResult,
  HeadlessWxGetNetworkTypeOption,
  HeadlessWxGetNetworkTypeResult,
  HeadlessWxGetStorageInfoOption,
  HeadlessWxGetStorageOption,
  HeadlessWxGetStorageResult,
  HeadlessWxGetSystemInfoOption,
  HeadlessWxGetWindowInfoOption,
  HeadlessWxIntersectionObserver,
  HeadlessWxLaunchOptions,
  HeadlessWxLoadFontFaceOption,
  HeadlessWxLoadFontFaceResult,
  HeadlessWxMenuButtonBoundingClientRectResult,
  HeadlessWxNavigateBackOption,
  HeadlessWxNavigateOption,
  HeadlessWxNavigateToOption,
  HeadlessWxNetworkStatusChangeCallback,
  HeadlessWxPageScrollToOption,
  HeadlessWxSelectorQuery,
  HeadlessWxSetClipboardDataOption,
  HeadlessWxSetClipboardDataResult,
  HeadlessWxSetStorageOption,
  HeadlessWxStorageInfoResult,
  HeadlessWxStorageResult,
  HeadlessWxSystemInfoResult,
  HeadlessWxVideoContext,
  HeadlessWxWindowInfoResult,
} from './core'
import type { HeadlessUniEventBus } from './eventBus'
import type { HeadlessWxFileSystemManager } from './fileSystem'
import type { HeadlessWxGetLogManagerOption, HeadlessWxLogManager } from './logManager'
import type {
  HeadlessWxCanvasToTempFilePathOption,
  HeadlessWxCanvasToTempFilePathSuccessResult,
  HeadlessWxChooseImageOption,
  HeadlessWxChooseImageResult,
  HeadlessWxChooseMediaOption,
  HeadlessWxChooseMediaResult,
  HeadlessWxChooseMessageFileOption,
  HeadlessWxChooseMessageFileResult,
  HeadlessWxChooseVideoOption,
  HeadlessWxChooseVideoResult,
  HeadlessWxClearStorageOption,
  HeadlessWxCompressImageOption,
  HeadlessWxCompressImageResult,
  HeadlessWxDownloadFileOption,
  HeadlessWxDriverCapabilities,
  HeadlessWxGetFileInfoOption,
  HeadlessWxGetFileInfoResult,
  HeadlessWxGetImageInfoOption,
  HeadlessWxGetImageInfoResult,
  HeadlessWxGetSavedFileInfoOption,
  HeadlessWxGetSavedFileInfoSuccessResult,
  HeadlessWxGetSavedFileListOption,
  HeadlessWxGetSavedFileListSuccessResult,
  HeadlessWxGetVideoInfoOption,
  HeadlessWxGetVideoInfoResult,
  HeadlessWxHideLoadingOption,

  HeadlessWxHideNavigationBarLoadingOption,
  HeadlessWxNetworkRequestTask,
  HeadlessWxOpenDocumentOption,
  HeadlessWxOpenDocumentResult,
  HeadlessWxPreviewImageOption,
  HeadlessWxPreviewImageResult,
  HeadlessWxRemoveSavedFileOption,
  HeadlessWxRemoveStorageOption,
  HeadlessWxRequestOption,
  HeadlessWxRequestTask,
  HeadlessWxSaveFileOption,
  HeadlessWxSaveFileSuccessResult,
  HeadlessWxSaveImageToPhotosAlbumOption,
  HeadlessWxSaveImageToPhotosAlbumResult,
  HeadlessWxSaveVideoToPhotosAlbumOption,
  HeadlessWxSaveVideoToPhotosAlbumResult,
  HeadlessWxSetBackgroundColorOption,
  HeadlessWxSetBackgroundTextStyleOption,
  HeadlessWxSetNavigationBarColorOption,
  HeadlessWxSetNavigationBarTitleOption,
  HeadlessWxSetTabBarBadgeOption,
  HeadlessWxShareMenuOption,
  HeadlessWxShowActionSheetOption,
  HeadlessWxShowActionSheetResult,
  HeadlessWxShowLoadingOption,
  HeadlessWxShowModalOption,
  HeadlessWxShowModalResult,
  HeadlessWxShowNavigationBarLoadingOption,
  HeadlessWxShowToastOption,
  HeadlessWxStartPullDownRefreshOption,
  HeadlessWxTabBarItemOption,
  HeadlessWxTabBarOption,
  HeadlessWxUploadFileOption,
} from './media'
import type { HeadlessWorkerApis } from './workers'

/** 宿主已接受的一次路由操作；同一次操作的所有阶段共用事件标识。 */
export interface HeadlessWxRouteEvent {
  path: string
  query: Record<string, string>
  openType: 'appLaunch' | 'navigateTo' | 'redirectTo' | 'navigateBack' | 'switchTab' | 'reLaunch'
  renderer: 'webview' | 'skyline' | 'xr-frame'
  webviewId: number
  routeEventId: string
  timeStamp: number
}

/** 路由动画完成只提供路由身份，不携带接受路由时的渲染引擎字段。 */
export type HeadlessWxRouteDoneEvent = Omit<HeadlessWxRouteEvent, 'renderer'>

/** 页面销毁前的原生实例，仍可同步读取页面数据。 */
export interface HeadlessWxBeforePageUnloadEvent extends HeadlessWxRouteEvent {
  page: HeadlessPageInstance
}

export interface HeadlessWxRouteListeners {
  onBeforeAppRoute: (listener: (event: HeadlessWxRouteEvent) => void) => void
  offBeforeAppRoute: (listener?: (event: HeadlessWxRouteEvent) => void) => void
  onBeforePageUnload: (listener: (event: HeadlessWxBeforePageUnloadEvent) => void) => void
  offBeforePageUnload: (listener?: (event: HeadlessWxBeforePageUnloadEvent) => void) => void
  onAppRoute: (listener: (event: HeadlessWxRouteEvent) => void) => void
  offAppRoute: (listener?: (event: HeadlessWxRouteEvent) => void) => void
  onAppRouteDone: (listener: (event: HeadlessWxRouteDoneEvent) => void) => void
  offAppRouteDone: (listener?: (event: HeadlessWxRouteDoneEvent) => void) => void
}

export interface HeadlessWxDriver extends HeadlessWxDriverCapabilities, HeadlessWxRouteListeners {
  getAccountInfoSync: () => HeadlessWxAccountInfo
  login: (option?: HeadlessWxLoginOption) => void
  chooseImage: (option: HeadlessWxChooseImageOption) => HeadlessWxChooseImageResult
  chooseMessageFile: (option: HeadlessWxChooseMessageFileOption) => HeadlessWxChooseMessageFileResult
  chooseMedia: (option: HeadlessWxChooseMediaOption) => HeadlessWxChooseMediaResult
  chooseVideo: (option: HeadlessWxChooseVideoOption) => HeadlessWxChooseVideoResult
  compressImage: (option: HeadlessWxCompressImageOption) => HeadlessWxCompressImageResult
  getFileInfo: (option: HeadlessWxGetFileInfoOption) => HeadlessWxGetFileInfoResult
  getImageInfo: (option: HeadlessWxGetImageInfoOption) => HeadlessWxGetImageInfoResult
  getLocation: (option?: HeadlessWxGetLocationOption) => HeadlessWxGetLocationResult
  getVideoInfo: (option: HeadlessWxGetVideoInfoOption) => HeadlessWxGetVideoInfoResult
  getFileSystemManager: () => HeadlessWxFileSystemManager
  getSavedFileInfo: (option: HeadlessWxGetSavedFileInfoOption) => HeadlessWxGetSavedFileInfoSuccessResult
  getSavedFileList: (option?: HeadlessWxGetSavedFileListOption) => HeadlessWxGetSavedFileListSuccessResult
  downloadFile: (option: HeadlessWxDownloadFileOption) => HeadlessWxRequestTask
  openDocument: (option: HeadlessWxOpenDocumentOption) => HeadlessWxOpenDocumentResult
  previewImage: (option: HeadlessWxPreviewImageOption) => HeadlessWxPreviewImageResult
  removeSavedFile: (option: HeadlessWxRemoveSavedFileOption) => { errMsg: string }
  request: (option: HeadlessWxRequestOption) => HeadlessWxNetworkRequestTask
  saveFile: (option: HeadlessWxSaveFileOption) => HeadlessWxSaveFileSuccessResult
  saveImageToPhotosAlbum: (option: HeadlessWxSaveImageToPhotosAlbumOption) => HeadlessWxSaveImageToPhotosAlbumResult
  saveVideoToPhotosAlbum: (option: HeadlessWxSaveVideoToPhotosAlbumOption) => HeadlessWxSaveVideoToPhotosAlbumResult
  canvasToTempFilePath: (option: HeadlessWxCanvasToTempFilePathOption) => HeadlessWxCanvasToTempFilePathSuccessResult
  uploadFile: (option: HeadlessWxUploadFileOption) => HeadlessWxRequestTask
}

export interface HeadlessWx extends HeadlessUniEventBus, HeadlessWxRouteListeners, HeadlessWorkerApis {
  env: { USER_DATA_PATH: string }
  [WEVU_ROUTE_EVENT_CONTRACT_KEY]: 1
  [WEVU_PAGE_SCROLL_EVENT_CONTRACT_KEY]: 1
  arrayBufferToBase64: (buffer: ArrayBuffer) => string
  base64ToArrayBuffer: (base64: string) => ArrayBuffer
  canIUse: (schema: string) => boolean
  chooseImage: (option?: HeadlessWxChooseImageOption) => HeadlessWxChooseImageResult | undefined
  chooseMessageFile: (option?: HeadlessWxChooseMessageFileOption) => HeadlessWxChooseMessageFileResult | undefined
  chooseMedia: (option?: HeadlessWxChooseMediaOption) => HeadlessWxChooseMediaResult | undefined
  chooseVideo: (option?: HeadlessWxChooseVideoOption) => HeadlessWxChooseVideoResult | undefined
  compressImage: (option: HeadlessWxCompressImageOption) => HeadlessWxCompressImageResult | undefined
  clearStorage: (option?: HeadlessWxClearStorageOption) => HeadlessWxStorageResult | undefined
  clearStorageSync: () => void
  canvasToTempFilePath: (option: HeadlessWxCanvasToTempFilePathOption) => HeadlessWxCanvasToTempFilePathSuccessResult | undefined
  createAnimation: (option?: HeadlessWxAnimationStepOption) => HeadlessWxAnimation
  createCanvasContext: (canvasId: string, component?: Record<string, any>) => HeadlessWxCanvasContext
  createIntersectionObserver: (
    component?: Record<string, any>,
    options?: HeadlessWxCreateIntersectionObserverOption,
  ) => HeadlessWxIntersectionObserver
  createVideoContext: (videoId: string, component?: Record<string, any>) => HeadlessWxVideoContext
  createSelectorQuery: () => HeadlessWxSelectorQuery
  getFileInfo: (option: HeadlessWxGetFileInfoOption) => HeadlessWxGetFileInfoResult | undefined
  getImageInfo: (option: HeadlessWxGetImageInfoOption) => HeadlessWxGetImageInfoResult | undefined
  getLocale: () => string
  getVideoInfo: (option: HeadlessWxGetVideoInfoOption) => HeadlessWxGetVideoInfoResult | undefined
  getFileSystemManager: () => HeadlessWxFileSystemManager
  getSavedFileInfo: (option: HeadlessWxGetSavedFileInfoOption) => HeadlessWxGetSavedFileInfoSuccessResult | undefined
  getSavedFileList: (option?: HeadlessWxGetSavedFileListOption) => HeadlessWxGetSavedFileListSuccessResult | undefined
  getEnterOptionsSync: () => HeadlessWxLaunchOptions
  getAccountInfoSync: () => HeadlessWxAccountInfo
  getAppBaseInfo: (option?: HeadlessWxGetAppBaseInfoOption) => HeadlessWxAppBaseInfoResult | undefined
  getAppBaseInfoSync: () => HeadlessWxAppBaseInfoResult
  getDeviceInfo: () => HeadlessWxDeviceInfoResult
  getLaunchOptionsSync: () => HeadlessWxLaunchOptions
  getLogManager: (option?: HeadlessWxGetLogManagerOption) => HeadlessWxLogManager
  getMenuButtonBoundingClientRect: () => HeadlessWxMenuButtonBoundingClientRectResult
  getClipboardData: (option?: HeadlessWxGetClipboardDataOption) => HeadlessWxGetClipboardDataResult | undefined
  getLocation: (option?: HeadlessWxGetLocationOption) => HeadlessWxGetLocationResult | undefined
  getNetworkType: (option?: HeadlessWxGetNetworkTypeOption) => HeadlessWxGetNetworkTypeResult | undefined
  getStorageInfo: (option?: HeadlessWxGetStorageInfoOption) => HeadlessWxStorageInfoResult | undefined
  getStorageInfoSync: () => HeadlessWxStorageInfoResult
  getStorage: (option: HeadlessWxGetStorageOption) => HeadlessWxGetStorageResult | undefined
  getStorageSync: (key: string) => unknown
  getSystemInfo: (option?: HeadlessWxGetSystemInfoOption) => HeadlessWxSystemInfoResult | undefined
  getSystemInfoSync: () => HeadlessWxSystemInfoResult
  getWindowInfo: (option?: HeadlessWxGetWindowInfoOption) => HeadlessWxWindowInfoResult | undefined
  getWindowInfoSync: () => HeadlessWxWindowInfoResult
  loadFontFace: (option: HeadlessWxLoadFontFaceOption) => HeadlessWxLoadFontFaceResult | undefined
  login: (option?: HeadlessWxLoginOption) => void
  hideLoading: (option?: HeadlessWxHideLoadingOption) => { errMsg: string } | undefined
  hideToast: () => { errMsg: string }
  downloadFile: (option: HeadlessWxDownloadFileOption) => HeadlessWxRequestTask
  navigateBack: (option?: HeadlessWxNavigateBackOption) => unknown
  navigateTo: (option: HeadlessWxNavigateToOption) => unknown
  nextTick: (callback?: () => void) => void
  offAppHide: (callback?: HeadlessWxAppHideCallback) => void
  offAppShow: (callback?: HeadlessWxAppShowCallback) => void
  offNetworkStatusChange: (callback?: HeadlessWxNetworkStatusChangeCallback) => void
  onAppHide: (callback: HeadlessWxAppHideCallback) => void
  onAppShow: (callback: HeadlessWxAppShowCallback) => void
  onNetworkStatusChange: (callback: HeadlessWxNetworkStatusChangeCallback) => void
  openDocument: (option: HeadlessWxOpenDocumentOption) => HeadlessWxOpenDocumentResult | undefined
  pageScrollTo: (option: HeadlessWxPageScrollToOption) => unknown
  previewImage: (option: HeadlessWxPreviewImageOption) => HeadlessWxPreviewImageResult | undefined
  reLaunch: (option: HeadlessWxNavigateOption) => unknown
  redirectTo: (option: HeadlessWxNavigateOption) => unknown
  removeSavedFile: (option: HeadlessWxRemoveSavedFileOption) => { errMsg: string } | undefined
  saveImageToPhotosAlbum: (option: HeadlessWxSaveImageToPhotosAlbumOption) => HeadlessWxSaveImageToPhotosAlbumResult | undefined
  saveVideoToPhotosAlbum: (option: HeadlessWxSaveVideoToPhotosAlbumOption) => HeadlessWxSaveVideoToPhotosAlbumResult | undefined
  removeStorage: (option: HeadlessWxRemoveStorageOption) => HeadlessWxStorageResult | undefined
  removeStorageSync: (key: string) => void
  rpx2px: (value: number) => number
  request: (option: HeadlessWxRequestOption) => HeadlessWxNetworkRequestTask
  saveFile: (option: HeadlessWxSaveFileOption) => HeadlessWxSaveFileSuccessResult | undefined
  setBackgroundColor: (option: HeadlessWxSetBackgroundColorOption) => { errMsg: string } | undefined
  setBackgroundTextStyle: (option: HeadlessWxSetBackgroundTextStyleOption) => { errMsg: string } | undefined
  setClipboardData: (option: HeadlessWxSetClipboardDataOption) => HeadlessWxSetClipboardDataResult | undefined
  setStorage: (option: HeadlessWxSetStorageOption) => HeadlessWxStorageResult | undefined
  setStorageSync: (key: string, value: unknown) => void
  setNavigationBarColor: (option: HeadlessWxSetNavigationBarColorOption) => { errMsg: string } | undefined
  setNavigationBarTitle: (option: HeadlessWxSetNavigationBarTitleOption) => { errMsg: string } | undefined
  hideShareMenu: (option?: HeadlessWxCallbackOption<{ errMsg: string }>) => { errMsg: string } | undefined
  hideNavigationBarLoading: (option?: HeadlessWxHideNavigationBarLoadingOption) => { errMsg: string } | undefined
  hideTabBar: (option?: HeadlessWxTabBarOption) => { errMsg: string } | undefined
  hideTabBarRedDot: (option: HeadlessWxTabBarItemOption) => { errMsg: string } | undefined
  showShareMenu: (option?: HeadlessWxShareMenuOption) => { errMsg: string } | undefined
  showNavigationBarLoading: (option?: HeadlessWxShowNavigationBarLoadingOption) => { errMsg: string } | undefined
  showTabBar: (option?: HeadlessWxTabBarOption) => { errMsg: string } | undefined
  showTabBarRedDot: (option: HeadlessWxTabBarItemOption) => { errMsg: string } | undefined
  showActionSheet: (option: HeadlessWxShowActionSheetOption) => HeadlessWxShowActionSheetResult | undefined
  showLoading: (option: HeadlessWxShowLoadingOption) => { errMsg: string } | undefined
  showModal: (option: HeadlessWxShowModalOption) => HeadlessWxShowModalResult | undefined
  showToast: (option: HeadlessWxShowToastOption) => { errMsg: string } | undefined
  startPullDownRefresh: (option?: HeadlessWxStartPullDownRefreshOption) => { errMsg: string } | undefined
  stopPullDownRefresh: () => void
  switchTab: (option: HeadlessWxNavigateOption) => unknown
  uploadFile: (option: HeadlessWxUploadFileOption) => HeadlessWxRequestTask
  removeTabBarBadge: (option: HeadlessWxTabBarItemOption) => { errMsg: string } | undefined
  setTabBarBadge: (option: HeadlessWxSetTabBarBadgeOption) => { errMsg: string } | undefined
  updateShareMenu: (option?: HeadlessWxShareMenuOption) => { errMsg: string } | undefined
  upx2px: (value: number) => number
}
