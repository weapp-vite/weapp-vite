import type { Container2D } from '@wevu/pixijs/2d'
import type { Actions, Art } from './paint'
import type { Ship, Voyage } from './voyage'
import { formations, title } from './harbor'
import { control, deep, disk, foam, gold, icon, ink, mint, paper, rect, teal, text, water } from './paint'

interface Commands {
  pause: () => void
  home: () => void
  launch: () => void
  next: () => void
  crew: () => void
  choose: (option: number) => void
}

function createVessel(layer: Container2D, art: Art, style: number, size: number, color: string) {
  const hull = layer.group()
  const shadow = disk(hull, 0, 4, size * 0.32, deep, 0.5)
  shadow.scaleY = 0.74
  const ship = icon(hull, art, style, 0, 0, size)
  const meter = hull.group({ y: -size / 2 - 4 })
  const width = size * 0.7
  rect(meter, -width / 2 - 1, -1, width + 2, 5, deep, 2)
  const health = rect(meter, -width / 2, 0, width, 3, color)
  return (unit?: Ship) => {
    hull.visible = Boolean(unit)
    if (!unit) {
      return
    }
    hull.x = unit.x
    hull.y = unit.y
    ship.rotation = unit.angle
    meter.visible = !!unit.boss || unit.hp < unit.maxHp
    health.width = (width * unit.hp) / unit.maxHp
  }
}

function shipGroup(layer: Container2D, art: Art, index: number, size: number, color: string) {
  const pool: ReturnType<typeof createVessel>[] = []
  return (ships: Ship[]) => {
    let i = 0
    for (const ship of ships) {
      if (!ship.boss) {
        pool[i] ??= createVessel(layer, art, index, size, color)
        pool[i++](ship)
      }
    }
    for (; i < pool.length; i++) {
      pool[i]()
    }
  }
}

const bright = '#73fffd'
const ember = '#ff632e'

function lightOrb(layer: Container2D, x: number, y: number, hostile: boolean) {
  const orb = layer.group({ x, y })
  const color = hostile ? ember : bright
  disk(orb, 0, 0, 8, color, 0.42)
  disk(orb, 0, 0, 5.8, hostile ? '#7e1921' : '#063a62')
  disk(orb, 0, 0, 4.6, color)
  disk(orb, 0, -0.5, 2.7, hostile ? '#fff4af' : '#ffffff')
  return orb
}

function createPulse(layer: Container2D, hostile: boolean) {
  const group = layer.group()
  const color = hostile ? ember : bright
  const flash = group.polygon([-15, 0, -5, -4, 0, -16, 4, -5, 14, 0, 5, 4, 0, 15, -4, 4], { color })
  const tail = group.polygon([], { color: hostile ? '#a42322' : '#04629c' })
  const trail = group.polygon([], { color: hostile ? '#ffc64c' : '#fff2a2' })
  const orb = lightOrb(group, 0, 0, hostile)
  return (pulse?: Voyage['pulses'][number]) => {
    group.visible = !!pulse
    if (!pulse) {
      return
    }
    group.x = pulse.x
    group.y = pulse.y
    const t = pulse.age / pulse.duration
    const dx = pulse.target.x - pulse.x
    const dy = pulse.target.y - pulse.y
    const distance = Math.hypot(dx, dy) || 1
    // 两船贴近时仍留出弧度；往返光弹从航线两侧交错飞过。
    const bendX = -dy / distance * 15
    const bendY = dx / distance * 15 - 8
    flash.alpha = Math.max(0, 1 - 3 * t)
    const arc = 4 * t * (1 - t)
    orb.x = dx * t + bendX * arc
    orb.y = dy * t + bendY * arc
    for (let i = 0; i <= 4; i++) {
      const u = Math.max(0, t - i * 0.13)
      const lift = 4 * u * (1 - u)
      const x = dx * u + bendX * lift
      const y = dy * u + bendY * lift
      const tx = dx + bendX * (4 - 8 * u)
      const ty = dy + bendY * (4 - 8 * u)
      const size = (4 - i) / (Math.hypot(tx, ty) || 1)
      const a = i * 2
      const b = 16 - a
      tail.points[a] = x - ty * size
      tail.points[a + 1] = y + tx * size
      tail.points[b] = x + ty * size
      tail.points[b + 1] = y - tx * size
      trail.points[a] = x - ty * size * 0.5
      trail.points[a + 1] = y + tx * size * 0.5
      trail.points[b] = x + ty * size * 0.5
      trail.points[b + 1] = y - tx * size * 0.5
    }
  }
}

function volley(layer: Container2D, hostile: boolean) {
  const pool: ReturnType<typeof createPulse>[] = []
  return (v: Voyage) => {
    let i = 0
    for (const pulse of v.pulses) {
      if (pulse.hostile === hostile) {
        pool[i] ??= createPulse(layer, hostile)
        pool[i++](pulse)
      }
    }
    for (; i < pool.length; i++) {
      pool[i]()
    }
  }
}

