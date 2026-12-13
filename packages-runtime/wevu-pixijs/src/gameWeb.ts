import type { CreateMiniGame, GameStartOptions, MiniGameAssetByteRange, MiniGameEntry, MiniGameHost, MiniGameInputPhase, MiniGameWheelEvent, MiniGameWindowInfo } from './game'
import type { MiniGameAccelerometerHost } from './gameAccelerometer'
import type { VibrationCallbacks } from './gameHaptics'
import type { GameTouch } from './gameInput'
import type { MiniGameMouseInput } from './gameMouse'
import type { WebCanvasBounds } from './gameWebGeometry'
import { setCanvasBackingSize } from './canvas'
import { checkGameStartOptions, MiniGameDownloadHttpError, startHostedGame } from './game'
import { bindFixedGameHaptics } from './gameHaptics'
import { stringifySaveValue } from './gameSave'
import { createWebAccelerometer } from './gameWebAccelerometer'
import { containsWebCanvasPoint, readWebCanvasBox, toWebLayoutOffset, webCanvasContentBounds } from './gameWebGeometry'
import { createWebSafeArea } from './gameWebSafeArea'

function hasLayoutSize(width: number, height: number): boolean {
  return width > 0 && height > 0
}

const webLayout = { scale: 1, topInset: 0, bottomInset: 0 }
const webOnline = { isConnected: true } as const
const webOffline = { isConnected: false } as const

type PointerPoint = GameTouch['changedTouches'][number]
type EntryQuery = NonNullable<MiniGameEntry['query']>

function sameQuery(previous: EntryQuery | undefined, current: EntryQuery | undefined): boolean {
  if (!previous || !current) {
    return previous === current
  }
  for (const key in current) {
    if (current[key] !== previous[key]) {
      return false
    }
  }
  for (const key in previous) {
    if (current[key] === undefined) {
      return false
    }
  }
  return true
}

// 统一入口也供原生宿主使用，不要求它们声明 HTMLCanvasElement。
type WebCanvas = typeof globalThis extends { HTMLCanvasElement: { prototype: infer Canvas } } ? Canvas : never

