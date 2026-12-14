import type { Image2D } from '../2d'
import type { SpriteFrame2D } from '../2d/spriteFrame'
import type { CanvasTarget } from '../canvas'
import type { PlaneImageSize } from './geometry'
import type { ProjectionPickingScratch, ScreenRay } from './matrices'
import type { MeshProgram } from './program'
import type { MeshTexture } from './textures'
import type { Box3DOptions, BoxHit3D, Camera3D, CanvasRenderer3D, Mesh3D, Plane3D, Plane3DOptions, Renderer3DOptions } from './types'
import { resizeCanvas } from '../canvas'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'
import { intersectBox } from './boxPicking'
import { watchCanvasContext } from './contextRecovery'
import { buildBoxGeometry, createBoxUVs, FLOATS_PER_VERTEX, PLANE_GEOMETRY_FLOATS, PLANE_VERTEX_FLOATS, writePlaneGeometry } from './geometry'
import { multiplyLeft, pickProjectedPoint, projectPoint, writeModel, writeScreenRay, writeViewProjection } from './matrices'
import { intersectScreenPlane } from './planeProjection'
import { COLOR_ATTRIBUTE, createMeshProgram, POSITION_ATTRIBUTE, UV_ATTRIBUTE } from './program'
import { assertTextureImage, createTextureStore } from './textures'

type GL = WebGLRenderingContext
type MeshKind = 'mesh' | 'box' | 'plane'
type MeshSetup = Omit<Plane3DOptions, 'color' | 'frame'> & Pick<Box3DOptions, 'size'> & { uvs?: Float32Array }

interface MeshBuffer {
  buffer?: WebGLBuffer
  vertexCount: number
  kind: MeshKind
  alphaCutoff: number
  uvs?: WebGLBuffer
  texture?: MeshTexture
  image?: Image2D
  frameImageSize?: PlaneImageSize
  source?: { vertices: Float32Array, uvs?: Float32Array }
}

interface RendererState {
  canvas: CanvasTarget
  gl: GL
  supportsMeshAlpha: boolean
  textureFilter: number
  isLost?: () => boolean
  program?: MeshProgram
  texturedProgram?: MeshProgram
  cutoutProgram?: MeshProgram
  textures?: ReturnType<typeof createTextureStore>
  boxUVs?: WebGLBuffer
  buffers: Map<Mesh3D, MeshBuffer>
  viewProjection: Float32Array
  transform: Float32Array
  // CPU 求交不沿用上传到 GPU 的单精度矩阵，避免平行和裁剪边界偏移。
  rayProjection?: Float64Array
  pickRay?: ScreenRay
  planeRay?: ScreenRay
  projectedPick?: ProjectionPickingScratch
  width?: number
  height?: number
  boxVertices?: Float32Array
  planeVertices?: Float32Array
}

const activeContexts = new WeakSet<GL>()
const STRIDE = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT
const COLOR_OFFSET = 3 * Float32Array.BYTES_PER_ELEMENT

function initializeContext(gl: GL, isLost?: () => boolean): MeshProgram {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.disable(gl.SCISSOR_TEST)
  gl.disable(gl.BLEND)
  gl.disable(gl.CULL_FACE)
  gl.disable(gl.STENCIL_TEST)
  gl.colorMask(true, true, true, true)
  gl.depthRange(0, 1)
  return createMeshProgram(gl, 'solid', isLost)
}

function createState(canvas: CanvasTarget, scaleMode: Renderer3DOptions['scaleMode'], waitingForHost?: () => boolean): RendererState {
  const context = canvas.getContext('webgl')
  if (!context) {
    throw new Error('Canvas does not provide a WebGL1 context')
  }
  const gl = context as GL
  if (activeContexts.has(gl)) {
    throw new Error('WebGL context already has a live 3D renderer')
  }
  const attributes = gl.getContextAttributes()
  if (!attributes?.depth) {
    throw new Error('WebGL context must have a depth buffer')
  }

  const isLost = waitingForHost && (() => waitingForHost() || gl.isContextLost?.() === true)
  activeContexts.add(gl)
  try {
    return {
      canvas,
      gl,
      supportsMeshAlpha: attributes.alpha === false || attributes.premultipliedAlpha !== false,
      textureFilter: scaleMode === 'nearest' ? gl.NEAREST : gl.LINEAR,
      isLost,
      buffers: new Map(),
      viewProjection: new Float32Array(16),
      transform: new Float32Array(16),
      program: initializeContext(gl, isLost),
    }
  }
  catch (error) {
    activeContexts.delete(gl)
    throw error
  }
}

