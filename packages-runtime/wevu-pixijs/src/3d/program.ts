const VERTEX_SOURCE = `
attribute vec3 aPosition;
attribute vec3 aColor;
uniform mat4 uModelViewProjection;
varying mediump vec3 vColor;

void main() {
  vColor = aColor;
  gl_Position = uModelViewProjection * vec4(aPosition, 1.0);
}
`

const FRAGMENT_SOURCE = `
precision mediump float;
varying mediump vec3 vColor;

void main() {
  gl_FragColor = vec4(vColor, 1.0);
}
`

export interface MeshProgram {
  handle: WebGLProgram
  position: number
  color: number
  matrix: WebGLUniformLocation
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const stage = type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'
  const shader = gl.createShader(type)
  if (!shader) {
    throw new Error(`Could not create ${stage} shader`)
  }

  try {
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader)
      throw new Error(`Could not compile ${stage} shader${log ? `: ${log}` : ''}`)
    }
    return shader
  }
  catch (error) {
    gl.deleteShader(shader)
    throw error
  }
}

export function createMeshProgram(gl: WebGLRenderingContext): MeshProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SOURCE)
  let fragment: WebGLShader | null = null
  let handle: WebGLProgram | null = null
  try {
    fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SOURCE)
    handle = gl.createProgram()
    if (!handle) {
      throw new Error('Could not create WebGL program')
    }

    gl.attachShader(handle, vertex)
    gl.attachShader(handle, fragment)
    gl.linkProgram(handle)
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(handle)
      throw new Error(`Could not link WebGL program${log ? `: ${log}` : ''}`)
    }

    const position = gl.getAttribLocation(handle, 'aPosition')
    const color = gl.getAttribLocation(handle, 'aColor')
    const matrix = gl.getUniformLocation(handle, 'uModelViewProjection')
    if (position < 0 || color < 0 || matrix === null) {
      throw new Error('Could not locate WebGL mesh shader attributes and uniform')
    }

    gl.detachShader(handle, vertex)
    gl.detachShader(handle, fragment)
    return { handle, position, color, matrix }
  }
  catch (error) {
    if (handle) {
      gl.deleteProgram(handle)
    }
    throw error
  }
  finally {
    gl.deleteShader(vertex)
    if (fragment) {
      gl.deleteShader(fragment)
    }
  }
}