function splash(layer: Container2D) {
  const group = layer.group()
  const scatter = group.group()
  const caption = group.group()
  const tag = rect(caption, -15, -9, 30, 18, ink, 5)
  const value = text(caption, '', 0, 0, 13)
  const rays = Array.from({ length: 6 }, (_, i) => {
    const angle = (i * Math.PI) / 3
    return scatter.polygon([-1.5, 5, 0, 11, 1.5, 5], { rotation: angle, color: gold })
  })
  return (effect?: Voyage['effects'][number]) => {
    group.visible = !!effect
    if (!effect) {
      return
    }
    group.x = effect.x
    group.y = effect.y
    const blocked = effect.kind === 'block'
    caption.visible = blocked || !!effect.amount
    if (caption.visible) {
      // 敌船的损伤向上飘，我方受击或拦截向下飘，近身交战时不盖住光弹。
      const offset = 24 + 24 * (1 - effect.life)
      const above = effect.kind === 'hit' ? effect.y > 130 : effect.y > 525
      caption.y = above ? -offset : offset
      caption.alpha = Math.min(1, effect.life * 3)
      tag.color = blocked ? teal : effect.kind === 'hurt' ? '#8b2330' : ink
      value.text = blocked ? '挡' : `-${effect.amount}`
      value.color = blocked ? mint : effect.kind === 'hurt' ? paper : gold
    }
    scatter.alpha = effect.life
    scatter.scaleX = scatter.scaleY = ((1.3 - effect.life) * effect.r) / 10
    const color = blocked ? bright : effect.kind === 'hurt' ? ember : effect.kind === 'heal' ? mint : effect.kind === 'wake' ? paper : gold
    for (const ray of rays) {
      ray.color = color
    }
  }
}

export function createSea(g: Container2D, art: Art, actions: Actions, voyage: Voyage, stage: number, escort: number, pause: () => void) {
  const world = g.group({ clipRect: { y: 72, width: 360, height: 514 } })
  water(world, art, Math.floor(stage / 20), 72, 514)
  for (const reef of voyage.reefs) {
    disk(world, reef.x, reef.y, reef.r, foam, 0.26)
    icon(world, art, 6, reef.x, reef.y, reef.r * 1.7)
  }
  const beacon = world.group()
  const glow = disk(beacon, 0, 0, 29, gold, 0.32)
  icon(beacon, art, 7, 0, 0, 48)
  const mark = world.group()
  disk(mark, 0, 0, 10, paper, 0.65)
  disk(mark, 0, 0, 7, teal)
  disk(mark, 0, 0, 3, paper)
  const horizon = world.group()
  const guard = disk(horizon, 0, 0, 63, mint, 0.34)
  const allies = shipGroup(world, art, [1, 2, 1][escort], 31, mint)
  const enemies = shipGroup(world, art, 3, 34, '#ff6640')
  const boss = createVessel(world, art, 5, 48, '#ff6640')
  const lead = createVessel(world, art, 0, 46, gold)
  const pennant = world.polygon([-7, 4, 0, -4, 7, 4, 0, 1], { color: mint })
  const outgoing = volley(world.group(), false)
  const incoming = volley(world.group(), true)
  const effects: ReturnType<typeof splash>[] = []
  const hint = world.group()
  rect(hint, 81, -77, 198, 33, ink, 5, 0.92)
  text(hint, '点灯塔守卫 · 靠近自动交战', 180, -60, 14)
  hint.polygon([174, -44, 186, -44, 180, -36], { color: gold })
  const legend = g.group({ x: 180, y: 94 })
  rect(legend, -93, -13, 186, 26, deep, 8, 0.84)
  for (const side of [-1, 1]) {
    lightOrb(legend, side * 45 - 31, 0, side > 0)
    text(legend, side > 0 ? '敌方光弹' : '我方光弹', side * 45 + 9, 0, 13, side > 0 ? '#ffab80' : bright)
  }
  rect(g, 0, 0, 360, 72, ink)
  text(g, title(stage), 14, 21, 16, paper, 'left')
  const goal = text(g, '', 14, 50, 17, gold, 'left')
  const timer = text(g, '', 245, 23, 20)
  const wave = text(g, '', 245, 50, 13, foam)
  control(g, actions, '暂停', 292, 11, 60, 49, pause)
  rect(g, 0, 585, 360, 111, ink)
  rect(g, 0, 585, 360, 2, gold)
  const status = text(g, '', 16, 607, 14, paper, 'left')
  rect(g, 104, 602, 96, 8, deep, 4)
  const hp = rect(g, 104, 602, 96, 8, gold, 4)
  const total = text(g, '', 344, 607, 14, foam, 'right')
  const form = control(g, actions, '', 12, 630, 110, 51, () => {
    voyage.formation = (voyage.formation + 1) % 3
  })
  const shield = control(g, actions, '', 126, 630, 104, 51, () => voyage.protect())
  const rush = control(g, actions, '突进', 234, 630, 114, 51, () => voyage.dash(0, 0), true)
  let previousSecond = -1
  let previousWave = -1
  let previousHP = -1
  let previousAllies = -1
  let previousKills = -1
  let previousForm = -1
  let previousGuard = -1
  let previousDash = -1
  return () => {
    const v = voyage
    const player = v.leader
    beacon.x = v.beacon.x
    beacon.y = v.beacon.y
    glow.alpha = 0.33 + Math.sin(v.seconds * 5) * 0.12
    mark.visible = !!v.target
    if (v.target) {
      mark.x = v.target.x
      mark.y = v.target.y
    }
    horizon.x = player.x
    horizon.y = player.y
    guard.visible = v.guard > 0
    lead(player)
    pennant.x = player.x
    pennant.y = player.y - 37
    allies(v.allies)
    enemies(v.enemies)
    boss(v.enemies.find(unit => unit.boss))
    outgoing(v)
    incoming(v)
    legend.visible = stage === 0 && v.wave === 1 && v.enemies.every(unit => unit.y > 125)
    for (let i = 0; i < Math.max(effects.length, v.effects.length); i++) {
      effects[i] ??= splash(world)
      effects[i](v.effects[i])
    }
    hint.visible = stage === 0 && v.wave === 1 && player.y >= 440 && !v.target
    hint.y = v.beacon.y
    goal.text = v.goal
    const seconds = Math.ceil(v.seconds)
    if (previousSecond !== seconds) {
      previousSecond = seconds
      timer.text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
      timer.color = seconds < 10 ? '#ff947a' : paper
    }
    if (previousWave !== v.wave) {
      previousWave = v.wave
      wave.text = `第 ${v.wave} / ${v.waves} 波`
    }
    if (previousHP !== player.hp) {
      previousHP = player.hp
      status.text = `旗舰 ${Math.ceil((player.hp / player.maxHp) * 100)}%`
      hp.width = (96 * player.hp) / player.maxHp
    }
    if (previousAllies !== v.allies.length || previousKills !== v.kills) {
      previousAllies = v.allies.length
      previousKills = v.kills
      total.text = `护航 ${v.allies.length}   击退 ${v.kills}/${v.total}`
    }
    if (previousForm !== v.formation) {
      previousForm = v.formation
      form.text = `变阵 · ${formations[v.formation]}`
    }
    const guardValue = v.guard ? -1 : Math.ceil(v.guardCD)
    if (previousGuard !== guardValue) {
      previousGuard = guardValue
      shield.text = guardValue < 0 ? '护阵中' : guardValue ? `护阵 ${guardValue}s` : '护  阵'
      shield.color = guardValue > 0 ? foam : gold
    }
    const cd = Math.ceil(v.dashCD)
    if (previousDash !== cd) {
      previousDash = cd
      rush.text = cd ? `${cd}s` : '突进'
    }
  }
}

