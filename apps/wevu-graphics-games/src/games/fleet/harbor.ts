import type { Container2D } from '@wevu/pixijs/2d'
import type { Actions, Art } from './paint'
import { control, deep, disk, foam, gold, icon, ink, mint, paper, rect, red, target, teal, text, water } from './paint'
import { mission } from './voyage'

export type Port = 'home' | 'chart' | 'crew' | 'guide'
export interface Manifest {
  stage: number
  region: number
  cleared: number
  captain: number
  escort: number
  formation: number
  canSave: boolean
}

const regions = ['青螺湾', '松涛屿', '月牙汊', '落霞浦', '天门海']
const landmarks = [
  '归帆',
  '石塘',
  '白鲸',
  '栖云',
  '琉璃',
  '飞砂',
  '斜阳',
  '雁回',
  '望月',
  '长风',
  '断崖',
  '鸥鸣',
  '极浦',
  '渔火',
  '听雨',
  '鸣潮',
  '照夜',
  '孤松',
  '回澜',
  '远岫',
]
const pilots = ['江岚', '陆遥', '沈照']
const specialties = ['航速快', '耐久高', '威力强']
const escorts = ['轻舟', '楼船', '巡帆']
const traits = ['跟随迅速', '船身坚固', '远距支援']
export const formations = ['雁行', '纵列', '环卫']
const tactics = ['展开两翼', '穿越礁群', '护住旗舰']

export function title(stage: number) {
  return `${regions[Math.floor(stage / 20)]} · ${landmarks[stage % 20]}`
}

function chartPoint(index: number, region: number) {
  const row = Math.floor(index / 4)
  const col = row % 2 ? 3 - (index % 4) : index % 4
  return {
    x: 55 + col * 83 + Math.round(Math.sin(index + region * 2) * 9),
    y: 525 - row * 85 + Math.round(Math.cos(index * 1.7 + region) * 11),
  }
}

function drawChart(g: Container2D, art: Art, actions: Actions, state: Manifest, go: (screen: Port) => void) {
  const { region, cleared } = state
  water(g, art, region, 70, 509)
  for (let i = 0; i < 12; i++) {
    const x = 96 + (i % 3) * 83 + Math.sin(i + region * 4) * 7
    const y = 227 + Math.floor(i / 3) * 85 + Math.cos(i * 2 + region) * 5
    const size = 24 + ((region * 23 + i * 37) % 17)
    icon(g, art, i % 5 === region ? 7 : 6, x, y, size)
    if ((i + region) % 3 === 0) {
      icon(g, art, 6, x + size * 0.4, y + 8, size * 0.55)
    }
  }
  rect(g, 0, 69, 360, 74, deep, 0, 0.78)
  control(g, actions, '上域', 14, 82, 66, 46, () => {
    state.region = (region + 4) % 5
    go('chart')
  })
  control(g, actions, '下域', 280, 82, 66, 46, () => {
    state.region = (region + 1) % 5
    go('chart')
  })
  text(g, `${region + 1} / 5    ${regions[region]}`, 180, 106, 20, gold)
  for (let i = 0; i < 20; i++) {
    const { x, y } = chartPoint(i, region)
    const stage = region * 20 + i
    const done = stage < cleared
    const available = stage <= cleared
    if (i > 0) {
      const prev = chartPoint(i - 1, region)
      for (let j = 3; j <= 7; j++) {
        disk(g, x + ((prev.x - x) * j) / 10, y + ((prev.y - y) * j) / 10, 1.65, available ? gold : paper, available ? 1 : 0.64)
      }
    }
    if (stage === cleared) {
      disk(g, x, y, 26, gold, 0.35)
      g.polygon([-7, -32, 7, -32, 0, -23], { x, y, color: gold })
    }
    disk(g, x, y, 19, done ? mint : available ? gold : foam, available ? 1 : 0.5)
    const node = disk(g, x, y, 17, done ? teal : available ? red : ink)
    text(g, String(stage + 1), x, y, 15, available ? paper : foam)
    if (available) {
      target(
        actions,
        node,
        () => {
          state.stage = stage
          go('crew')
        },
        7,
      )
    }
  }
  text(g, `已通航 ${cleared} / 100`, 180, 608, 17, gold)
  text(g, '点亮的航站可重游，按航线逐站开启新海域', 180, 650, 14, foam, 'center', false)
}

