import type { Image2D } from '../2d'
import { sourceImageHeight, sourceImageWidth } from '../imageSize'

export interface MeshTexture {
  image: Image2D
  handle: WebGLTexture
  references: number
}

export function assertTextureImage(image: Image2D): void {
  if (!(sourceImageWidth(image) > 0 && sourceImageHeight(image) > 0)) {
    throw new RangeError('WebGL mesh textures require a decoded, non-empty image')
  }
}

function uploadTexture(gl: WebGLRenderingContext, image: Image2D, filter: number, isLost?: () => boolean): WebGLTexture {
  assertTextureImage(image)
  const handle = gl.createTexture()
  if (!handle) {
    throw new Error('Could not create WebGL mesh texture')
  }
  try {
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, handle)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image as TexImageSource)
    // 不生成 mipmap，WebGL1 也可直接读取非二次幂原生图片。
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    const error = gl.getError()
    if (error !== gl.NO_ERROR) {
      throw new Error(`Could not upload WebGL mesh texture (0x${error.toString(16)})`)
    }
    return handle
  }
  catch (error) {
    if (!isLost?.()) {
      gl.deleteTexture(handle)
    }
    throw error
  }
}

export function createTextureStore(gl: WebGLRenderingContext, filter: number, isLost?: () => boolean) {
  const textures = new Map<Image2D, MeshTexture>()
  return {
    acquire(image: Image2D) {
      const cached = textures.get(image)
      if (cached) {
        cached.references++
        return cached
      }
      const texture: MeshTexture = { image, handle: uploadTexture(gl, image, filter, isLost), references: 1 }
      textures.set(image, texture)
      return texture
    },
    release(texture: MeshTexture) {
      if (--texture.references === 0) {
        textures.delete(texture.image)
        if (!isLost?.()) {
          gl.deleteTexture(texture.handle)
        }
      }
    },
  }
}
