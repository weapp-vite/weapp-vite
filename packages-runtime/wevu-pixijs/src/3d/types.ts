import type { Image2D } from '../2d'
import type { SpriteFrame2D } from '../2d/spriteFrame'
import type { ImageScaleMode } from '../canvas'

type XYZ = [number, number, number]

/** 透视相机，默认从 [0, 0, 5] 看向原点。 */
export interface Camera3D {
  position?: Readonly<XYZ>
  target?: Readonly<XYZ>
}

/** 可变换的三角网格。旋转单位为弧度，依次绕 X、Y、Z 轴。 */
export interface Mesh3D {
  position: XYZ
  rotation: XYZ
  scale: XYZ
  /** 是否在渲染时绘制此网格，默认为 true。 */
  visible: boolean
  /** 网格整体不透明度，未设置为 1，非正值或 NaN 不绘制或拾取。 */
  alpha?: number | undefined
  /** 已加载的原生图片；赋值 undefined 恢复顶点色。自定义网格需要在创建时提供 UV。 */
  texture?: Image2D
  dispose: () => void
}

/** 可切换图集帧或整张图片的平面。 */
export interface Plane3D extends Mesh3D {
  /** 省略帧时显示整图；省略纹理时使用当前图片，传 null 恢复顶点色。不主动请求重绘。 */
  setFrame: (frame?: SpriteFrame2D, texture?: Image2D | null) => void
}

/** 以原点为中心的盒子及其初始变换。 */
export interface Box3DOptions {
  /** 0xRRGGBB 颜色；不指定时保留默认的六面配色。 */
  color?: number
  /** 沿 X、Y、Z 轴的尺寸，默认各为 1。 */
  size?: Readonly<XYZ>
  position?: Readonly<XYZ>
  rotation?: Readonly<XYZ>
  /** 初始不透明度；可通过网格的 alpha 调整。 */
  alpha?: number | undefined
  /** 按 +Z、-Z、+X、-X、+Y、-Y 排列的亮度系数，缺省面为 1。 */
  faceShade?: readonly number[]
  /** 同一张图片铺满各面，RGB 乘以面颜色。 */
  texture?: Image2D
  /** 贴图 alpha 小于此阈值的像素不绘制；取值 0–1，默认 0（不裁切）。 */
  alphaCutoff?: number
}

/** 位于局部 XY 平面、以原点为中心的双面矩形。 */
export type Plane3DOptions = {
  /** 世界单位尺寸，分别默认为 1；换图不会改变尺寸。 */
  width?: number
  height?: number
  /** 与图片相乘的 0xRRGGBB 顶点色，默认白色。 */
  color?: number
  position?: Readonly<XYZ>
  rotation?: Readonly<XYZ>
  /** 初始不透明度，默认 1。 */
  alpha?: number | undefined
  /** 低于此贴图 alpha 的像素不绘制；取值 0–1，默认 0（不裁切）。 */
  alphaCutoff?: number
} & (
  | {
    /** 已解码的图片；省略时绘制顶点色，也可加载后再赋给网格。 */
    texture?: Image2D
    frame?: undefined
  }
  | {
    /** 已解码的图集；换图须保持源图像素尺寸和图集布局。 */
    texture: Image2D
    /** 从图集取出的帧；打包旋转与裁边由渲染器处理。 */
    frame: SpriteFrame2D
  }
)

/** 自定义网格的材质选项；纯顶点色网格不需要纹理坐标。 */
export type Mesh3DOptions = {
  /** 初始不透明度，默认 1。 */
  alpha?: number | undefined
} & (
  | {
    /** 每个顶点一组归一化 U、V；(0, 0) 对应原图左上角，超出边缘的坐标取边缘颜色。 */
    uvs: Float32Array
    /** 已加载的原生图片，RGB 乘以顶点颜色。 */
    texture?: Image2D
    /** 贴图 alpha 小于此阈值的像素不绘制；取值 0–1，默认 0（不裁切）。 */
    alphaCutoff?: number
  }
  | { uvs?: undefined, texture?: undefined, alphaCutoff?: undefined }
)

/** 以画布左上角为原点的逻辑像素坐标。 */
export interface ScreenPoint3D {
  x: number
  y: number
}

/** 调用方提供的盒体命中结果；未命中时保留原值。 */
export interface BoxHit3D {
  /** 命中的世界坐标，使用此处提供的向量，不创建新数组。 */
  readonly point: XYZ
  /** 沿相机前向轴的深度，不是相机到命中点的直线距离。 */
  depth: number
}

/** 世界空间中的无限平面；法线无需预先归一化。 */
export interface WorldPlane3D {
  readonly point: Readonly<XYZ>
  readonly normal: Readonly<XYZ>
}

export interface ContextRecovery3DOptions {
  /** 替换默认 Canvas 监听并返回解绑函数。每次实际恢复通知一次；丢失通知可选，若发出则必须随后通知恢复。 */
  subscribe?: (onLost: () => void, onRestored: () => void) => () => void
  /** 收到宿主恢复事件时调用；按需渲染的场景可用它请求下一帧。 */
  onRestored?: () => void
}

