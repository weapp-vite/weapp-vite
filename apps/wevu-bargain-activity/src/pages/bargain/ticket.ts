import type { Camera3D, Scene3D } from '@wevu/graphics/3d'

export const ticketCamera: Camera3D = { position: [0, 0.35, 5.4], target: [0, 0, 0] }
const faceShade = [1, 0.73, 0.76, 0.81, 0.93, 0.64]
const colors = [0xE1F78C, 0xC8EF76, 0xA8E778, 0x80D889, 0x60CA95]

/** 五片价签网格依次被切飞；终局留下翻转后的立体奖章。 */
export function mountTicket(scene: Scene3D) {
  const medal = scene.box({ color: 0xEDFA9C, size: [1, 1, 0.32], faceShade })
  const pieces = colors.map(color => scene.box({ color, size: [2.35, 0.46, 0.28], faceShade }))

  return (count: number, phase: number) => {
    const settled = count === pieces.length
    const hit = phase < 1 && count > 0 ? 1 - phase : 0
    const tilt = Math.sin(phase * Math.PI) * hit
    for (const [index, mesh] of pieces.entries()) {
      const flying = index === count - 1 && hit > 0
      mesh.visible = index >= count || flying
      if (!mesh.visible) {
        continue
      }
      const direction = index % 2 ? -1 : 1
      mesh.position[0] = flying ? direction * phase * 3.3 : -tilt * 0.34
      mesh.position[1] = (2 - index) * 0.51 + (flying ? 1.9 * phase - 1.1 * phase * phase : 0)
      mesh.position[2] = flying ? phase * 0.5 : 0
      mesh.rotation[0] = flying ? phase * 4 : -0.10 - tilt * 0.38
      mesh.rotation[1] = flying ? direction * phase * 4 : -0.32 + tilt * 0.95
      mesh.rotation[2] = flying ? direction * phase * 3 : -0.12 - tilt * 0.19
    }
    medal.visible = settled
    if (settled) {
      medal.scale[0] = medal.scale[1] = 0.65 + 0.6 * Math.sin(phase * Math.PI / 2)
      medal.position[1] = 0.12 * Math.sin(phase * Math.PI)
      medal.rotation[0] = -0.24
      medal.rotation[1] = phase * 2 * Math.PI - 0.32
      medal.rotation[2] = Math.PI / 4
    }
  }
}
