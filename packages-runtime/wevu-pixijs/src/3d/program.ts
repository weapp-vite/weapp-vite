export const POSITION_ATTRIBUTE = 0
export const COLOR_ATTRIBUTE = 1
export const UV_ATTRIBUTE = 2

const VERTEX_SOURCE = `
attribute vec3 aPosition;
attribute vec3 aColor;
uniform mat4 uModelViewProjection;
varying mediump vec3 vColor;
#ifdef TEXTURED
attribute vec2 aUV;
varying mediump vec2 vUV;
#endif

void main() {
  vColor = aColor;
  #ifdef TEXTURED
  vUV = aUV;
  #endif
  gl_Position = uModelViewProjection * vec4(aPosition, 1.0);
}
`

const FRAGMENT_SOURCE = `
precision mediump float;
varying mediump vec3 vColor;
uniform float uMeshAlpha;
#ifdef TEXTURED
varying mediump vec2 vUV;
uniform sampler2D uTexture;
#ifdef CUTOUT
uniform float uAlphaCutoff;
#endif
#endif

void main() {
  #ifdef TEXTURED
  vec4 texel = texture2D(uTexture, vUV);
  #ifdef CUTOUT
  if (texel.a < uAlphaCutoff) {
    discard;
  }
  #endif
  vec3 color = vColor * texel.rgb;
  #else
  vec3 color = vColor;
  #endif
  gl_FragColor = vec4(color * uMeshAlpha, uMeshAlpha);
}
`

export interface MeshProgram {
  handle: WebGLProgram
  matrix: WebGLUniformLocation
  cutoff?: WebGLUniformLocation
  alpha: WebGLUniformLocation
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string, isLost?: () => boolean): WebGLShader {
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
    if (!isLost?.()) {
      gl.deleteShader(shader)
    }
    throw error
  }
}

export function createMeshProgram(gl: WebGLRenderingContext, material: 'solid' | 'textured' | 'cutout', isLost?: () => boolean): MeshProgram {
  const textured = material !== 'solid'
  const define = material === 'cutout' ? '#define TEXTURED\n#define CUTOUT\n' : (textured ? '#define TEXTURED\n' : '')
  const vertex = compileShader(gl, gl.VERTEX_SHADER, define + VERTEX_SOURCE, isLost)
  let fragment: WebGLShader | null = null
  let handle: WebGLProgram | null = null
  try {
    fragment = compileShader(gl, gl.FRAGMENT_SHADER, define + FRAGMENT_SOURCE, isLost)
    handle = gl.createProgram()
    if (!handle) {
      throw new Error('Could not create WebGL program')
    }

    gl.attachShader(handle, vertex)
    gl.attachShader(handle, fragment)
    gl.bindAttribLocation(handle, POSITION_ATTRIBUTE, 'aPosition')
    gl.bindAttribLocation(handle, COLOR_ATTRIBUTE, 'aColor')
    if (textured) {
      gl.bindAttribLocation(handle, UV_ATTRIBUTE, 'aUV')
    }
    gl.linkProgram(handle)
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(handle)
      throw new Error(`Could not link WebGL program${log ? `: ${log}` : ''}`)
    }

    const matrix = gl.getUniformLocation(handle, 'uModelViewProjection')
    if (matrix === null) {
      throw new Error('Could not locate WebGL mesh transform uniform')
    }
    const alpha = gl.getUniformLocation(handle, 'uMeshAlpha')
    if (alpha === null) {
      throw new Error('Could not locate WebGL mesh alpha uniform')
    }
    const cutoff = material === 'cutout' ? gl.getUniformLocation(handle, 'uAlphaCutoff') : undefined
    if (cutoff === null) {
      throw new Error('Could not locate WebGL texture alpha cutoff uniform')
    }

    gl.detachShader(handle, vertex)
    gl.detachShader(handle, fragment)
    return { handle, matrix, alpha, cutoff }
  }
  catch (error) {
    if (handle && !isLost?.()) {
      gl.deleteProgram(handle)
    }
    throw error
  }
  finally {
    if (!isLost?.()) {
      gl.deleteShader(vertex)
    }
    if (fragment && !isLost?.()) {
      gl.deleteShader(fragment)
    }
  }
}
