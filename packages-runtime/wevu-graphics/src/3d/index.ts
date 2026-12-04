import type { CanvasTarget } from '../canvas'
import type { MeshProgram } from './program'
import type { Mesh3D, Renderer3D } from './types'
import { resizeCanvas } from '../canvas'
import { FLOATS_PER_VERTEX } from './geometry'
import { multiplyLeft, writeModel, writeViewProjection } from './matrices'
import { createMeshProgram } from './program'

export { createBoxGeometry } from './geometry'
export type { Camera3D, Mesh3D, Renderer3D } from './types'

type GL = WebGLRenderingContext

interface MeshBuffer {
  buffer: WebGLBuffer
  vertexCount: number
}

interface RendererState {
  canvas: CanvasTarget
  gl: GL
  program: MeshProgram
  buffers: Map<Mesh3D, MeshBuffer>
  viewProjection: Float32Array
  transform: Float32Array
  aspect?: number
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
      state.gl.deleteBuffer(data.buffer)
    }
  }

  return {
    resize(width, height, pixelRatio) {
      const live = requireLive()
      resizeCanvas(live.canvas, width, height, pixelRatio)
      live.aspect = width / height
    },
    createMesh(vertices) {
      const { gl, buffers } = requireLive()
      if (vertices.length === 0 || vertices.length % (3 * FLOATS_PER_VERTEX) !== 0) {
        throw new RangeError('Mesh vertices must contain complete XYZRGB triangles (18 floats each)')
      }

      const mesh: Mesh3D = {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        dispose: () => releaseMesh(mesh),
      }
      const buffer = uploadVertices(gl, vertices)
      buffers.set(mesh, { buffer, vertexCount: vertices.length / FLOATS_PER_VERTEX })
      return mesh
    },
    render(meshes, camera) {
      const { canvas, gl, program, buffers, viewProjection, transform, aspect } = requireLive()
      const count = meshes.length
      // Reject invalid mesh lists before clearing the framebuffer or drawing anything.
      for (let i = 0; i < count; i++) {
        if (!buffers.has(meshes[i])) {
          throw new Error('Mesh does not belong to this renderer or has been disposed')
        }
      }

      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl
      const hasDraws = count > 0 && width > 0 && height > 0
      if (hasDraws) {
        writeViewProjection(viewProjection, aspect ?? canvas.width / canvas.height, camera)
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
      gl.useProgram(program.handle)
      gl.enableVertexAttribArray(program.position)
      gl.enableVertexAttribArray(program.color)
      for (let i = 0; i < count; i++) {
        const mesh = meshes[i]
        const { buffer, vertexCount } = buffers.get(mesh)!
        writeModel(transform, mesh)
        multiplyLeft(transform, viewProjection)
        gl.uniformMatrix4fv(program.matrix, false, transform)
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.vertexAttribPointer(program.position, 3, gl.FLOAT, false, STRIDE, 0)
        gl.vertexAttribPointer(program.color, 3, gl.FLOAT, false, STRIDE, COLOR_OFFSET)
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount)
      }
    },
    dispose() {
      if (!state) {
        return
      }
      const { gl, program, buffers } = state
      state = undefined
      if (gl.getParameter(gl.CURRENT_PROGRAM) === program.handle) {
        gl.disableVertexAttribArray(program.position)
        gl.disableVertexAttribArray(program.color)
        gl.useProgram(null)
      }
      for (const { buffer } of buffers.values()) {
        gl.deleteBuffer(buffer)
      }
      buffers.clear()
      gl.deleteProgram(program.handle)
      activeContexts.delete(gl)
    },
  }
}
