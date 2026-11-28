type AcceptanceHost = typeof globalThis & {
  __appPreludeLog__?: string[]
  __appPreludeRuntimeState__?: { fetch: string, url: string }
  __appPreludeMainPageLoads__?: number
  __appPreludeIndependentPageLoads__?: number
}

const host = globalThis as AcceptanceHost

export function markNativePageLoad(scope: 'main' | 'independent') {
  const key = scope === 'main' ? '__appPreludeMainPageLoads__' : '__appPreludeIndependentPageLoads__'
  host[key] = (host[key] ?? 0) + 1
}

export function resolveNativePageLoads() {
  return {
    main: host.__appPreludeMainPageLoads__ ?? 0,
    independent: host.__appPreludeIndependentPageLoads__ ?? 0,
  }
}

export function resolvePreludeRuntimeState() {
  return host.__appPreludeRuntimeState__ ?? { fetch: 'undefined', url: 'undefined' }
}

export function resolvePreludeLog() {
  // 独立分包冷启动时主包 App 尚未注册，getApp() 无对象；此时读取当前包作用域自己的 prelude 记录。
  const app = getApp<{ getPreludeLog?: () => string[] }>()
  return app?.getPreludeLog?.() ?? [...(host.__appPreludeLog__ ?? [])]
}

export function resolveRequestRuntimeState() {
  return {
    fetch: typeof fetch,
    headers: typeof Headers,
    request: typeof Request,
    response: typeof Response,
    xmlHttpRequest: typeof XMLHttpRequest,
    webSocket: typeof WebSocket,
    url: typeof URL,
    urlSearchParams: typeof URLSearchParams,
    blob: typeof Blob,
    formData: typeof FormData,
  }
}
