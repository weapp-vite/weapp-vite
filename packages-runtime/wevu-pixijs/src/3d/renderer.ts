import type { Image2D } from '../2d'
import type { CanvasTarget } from '../canvas'
import type { BoxRay } from './boxPicking'
import type { MeshProgram } from './program'
import type { MeshTexture } from './textures'
import type { Box3DOptions, Camera3D, Mesh3D, Mesh3DOptions, Renderer3D } from './types'
import { resizeCanvas } from '../canvas'
import { intersectBox } from './boxPicking'
import { buildBoxGeometry, createBoxUVs, FLOATS_PER_VERTEX } from './geometry'
import { multiplyLeft, projectPoint, writeBoxRay, writeModel, writeViewProjection } from './matrices'
import { COLOR_ATTRIBUTE, createMeshProgram, POSITION_ATTRIBUTE, UV_ATTRIBUTE } from './program'
import { createTextureStore } from './textures'

type GL = WebGLRenderingContext

interface MeshBuffer {
  buffer: WebGLBuffer
  vertexCount: number
  isBox: boolean
  uvs?: WebGLBuffer
  texture?: MeshTexture
}

interface RendererState {
  canvas: CanvasTarget
  gl: GL
  program: MeshProgram
  texturedProgram?: MeshProgram
  textures?: ReturnType<typeof createTextureStore>
  boxUVs?: WebGLBuffer
  buffers: Map<Mesh3D, MeshBuffer>
  viewProjection: Float32Array
  transform: Float32Array
  pickRay?: BoxRay
  width?: number
  height?: number
  boxVertices?: Float32Array
}

const activeContexts = new WeakSet<GL>()
const STRIDE = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT
const COLOR_OFFSET = 3 * Float32Array.BYTES_PER_ELEMENT

function createState(canvas: CanvasTarget): RendererState {
  const context = canvas.getContext('webgl')
  if (!context) {
    throw new Error('Canvas does not provide a WebGL1 context')
  }
  const gl = context as GL
  if (activeContexts.has(gl)) {
    throw new Error('WebGL context already has a live 3D renderer')
  }
  if (!gl.getContextAttributes()?.depth) {
    throw new Error('WebGL context must have a depth buffer')
  }

  activeContexts.add(gl)
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.disable(gl.SCISSOR_TEST)
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.STENCIL_TEST)
    gl.colorMask(true, true, true, true)
    gl.depthRange(0, 1)
    return {
      canvas,
      gl,
      buffers: new Map(),
      viewProjection: new Float32Array(16),
      transform: new Float32Array(16),
      program: createMeshProgram(gl),
    }
  }
  catch (error) {
    activeContexts.delete(gl)
    throw error
  }
}

function uploadVertices(gl: GL, vertices: Float32Array): WebGLBuffer {
  const buffer = gl.createBuffer()
  if (!buffer) {
    throw new Error('Could not create WebGL mesh buffer')
  }

  try {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    const error = gl.getError()
    if (error !== gl.NO_ERROR) {
      throw new Error(`Could not upload WebGL mesh vertices (0x${error.toString(16)})`)
    }
    return buffer
  }
  catch (error) {
    gl.deleteBuffer(buffer)
    throw error
  }
}

function assignTexture(live: RendererState, data: MeshBuffer, image: Image2D | undefined, isBox: boolean): void {
  const previous = data.texture
  if (previous?.image === image) {
    return
  }
  if (image) {
    if (isBox) {
      live.boxUVs ??= uploadVertices(live.gl, createBoxUVs())
    }
    else if (!data.uvs) {
      throw new Error('Mesh textures require UV coordinates')
    }
    live.texturedProgram ??= createMeshProgram(live.gl, true)
  }
  // 先上传新图片；上传失败时原有纹理仍可绘制。
  data.texture = image ? (live.textures ??= createTextureStore(live.gl)).acquire(image) : undefined
  if (previous) {
    live.textures!.release(previous)
  }
}

function disposeMesh(live: RendererState, data: MeshBuffer): void {
  live.gl.deleteBuffer(data.buffer)
  if (data.uvs) {
    live.gl.deleteBuffer(data.uvs)
  }
  if (data.texture) {
    live.textures!.release(data.texture)
    data.texture = undefined
  }
}