export interface Renderer3DOptions {
  /** 开启后保留顶点及 UV 快照；宿主恢复同一个 WebGL 上下文时在下一次渲染中重建 GPU 资源。 */
  contextRecovery?: boolean | ContextRecovery3DOptions
  /** 半透明网格默认按传入顺序；可按网格原点的相机深度从远到近排列。 */
  transparentSort?: 'input' | 'back-to-front' | undefined
  /** 所有网格纹理的缩放采样，默认使用线性插值。 */
  scaleMode?: ImageScaleMode
}

/** 屏幕投影拾取的可选设置。 */
export interface PickProjectedOptions {
  camera?: Camera3D
  /** 仅接收距离小于该半径的对象，单位为逻辑像素；默认不设上限。 */
  radius?: number
}

interface TargetPickProjectedOptions<T> extends PickProjectedOptions {
  /** 可进一步缩小单个候选的半径。undefined 只使用全局半径；零、负数或 NaN 跳过候选。 */
  radiusOf?: (candidate: T) => number | undefined
}

/** 独占 WebGL1 上下文的同步渲染器。 */
export interface Renderer3D {
  /** 轮询无事件宿主时，返回是否已恢复上下文且下一帧需要重建资源。 */
  readonly needsContextRecovery: boolean
  resize: (width: number, height: number, pixelRatio?: number) => void
  /** 上传 XYZRGB 三角形顶点；可直接指定透明度，使用贴图时须提供每个顶点的 UV。 */
  createMesh: (vertices: Float32Array, options?: Mesh3DOptions) => Mesh3D
  /** 创建盒子网格并复制提供的初始变换。 */
  createBox: (options?: Box3DOptions) => Mesh3D
  /** 将世界坐标投影到画布；不在相机前方时返回 null，不改写 out。 */
  project: (point: Readonly<XYZ>, camera?: Camera3D, out?: ScreenPoint3D) => ScreenPoint3D | null
  /**
   * 在调用方指定的候选列表里拾取最近的盒子；坐标使用画布逻辑像素。
   * 忽略隐藏、已销毁、其他渲染器的网格及自定义几何；同深度时保留列表中第一个。
   * 盒子的三个轴都需非零尺寸；平面可使用有厚度、但不参与绘制的代理盒子。
   */
  pickBox: <T extends Mesh3D>(x: number, y: number, boxes: readonly T[], camera?: Camera3D, out?: BoxHit3D) => T | undefined
  render: (meshes: readonly Mesh3D[], camera?: Camera3D) => void
  dispose: () => void
}

/** `createRenderer3D` 返回的 Canvas 渲染器，包含独立于网格的坐标拾取。 */
export interface CanvasRenderer3D extends Renderer3D {
  /** 创建已具备 UV 的矩形，可用 render() 和其他网格一起绘制。 */
  createPlane: (options?: Plane3DOptions) => Plane3D
  /** 为所有引用此源图的网格上传新像素，不重建网格或请求重绘。源图像素尺寸必须不变；无活跃纹理或上下文丢失时返回 false。 */
  updateTexture: (image: Image2D) => boolean
  /** 逻辑屏幕坐标反投影到平面，只接受近远裁剪面之间的交点。未命中时返回 null，不改写 out。 */
  unprojectToPlane: (x: number, y: number, plane: WorldPlane3D, camera?: Camera3D, out?: XYZ) => XYZ | null
  /** 在相机前方的锚点中选择屏幕上最近的候选，同距保留第一个。锚点函数返回 undefined 跳过该候选。不检查网格遮挡。 */
  pickProjected: <T>(x: number, y: number, candidates: readonly T[], pointOf: (candidate: T) => Readonly<XYZ> | undefined, options?: TargetPickProjectedOptions<T>) => T | undefined
}

/** 创建场景时使用的相机与渲染器选项。 */
export interface Scene3DOptions extends Renderer3DOptions {
  camera?: Camera3D
}

/** 持有已登记的网格及其渲染资源。 */
export interface Scene3D {
  /** 创建盒子并登记到场景；销毁盒子时自动从场景移除。 */
  box: (options?: Box3DOptions) => Mesh3D
  /** 创建矩形并登记到场景；它不参加盒子拾取。 */
  plane: (options?: Plane3DOptions) => Plane3D
  /** 为本场景中的共享动态纹理上传新像素。 */
  updateTexture: CanvasRenderer3D['updateTexture']
  resize: Renderer3D['resize']
  /** 先绘制不透明网格，再按 transparentSort 选定的规则绘制半透明网格。 */
  render: () => void
  /** 使用场景相机将世界坐标投影到画布。 */
  project: (point: Readonly<XYZ>, out?: ScreenPoint3D) => ScreenPoint3D | null
  /** 使用场景相机把逻辑屏幕坐标反投影到平面。 */
  unprojectToPlane: (x: number, y: number, plane: WorldPlane3D, out?: XYZ) => XYZ | null
  /** 返回射线上最近的可见盒子；坐标使用画布逻辑像素。 */
  pick: (x: number, y: number, out?: BoxHit3D) => Mesh3D | undefined
  dispose: () => void
}
