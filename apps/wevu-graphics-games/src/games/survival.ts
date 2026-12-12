import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { createBoard } from '../board'

const dusk = 8
const dawn = 14
const woodCost = 2
const berryValue = 36
const margin = 24
const gap = 10
const buttonHeight = 50
const opening = '采浆果补饱腹，拾两份柴在入夜前生火。'
const center = { align: 'center', size: 14 } as const

export function createGame(canvas: CanvasTarget): Game {
  const board = createBoard(canvas)
  let phase: GameSnapshot['phase'] = 'ready'
  let time = 0
  let hunger = 58
  let berries = 0
  let bush = 2
  let wood = 0
  let woodpile = woodCost
  let fire = false
  let notice = opening
  let width = 0
  let top = 0
  let actionsTop = 0
  let dirty = true

  return {
    resize(viewport) {
      board.resize(viewport)
      width = viewport.width
      top = viewport.topInset + 70
      actionsTop = viewport.height - viewport.bottomInset - 16 - 2 * buttonHeight - gap
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < margin || x >= width - margin) {
        return
      }
      const bottomRow = y >= actionsTop + buttonHeight + gap && y < actionsTop + 2 * buttonHeight + gap
      if (phase !== 'playing') {
        if (!bottomRow) {
          return
        }
        phase = 'playing'
        time = 0
        hunger = 58
        berries = 0
        bush = 2
        wood = 0
        woodpile = woodCost
        fire = false
        notice = opening
      }
      else {
        if (!bottomRow && (y < actionsTop || y >= actionsTop + buttonHeight)) {
          return
        }
        const left = x < (width - gap) / 2
        if (!left && x < (width + gap) / 2) {
          return
        }
        if (!bottomRow && left) {
          if (time >= dusk) {
            notice = '夜路不安全，只能吃背包里的浆果。'
          }
          else if (bush === 0) {
            notice = '浆果摘完了。'
          }
          else {
            bush--
            berries++
            notice = '采到浆果，点「吃浆果」补充饱腹。'
          }
        }
        else if (!bottomRow) {
          if (time >= dusk) {
            notice = '夜路不安全，不能再拾木柴。'
          }
          else if (woodpile === 0) {
            notice = '附近的木柴已经捡完。'
          }
          else {
            woodpile--
            wood++
            notice = `拾到木柴，生火需要 ${woodCost} 份。`
          }
        }
        else if (left) {
          if (berries === 0) {
            notice = '背包里还没有浆果。'
          }
          else if (hunger >= 100) {
            notice = '已经吃饱了，留一颗给夜里。'
          }
          else {
            berries--
            hunger = Math.min(100, hunger + berryValue)
            notice = '吃下一颗浆果，饱腹回升。'
          }
        }
        else if (fire) {
          notice = '篝火已点燃，别让自己饿着。'
        }
        else if (wood < woodCost) {
          notice = `木柴不够，还差 ${woodCost - wood} 份。`
        }
        else {
          wood -= woodCost
          fire = true
          notice = '篝火已点燃，夜里不会受冻。'
        }
      }
      dirty = true
    },
    frame(seconds) {
      if (phase === 'playing') {
        const dt = Math.min(0.05, Math.max(0, seconds))
        time = Math.min(dawn, time + dt)
        hunger = Math.max(0, hunger - 6 * dt)
        if (hunger === 0 || (time >= dusk && !fire)) {
          phase = 'lost'
          notice = hunger === 0 ? '饿倒了！记得采浆果并及时吃下。' : '夜里太冷！入夜前需要点燃篝火。'
        }
        else if (time === dawn) {
          phase = 'won'
          notice = '天亮了！你熬过了这一夜。'
        }
      }
      else if (!dirty && seconds !== 0) {
        return
      }
      dirty = false
      const night = time >= dusk && phase !== 'won'
      const span = width - 2 * margin
      const actionWidth = (span - gap) / 2
      const scene = top + 74
      const ground = actionsTop - 66
      const sky = night ? '#25385a' : '#e69061'
      const clock = night ? dawn : dusk
      board.begin('荒野入夜', '采集、进食、生火，熬到天亮')
      board.text(`饱腹 ${Math.ceil(hunger)}/100`, margin, top + 6)
      board.text(`浆果 ${berries}  ·  木柴 ${wood}`, width - margin, top + 6, { align: 'right' })
      board.rect(margin, top + 21, span, 7, '#394759')
      board.rect(margin, top + 21, span * hunger / 100, 7, hunger > 25 ? '#a5d69b' : '#f89178')
      board.text(night ? `距天亮 ${Math.ceil(clock - time)} 秒` : phase === 'won' ? '天已亮' : `距入夜 ${Math.ceil(clock - time)} 秒`, margin, top + 47, { size: 14 })
      board.text(fire ? '篝火已燃' : '篝火未燃', width - margin, top + 47, { align: 'right', size: 14, color: fire ? '#ffd29b' : '#b8c8e8' })
      board.rect(margin, top + 60, span, 3, '#394759')
      board.rect(margin, top + 60, span * (phase === 'won' ? 1 : night ? (time - dusk) / (dawn - dusk) : time / dusk), 3, '#f4ba83')

      board.rect(margin, scene, span, ground - scene, sky)
      const moonX = width - margin - 64
      const moonY = scene + (ground - scene) * 0.19
      board.rect(moonX, moonY, 30, 30, '#ffdfaa')
      if (night) {
        board.rect(moonX + 10, moonY - 3, 24, 24, sky)
      }
      board.rect(margin, ground - 41, span * 0.29, 41, night ? '#304352' : '#876452')
      board.rect(margin + span * 0.19, ground - 27, span * 0.81, 27, night ? '#3b5062' : '#a77656')
      board.rect(margin, ground - 14, span, 32, night ? '#182d35' : '#4a5743')
      if (bush > 0) {
        board.rect(margin + 21, ground - 31, 37, 27, '#426b51')
        board.rect(margin + 29, ground - 38, 21, 13, '#67946b')
        for (let i = 0; i < bush; i++) {
          board.rect(margin + 30 + i * 13, ground - 27, 7, 7, '#ff9bac')
        }
      }
      for (let i = 0; i < woodpile; i++) {
        board.rect(width - margin - 58 + i * 9, ground - 11 - i * 6, 32, 8, '#b58058')
      }
      const camp = width / 2
      board.rect(camp - 24, ground - 1, 48, 9, '#855d47')
      if (fire) {
        board.rect(camp - 19, ground - 26, 38, 25, '#e86b4c')
        board.rect(camp - 10, ground - 46, 20, 35, '#ffb45d')
        board.rect(camp - 5, ground - 22, 11, 20, '#ffe3a9')
      }
      board.text(notice, width / 2, actionsTop - 22, center)

      const bottomTop = actionsTop + buttonHeight + gap
      if (phase === 'playing') {
        const right = margin + actionWidth + gap
        board.button(`采浆果（余 ${bush}）`, margin, actionsTop, actionWidth, buttonHeight, !night && bush > 0 ? '#a5d69b' : '#8b9eab')
        board.button(`拾木柴（余 ${woodpile}）`, right, actionsTop, actionWidth, buttonHeight, !night && woodpile > 0 ? '#ddaf83' : '#8b9eab')
        board.button('吃浆果', margin, bottomTop, actionWidth, buttonHeight, berries > 0 ? '#f5b6bb' : '#8b9eab')
        board.button(fire ? '篝火已燃' : `生火（${woodCost} 柴）`, right, bottomTop, actionWidth, buttonHeight, !fire && wood >= woodCost ? '#ffd29b' : '#8b9eab')
      }
      else {
        board.button(phase === 'ready' ? '进入荒野' : '再过一夜', margin, bottomTop, span, buttonHeight, '#ffd29b')
      }
      board.end()
    },
    snapshot: () => ({ phase, score: Math.ceil(hunger) }),
  }
}