function uploadVertices(gl: WebGLRenderingContext, vertices: Float32Array, isLost?: () => boolean, usage: GLenum = gl.STATIC_DRAW): WebGLBuffer {
  const buffer = gl.createBuffer()
  if (!buffer) {
    throw new Error('Could not create WebGL mesh buffer')
  }

  try {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, usage)
    const error = gl.getError()
    if (error !== gl.NO_ERROR) {
      throw new Error(`Could not upload WebGL mesh vertices (0x${error.toString(16)})`)
    }
    return buffer
  }
  catch (error) {
    if (!isLost?.()) {
      gl.deleteBuffer(buffer)
    }
    throw error
  }
}

function retainMeshTexture(live: RendererState, data: MeshBuffer, image: Image2D): MeshTexture {
  if (data.kind === 'box') {
    live.boxUVs ??= uploadVertices(live.gl, createBoxUVs(), live.isLost)
  }
  else if (data.kind === 'mesh' && !data.uvs) {
    throw new Error('Mesh textures require UV coordinates')
  }
  if (data.alphaCutoff > 0) {
    live.cutoutProgram ??= createMeshProgram(live.gl, 'cutout', live.isLost)
  }
  else {
    live.texturedProgram ??= createMeshProgram(live.gl, 'textured', live.isLost)
  }
  return (live.textures ??= createTextureStore(live.gl, live.textureFilter, live.isLost)).acquire(image)
}

function replaceMeshTexture(live: RendererState, data: MeshBuffer, texture: MeshTexture | undefined): void {
  const previous = data.texture
  data.texture = texture
  if (previous) {
    live.textures!.release(previous)
  }
}

function assignTexture(live: RendererState, data: MeshBuffer, image: Image2D | undefined): void {
  if (data.texture?.image !== image) {
    // 先上传新图片；上传失败时原有纹理仍可绘制。
    replaceMeshTexture(live, data, image && retainMeshTexture(live, data, image))
  }
}

function uploadPlaneFrame(live: RendererState, buffer: WebGLBuffer, vertices: Float32Array): void {
  const { gl } = live
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices)
  const error = gl.getError()
  if (error !== gl.NO_ERROR) {
    throw new Error(`Could not change WebGL plane frame (0x${error.toString(16)})`)
  }
}

function uploadMesh(live: RendererState, data: MeshBuffer, vertices: Float32Array, uvs?: Float32Array): void {
  data.buffer = uploadVertices(live.gl, vertices, live.isLost, data.kind === 'plane' ? live.gl.DYNAMIC_DRAW : undefined)
  if (uvs) {
    data.uvs = uploadVertices(live.gl, uvs, live.isLost)
  }
  if (data.image) {
    assignTexture(live, data, data.image)
  }
}

function forgetMeshGpu(data: MeshBuffer): void {
  data.buffer = undefined
  data.uvs = undefined
  data.texture = undefined
}

function disposeMeshGpu(live: RendererState, data: MeshBuffer): void {
  if (data.buffer && !live.isLost?.()) {
    live.gl.deleteBuffer(data.buffer)
  }
  if (data.uvs && !live.isLost?.()) {
    live.gl.deleteBuffer(data.uvs)
  }
  if (data.texture) {
    live.textures!.release(data.texture)
  }
  forgetMeshGpu(data)
}

function forgetGpu(live: RendererState): void {
  live.program = undefined
  live.texturedProgram = undefined
  live.cutoutProgram = undefined
  live.boxUVs = undefined
  live.textures = undefined
  for (const data of live.buffers.values()) {
    forgetMeshGpu(data)
  }
}

function forgetInvalidGpu(live: RendererState): boolean {
  // 上下文恢复后，原来的 program 与缓冲、纹理句柄一起失效。
  // 只检查一个句柄即可识别整批资源是否仍可用。
  if (live.isLost && live.program && !live.gl.isProgram(live.program.handle)) {
    forgetGpu(live)
    return true
  }
  return false
}