function drawCrew(g: Container2D, art: Art, actions: Actions, state: Manifest, go: (screen: Port) => void, launch: () => void) {
  const { stage } = state
  water(g, art, Math.floor(stage / 20), 70, 95)
  rect(g, 0, 70, 360, 95, deep, 0, 0.5)
  icon(g, art, 7, 298, 118, 74)
  text(g, title(stage), 21, 101, 22, gold, 'left')
  text(g, mission(stage), 21, 135, 14, paper, 'left')
  const row = (field: 'captain' | 'escort' | 'formation', label: string, y: number, names: string[], detail: string[]) => {
    text(g, label, 19, y, 16, paper, 'left')
    text(g, detail[state[field]], 341, y, 14, gold, 'right')
    for (let i = 0; i < 3; i++) {
      const selected = state[field] === i
      const x = 18 + i * 111
      const h = field === 'captain' ? 123 : field === 'escort' ? 86 : 72
      const bg = rect(g, x, y + 20, 102, h, selected ? gold : teal, 6)
      target(actions, bg, () => {
        state[field] = i
        go('crew')
      })
      if (field === 'captain') {
        const size = art.ports.width / 3
        g.sprite(art.ports, { x: x + 3, y: y + 23, width: 96, height: 90, frame: { x: size * i, y: art.ports.height - size, width: size, height: size } })
      }
      else if (field === 'escort') {
        icon(g, art, [1, 2, 0][i], x + 51, y + 50, 49)
      }
      else {
        const dots = [
          [-11, 7, 11, 7, -22, 14, 22, 14],
          [0, 7, 0, 14, 0, 21],
          [-12, 0, 0, -10, 0, 10, 12, 0],
        ][i]
        const cy = y + (i === 2 ? 42 : 32)
        disk(g, x + 51, cy, 4, selected ? red : gold)
        for (let j = 0; j < dots.length; j += 2) {
          disk(g, x + 51 + dots[j], cy + dots[j + 1], 2.5, selected ? ink : foam)
        }
      }
      text(g, names[i], x + 51, y + h + 5, 15, selected ? ink : paper)
    }
  }
  row('captain', '领航人', 192, pilots, specialties)
  row('escort', '护航船', 361, escorts, traits)
  row('formation', '起航阵型', 494, formations, tactics)
  control(g, actions, '扬 帆 出 港', 18, 616, 324, 56, launch, true)
}

export function harbor(
  g: Container2D,
  art: Art,
  actions: Actions,
  state: Manifest,
  port: Port,
  go: (screen: Port) => void,
  launch: () => void,
  back: () => void,
) {
  rect(g, 0, 0, 360, 696, ink)
  if (port === 'home') {
    g.sprite(art.ports, { frame: { x: 0, y: 0, width: art.ports.width, height: art.ports.width * 1.5 }, width: 360, height: 540 })
    rect(g, 119, 191, 24, 56, red, 3)
    text(g, '潮', 131, 207, 15)
    text(g, '生', 131, 230, 15)
    text(g, `第 ${state.stage + 1} 航`, 22, 494, 14, gold, 'left')
    text(g, title(state.stage), 21, 521, 24, paper, 'left')
    text(g, `通航 ${state.cleared} / 100`, 338, 521, 14, foam, 'right')
    control(g, actions, '整 备 船 队', 18, 553, 324, 56, () => go('crew'), true)
    control(g, actions, '航 海 图', 18, 627, 156, 48, () => go('chart'))
    control(g, actions, '行 船 指 南', 186, 627, 156, 48, () => go('guide'))
    if (!state.canSave) {
      text(g, '存储不可用，进度仅本局有效', 180, 686, 12, gold)
    }
    return
  }
  control(g, actions, '返回', 14, 12, 65, 45, back)
  text(g, { crew: '整备船队', chart: '百站航图', guide: '行船指南' }[port], 180, 35, 22)
  if (port === 'chart') {
    drawChart(g, art, actions, state, go)
  }
  else if (port === 'crew') {
    control(g, actions, '航图', 281, 12, 65, 45, () => go('chart'))
    drawCrew(g, art, actions, state, go, launch)
  }
  else {
    const help = [
      ['领航', '点按或拖动海面，快划突进，遇礁减速。', '方向键或 WASD 转向，接近自动交战。'],
      ['光弹', '我方发青金光弹，敌方发橙红光弹。', '命中才扣耐久，护阵能挡住来袭光弹。'],
      ['守卫', '靠近灯标拦截来船，避免灯火熄灭。', '破围要清场后抵达，引航每波先点灯。'],
      ['变阵', '雁行展开、纵列过礁、环卫收拢。', '首波后选择修复船身或召来增援。'],
      ['按键', 'F 变阵，空格护阵，Shift 突进。', 'P 暂停或继续，回车确认出港。'],
    ]
    help.forEach(([name, line, more], i) => {
      const y = 117 + i * 101
      icon(g, art, [0, 3, 7, 2, 8][i], 46, y + 15, 52)
      text(g, name, 84, y - 14, 17, gold, 'left')
      text(g, line, 84, y + 15, 14, paper, 'left', false)
      text(g, more, 84, y + 38, 14, foam, 'left', false)
    })
    control(g, actions, '整 备 船 队', 18, 616, 324, 56, () => go('crew'), true)
  }
}
