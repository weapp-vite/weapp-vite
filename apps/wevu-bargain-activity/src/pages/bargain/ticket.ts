import type { Camera3D } from '@wevu/graphics/3d'
import type { CanvasSurface } from './surface'
import { createBoxGeometry, createRenderer3D } from '@wevu/graphics/3d'

const camera: Camera3D = { position: [0, 0.35, 5.4], target: [0, 0, 0] }
const faceShade = [1, 0.73, 0.76, 0.81, 0.93, 0.64]
const colors = [0xE1F78C, 0xC8EF76, 0xA8E778, 0x80D889, 0x60CA95]

function vertices(color: number) {
  const data = createBoxGeometry()
  for (let index = 0; index < data.length; index += 6) {
    const shade = faceShade[Math.floor(index / 36)] ?? 1
    data[index + 3] = (color >> 16) / 255 * shade
    data[index + 4] = ((color >> 8) & 255) / 255 * shade
    data[index + 5] = (color & 255) / 255 * shade
  }
  return data
}

/** 五片价签网格依次被切飞；终局留下翻转后的立体奖章。 */
export function mountTicket({ node, width, height, pixelRatio }: CanvasSurface) {
  const renderer = createRenderer3D(node)
  try {
    renderer.resize(width, height, pixelRatio)
    const pieces = colors.map((color) => {
      const mesh = renderer.createMesh(vertices(color))
      mesh.scale = [2.35, 0.46, 0.28]
      return mesh
    })
    const medal = renderer.createMesh(vertices(0xEDFA9C))
    medal.scale[2] = 0.32
    const scene = [medal]
    return {
      draw(count: number, phase: number) {
        const settled = count === pieces.length
        const hit = phase < 1 && count > 0 ? 1 - phase : 0
        const tilt = Math.sin(phase * Math.PI) * hit
        scene.length = 0
        for (const [index, mesh] of pieces.entries()) {
          const flying = index === count - 1 && hit > 0
          if (index < count && !flying) {
            continue
          }
          const direction = index % 2 ? -1 : 1
          mesh.position[0] = flying ? direction * phase * 3.3 : -tilt * 0.34
          mesh.position[1] = (2 - index) * 0.51 + (flying ? 1.9 * phase - 1.1 * phase * phase : 0)
          mesh.position[2] = flying ? phase * 0.5 : 0
          mesh.rotation[0] = flying ? phase * 4 : -0.10 - tilt * 0.38
          mesh.rotation[1] = flying ? direction * phase * 4 : -0.32 + tilt * 0.95
          mesh.rotation[2] = flying ? direction * phase * 3 : -0.12 - tilt * 0.19
          scene.push(mesh)
        }
        if (settled) {
          const grow = 0.65 + 0.6 * Math.sin(phase * Math.PI / 2)
          medal.scale[0] = medal.scale[1] = grow
          medal.position[1] = 0.12 * Math.sin(phase * Math.PI)
          medal.rotation[0] = -0.24
          medal.rotation[1] = phase * 2 * Math.PI - 0.32
          medal.rotation[2] = Math.PI / 4
          scene.unshift(medal)
        }
        renderer.render(scene, camera)
      },
      dispose() {
        renderer.dispose()
      },
    }
  }
  catch (error) {
    renderer.dispose()
    throw error
  }
}
