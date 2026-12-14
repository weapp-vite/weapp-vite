/** 游戏逻辑坐标和对应的画布像素倍率。留白不会平移画布或触点原点。 */
export interface MiniGameViewport {
  width: number
  height: number
  pixelRatio: number
  topInset: number
  bottomInset: number
  leftInset?: number
  rightInset?: number
}

/** 微信窗口尺寸和原始屏幕数据；旧宿主可省略扩展字段。 */
export interface MiniGameWindowInfo {
  windowWidth: number
  windowHeight: number
  pixelRatio: number
  screenWidth?: number
  screenHeight?: number
  statusBarHeight?: number
  screenTop?: number
  safeArea?: {
    top: number
    bottom: number
    left?: number
    right?: number
    width?: number
    height?: number
  }
  foldState?: string
}

/** 微信胶囊按钮的屏幕坐标；只提供底边的宿主仍可使用默认布局。 */
export interface MiniGameMenuButtonRect {
  bottom: number
  top?: number
  left?: number
  right?: number
  width?: number
  height?: number
}

/** 布局覆盖项。留白使用窗口逻辑像素，不含 DPR 和游戏缩放。 */
export interface MiniGameLayout {
  /** 一个游戏单位在窗口内占用的逻辑像素。 */
  scale?: number
  /** 窗口到画布的像素倍率；省略时使用 maxPixelRatio 的默认规则。 */
  pixelRatio?: number
  topInset?: number
  bottomInset?: number
  leftInset?: number
  rightInset?: number
}

type ReadonlyWindowInfo = Readonly<Omit<MiniGameWindowInfo, 'safeArea'>> & {
  readonly safeArea?: Readonly<NonNullable<MiniGameWindowInfo['safeArea']>>
}

/** 按宿主数据计算布局。省略的字段沿用默认值；不要修改宿主快照。 */
export type ResolveMiniGameLayout = (window: ReadonlyWindowInfo, menuButton: Readonly<MiniGameMenuButtonRect> | undefined) => MiniGameLayout | void

interface WindowLayout extends MiniGameViewport {
  scale: number
}

function readOverride(value: number | undefined, name: keyof MiniGameLayout, positive: boolean): number | undefined {
  if (value !== undefined && (!Number.isFinite(value) || value < 0 || (positive && value === 0))) {
    throw new RangeError(`Mini-game layout ${name} must be ${positive ? 'positive' : 'non-negative'} and finite`)
  }
  return value
}

export function readGameLayout(
  info: MiniGameWindowInfo,
  menuButton: MiniGameMenuButtonRect | undefined,
  minContentHeight: number,
  maxPixelRatio: number,
  resolveLayout?: ResolveMiniGameLayout,
): WindowLayout {
  const custom = resolveLayout?.(info, menuButton)
  const { windowWidth: width, windowHeight: height, screenWidth, screenHeight, screenTop = 0, safeArea } = info
  const topInset = readOverride(custom?.topInset, 'topInset', false)
    ?? Math.max(44, (safeArea?.top ?? info.statusBarHeight ?? 0) - screenTop, (menuButton?.bottom ?? 0) - screenTop + 8)
  const bottomInset = readOverride(custom?.bottomInset, 'bottomInset', false)
    ?? Math.max(12, screenTop + height - (safeArea?.bottom ?? screenTop + height))
  const pixelRatio = readOverride(custom?.pixelRatio, 'pixelRatio', true) ?? Math.min(info.pixelRatio, maxPixelRatio)
  const scale = readOverride(custom?.scale, 'scale', true) ?? Math.min(1, Math.max(1, height - topInset - bottomInset) / minContentHeight)
  let leftInset = readOverride(custom?.leftInset, 'leftInset', false)
  let rightInset = readOverride(custom?.rightInset, 'rightInset', false)
  const left = safeArea?.left
  const right = safeArea?.right
  // 窗口横向占满屏幕时才知道它的 X 原点；越出当前屏幕的竖屏安全区不能用于横屏。
  if (safeArea && width === screenWidth && Number.isFinite(width) && screenHeight !== undefined && Number.isFinite(screenHeight)
    && left !== undefined && right !== undefined && left >= 0 && right > left && right <= width
    && safeArea.top >= 0 && safeArea.bottom > safeArea.top && safeArea.bottom <= screenHeight) {
    leftInset ??= left > 0 ? left : undefined
    rightInset ??= right < width ? width - right : undefined
  }
  const layout: WindowLayout = { width, height, pixelRatio, topInset, bottomInset, scale }
  if (leftInset !== undefined) {
    layout.leftInset = leftInset
  }
  if (rightInset !== undefined) {
    layout.rightInset = rightInset
  }
  return layout
}

/** 画布像素倍率不参与坐标和控件布局的比较。 */
export function sameGameInputLayout(previous: WindowLayout, next: WindowLayout): boolean {
  return previous.width === next.width && previous.height === next.height && previous.scale === next.scale
    && previous.topInset === next.topInset && previous.bottomInset === next.bottomInset
    && previous.leftInset === next.leftInset && previous.rightInset === next.rightInset
}

export function toGameViewport({ width, height, pixelRatio, topInset, bottomInset, leftInset, rightInset, scale }: WindowLayout, validate: boolean): MiniGameViewport {
  const view: MiniGameViewport = { width: width / scale, height: height / scale, pixelRatio: pixelRatio * scale, topInset: topInset / scale, bottomInset: bottomInset / scale }
  if (leftInset !== undefined) {
    view.leftInset = leftInset / scale
  }
  if (rightInset !== undefined) {
    view.rightInset = rightInset / scale
  }
  if (validate && (
    !(view.width > 0 && view.height > 0 && view.pixelRatio > 0)
    || !Number.isFinite(view.width * view.pixelRatio) || !Number.isFinite(view.height * view.pixelRatio)
    || !Number.isFinite(view.topInset) || !Number.isFinite(view.bottomInset)
    || !Number.isFinite(view.leftInset ?? 0) || !Number.isFinite(view.rightInset ?? 0)
  )) {
    throw new RangeError('Mini-game layout produces invalid viewport coordinates or pixelRatio')
  }
  return view
}
