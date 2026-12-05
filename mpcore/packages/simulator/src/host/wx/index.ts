import type { HeadlessWx, HeadlessWxDriver } from './api'
import type {
  HeadlessWxCallbackOption,
  HeadlessWxSelectorQuery,
  HeadlessWxSelectorQueryFieldsOption,
  HeadlessWxSelectorQueryNode,
  HeadlessWxSelectorQueryRequest,
  HeadlessWxSelectorQuerySelection,
} from './core'
import type { HeadlessWorkerApis } from './workers'
import { WEVU_PAGE_SCROLL_EVENT_CONTRACT_KEY, WEVU_ROUTE_EVENT_CONTRACT_KEY } from '@weapp-core/constants'
import { arrayBufferToBase64, base64ToArrayBuffer } from './base64'
import { createHeadlessUniEventBus } from './eventBus'
import { createHeadlessLogManager } from './logManager'
import { runNavigationApi } from './startupNavigation'

export * from './account'
export * from './api'
export * from './core'
export * from './eventBus'
export * from './fileSystem'
export type { HeadlessWxGetLogManagerOption, HeadlessWxLogManager } from './logManager'
export * from './media'
export * from './workers'

function invokeWxApi<TOption extends HeadlessWxCallbackOption<TResult>, TResult>(
  operation: () => TResult,
  option?: TOption,
) {
  try {
    const result = operation()
    option?.success?.(result)
    option?.complete?.(result)
    return result
  }
  catch (error) {
    option?.fail?.(error as Error)
    option?.complete?.()
    return undefined
  }
}

function resolveCapabilityValue(source: Record<string, any>, schema: string) {
  const segments = schema
    .split('.')
    .map(segment => segment.trim())
    .filter(Boolean)

  let current: any = source
  for (const segment of segments) {
    if (current == null || !(segment in current)) {
      return undefined
    }
    current = current[segment]
  }
  return current
}

