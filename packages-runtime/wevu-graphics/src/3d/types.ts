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
  dispose: () => void
}

/** 独占 WebGL1 上下文的同步渲染器。 */
export interface Renderer3D {
  resize: (width: number, height: number, pixelRatio?: number) => void
  /** 上传三角形顶点。每个顶点依次包含 X、Y、Z、R、G、B。 */
  createMesh: (vertices: Float32Array) => Mesh3D
  render: (meshes: readonly Mesh3D[], camera?: Camera3D) => void
  dispose: () => void
}
