import type { Image2D } from '../2d'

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
  /** 已加载的原生图片；赋值 undefined 恢复顶点色。自定义网格需要在创建时提供 UV。 */
  texture?: Image2D
  dispose: () => void
}

/** 以原点为中心的盒子及其初始变换。 */
export interface Box3DOptions {
  /** 0xRRGGBB 颜色；不指定时保留默认的六面配色。 */
  color?: number
  /** 沿 X、Y、Z 轴的尺寸，默认各为 1。 */
  size?: Readonly<XYZ>
  position?: Readonly<XYZ>
  rotation?: Readonly<XYZ>
  /** 按 +Z、-Z、+X、-X、+Y、-Y 排列的亮度系数，缺省面为 1。 */
  faceShade?: readonly number[]
  /** 同一张图片铺满各面；RGB 乘以面颜色，忽略图片透明度。 */
  texture?: Image2D
}

/** 自定义网格的可选纹理数据，与 XYZRGB 顶点数据分开。 */
export interface Mesh3DOptions {
  /** 每个顶点一组归一化 U、V；(0, 0) 对应原图左上角，超出边缘的坐标取边缘颜色。 */
  uvs: Float32Array
  /** 已加载的原生图片；RGB 乘以顶点颜色，忽略图片透明度。 */
  texture?: Image2D
}

/** 以画布左上角为原点的逻辑像素坐标。 */
export interface ScreenPoint3D {
  x: number
  y: number
}

/** 独占 WebGL1 上下文的同步渲染器。 */
export interface Renderer3D {
  resize: (width: number, height: number, pixelRatio?: number) => void
  /** 上传 XYZRGB 三角形顶点，可独立传入 UV 和原生图片。 */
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
  pickBox: <T extends Mesh3D>(x: number, y: number, boxes: readonly T[], camera?: Camera3D) => T | undefined
  render: (meshes: readonly Mesh3D[], camera?: Camera3D) => void
  dispose: () => void
}

/** 创建场景时使用的透视相机。 */
export interface Scene3DOptions {
  camera?: Camera3D
}

/** 持有已登记的网格及其渲染资源。 */
export interface Scene3D {
  /** 创建盒子并登记到场景；销毁盒子时自动从场景移除。 */
  box: (options?: Box3DOptions) => Mesh3D
  resize: Renderer3D['resize']
  /** 按登记顺序绘制可见网格。 */
  render: () => void
  /** 使用场景相机将世界坐标投影到画布。 */
  project: (point: Readonly<XYZ>, out?: ScreenPoint3D) => ScreenPoint3D | null
  /** 返回射线上最近的可见盒子；坐标使用画布逻辑像素。 */
  pick: (x: number, y: number) => Mesh3D | undefined
  dispose: () => void
}