/** 在支持深度缓冲的画布上创建同步 WebGL1 渲染器。 */
export function createRenderer3D(canvas: CanvasTarget): Renderer3D {
  let state: RendererState | undefined = createState(canvas)

  function requireLive(): RendererState {
    if (!state) {
      throw new Error('3D renderer has been disposed')
    }
    return state
  }

  function releaseMesh(mesh: Mesh3D): void {
    const data = state?.buffers.get(mesh)
    if (state && data) {
      state.buffers.delete(mesh)
      disposeMesh(state, data)
    }
  }

  function registerMesh(live: RendererState, vertices: Float32Array, options?: Mesh3DOptions, box?: Box3DOptions): Mesh3D {
    const { gl, buffers } = live
    const position = box?.position
    const rotation = box?.rotation
    const size = box?.size
    const isBox = box !== undefined
    const data: MeshBuffer = { buffer: uploadVertices(gl, vertices), vertexCount: vertices.length / FLOATS_PER_VERTEX, isBox }
    const mesh: Mesh3D = {
      position: position ? [...position] : [0, 0, 0],
      rotation: rotation ? [...rotation] : [0, 0, 0],
      scale: size ? [...size] : [1, 1, 1],
      visible: true,
      get texture() {
        return data.texture?.image
      },
      set texture(image) {
        const current = requireLive()
        if (!current.buffers.has(mesh)) {
          throw new Error('Mesh has been disposed')
        }
        assignTexture(current, data, image, isBox)
      },
      dispose: () => releaseMesh(mesh),
    }
    try {
      if (options) {
        data.uvs = uploadVertices(gl, options.uvs)
      }
      const image = box?.texture ?? options?.texture
      if (image) {
        assignTexture(live, data, image, isBox)
      }
      buffers.set(mesh, data)
      return mesh
    }
    catch (error) {
      disposeMesh(live, data)
      throw error
    }
  }

  return {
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

      if (options && options.uvs.length !== vertices.length / FLOATS_PER_VERTEX * 2) {
        throw new RangeError('Mesh UVs must contain one UV pair per vertex')
      }
      return registerMesh(live, vertices, options)
    },
    createBox(options = {}) {
      const live = requireLive()
      live.boxVertices = buildBoxGeometry(0.5, options.color, options.faceShade, live.boxVertices)
      return registerMesh(live, live.boxVertices, undefined, options)
    },
    project(point, camera, out) {
      const live = requireLive()
      const { canvas } = live
      const width = live.width ?? canvas.width
      const height = live.height ?? canvas.height
      return width > 0 && height > 0 ? projectPoint(live.viewProjection, width, height, point, camera, out) : null
    },
    pickBox<T extends Mesh3D>(x: number, y: number, boxes: readonly T[], camera?: Camera3D) {
      const live = requireLive()
      const { canvas, buffers, viewProjection, transform } = live
      const width = live.width ?? canvas.width
      const height = live.height ?? canvas.height
      if (!boxes.length || !(x >= 0 && x < width && y >= 0 && y < height)) {
        return undefined
      }
      let ray: BoxRay | undefined
      let closest = Infinity
      let result: T | undefined
      for (const mesh of boxes) {
        if (!buffers.get(mesh)?.isBox || !mesh.visible) {
          continue
        }
        if (!ray) {
          ray = live.pickRay ??= { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, near: 0, far: 0 }
          writeBoxRay(ray, viewProjection, width, height, x, y, camera)
          closest = ray.far
        }
        const depth = intersectBox(ray, mesh, transform, closest)
        if (depth < closest) {
          closest = depth
          result = mesh
        }
      }
      return result
    },
    render(meshes, camera) {
      const live = requireLive()
      const { canvas, gl, program, buffers, viewProjection, transform } = live
      const count = meshes.length
      let hasVisibleMesh = false
      // Reject invalid mesh lists before clearing the framebuffer or drawing anything.
      for (let i = 0; i < count; i++) {
        const mesh = meshes[i]
        if (!buffers.has(mesh)) {
          throw new Error('Mesh does not belong to this renderer or has been disposed')
        }
        hasVisibleMesh = hasVisibleMesh || mesh.visible
      }

      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl
      const hasDraws = hasVisibleMesh && width > 0 && height > 0
      if (hasDraws) {
        writeViewProjection(viewProjection, (live.width ?? canvas.width) / (live.height ?? canvas.height), camera)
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
      let boundProgram: MeshProgram | undefined
      let boundTexture: WebGLTexture | undefined
      for (let i = 0; i < count; i++) {
        const mesh = meshes[i]
        if (!mesh.visible) {
          continue
        }
        const { buffer, vertexCount, uvs, texture } = buffers.get(mesh)!
        const nextProgram = texture ? live.texturedProgram! : program
        if (boundProgram !== nextProgram) {
          gl.useProgram(nextProgram.handle)
          if (texture) {
            gl.enableVertexAttribArray(UV_ATTRIBUTE)
          }
          else if (live.texturedProgram) {
            gl.disableVertexAttribArray(UV_ATTRIBUTE)
          }
          boundProgram = nextProgram
        }
        if (texture) {
          if (boundTexture !== texture.handle) {
            gl.activeTexture(gl.TEXTURE0)
            gl.bindTexture(gl.TEXTURE_2D, texture.handle)
            boundTexture = texture.handle
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, uvs ?? live.boxUVs!)
          gl.vertexAttribPointer(UV_ATTRIBUTE, 2, gl.FLOAT, false, 0, 0)
        }
        writeModel(transform, mesh)
        multiplyLeft(transform, viewProjection)
        gl.uniformMatrix4fv(nextProgram.matrix, false, transform)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.vertexAttribPointer(POSITION_ATTRIBUTE, 3, gl.FLOAT, false, STRIDE, 0)
        gl.vertexAttribPointer(COLOR_ATTRIBUTE, 3, gl.FLOAT, false, STRIDE, COLOR_OFFSET)
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount)
      }
    },
    dispose() {
      if (!state) {
        return
      }
      const live = state
      const { gl, program, texturedProgram, boxUVs, buffers } = live
      state = undefined
      const current = gl.getParameter(gl.CURRENT_PROGRAM)
      if (current === program.handle || (texturedProgram && current === texturedProgram.handle)) {
        gl.disableVertexAttribArray(POSITION_ATTRIBUTE)
        gl.disableVertexAttribArray(COLOR_ATTRIBUTE)
        if (texturedProgram) {
          gl.disableVertexAttribArray(UV_ATTRIBUTE)
        }
        gl.useProgram(null)
      }
      for (const data of buffers.values()) {
        disposeMesh(live, data)
      }
      buffers.clear()
      if (boxUVs) {
        gl.deleteBuffer(boxUVs)
      }
      if (texturedProgram) {
        gl.deleteProgram(texturedProgram.handle)
      }
      gl.deleteProgram(program.handle)
      activeContexts.delete(gl)
    },
  }
}