function disposeGpu(live: RendererState): void {
  const { gl, program, texturedProgram, cutoutProgram, boxUVs, buffers } = live
  if (!program) {
    return
  }
  const current = gl.getParameter(gl.CURRENT_PROGRAM)
  if (current === program.handle || (texturedProgram && current === texturedProgram.handle) || (cutoutProgram && current === cutoutProgram.handle)) {
    gl.disableVertexAttribArray(POSITION_ATTRIBUTE)
    gl.disableVertexAttribArray(COLOR_ATTRIBUTE)
    if (texturedProgram || cutoutProgram) {
      gl.disableVertexAttribArray(UV_ATTRIBUTE)
    }
    gl.useProgram(null)
  }
  for (const data of buffers.values()) {
    disposeMeshGpu(live, data)
  }
  if (boxUVs && !live.isLost?.()) {
    gl.deleteBuffer(boxUVs)
  }
  if (texturedProgram && !live.isLost?.()) {
    gl.deleteProgram(texturedProgram.handle)
  }
  if (cutoutProgram && !live.isLost?.()) {
    gl.deleteProgram(cutoutProgram.handle)
  }
  if (!live.isLost?.()) {
    gl.deleteProgram(program.handle)
  }
}

function meshAlpha(mesh: Mesh3D): number {
  return mesh.visible ? Math.min(1, mesh.alpha ?? 1) : 0
}

function createDepthOrder() {
  const order: number[] = []
  const depths: number[] = []
  const axis = new Float64Array(3)
  const compare = (a: number, b: number) => depths[b]! - depths[a]! || a - b
  function sort(meshes: readonly Mesh3D[]): readonly number[] {
    const dx = axis[0]!
    const dy = axis[1]!
    const dz = axis[2]!
    depths.length = meshes.length
    let count = 0
    let previous = Infinity
    let needsSort = false
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i]!
      const alpha = meshAlpha(mesh)
      if (alpha > 0 && alpha < 1) {
        const position = mesh.position
        const key = dx * position[0] + dy * position[1] + dz * position[2]
        const depth = Number.isNaN(key) ? -Infinity : key
        order[count++] = i
        depths[i] = depth
        needsSort ||= depth > previous
        previous = depth
      }
    }
    order.length = count
    if (needsSort) {
      order.sort(compare)
    }
    return order
  }
  return { axis, sort }
}

function drawMeshPass(live: RendererState, meshes: readonly Mesh3D[], transparent: boolean, order?: readonly number[]): void {
  const { gl, buffers, program, texturedProgram, cutoutProgram, viewProjection, transform, boxUVs } = live
  let boundProgram: MeshProgram | undefined
  let boundTexture: WebGLTexture | undefined
  let boundAlpha = 0
  let boundCutoff = 0
  for (let i = 0, count = order?.length ?? meshes.length; i < count; i++) {
    const mesh = meshes[order ? order[i]! : i]!
    const alpha = meshAlpha(mesh)
    if (!(alpha > 0) || (alpha < 1) !== transparent) {
      continue
    }
    const { buffer, vertexCount, uvs, texture, alphaCutoff, kind } = buffers.get(mesh)!
    const nextProgram = texture ? (alphaCutoff > 0 ? cutoutProgram! : texturedProgram!) : program!
    if (boundProgram !== nextProgram) {
      gl.useProgram(nextProgram.handle)
      if (texture) {
        gl.enableVertexAttribArray(UV_ATTRIBUTE)
      }
      else if (texturedProgram || cutoutProgram) {
        gl.disableVertexAttribArray(UV_ATTRIBUTE)
      }
      boundProgram = nextProgram
      boundAlpha = 0
    }
    if (alpha !== boundAlpha) {
      gl.uniform1f(nextProgram.alpha, alpha)
      boundAlpha = alpha
    }
    if (texture) {
      if (nextProgram.cutoff && alphaCutoff !== boundCutoff) {
        gl.uniform1f(nextProgram.cutoff, alphaCutoff)
        boundCutoff = alphaCutoff
      }
      if (boundTexture !== texture.handle) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, texture.handle)
        boundTexture = texture.handle
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, kind === 'plane' ? buffer! : (uvs ?? boxUVs!))
      const uvOffset = kind === 'plane' ? PLANE_VERTEX_FLOATS * Float32Array.BYTES_PER_ELEMENT : 0
      gl.vertexAttribPointer(UV_ATTRIBUTE, 2, gl.FLOAT, false, 0, uvOffset)
    }
    writeModel(transform, mesh)
    multiplyLeft(transform, viewProjection)
    gl.uniformMatrix4fv(nextProgram.matrix, false, transform)
    if (kind !== 'plane' || !texture) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer!)
    }
    gl.vertexAttribPointer(POSITION_ATTRIBUTE, 3, gl.FLOAT, false, STRIDE, 0)
    gl.vertexAttribPointer(COLOR_ATTRIBUTE, 3, gl.FLOAT, false, STRIDE, COLOR_OFFSET)
    gl.drawArrays(gl.TRIANGLES, 0, vertexCount)
  }
}

