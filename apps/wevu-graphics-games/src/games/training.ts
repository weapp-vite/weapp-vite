import type { MiniGameContext } from '@wevu/pixijs/game'
import type { CanvasTarget, Game, GameSnapshot } from '../types'
import { animateProgress, createStepsEasing } from '@wevu/pixijs/game'
import { createBoard } from '../board'

const WAVES = [0b100010001, 0b010101010, 0b101010101]
const GRID = 3
const CHARGES = 3
const WAVE_TIME = 7
const RECHARGE = 0.6
const rechargePercentAt = createStepsEasing(100)
export const trainingBestScoreKey = 'training:best-score'

export function createGame(canvas: CanvasTarget, context: MiniGameContext): Game {
  const { playSound, stopSounds, createSave } = context
  const board = createBoard(canvas)
  const left = 16
  let width = 0
  let top = 0
  let height = 0
  let cellWidth = 0
  let cellHeight = 0
  let buttonY = 0
  let wave = 0
  let targets = WAVES[0]
  let ammo = CHARGES
  let time = WAVE_TIME
  let cancelRecharge: (() => void) | undefined
  let rechargePercent = 0
  let score = 0
  let storageAvailable = true
  const record = createSave<number>(trainingBestScoreKey, {
    decode: value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined,
    onError: () => {
      storageAvailable = false
    },
  })
  let best = record.read() ?? 0
  let phase: GameSnapshot['phase'] = 'ready'
  let note = '点亮靶开始计时'
  let dirty = true

  function saveRecord() {
    if (score > best) {
      best = score
      if (storageAvailable) {
        record.write(best)
      }
    }
  }

  return {
    multiTouch: true,
    resize(viewport) {
      board.resize(viewport)
      top = viewport.topInset + 128
      width = viewport.width - left * 2
      height = Math.min(300, viewport.height - viewport.bottomInset - top - 132)
      cellWidth = width / GRID
      cellHeight = height / GRID
      buttonY = top + height + 64
      dirty = true
    },
    input(kind, x, y) {
      if (kind !== 'start' || x < left || x >= left + width) {
        return
      }
      if (y >= buttonY && y < buttonY + 48) {
        if (phase === 'won' || phase === 'lost') {
          stopSounds()
          wave = 0
          targets = WAVES[0]
          ammo = CHARGES
          time = WAVE_TIME
          score = 0
          phase = 'ready'
          note = '点亮靶开始计时'
          dirty = true
        }
        else if (phase === 'playing' && ammo < CHARGES && !cancelRecharge) {
          rechargePercent = 0
          note = '正在补充能量'
          cancelRecharge = animateProgress(context, RECHARGE, (progress) => {
            rechargePercent = Math.round(progress * 100)
          }, {
            maxStep: 0.05,
            ease: rechargePercentAt,
            cues: [{ at: 0.5, run() { note = '能量核心已启动' } }],
            onComplete() {
              cancelRecharge = undefined
              ammo = CHARGES
              note = '能量已充满'
            },
          })
        }
        return
      }
      if ((phase !== 'ready' && phase !== 'playing') || y < top || y >= top + height || cancelRecharge || ammo === 0) {
        return
      }
      phase = 'playing'
      ammo--
      const slot = Math.floor((y - top) / cellHeight) * GRID + Math.floor((x - left) / cellWidth)
      const target = 1 << slot
      if ((targets & target) === 0) {
        note = '未命中 · 暗格也会消耗能量'
        return
      }
      score += 100
      targets &= ~target
      playSound('assets/hit.wav', { volume: 0.35 })
      note = '命中 · +100'
      if (targets === 0) {
        if (wave + 1 === WAVES.length) {
          phase = 'won'
          saveRecord()
          note = '三波光靶全部清除'
          dirty = true
        }
        else {
          targets = WAVES[++wave]
          time = WAVE_TIME
          note = '下一波 · 光靶已就位'
        }
      }
    },
    frame(seconds) {
      if (seconds !== 0 && phase !== 'playing' && !dirty) {
        return
      }
      dirty = false
      if (phase === 'playing') {
        const dt = Math.max(0, Math.min(0.05, seconds))
        time = Math.max(0, time - dt)
        if (time === 0) {
          cancelRecharge?.()
          cancelRecharge = undefined
          phase = 'lost'
          saveRecord()
          note = '本波超时，光靶仍未清完'
        }
      }
      board.begin('靶场对抗', '可同时点亮多个光靶，能量用完要补充')
      board.text(`${storageAvailable ? '最高纪录' : '本次纪录'} ${best}`, left + width, top - 112, { align: 'right', color: '#99f2d8', size: 13 })
      board.text(`第 ${wave + 1}/${WAVES.length} 波 · ${score} 分`, left, top - 48, { color: '#def4f1', size: 16 })
      board.text(`能量 ${ammo}/${CHARGES}`, left + width, top - 48, { align: 'right', color: '#99f2d8', size: 16 })
      board.rect(left, top - 25, width, 6, '#2b3e4f')
      board.rect(left, top - 25, width * time / WAVE_TIME, 6, time <= 2 ? '#ffa56b' : '#73ddc6')
      const size = Math.min(cellWidth, cellHeight) - 26
      for (let i = 0; i < GRID * GRID; i++) {
        const x = left + (i % GRID) * cellWidth
        const y = top + Math.floor(i / GRID) * cellHeight
        const active = (targets & (1 << i)) !== 0
        const cleared = !active && (WAVES[wave] & (1 << i)) !== 0
        const cx = x + cellWidth / 2
        const cy = y + cellHeight / 2
        board.rect(x + 3, y + 3, cellWidth - 6, cellHeight - 6, active ? '#244e54' : '#213341')
        if (active) {
          board.rect(cx - size / 2, cy - size / 2, size, size, '#9ff2d7')
          board.rect(cx - size / 2 + 4, cy - size / 2 + 4, size - 8, size - 8, '#295b61')
          board.text('＋', cx, cy, { align: 'center', color: '#e1ffef', size: 25 })
        }
        else {
          board.text(cleared ? '✓' : '·', cx, cy, { align: 'center', color: '#93b4bb', size: 18 })
        }
      }
      const ended = phase === 'won' || phase === 'lost'
      const message = !ended && ammo === 0 && !cancelRecharge ? `${note} · 请补充` : note
      board.text(message, left + width / 2, buttonY - 36, { align: 'center', color: '#def4f1', size: 15 })
      const label = ended ? '再玩一次' : cancelRecharge ? `充能中… ${rechargePercent}%` : ammo === CHARGES ? '能量已满' : '补充能量'
      board.button(label, left, buttonY, width, 48, ended || (!cancelRecharge && ammo < CHARGES) ? '#326b63' : '#3d505a')
      board.end()
    },
    snapshot: () => ({ phase, score }),
  }
}