export function curtain(g: Container2D, art: Art, actions: Actions, v: Voyage, stage: number, commands: Commands, canSave: boolean) {
  const pause = v.phase === 'sailing'
  const choice = v.phase === 'choice'
  const won = v.phase === 'won'
  rect(g, 0, 0, 360, 696, deep, 0, 0.72)
  rect(g, 23, 188, 314, 337, gold, 10)
  rect(g, 25, 190, 310, 333, ink, 9)
  disk(g, 180, 189, 46, gold)
  disk(g, 180, 189, 44, teal)
  icon(g, art, choice ? 8 : won ? 7 : pause ? 0 : 6, 180, 187, 71)
  const heading = choice ? '商队送来补给' : pause ? '停 航' : won && stage === 99 ? '百站通航' : v.goal
  text(g, heading, 180, 266, 25, gold)
  if (choice) {
    const { damaged, recovery } = v.repairPreview
    text(g, `旗舰耐久 ${Math.ceil(v.leader.hp * 100 / v.leader.maxHp)}%    ${damaged} 艘船受损`, 180, 302, 15)
    if (damaged) {
      control(g, actions, `修复全队 · 共恢复 ${recovery} 点耐久`, 44, 335, 272, 64, () => commands.choose(0))
    }
    else {
      text(g, '全队完好，无需修复', 180, 367, 15, foam)
    }
    control(g, actions, '增援 · 加入两艘护航船', 44, 415, 272, 64, () => commands.choose(1))
  }
  else {
    text(g, `${title(stage)}    击退 ${v.kills}/${v.total}`, 180, 302, 15)
    const advance = won && stage < 99
    const primary = pause ? '继续航行' : advance ? '下一航站' : '重试本航'
    control(g, actions, primary, 44, 343, 272, 55, pause ? commands.pause : advance ? commands.next : commands.launch, true)
    control(g, actions, pause ? '重新出发' : '重新整备', 44, 421, 132, 53, pause ? commands.launch : commands.crew)
    control(g, actions, '返回港口', 184, 421, 132, 53, commands.home)
    if (won && !canSave) {
      text(g, '进度仅本局有效', 180, 497, 13, gold)
    }
  }
}