/** 在支持深度缓冲的画布上创建同步 WebGL1 渲染器。 */
export function createRenderer3D(canvas: CanvasTarget, options?: Renderer3DOptions): CanvasRenderer3D {
  const recovery = options?.contextRecovery
  const lifecycle = typeof recovery === 'object' ? recovery : undefined
  const sortTransparent = options?.transparentSort === 'back-to-front'
  let transparentOrder: ReturnType<typeof createDepthOrder> | undefined
  let waitingForHost = false
  let state: RendererState | undefined = createState(canvas, options?.scaleMode, recovery ? () => waitingForHost : undefined)
  let detachRecovery: (() => void) | undefined

  function requireLive(): RendererState {
    if (!state) {
      throw new Error('3D renderer has been disposed')
    }
    return state
  }

  function observeContextLoss(live: RendererState): boolean {
    if (!live.isLost?.()) {
      return false
    }
    if (live.program) {
      forgetGpu(live)
    }
    return true
  }

  function isTextureContextLost(live: RendererState): boolean {
    return recovery ? observeContextLoss(live) : live.gl.isContextLost?.() === true
  }

  function isContextReady(live: RendererState, checkProgram = !detachRecovery): boolean {
    if (observeContextLoss(live)) {
      return false
    }
    if (checkProgram) {
      forgetInvalidGpu(live)
    }
    return true
  }

  function restoreGpu(live: RendererState, meshes: readonly Mesh3D[]): boolean {
    try {
      live.program ??= initializeContext(live.gl, live.isLost)
      // 尚未请求绘制的网格保留其 CPU 数据，不阻塞当前场景。
      for (const mesh of meshes) {
        if (meshAlpha(mesh) > 0) {
          const data = live.buffers.get(mesh)!
          if (!data.buffer) {
            const source = data.source!
            uploadMesh(live, data, source.vertices, source.uvs)
          }
        }
      }
      if (observeContextLoss(live)) {
        return false
      }
      return true
    }
    catch (error) {
      const lost = live.isLost?.()
      try {
        if (!lost) {
          disposeGpu(live)
        }
      }
      finally {
        forgetGpu(live)
      }
      if (!lost) {
        throw error
      }
      return false
    }
  }

  function releaseMesh(mesh: Mesh3D): void {
    const data = state?.buffers.get(mesh)
    if (state && data) {
      const canReleaseGpu = isContextReady(state, true) && state.program !== undefined
      state.buffers.delete(mesh)
      if (canReleaseGpu) {
        disposeMeshGpu(state, data)
      }
      data.source = undefined
      data.image = undefined
    }
  }

  function registerMesh(live: RendererState, kind: MeshKind, vertices: Float32Array, options?: MeshSetup, frameImageSize?: PlaneImageSize): Mesh3D {
    const { buffers } = live
    const placement = kind === 'mesh' ? undefined : options
    const position = placement?.position
    const rotation = placement?.rotation
    const size = kind === 'box' ? placement?.size : undefined
    const uvs = kind === 'mesh' ? options?.uvs : undefined
    const alphaCutoff = options?.alphaCutoff ?? 0
    if (!Number.isFinite(alphaCutoff) || alphaCutoff < 0 || alphaCutoff > 1) {
      throw new RangeError('Mesh alphaCutoff must be between 0 and 1')
    }
    const data: MeshBuffer = {
      vertexCount: (kind === 'plane' ? PLANE_VERTEX_FLOATS : vertices.length) / FLOATS_PER_VERTEX,
      kind,
      alphaCutoff,
      image: options?.texture,
      frameImageSize,
    }
    if (data.image) {
      assertTextureImage(data.image)
    }
    if (recovery) {
      data.source = { vertices: vertices.slice(), uvs: uvs?.slice() }
    }
    const mesh: Mesh3D = {
      position: position ? [...position] : [0, 0, 0],
      rotation: rotation ? [...rotation] : [0, 0, 0],
      scale: size ? [...size] : kind === 'plane' ? [options?.width ?? 1, options?.height ?? 1, 1] : [1, 1, 1],
      visible: true,
      get texture() {
        return data.image
      },
      set texture(image) {
        const current = requireLive()
        if (!current.buffers.has(mesh)) {
          throw new Error('Mesh has been disposed')
        }
        if (image && kind === 'mesh' && !data.uvs && !data.source?.uvs) {
          throw new Error('Mesh textures require UV coordinates')
        }
        if (image && image !== data.image) {
          assertTextureImage(image)
          const size = data.frameImageSize
          if (size && (size[0] !== sourceImageWidth(image) || size[1] !== sourceImageHeight(image))) {
            throw new RangeError('A replacement plane atlas must have the same source dimensions')
          }
        }
        if (isContextReady(current) && current.program && data.buffer) {
          try {
            assignTexture(current, data, image)
          }
          catch (error) {
            if (!current.isLost?.()) {
              throw error
            }
            forgetGpu(current)
          }
        }
        data.image = image
      },
      dispose: () => releaseMesh(mesh),
    }
    const alpha = options?.alpha
    if (alpha !== undefined) {
      mesh.alpha = alpha
    }
    try {
      if (isContextReady(live) && live.program) {
        uploadMesh(live, data, vertices, uvs)
      }
    }
    catch (error) {
      if (!live.isLost?.()) {
        disposeMeshGpu(live, data)
        throw error
      }
      forgetGpu(live)
      forgetMeshGpu(data)
    }
    buffers.set(mesh, data)
    return mesh
  }

  function setPlaneFrame(plane: Plane3D, color: number | undefined, frame: SpriteFrame2D | undefined, texture: Image2D | null | undefined) {
    const live = requireLive()
    const data = live.buffers.get(plane)
    if (!data) {
      throw new Error('Mesh has been disposed')
    }
    const image = texture === null ? undefined : texture ?? data.image
    const imageChanged = image !== data.image
    const vertices = frame || data.frameImageSize ? live.planeVertices! : undefined
    if (!vertices && !imageChanged) {
      return
    }
    if (imageChanged && image) {
      assertTextureImage(image)
    }
    const frameImageSize = vertices && writePlaneGeometry(vertices, color, image, frame, data.frameImageSize)
    if (isContextReady(live) && data.buffer) {
      let next: MeshTexture | undefined
      try {
        // 验证和上传新图片成功后才更新几何；同一图集不重复上传。
        if (imageChanged && image) {
          next = retainMeshTexture(live, data, image)
        }
        if (vertices) {
          uploadPlaneFrame(live, data.buffer, vertices)
        }
      }
      catch (error) {
        if (!live.isLost?.()) {
          if (next) {
            live.textures!.release(next)
          }
          throw error
        }
        forgetGpu(live)
      }
      if (imageChanged && data.buffer) {
        replaceMeshTexture(live, data, next)
      }
    }
    data.image = image
    data.frameImageSize = frameImageSize
    if (vertices) {
      data.source?.vertices.set(vertices)
    }
  }

  const renderer: CanvasRenderer3D = {
    get needsContextRecovery() {
      const live = requireLive()
      return !!recovery && isContextReady(live) && !live.program
    },
    resize(width, height, pixelRatio) {
      const live = requireLive()
      resizeCanvas(live.canvas, width, height, pixelRatio)
      live.width = width
      live.height = height
    },
    createMesh(vertices, options) {
      const live = requireLive()
      if (vertices.length === 0 || vertices.length % (3 * FLOATS_PER_VERTEX) !== 0) {
        throw new RangeError('Mesh vertices must contain complete XYZRGB triangles (18 floats each)')
      }

      const uvs = options?.uvs
      if (!uvs && options?.texture) {
        throw new Error('Mesh textures require UV coordinates')
      }
      if (!uvs && options?.alphaCutoff !== undefined) {
        throw new Error('Mesh alphaCutoff requires UV coordinates')
      }
      if (uvs && uvs.length !== vertices.length / FLOATS_PER_VERTEX * 2) {
        throw new RangeError('Mesh UVs must contain one UV pair per vertex')
      }
      return registerMesh(live, 'mesh', vertices, options)
    },
    createBox(options = {}) {
      const live = requireLive()
      live.boxVertices = buildBoxGeometry(0.5, options.color, options.faceShade, live.boxVertices)
      return registerMesh(live, 'box', live.boxVertices, options)
    },
    createPlane(options = {}) {
      const live = requireLive()
      const width = Math.fround(options.width ?? 1)
      const height = Math.fround(options.height ?? 1)
      if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) {
        throw new RangeError('Plane width and height must be positive, finite Float32 values')
      }
      const vertices = live.planeVertices ??= new Float32Array(PLANE_GEOMETRY_FLOATS)
      const color = options.color
      const frameImageSize = writePlaneGeometry(vertices, color, options.texture, options.frame)
      const plane = registerMesh(live, 'plane', vertices, options, frameImageSize) as Plane3D
      plane.setFrame = (frame, texture) => setPlaneFrame(plane, color, frame, texture)
      return plane
    },
    updateTexture(image) {
      const live = requireLive()
      if (!live.textures || !isContextReady(live) || (!recovery && isTextureContextLost(live))) {
        return false
      }
      try {
        return (live.textures?.update(image) ?? false) && !isTextureContextLost(live)
      }
      catch (error) {
        if (!isTextureContextLost(live)) {
          throw error
        }
        // 启用恢复时从网格保留的源图重新上传最新像素。
        return false
      }
    },
    project(point, camera, out) {
      const live = requireLive()
      const { canvas } = live
      const width = live.width ?? canvas.width
      const height = live.height ?? canvas.height
      return width > 0 && height > 0 ? projectPoint(live.viewProjection, width, height, point, camera, out) : null
    },
    unprojectToPlane(x, y, plane, camera, out) {
      const live = requireLive()
      const { canvas } = live
      const width = live.width ?? canvas.width
      const height = live.height ?? canvas.height
      if (!(width > 0 && height > 0) || !Number.isFinite(x) || !Number.isFinite(y)) {
        return null
      }
      const projection = live.rayProjection ??= new Float64Array(16)
      const ray = live.planeRay = writeScreenRay(live.planeRay, projection, width, height, x, y, camera)
      return intersectScreenPlane(ray, plane, out)
    },
    pickProjected(x, y, candidates, pointOf, options) {
      const live = requireLive()
      const width = live.width ?? live.canvas.width
      const height = live.height ?? live.canvas.height
      const radius = options?.radius ?? Infinity
      if (!(width > 0 && height > 0 && radius > 0) || !candidates.length || !Number.isFinite(x) || !Number.isFinite(y)) {
        return undefined
      }
      // 抽取锚点时允许调用其他拾取或投影；不让嵌套查询覆盖当前矩阵。
      const scratch = live.projectedPick ?? { matrix: new Float32Array(16), screen: { x: 0, y: 0 } }
      live.projectedPick = undefined
      try {
        return pickProjectedPoint(scratch, width, height, x, y, candidates, pointOf, radius, options?.camera, options?.radiusOf)
      }
      finally {
        live.projectedPick = scratch
      }
    },
    pickBox<T extends Mesh3D>(x: number, y: number, boxes: readonly T[], camera?: Camera3D, out?: BoxHit3D) {
      const live = requireLive()
      const { canvas, buffers, transform } = live
      const width = live.width ?? canvas.width
      const height = live.height ?? canvas.height
      if (!boxes.length || !(x >= 0 && x < width && y >= 0 && y < height)) {
        return undefined
      }
      let ray: ScreenRay | undefined
      let closest = Infinity
      let result: T | undefined
      for (const mesh of boxes) {
        if (buffers.get(mesh)?.kind !== 'box' || !(meshAlpha(mesh) > 0)) {
          continue
        }
        if (!ray) {
          const projection = live.rayProjection ??= new Float64Array(16)
          ray = live.pickRay = writeScreenRay(live.pickRay, projection, width, height, x, y, camera)
          closest = ray.far
        }
        const depth = intersectBox(ray, mesh, transform, closest)
        if (depth < closest) {
          closest = depth
          result = mesh
        }
      }
      if (out && result && ray) {
        // 先读取射线；调用方的 out 访问器可能在同一个渲染器上再次拾取。
        const worldX = ray.x + closest * ray.dx
        const worldY = ray.y + closest * ray.dy
        const worldZ = ray.z + closest * ray.dz
        const { point } = out
        point[0] = worldX
        point[1] = worldY
        point[2] = worldZ
        out.depth = closest
      }
      return result
    },
    render(meshes, camera) {
      const live = requireLive()
      const { canvas, gl, buffers, viewProjection } = live
      const lost = recovery && !isContextReady(live)
      let hasOpaque = false
      let transparentCount = 0
      let needsUpload = !live.program
      // Reject invalid mesh lists before clearing the framebuffer or drawing anything.
      for (let i = 0, count = meshes.length; i < count; i++) {
        const mesh = meshes[i]!
        const data = buffers.get(mesh)
        if (!data) {
          throw new Error('Mesh does not belong to this renderer or has been disposed')
        }
        const alpha = meshAlpha(mesh)
        if (alpha > 0) {
          if (alpha === 1) {
            hasOpaque = true
          }
          else {
            transparentCount++
          }
          needsUpload ||= !!recovery && !data.buffer
        }
      }
      if (transparentCount > 0 && !live.supportsMeshAlpha) {
        throw new Error('Translucent meshes require a premultiplied WebGL canvas when its alpha channel is enabled')
      }
      const hasVisibleMesh = hasOpaque || transparentCount > 0

      if (recovery && (lost || (needsUpload && !restoreGpu(live, meshes)))) {
        const width = live.width ?? canvas.width
        const height = live.height ?? canvas.height
        if (hasVisibleMesh && width > 0 && height > 0) {
          writeViewProjection(viewProjection, width / height, camera)
        }
        return
      }
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl
      const hasDraws = hasVisibleMesh && width > 0 && height > 0
      const depthOrder = hasDraws && sortTransparent && transparentCount > 1
        ? (transparentOrder ??= createDepthOrder())
        : undefined
      if (hasDraws) {
        writeViewProjection(viewProjection, (live.width ?? canvas.width) / (live.height ?? canvas.height), camera, depthOrder?.axis)
      }
      gl.viewport(0, 0, width, height)
      gl.depthMask(true)
      gl.clearDepth(1)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      if (!hasDraws) {
        return
      }

      gl.enable(gl.DEPTH_TEST)
      gl.depthFunc(gl.LESS)
      gl.enableVertexAttribArray(POSITION_ATTRIBUTE)
      gl.enableVertexAttribArray(COLOR_ATTRIBUTE)
      if (hasOpaque) {
        drawMeshPass(live, meshes, false)
      }
      if (transparentCount > 0) {
        const order = depthOrder?.sort(meshes)
        try {
          gl.enable(gl.BLEND)
          gl.blendEquation(gl.FUNC_ADD)
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          gl.depthMask(false)
          drawMeshPass(live, meshes, true, order)
        }
        finally {
          gl.depthMask(true)
          gl.disable(gl.BLEND)
        }
      }
    },
    dispose() {
      if (!state) {
        return
      }
      const live = state
      state = undefined
      transparentOrder = undefined
      const detach = detachRecovery
      detachRecovery = undefined
      try {
        detach?.()
      }
      finally {
        try {
          if (!live.isLost?.() && !forgetInvalidGpu(live)) {
            disposeGpu(live)
          }
        }
        finally {
          forgetGpu(live)
          for (const data of live.buffers.values()) {
            data.source = undefined
            data.image = undefined
          }
          live.buffers.clear()
          activeContexts.delete(live.gl)
        }
      }
    },
  }
  if (recovery) {
    const onLost = () => {
      if (state) {
        waitingForHost = true
        forgetGpu(state)
      }
    }
    const onRestored = () => {
      if (state) {
        waitingForHost = false
        forgetInvalidGpu(state)
        lifecycle?.onRestored?.()
      }
    }
    try {
      detachRecovery = lifecycle?.subscribe
        ? lifecycle.subscribe(onLost, onRestored)
        : watchCanvasContext(canvas, onLost, onRestored)
    }
    catch (error) {
      try {
        renderer.dispose()
      }
      catch {
        // 保留订阅失败的原始异常。
      }
      throw error
    }
  }
  return renderer
}