export function createHeadlessWx(driver: HeadlessWxDriver, runtimeConsole: Pick<Console, 'debug' | 'info' | 'log' | 'warn'> = console, workers?: HeadlessWorkerApis): HeadlessWx {
  const eventBus = createHeadlessUniEventBus()
  const rpx2px = (value: number) => {
    const width = driver.getWindowInfoSync().windowWidth
    return Number.isFinite(value) && width > 0 ? value * width / 750 : 0
  }
  const capabilityTree = {
    arrayBufferToBase64: true,
    base64ToArrayBuffer: true,
    canIUse: true,
    ...(workers ? { createWorker: true, preDownloadSubpackage: true } : {}),
    canvasToTempFilePath: true,
    chooseImage: { return: { errMsg: true, tempFilePaths: true, tempFiles: true } },
    chooseMessageFile: { return: { errMsg: true, tempFiles: true } },
    chooseMedia: { return: { errMsg: true, tempFiles: true, type: true } },
    chooseVideo: { return: { duration: true, errMsg: true, height: true, size: true, tempFilePath: true, width: true } },
    compressImage: { return: { errMsg: true, tempFilePath: true } },
    clearStorage: true,
    clearStorageSync: true,
    createAnimation: true,
    createCanvasContext: true,
    createIntersectionObserver: true,
    createVideoContext: true,
    createSelectorQuery: true,
    getImageInfo: { return: { errMsg: true, height: true, orientation: true, path: true, type: true, width: true } },
    getLocation: { return: { accuracy: true, altitude: true, errMsg: true, horizontalAccuracy: true, latitude: true, longitude: true, speed: true, verticalAccuracy: true } },
    getLocale: true,
    getLogManager: { return: { debug: true, info: true, log: true, warn: true } },
    getFileInfo: { return: { digest: true, errMsg: true, size: true } },
    openDocument: { return: { errMsg: true } },
    getVideoInfo: { return: { bitrate: true, duration: true, errMsg: true, fps: true, height: true, orientation: true, size: true, type: true, width: true } },
    getFileSystemManager: true,
    getSavedFileInfo: true,
    getSavedFileList: true,
    getAppBaseInfo: { return: { SDKVersion: true, enableDebug: true, host: { env: true }, language: true, platform: true, version: true } },
    getAppBaseInfoSync: { return: { SDKVersion: true, enableDebug: true, host: { env: true }, language: true, platform: true, version: true } },
    getAccountInfoSync: { return: { miniProgram: { appId: true, envVersion: true, version: true } } },
    getDeviceInfo: { return: { abi: true, benchmarkLevel: true, brand: true, cpuType: true, deviceAbi: true, memorySize: true, model: true, platform: true, system: true } },
    getEnterOptionsSync: { return: { path: true, query: true, referrerInfo: { appId: true, extraData: true }, scene: true } },
    getLaunchOptionsSync: { return: { path: true, query: true, referrerInfo: { appId: true, extraData: true }, scene: true } },
    getClipboardData: { return: { data: true, errMsg: true } },
    getMenuButtonBoundingClientRect: { return: { bottom: true, height: true, left: true, right: true, top: true, width: true } },
    getNetworkType: { return: { networkType: true } },
    getStorage: true,
    getStorageInfo: { return: { currentSize: true, keys: true, limitSize: true } },
    getStorageInfoSync: { return: { currentSize: true, keys: true, limitSize: true } },
    getStorageSync: true,
    getSystemInfo: { return: { SDKVersion: true, brand: true, language: true, model: true, pixelRatio: true, platform: true, screenHeight: true, screenWidth: true, system: true, version: true, windowHeight: true, windowWidth: true } },
    getSystemInfoSync: { return: { SDKVersion: true, brand: true, language: true, model: true, pixelRatio: true, platform: true, screenHeight: true, screenWidth: true, system: true, version: true, windowHeight: true, windowWidth: true } },
    getWindowInfo: { return: { pixelRatio: true, screenHeight: true, screenWidth: true, statusBarHeight: true, windowHeight: true, windowWidth: true } },
    getWindowInfoSync: { return: { pixelRatio: true, screenHeight: true, screenWidth: true, statusBarHeight: true, windowHeight: true, windowWidth: true } },
    loadFontFace: { return: { errMsg: true } },
    login: { return: { code: true, errMsg: true } },
    hideLoading: true,
    hideToast: true,
    downloadFile: true,
    navigateBack: true,
    navigateTo: { object: { events: true }, success: { eventChannel: true, errMsg: true } },
    nextTick: true,
    offBeforeAppRoute: true,
    offBeforePageUnload: true,
    offAppRoute: true,
    offAppRouteDone: true,
    onBeforeAppRoute: true,
    onBeforePageUnload: true,
    onAppRoute: true,
    onAppRouteDone: true,
    offAppHide: true,
    offAppShow: true,
    offNetworkStatusChange: true,
    onAppHide: true,
    onAppShow: true,
    onNetworkStatusChange: true,
    pageScrollTo: true,
    previewImage: true,
    reLaunch: true,
    redirectTo: true,
    saveImageToPhotosAlbum: true,
    saveVideoToPhotosAlbum: true,
    removeStorage: true,
    removeStorageSync: true,
    rpx2px: true,
    request: true,
    saveFile: true,
    setBackgroundColor: true,
    setBackgroundTextStyle: true,
    setClipboardData: true,
    setStorage: true,
    setStorageSync: true,
    setNavigationBarColor: true,
    setNavigationBarTitle: true,
    hideShareMenu: true,
    hideNavigationBarLoading: true,
    hideTabBar: true,
    hideTabBarRedDot: true,
    showShareMenu: true,
    showNavigationBarLoading: true,
    showTabBar: true,
    showTabBarRedDot: true,
    showActionSheet: true,
    showLoading: true,
    showModal: true,
    showToast: true,
    startPullDownRefresh: true,
    stopPullDownRefresh: true,
    switchTab: true,
    uploadFile: true,
    removeTabBarBadge: true,
    setTabBarBadge: true,
    updateShareMenu: true,
    upx2px: true,
  }

  return {
    ...eventBus,
    env: { USER_DATA_PATH: 'headless://wxfile/user' },
    [WEVU_ROUTE_EVENT_CONTRACT_KEY]: 1,
    [WEVU_PAGE_SCROLL_EVENT_CONTRACT_KEY]: 1,
    arrayBufferToBase64,
    base64ToArrayBuffer,
    createWorker: (script) => {
      if (!workers) {
        throw new Error('Worker host is unavailable')
      }
      return workers.createWorker(script)
    },
    preDownloadSubpackage: (option) => {
      if (!workers) {
        throw new Error('Worker host is unavailable')
      }
      workers.preDownloadSubpackage(option)
    },
    canIUse: schema => typeof schema === 'string' && schema.trim() !== '' && resolveCapabilityValue(capabilityTree, schema.trim()) != null,
    canvasToTempFilePath: option => invokeWxApi(() => driver.canvasToTempFilePath(option), option),
    chooseImage: option => invokeWxApi(() => driver.chooseImage(option ?? {}), option),
    chooseMessageFile: option => invokeWxApi(() => driver.chooseMessageFile(option ?? {}), option),
    chooseMedia: option => invokeWxApi(() => driver.chooseMedia(option ?? {}), option),
    chooseVideo: option => invokeWxApi(() => driver.chooseVideo(option ?? {}), option),
    compressImage: option => invokeWxApi(() => driver.compressImage(option), option),
    clearStorage: option => invokeWxApi(() => ({ errMsg: (driver.clearStorageSync(), 'clearStorage:ok') }), option),
    clearStorageSync: () => driver.clearStorageSync(),
    createAnimation: option => driver.createAnimation(option),
    createCanvasContext: (canvasId, component) => driver.createCanvasContext(canvasId, component),
    createIntersectionObserver: (component, options) => driver.createIntersectionObserver(component, options),
    createVideoContext: (videoId, component) => driver.createVideoContext(videoId, component),
    createSelectorQuery: () => {
      const requests: HeadlessWxSelectorQueryRequest[] = []
      let scope: Record<string, any> | undefined
      const callbacks: Array<((result: any) => void) | undefined> = []
      let query!: HeadlessWxSelectorQuery

      const createNode = <Selection extends HeadlessWxSelectorQuerySelection>(selection: Selection, selector?: string): HeadlessWxSelectorQueryNode<Selection> => {
        const isNode = selection !== 'viewport'
        const enqueue = <Result>(fields: HeadlessWxSelectorQueryFieldsOption, callback?: (result: Result) => void) => {
          requests.push({ fields, selector, single: selection !== 'all', target: isNode ? 'selector' : 'viewport' })
          callbacks.push(callback)
          return query
        }
        return {
          boundingClientRect: callback => enqueue({ id: isNode, dataset: isNode, rect: true, size: true }, callback),
          fields: (fields, callback) => enqueue({ ...fields }, callback),
          node: callback => enqueue({ node: true }, callback),
          scrollOffset: callback => enqueue({ id: isNode, dataset: isNode, scrollOffset: true }, callback),
        }
      }

      query = {
        exec: (callback) => {
          const queuedRequests = [...requests]
          const queuedCallbacks = [...callbacks]
          const result = driver.executeSelectorQuery(queuedRequests, scope)
          driver.nextTick(() => {
            for (const [index, item] of result.entries()) {
              queuedCallbacks[index]?.(item)
            }
            callback?.(result)
          })
          return result
        },
        in: (component) => {
          scope = component
          return query
        },
        select: selector => createNode('single', selector),
        selectAll: selector => createNode('all', selector),
        selectViewport: () => createNode('viewport'),
      }

      return query
    },
    getEnterOptionsSync: () => driver.getEnterOptionsSync(),
    getFileInfo: option => invokeWxApi(() => driver.getFileInfo(option), option),
    getImageInfo: option => invokeWxApi(() => driver.getImageInfo(option), option),
    getLocation: option => invokeWxApi(() => driver.getLocation(option), option),
    getLocale: () => {
      const locale = driver.getSystemInfoSync().language.trim().replace('_', '-').toLowerCase()
      if (locale === 'zh-tw' || locale === 'zh-hk' || locale === 'zh-mo' || locale.startsWith('zh-hant')) {
        return 'zh-Hant'
      }
      if (locale.startsWith('zh')) {
        return 'zh-Hans'
      }
      return locale.split('-')[0] || 'en'
    },
    getVideoInfo: option => invokeWxApi(() => driver.getVideoInfo(option), option),
    getFileSystemManager: () => driver.getFileSystemManager(),
    getLogManager: () => createHeadlessLogManager(runtimeConsole),
    getSavedFileInfo: option => invokeWxApi(() => driver.getSavedFileInfo(option), option),
    getSavedFileList: option => invokeWxApi(() => driver.getSavedFileList(option), option),
    getAppBaseInfo: option => invokeWxApi(() => driver.getAppBaseInfoSync(), option),
    getAppBaseInfoSync: () => driver.getAppBaseInfoSync(),
    getAccountInfoSync: () => driver.getAccountInfoSync(),
    getDeviceInfo: () => driver.getDeviceInfo(),
    getLaunchOptionsSync: () => driver.getLaunchOptionsSync(),
    getClipboardData: option => invokeWxApi(() => driver.getClipboardData(), option),
    getMenuButtonBoundingClientRect: () => driver.getMenuButtonBoundingClientRect(),
    getNetworkType: option => invokeWxApi(() => driver.getNetworkType(), option),
    getStorageInfo: option => invokeWxApi(() => driver.getStorageInfoSync(), option),
    getStorageInfoSync: () => driver.getStorageInfoSync(),
    getStorage: option => invokeWxApi(() => ({ data: driver.getStorageSync(option.key), errMsg: 'getStorage:ok' }), option),
    getStorageSync: key => driver.getStorageSync(key),
    getSystemInfo: option => invokeWxApi(() => driver.getSystemInfoSync(), option),
    getSystemInfoSync: () => driver.getSystemInfoSync(),
    getWindowInfo: option => invokeWxApi(() => driver.getWindowInfoSync(), option),
    getWindowInfoSync: () => driver.getWindowInfoSync(),
    loadFontFace: option => invokeWxApi(() => {
      if (!option || typeof option.family !== 'string' || !option.family.trim() || typeof option.source !== 'string' || !option.source.trim()) {
        throw new TypeError('loadFontFace:fail invalid options')
      }
      return { errMsg: 'loadFontFace:ok' }
    }, option),
    login: option => driver.login(option),
    hideLoading: option => invokeWxApi(() => driver.hideLoading(), option),
    hideToast: () => driver.hideToast(),
    downloadFile: option => driver.downloadFile(option),
    navigateBack: option => runNavigationApi(driver, option, deferred => invokeWxApi(() => {
      driver.navigateBack(deferred)
    }, deferred)),
    navigateTo: option => runNavigationApi(driver, option, deferred => driver.navigateTo(deferred!)),
    nextTick: callback => driver.nextTick(callback),
    offBeforeAppRoute: listener => driver.offBeforeAppRoute(listener),
    offBeforePageUnload: listener => driver.offBeforePageUnload(listener),
    offAppRoute: listener => driver.offAppRoute(listener),
    offAppRouteDone: listener => driver.offAppRouteDone(listener),
    onBeforeAppRoute: listener => driver.onBeforeAppRoute(listener),
    onBeforePageUnload: listener => driver.onBeforePageUnload(listener),
    onAppRoute: listener => driver.onAppRoute(listener),
    onAppRouteDone: listener => driver.onAppRouteDone(listener),
    offAppHide: callback => driver.offAppHide(callback),
    offAppShow: callback => driver.offAppShow(callback),
    offNetworkStatusChange: callback => driver.offNetworkStatusChange(callback),
    onAppHide: callback => driver.onAppHide(callback),
    onAppShow: callback => driver.onAppShow(callback),
    onNetworkStatusChange: callback => driver.onNetworkStatusChange(callback),
    openDocument: option => invokeWxApi(() => driver.openDocument(option), option),
    pageScrollTo: option => invokeWxApi(() => {
      driver.pageScrollTo(option)
    }, option),
    previewImage: option => invokeWxApi(() => driver.previewImage(option), option),
    reLaunch: option => runNavigationApi(driver, option, deferred => invokeWxApi(() => {
      driver.reLaunch(deferred!)
    }, deferred)),
    redirectTo: option => runNavigationApi(driver, option, deferred => invokeWxApi(() => {
      driver.redirectTo(deferred!)
    }, deferred)),
    removeSavedFile: option => invokeWxApi(() => driver.removeSavedFile(option), option),
    saveImageToPhotosAlbum: option => invokeWxApi(() => driver.saveImageToPhotosAlbum(option), option),
    saveVideoToPhotosAlbum: option => invokeWxApi(() => driver.saveVideoToPhotosAlbum(option), option),
    removeStorage: option => invokeWxApi(() => {
      driver.removeStorageSync(option.key)
      return { errMsg: 'removeStorage:ok' }
    }, option),
    removeStorageSync: key => driver.removeStorageSync(key),
    rpx2px,
    request: option => driver.request(option),
    saveFile: option => invokeWxApi(() => driver.saveFile(option), option),
    setBackgroundColor: option => invokeWxApi(() => driver.setBackgroundColor(option), option),
    setBackgroundTextStyle: option => invokeWxApi(() => driver.setBackgroundTextStyle(option), option),
    setClipboardData: option => invokeWxApi(() => driver.setClipboardData(option), option),
    setStorage: option => invokeWxApi(() => {
      driver.setStorageSync(option.key, option.data)
      return { errMsg: 'setStorage:ok' }
    }, option),
    setStorageSync: (key, value) => driver.setStorageSync(key, value),
    setNavigationBarColor: option => invokeWxApi(() => driver.setNavigationBarColor(option), option),
    setNavigationBarTitle: option => invokeWxApi(() => driver.setNavigationBarTitle(option), option),
    hideShareMenu: option => invokeWxApi(() => driver.hideShareMenu(), option),
    hideNavigationBarLoading: option => invokeWxApi(() => driver.hideNavigationBarLoading(), option),
    hideTabBar: option => invokeWxApi(() => driver.hideTabBar(), option),
    hideTabBarRedDot: option => invokeWxApi(() => driver.hideTabBarRedDot(option), option),
    showShareMenu: option => invokeWxApi(() => driver.showShareMenu(option ?? {}), option),
    showNavigationBarLoading: option => invokeWxApi(() => driver.showNavigationBarLoading(), option),
    showTabBar: option => invokeWxApi(() => driver.showTabBar(), option),
    showTabBarRedDot: option => invokeWxApi(() => driver.showTabBarRedDot(option), option),
    showActionSheet: option => invokeWxApi(() => driver.showActionSheet(option), option),
    showLoading: option => invokeWxApi(() => driver.showLoading(option), option),
    showModal: option => invokeWxApi(() => driver.showModal(option), option),
    showToast: option => invokeWxApi(() => driver.showToast(option), option),
    startPullDownRefresh: option => invokeWxApi(() => driver.startPullDownRefresh(), option),
    stopPullDownRefresh: () => driver.stopPullDownRefresh(),
    switchTab: option => runNavigationApi(driver, option, deferred => driver.switchTab(deferred!)),
    uploadFile: option => driver.uploadFile(option),
    removeTabBarBadge: option => invokeWxApi(() => driver.removeTabBarBadge(option), option),
    setTabBarBadge: option => invokeWxApi(() => driver.setTabBarBadge(option), option),
    updateShareMenu: option => invokeWxApi(() => driver.updateShareMenu(option ?? {}), option),
    upx2px: rpx2px,
  }
}
