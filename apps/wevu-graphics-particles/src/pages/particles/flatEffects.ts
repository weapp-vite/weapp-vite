import type { SceneSize } from '@wevu/pixijs'
import type { Container2D } from '@wevu/pixijs/2d'
import { createCubicBezierEasing, createVectorKeyframeTrack } from '@wevu/pixijs'

export type FlatEffect = 'campfire' | 'burst'

const count = 128
const smokeCount = 42
const flame = ['#fff4b5', '#ffc65b', '#ff944d', '#f3633e', '#ffdbc5']
const sparks = ['#fff9d2', '#ffd362', '#ff9266', '#fc7ca8', '#ba9bff', '#6ce9e0']
const burstHalo = createVectorKeyframeTrack([
  { at: 0, value: [6, 0] },
  { at: 0.13, value: [24, 0.24], ease: createCubicBezierEasing(1 / 3, 2 / 3, 2 / 3, 1) },
  { at: 0.58, value: [84, 0] },
])

/** 示例共用一组绘制节点，切换效果或重新发射时不创建粒子。 */
export function createFlatEffects(stage: Container2D) {
  const hearth = stage.group({ visible: false })
  hearth.rect({ x: -33, y: 9, width: 66, height: 7, color: '#482f37', alpha: 0.9 })
  hearth.rect({ x: -26, y: 5, width: 52, height: 5, color: '#9e5336', rotation: -0.13 })
  hearth.rect({ x: -20, y: 0, width: 45, height: 5, color: '#d2844d', rotation: 0.2 })
  const halo = stage.rect({ width: 1, height: 1, color: '#ffc96a', visible: false, pickable: false })
  const haloState: [number, number] = [0, 0]
  // 保持粒子的原有绘制顺序，只让后半组在篝火模式中叠加增亮。
  const smokeLayer = stage.group({ pickable: false })
  const lightLayer = stage.group({ pickable: false })
  const particles = Array.from({ length: count }, (_, i) => {
    const layer = i < smokeCount ? smokeLayer : lightLayer
    return {
      head: layer.rect({ width: 1, height: 1, color: '#fff4b5', visible: false }),
      tail: layer.rect({ width: 1, height: 1, color: '#fff4b5', visible: false }),
      seed: ((i * 137 + 41) % 251) / 251,
      offset: ((i * 73) % count) / count,
      angle: i * 2.399963,
      size: 1.65 + ((i * 13) % 31) / 15,
    }
  })
  let width = 0
  let height = 0
  let scale = 1
  let originX = 0.5
  let originY = 0.53

  return {
    resize(size: SceneSize) {
      width = size.width
      height = size.height
      scale = Math.min(width, height) / 310
      hearth.x = width / 2
      hearth.y = height * 0.82
      hearth.scaleX = hearth.scaleY = scale
    },
    aim(x: number, y: number) {
      originX = Math.max(0.1, Math.min(0.9, x / width))
      originY = Math.max(0.15, Math.min(0.85, y / height))
    },
    resetAim() {
      originX = 0.5
      originY = 0.53
    },
    paint(effect: FlatEffect | undefined, phase: number) {
      hearth.visible = effect === 'campfire'
      lightLayer.blendMode = effect === 'campfire' ? 'lighter' : undefined
      if (effect === 'burst') {
        const [radius, alpha] = burstHalo(phase, haloState)
        halo.visible = alpha > 0
        if (halo.visible) {
          const span = radius * scale
          halo.x = width * originX - span
          halo.y = height * originY - span
          halo.width = halo.height = span * 2
          halo.cornerRadius = span
          halo.alpha = alpha
        }
      }
      else {
        halo.visible = false
      }
      for (let i = 0; i < particles.length; i++) {
        const { head, tail, seed, offset, angle, size } = particles[i]!
        head.visible = effect !== undefined
        tail.visible = false
        if (effect === 'campfire') {
          const smoke = i < smokeCount
          const age = (phase * (smoke ? 2 : 5) + offset) % 1
          const drift = Math.sin(angle + age * 6) * (smoke ? 12 + age * 35 : 13 * (1 - age))
          head.x = width / 2 + (drift + (seed - 0.5) * (smoke ? 20 + age * 45 : 44 * (1 - age))) * scale
          head.y = height * 0.81 - age * (smoke ? 204 : 92 + 30 * seed) * scale
          head.color = smoke ? (i % 2 ? '#a19cae' : '#655f73') : flame[i % flame.length]!
          head.alpha = Math.min(age * 12, 1 - age) * (smoke ? 0.36 : 1.4)
          head.rotation = angle + age
          head.width = head.height = (smoke ? 4 + age * (14 + size) : 1.5 + size * (1 - age) * 2.7) * scale
          if (smoke) {
            head.cornerRadius = head.width / 2
          }
        }
        else if (effect === 'burst') {
          const age = (phase - offset * 0.12) / (0.68 + seed * 0.2)
          if (age <= 0 || age >= 1) {
            head.visible = false
            continue
          }
          const speed = 33 + seed * 82
          const distance = speed * age * (2.5 - age)
          const dx = Math.cos(angle)
          const dy = Math.sin(angle)
          head.x = width * originX + dx * distance * scale
          head.y = height * originY + (dy * distance + 42 * age * age) * scale
          head.color = sparks[i % sparks.length]!
          head.alpha = Math.min(age * 18, (1 - age) * 2.7, 1)
          head.rotation = angle + age * 3.2
          head.width = size * (1 - age * 0.5) * scale
          head.height = head.width * 1.25
          if (i < smokeCount) {
            head.cornerRadius = undefined
          }
          tail.visible = true
          tail.x = head.x - dx * 9 * scale
          tail.y = head.y - dy * 9 * scale
          tail.color = head.color
          tail.alpha = head.alpha * 0.24
          tail.rotation = head.rotation
          tail.width = head.width * 0.65
          tail.height = head.height * 0.65
        }
      }
    },
  }
}