/** 在已挂载且有非零 CSS 内容区的画布上运行小游戏。接管拖动时设置 touch-action: none。 */
export function startWebGame(create: CreateMiniGame, options: GameStartOptions & { canvas: WebCanvas }): () => void {
  checkGameStartOptions(options)
  const canvas = options?.canvas
  if (!canvas) {
    throw new TypeError('startWebGame requires options.canvas')
  }
  const document = canvas.ownerDocument
  const ownerWindow = document?.defaultView
  if (!ownerWindow || !canvas.isConnected) {
    throw new Error('Web game requires a canvas attached to a browser document')
  }
  const view = ownerWindow

  const lifetime = new view.AbortController()
  const { signal } = lifetime
  const fonts = new Set<FontFace>()
  const pointers = new Map<number, { point: PointerPoint, captured: boolean }>()
  const touch: Partial<Record<MiniGameInputPhase, (event: GameTouch) => void>> = {}
  const mouse: MiniGameMouseInput = {}
  let keyDown: ((event: KeyboardEvent) => void) | undefined
  let keyUp: ((event: KeyboardEvent) => void) | undefined
  let wheel: ((event: MiniGameWheelEvent) => void) | undefined
  let show: ((entry?: MiniGameEntry) => void) | undefined
  let hide: (() => void) | undefined
  let resize: (() => void) | undefined
  let networkStatus: Parameters<NonNullable<MiniGameHost['onNetworkStatusChange']>>[0] | undefined
  let pageHidden = false
  let documentInactive = document.hidden
  let hidden = documentInactive
  let canvasCollapsed = false
  let readEntryOnShow = false
  let lastSearch: string | undefined
  let lastQuery: EntryQuery | undefined
  let gamepadsBlocked = false
  let windowInfo: MiniGameWindowInfo | undefined
  let canvasBox: ReturnType<typeof readWebCanvasBox> | undefined
  let dprQuery: MediaQueryList | undefined
  let stopGame: (() => void) | undefined
  let safeArea: ReturnType<typeof createWebSafeArea>

  function notifyNetworkStatus(event: Event) {
    networkStatus?.(event.type === 'online' ? webOnline : webOffline)
  }

  function releasePointer(id: number, captured: boolean) {
    pointers.delete(id)
    if (captured && canvas.hasPointerCapture(id)) {
      canvas.releasePointerCapture(id)
    }
  }

  function contentBounds() {
    return webCanvasContentBounds(canvas.getBoundingClientRect(), canvasBox)
  }

  function canvasX(clientX: number, bounds: WebCanvasBounds) {
    return toWebLayoutOffset(clientX - bounds.left, bounds.width, windowInfo?.windowWidth ?? bounds.width)
  }

  function canvasY(clientY: number, bounds: WebCanvasBounds) {
    return toWebLayoutOffset(clientY - bounds.top, bounds.height, windowInfo?.windowHeight ?? bounds.height)
  }

  function canUseCanvas() {
    return !hidden && !document.hidden
  }

  function dispatchPointer(kind: MiniGameInputPhase, event: PointerEvent, startBounds?: WebCanvasBounds) {
    const listener = touch[kind]
    if (!listener || !canUseCanvas()) {
      return
    }
    const id = event.pointerId
    const pointer = pointers.get(id)
    if (kind === 'start' ? pointer || event.button !== 0 : !pointer) {
      return
    }
    let point: PointerPoint
    if (kind === 'cancel' && pointer) {
      point = pointer.point
    }
    else {
      const bounds = startBounds ?? contentBounds()
      point = { identifier: id, clientX: canvasX(event.clientX, bounds), clientY: canvasY(event.clientY, bounds) }
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        point.force = event.pressure
      }
    }
    if (kind === 'start') {
      // 非浏览器派发的 PointerEvent 没有原生触点，不能捕获。
      if (event.isTrusted) {
        canvas.setPointerCapture(id)
      }
      pointers.set(id, { point, captured: event.isTrusted })
    }
    else if (pointer) {
      if (kind === 'move') {
        pointer.point = point
      }
      else {
        releasePointer(id, pointer.captured)
      }
    }
    listener({ touches: Array.from(pointers.values(), active => active.point), changedTouches: [point], timeStamp: event.timeStamp })
  }

  function dispatchMouse(kind: 'start' | 'move' | 'end', event: PointerEvent, startBounds?: WebCanvasBounds) {
    if (!canUseCanvas()) {
      return
    }
    const { button, buttons, timeStamp } = event
    // 组合按键只触发一次 pointerdown/up，其余按键变化由 pointermove 上报。
    if (kind === 'move' && button === -1) {
      const listener = mouse.move
      if (listener) {
        const bounds = contentBounds()
        listener({ x: canvasX(event.clientX, bounds), y: canvasY(event.clientY, bounds), movementX: event.movementX, movementY: event.movementY, timeStamp })
      }
      return
    }
    // Pointer Events 的 button 编号与 buttons 所用的位顺序不同。
    const buttonMask = button === 1 ? 4 : button === 2 ? 2 : 1 << button
    const down = kind === 'start' || (kind === 'move' && (buttons & buttonMask) !== 0)
    const listener = down ? mouse.down : mouse.up
    if (listener) {
      const bounds = startBounds ?? contentBounds()
      listener({ x: canvasX(event.clientX, bounds), y: canvasY(event.clientY, bounds), button, timeStamp })
    }
  }

  const mouseDrag = {
    pointerId: undefined as number | undefined,
    start(event: PointerEvent, bounds: WebCanvasBounds) {
      if (event.pointerType !== 'mouse' || !canUseCanvas() || !(mouse.move || mouse.down || mouse.up)) {
        return
      }
      this.pointerId = event.pointerId
      // 浏览器可能在组合键尚未全部松开时解除 pointer capture；在窗口中跟踪本画布开始的操作。
      view.addEventListener('pointermove', this, true)
      view.addEventListener('pointerup', this, true)
      view.addEventListener('pointercancel', this, true)
      view.addEventListener('blur', this)
      dispatchMouse('start', event, bounds)
    },
    stop() {
      if (this.pointerId === undefined) {
        return
      }
      this.pointerId = undefined
      view.removeEventListener('pointermove', this, true)
      view.removeEventListener('pointerup', this, true)
      view.removeEventListener('pointercancel', this, true)
      view.removeEventListener('blur', this)
    },
    handleEvent(event: PointerEvent | FocusEvent) {
      if (event.type === 'blur') {
        this.stop()
        return
      }
      if (!('pointerId' in event) || event.pointerType !== 'mouse' || event.pointerId !== this.pointerId) {
        return
      }
      if (event.type === 'pointermove' && event.buttons !== 0) {
        dispatchMouse('move', event)
        return
      }
      this.stop()
      if (event.type === 'pointerup') {
        dispatchMouse('end', event)
      }
    },
  }

  function releasePointers() {
    for (const [id, { captured }] of pointers) {
      releasePointer(id, captured)
    }
    mouseDrag.stop()
  }

  function dispatchKey(event: KeyboardEvent) {
    // 捕获阶段可能已经转移焦点，而事件的原始目标仍是画布。
    if (event.target !== canvas || !canvas.matches(':focus') || !document.hasFocus()) {
      return
    }
    if (event.type === 'keyup') {
      keyUp?.(event)
    }
    else if (!event.isComposing && event.key !== 'Process') {
      keyDown?.(event)
    }
  }

  function dispatchWheel(event: WheelEvent) {
    const listener = wheel
    if (!listener || event.target !== canvas || !canUseCanvas() || event.ctrlKey || event.metaKey) {
      return
    }
    const bounds = contentBounds()
    // 同一次滚动过程中，浏览器可以将后续事件继续派发给最初的目标。
    if (!containsWebCanvasPoint(bounds, event.clientX, event.clientY)) {
      return
    }
    // 先读滚动量再读单位，与 PixiJS 的 Firefox 兼容顺序一致。
    const { deltaX, deltaY, deltaZ, deltaMode, timeStamp } = event
    listener({
      x: canvasX(event.clientX, bounds),
      y: canvasY(event.clientY, bounds),
      deltaX,
      deltaY,
      deltaZ,
      timeStamp,
      deltaMode,
    })
  }

  function readEntry(): MiniGameEntry | undefined {
    const search = view.location.search
    if (search === lastSearch) {
      return
    }
    lastSearch = search
    let query: Record<string, string> | undefined
    if (search) {
      new view.URLSearchParams(search).forEach((value, key) => {
        (query ??= Object.create(null) as Record<string, string>)[key] = value
      })
    }
    // URL 重新排序或改用等价编码不算一次新的游戏入口。
    if (sameQuery(lastQuery, query)) {
      return
    }
    lastQuery = query && Object.freeze(query)
    return lastQuery ? { query: lastQuery } : {}
  }

  function notifyVisibility(): boolean {
    const nextDocumentInactive = pageHidden || document.hidden
    if (documentInactive && !nextDocumentInactive) {
      // 后台期间 ResizeObserver 可能还未报告收起；恢复前先确认画布仍能绘制。
      const { width, height } = readWebCanvasBox(view.getComputedStyle(canvas))
      canvasCollapsed = !hasLayoutSize(width, height) || !canvas.getClientRects().length
      readEntryOnShow = true
    }
    documentInactive = nextDocumentInactive
    const next = documentInactive || canvasCollapsed
    if (hidden === next) {
      return false
    }
    hidden = next
    if (hidden) {
      releasePointers()
      hide?.()
    }
    else {
      const entry = readEntryOnShow && lastSearch !== undefined ? readEntry() : undefined
      readEntryOnShow = false
      show?.(entry)
    }
    return true
  }

  function notifyPageTransition(event: PageTransitionEvent) {
    const next = event.type === 'pagehide'
    // 页面恢复不等于文档已可见；首次加载的 pageshow 也不是恢复。
    if (pageHidden !== next) {
      pageHidden = next
      notifyVisibility()
    }
  }

  function notifyResize() {
    if (!canvasCollapsed) {
      resize?.()
    }
  }

  const observer = new view.ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (target === canvas) {
        canvasCollapsed = !hasLayoutSize(contentRect.width, contentRect.height)
        if (notifyVisibility()) {
          // 回前台会重新读取布局，不需要另发一次 resize。
          return
        }
        break
      }
    }
    notifyResize()
  })

  function watchDpr(event?: MediaQueryListEvent) {
    dprQuery?.removeEventListener('change', watchDpr)
    dprQuery = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`)
    dprQuery.addEventListener('change', watchDpr)
    if (event) {
      notifyResize()
    }
  }

  function requestWebVibration(duration: number, { success, fail }: VibrationCallbacks) {
    // 初次进入回调可能早于初始化时的可见性同步。
    if (canUseCanvas() && view.navigator.vibrate(duration)) {
      success()
    }
    else {
      fail(undefined)
    }
  }

  const haptics = typeof view.navigator.vibrate === 'function'
    ? bindFixedGameHaptics({
        vibrateShort: options => requestWebVibration(15, options),
        vibrateLong: options => requestWebVibration(400, options),
      })
    : undefined

  let webAccelerometer: MiniGameAccelerometerHost | undefined
  function getWebAccelerometer() {
    return webAccelerometer ??= createWebAccelerometer(view, canUseCanvas)
  }

  const host: MiniGameHost = {
    ...haptics,
    get startAccelerometer() { return getWebAccelerometer()?.startAccelerometer },
    get stopAccelerometer() { return getWebAccelerometer()?.stopAccelerometer },
    get onAccelerometerChange() { return getWebAccelerometer()?.onAccelerometerChange },
    get offAccelerometerChange() { return getWebAccelerometer()?.offAccelerometerChange },
    acquireScreenAwake() {
      const wakeLock = view.navigator.wakeLock
      if (!wakeLock) {
        return
      }
      let canceled = false
      let sentinel: WakeLockSentinel | undefined
      void wakeLock.request('screen').then((lock) => {
        if (canceled) {
          return lock.release()
        }
        sentinel = lock
      }).catch(() => {})
      return () => {
        canceled = true
        if (sentinel && !sentinel.released) {
          void sentinel.release().catch(() => {})
        }
        sentinel = undefined
      }
    },
    getLaunchOptionsSync: readEntry,
    getWindowInfo() {
      const bounds = canvas.getBoundingClientRect()
      const box = readWebCanvasBox(view.getComputedStyle(canvas))
      const { width: windowWidth, height: windowHeight } = box
      const pixelRatio = view.devicePixelRatio
      if (!hasLayoutSize(windowWidth, windowHeight)
        || ((!bounds.width || !bounds.height) && !canvas.getClientRects().length)) {
        if (windowInfo) {
          return windowInfo
        }
        throw new RangeError('Web game canvas must have positive CSS width and height')
      }
      canvasBox = box
      safeArea?.measure(webCanvasContentBounds(bounds, box), windowWidth, windowHeight)
      if (!windowInfo || windowInfo.windowWidth !== windowWidth || windowInfo.windowHeight !== windowHeight || windowInfo.pixelRatio !== pixelRatio) {
        windowInfo = { windowWidth, windowHeight, pixelRatio }
      }
      return windowInfo
    },
    createPath2D: () => new view.Path2D(),
    setClipboardData({ data, fail }) {
      const clipboard = view.navigator.clipboard
      if (!canUseCanvas() || typeof clipboard?.writeText !== 'function') {
        fail()
        return
      }
      return clipboard.writeText(data)
    },
    createInnerAudioContext() {
      const audio = document.createElement('audio')
      let report: ((error: unknown) => void) | undefined
      return {
        get src() { return audio.src },
        set src(path) { audio.src = new view.URL(path, document.baseURI).href },
        get loop() { return audio.loop },
        set loop(value) { audio.loop = value },
        get volume() { return audio.muted ? 0 : audio.volume },
        set volume(value) {
          audio.volume = value
          audio.muted = value === 0
        },
        play() {
          // 在原用户事件内调用，不能先等待素材或下一帧。
          // 旧 WebView 的 play() 可能没有返回值；播放和错误仍由媒体事件报告。
          void audio.play()?.catch(error => report?.(error))
        },
        stop() {
          audio.pause()
          audio.currentTime = 0
        },
        destroy() {
          // 取消播放会拒绝尚未完成的 Promise，不把主动停止当作播放失败。
          report = undefined
          audio.onerror = audio.onended = null
          audio.pause()
          audio.removeAttribute('src')
          audio.load()
        },
        onEnded(callback) { audio.onended = callback },
        onError(callback) {
          report = callback
          audio.onerror = () => callback(audio.error)
        },
      }
    },
    getGamepads() {
      if (!canUseCanvas() || gamepadsBlocked) {
        return
      }
      try {
        return view.navigator.getGamepads?.()
      }
      catch (error) {
        if (!(error instanceof view.DOMException) || error.name !== 'SecurityError') {
          throw error
        }
        // 当前文档的权限策略禁用了手柄，之后不在每帧重复读这个接口。
        gamepadsBlocked = true
      }
    },
    onTouchStart(callback) { touch.start = callback },
    offTouchStart() { delete touch.start },
    onTouchMove(callback) { touch.move = callback },
    offTouchMove() { delete touch.move },
    onTouchEnd(callback) { touch.end = callback },
    offTouchEnd() { delete touch.end },
    onTouchCancel(callback) { touch.cancel = callback },
    offTouchCancel() { delete touch.cancel },
    onMouseMove(callback) { mouse.move = callback },
    offMouseMove() { delete mouse.move },
    onMouseDown(callback) { mouse.down = callback },
    offMouseDown() { delete mouse.down },
    onMouseUp(callback) { mouse.up = callback },
    offMouseUp() { delete mouse.up },
    onKeyDown(callback) {
      keyDown = callback
      canvas.addEventListener('keydown', dispatchKey, { signal })
    },
    offKeyDown() {
      keyDown = undefined
      canvas.removeEventListener('keydown', dispatchKey)
    },
    onKeyUp(callback) {
      keyUp = callback
      canvas.addEventListener('keyup', dispatchKey, { signal })
    },
    offKeyUp() {
      keyUp = undefined
      canvas.removeEventListener('keyup', dispatchKey)
    },
    onKeyBlur(callback) {
      canvas.addEventListener('blur', callback, { signal })
      view.addEventListener('blur', callback, { signal })
    },
    offKeyBlur(callback) {
      canvas.removeEventListener('blur', callback)
      view.removeEventListener('blur', callback)
    },
    onWheel(callback) {
      wheel = callback
      canvas.addEventListener('wheel', dispatchWheel, { passive: true, signal })
    },
    offWheel() {
      wheel = undefined
      canvas.removeEventListener('wheel', dispatchWheel)
    },
    onShow(callback) { show = callback },
    offShow() { show = undefined },
    onHide(callback) {
      hide = callback
      if (hidden) {
        callback()
      }
    },
    offHide() { hide = undefined },
    onWindowResize(callback) { resize = callback },
    offWindowResize() { resize = undefined },
    getNetworkType({ success }) {
      success({ networkAvailable: view.navigator.onLine })
    },
    onNetworkStatusChange(listener) {
      networkStatus = listener
      view.addEventListener('online', notifyNetworkStatus, { signal })
      view.addEventListener('offline', notifyNetworkStatus, { signal })
    },
    offNetworkStatusChange() {
      networkStatus = undefined
      view.removeEventListener('online', notifyNetworkStatus)
      view.removeEventListener('offline', notifyNetworkStatus)
    },
  }

  async function fetchAsset(path: string, reportDownloadStatus = false) {
    const response = await view.fetch(new view.URL(path, document.baseURI), { signal })
    if (!response.ok) {
      if (reportDownloadStatus) {
        throw new MiniGameDownloadHttpError(response.status)
      }
      throw new Error(`Failed to load web game asset (${response.status}): ${path}`)
    }
    return response
  }

  async function fetchAssetText(path: string) {
    return (await fetchAsset(path)).text()
  }

  async function fetchAssetBytes(path: string, { position = 0, length }: MiniGameAssetByteRange = {}, reportDownloadStatus = false) {
    const response = await fetchAsset(path, reportDownloadStatus)
    if (position === 0 && length === undefined) {
      return response.arrayBuffer()
    }
    if (length === undefined || !response.body) {
      const blob = await response.blob()
      return blob.slice(position, length === undefined ? undefined : position + length).arrayBuffer()
    }

    // 按解码后的响应字节取区间，不要求服务端支持 HTTP Range。
    const reader = response.body.getReader()
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let remaining = length
    let skip = position
    try {
      while (remaining > 0) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        if (skip >= value.byteLength) {
          skip -= value.byteLength
          continue
        }
        const bytes = Math.min(remaining, value.byteLength - skip)
        chunks.push(value.subarray(skip, skip + bytes))
        remaining -= bytes
        skip = 0
      }
      if (remaining === 0) {
        // 结果已齐全；无需等待未读取尾部的取消结果。
        void reader.cancel().catch(() => {})
      }
    }
    finally {
      reader.releaseLock()
    }
    const size = length - remaining
    const single = chunks[0]
    if (single?.byteLength === size && single.byteOffset === 0 && single.buffer.byteLength === size) {
      return single.buffer
    }
    const result = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      result.set(chunk, offset)
      offset += chunk.byteLength
    }
    return result.buffer
  }

  async function decodeImage(path: string) {
    const image = document.createElement('img')
    image.crossOrigin = 'anonymous'
    const cancel = () => image.removeAttribute('src')
    signal.addEventListener('abort', cancel, { once: true })
    try {
      image.src = new view.URL(path, document.baseURI).href
      await image.decode()
      return image
    }
    finally {
      signal.removeEventListener('abort', cancel)
    }
  }

  async function fetchFont(path: string, remote = false) {
    if (typeof view.FontFace !== 'function' || !document.fonts) {
      return null
    }
    const data = await (await fetchAsset(path, remote)).arrayBuffer()
    // 旧 WebView 可能有 FontFace 和 AbortSignal.aborted，但没有 throwIfAborted。
    if (signal.aborted) {
      return null
    }
    const family = `wevu-game-font-${view.crypto.getRandomValues(new Uint32Array(4)).join('-')}`
    const font = await new view.FontFace(family, data).load()
    if (signal.aborted) {
      return null
    }
    document.fonts.add(font)
    fonts.add(font)
    return family
  }

  function stop() {
    if (signal.aborted) {
      return
    }
    lifetime.abort()
    observer.disconnect()
    dprQuery?.removeEventListener('change', watchDpr)
    dprQuery = undefined
    releasePointers()
    try {
      stopGame?.()
    }
    finally {
      stopGame = undefined
      for (const font of fonts) {
        document.fonts.delete(font)
      }
      fonts.clear()
    }
  }

  try {
    safeArea = createWebSafeArea(document, view, observer, notifyResize, signal)
    document.addEventListener('visibilitychange', notifyVisibility, { signal })
    view.addEventListener('pagehide', notifyPageTransition, { signal })
    view.addEventListener('pageshow', notifyPageTransition, { signal })
    stopGame = startHostedGame(create, {
      canvas,
      maxCachedImages: options.maxCachedImages,
      maxCachedImageBytes: options.maxCachedImageBytes,
      host,
      bundleSubpackages: 'direct',
      manageAudioInterruption: false,
      clock: {
        now: () => view.performance.now(),
        request: callback => view.requestAnimationFrame(callback),
        cancel: id => view.cancelAnimationFrame(id),
      },
      layout: () => safeArea?.layout ?? webLayout,
      storage: {
        get(key) {
          const json = view.localStorage.getItem(`wevu:save:${key}`)
          return json === null ? undefined : JSON.parse(json)
        },
        set: (key, value) => view.localStorage.setItem(`wevu:save:${key}`, stringifySaveValue(value)),
        remove: key => view.localStorage.removeItem(`wevu:save:${key}`),
      },
      offscreenCanvasFactory({ type, width = 1, height = 1 } = {}) {
        // 部分 WebView 的 OffscreenCanvas 只支持 2D；不预先占用 WebGL 上下文。
        const Offscreen = type === 'webgl' ? undefined : view.OffscreenCanvas
        if (typeof Offscreen === 'function') {
          return new Offscreen(width, height)
        }
        const surface = document.createElement('canvas')
        setCanvasBackingSize(surface, width, height)
        return surface
      },
      readAssetText: fetchAssetText,
      readRemoteAssetText: async url => (await fetchAsset(url, true)).text(),
      readAssetBytes: fetchAssetBytes,
      readRemoteAssetBytes: (url, range) => fetchAssetBytes(url, range, true),
      loadImage: decodeImage,
      loadRemoteImage: decodeImage,
      loadFont: fetchFont,
      loadRemoteFont: url => fetchFont(url, true),
    })

    if (touch.start || mouse.move || mouse.down || mouse.up) {
      canvas.addEventListener('pointerdown', (event) => {
        const bounds = contentBounds()
        if (containsWebCanvasPoint(bounds, event.clientX, event.clientY)) {
          dispatchPointer('start', event, bounds)
          mouseDrag.start(event, bounds)
        }
      }, { signal })
      canvas.addEventListener('pointermove', (event) => {
        dispatchPointer('move', event)
        if (event.pointerType === 'mouse' && event.buttons === 0) {
          dispatchMouse('move', event)
        }
      }, { signal })
    }
    if (touch.start) {
      canvas.addEventListener('pointerup', event => dispatchPointer('end', event), { signal })
      canvas.addEventListener('pointercancel', event => dispatchPointer('cancel', event), { signal })
      canvas.addEventListener('lostpointercapture', event => dispatchPointer('cancel', event), { signal })
    }
    view.addEventListener('resize', notifyResize, { signal })
    observer.observe(canvas)
    watchDpr()
    return stop
  }
  catch (error) {
    try {
      stop()
    }
    catch {
      // 保留启动时的原始错误。
    }
    throw error
  }
}
