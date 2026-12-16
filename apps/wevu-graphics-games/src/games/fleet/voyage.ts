import { createFixedStep } from '@wevu/pixijs/game'

interface Point {
  x: number
  y: number
}
interface Reef extends Point {
  r: number
}
interface Effect extends Reef {
  life: number
  kind: 'hit' | 'hurt' | 'block' | 'wake' | 'heal'
  amount?: number
}

interface Pulse extends Point {
  target: Ship | Point
  hostile: boolean
  damage: number
  age: number
  duration: number
}

export interface Ship extends Point {
  hp: number
  maxHp: number
  angle: number
  boss?: boolean
}

const routes = ['守卫', '破围', '引航'] as const
const orders = {
  守卫: '守卫 · 靠近灯标拦截来船',
  破围: '破围 · 击退敌船后抵达灯标',
  引航: '引航 · 每波点亮一座灯标并退敌',
}

function route(stage: number) {
  return routes[((stage % 20) + Math.floor(stage / 20)) % routes.length]
}

export function mission(stage: number): string {
  return orders[route(stage)]
}

function ship(x: number, y: number, hp: number, angle: number): Ship {
  return { x, y, hp, maxHp: hp, angle }
}

function repairAmount(unit: Ship) {
  return Math.min(unit.maxHp - unit.hp, Math.ceil(unit.maxHp * 0.6))
}

function gap2(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

function nearest(from: Ship, ships: Ship[], distance: number) {
  let best: Ship | undefined
  for (const other of ships) {
    if (other.hp <= 0) {
      continue
    }
    const d = gap2(from, other)
    if (d < distance) {
      distance = d
      best = other
    }
  }
  return best
}

function seaX(x: number) {
  return Math.max(15, Math.min(345, x))
}

function seaY(y: number) {
  return Math.max(93, Math.min(570, y))
}

export class Voyage {
  phase: 'sailing' | 'choice' | 'won' | 'lost' = 'sailing'
  leader: Ship
  allies: Ship[] = []
  enemies: Ship[] = []
  reefs: Reef[] = []
  beacon: Point
  effects: Effect[] = []
  pulses: Pulse[] = []
  target: Point | undefined
  formation: number
  wave = 1
  waves: number
  kills = 0
  total: number

  private readonly mode: (typeof routes)[number]
  private readonly captain: number
  private readonly escort: number
  private readonly sea: number
  private readonly squad: number
  private seed: number
  private light = 100
  private lit = false
  private frame = 0
  private readonly clock = createFixedStep(() => {
    this.tick()
    if (this.phase !== 'sailing') {
      this.clock.reset()
    }
  })

  private guardAt = -480
  private dashAt = -180

  constructor(stage: number, captain: number, escort: number, formation: number) {
    this.captain = captain
    this.escort = escort
    this.formation = formation
    this.leader = ship(180, 470, captain === 1 ? 185 : 135, 0)
    this.reinforce(4)
    this.mode = route(stage)
    this.sea = Math.floor(stage / 20)
    const leg = stage % 20
    this.seed = (stage + 1) * 7919
    this.waves = 2 + Number(this.sea > 0 || leg >= 8) + Number(this.sea >= 3 || leg === 19)
    this.squad = 3 + Number(this.sea >= 2) + Number(leg >= 10)
    this.total = this.squad * this.waves + Math.floor(this.waves / 2)

    // 六个交错礁位，留出两条贯穿南北的引航水道。
    const start = this.roll(6)
    for (let i = 0; i < 2 + Math.ceil(this.sea / 2) + (leg % 2); i++) {
      const slot = (start + i) % 6
      this.reefs.push({
        x: 62 + (slot % 3) * 110 + this.roll(17),
        y: 210 + (slot % 2) * 154 + this.roll(21),
        r: 27 + this.roll(12),
      })
    }
    this.beacon = { x: 150 + this.roll(61), y: this.mode === '守卫' ? 296 : 140 }
    this.follow(Infinity)
    this.spawn()
  }

  get seconds() {
    return 18 + this.waves * 15 - this.frame / 60
  }

  get guard() {
    return Math.max(0, this.guardAt + 150 - this.frame) / 60
  }

  get guardCD() {
    return Math.max(0, this.guardAt + 480 - this.frame) / 60
  }

  get dashCD() {
    return Math.max(0, this.dashAt + 180 - this.frame) / 60
  }

  get repairPreview() {
    let recovery = repairAmount(this.leader)
    let damaged = Number(recovery > 0)
    for (const ally of this.allies) {
      const amount = repairAmount(ally)
      damaged += Number(amount > 0)
      recovery += amount
    }
    return { damaged, recovery }
  }

  get goal(): string {
    if (this.phase === 'won') {
      return '护航完成'
    }
    if (this.phase === 'lost') {
      return this.light <= 0 ? '灯标熄灭' : this.leader.hp <= 0 ? '旗舰沉没' : '航时已尽'
    }
    if (this.phase === 'choice') {
      return '选择海上补给'
    }
    if (this.mode === '守卫') {
      return `守卫灯标 ${this.light}%`
    }
    if (this.mode === '引航' && !this.lit) {
      return `点亮灯标 ${this.wave - 1}/${this.waves}`
    }
    if (!this.enemies.length) {
      return '抵达灯标'
    }
    return `击退敌船 ${this.kills}/${this.total}`
  }

  move(x: number, y: number) {
    if (this.phase !== 'sailing') {
      return
    }
    this.target ??= { x: 0, y: 0 }
    this.target.x = seaX(x)
    this.target.y = seaY(y)
  }

  dash(dx: number, dy: number) {
    if (this.phase !== 'sailing' || this.dashCD) {
      return
    }
    this.dashAt = this.frame
    const angle = dx || dy ? Math.atan2(dx, -dy) : this.leader.angle
    this.move(this.leader.x + Math.sin(angle) * 90, this.leader.y - Math.cos(angle) * 90)
  }

  protect() {
    if (this.phase === 'sailing' && !this.guardCD) {
      this.guardAt = this.frame
    }
  }

  choose(index: number) {
    if (this.phase !== 'choice' || (index !== 0 && index !== 1)) {
      return
    }
    if (index === 0) {
      this.repair(this.leader)
      for (const ally of this.allies) {
        this.repair(ally)
      }
    }
    else {
      this.reinforce(2)
    }
    this.phase = 'sailing'
    this.wave++
    this.spawn()
  }

  step(dt: number) {
    if (this.phase !== 'sailing') {
      return
    }
    this.clock.advance(dt)
  }

  private roll(n: number) {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return Math.floor((this.seed * n) / 4294967296)
  }

  private spawn() {
    if (this.mode === '引航') {
      this.lit = false
      this.beacon.x = (this.wave + this.sea) % 2 ? 125 : 235
      this.beacon.y = 435 - (290 * (this.wave - 1)) / (this.waves - 1)
    }
    // 北面横列、雁阵、西东侧列或两翼夹航；偶数波多一艘，末波首领居中。
    const pattern = this.roll(5)
    const count = this.squad + (this.wave % 2 === 0 ? 1 : 0)
    for (let i = 0; i < count; i++) {
      const offset = i - (count - 1) / 2
      const west = pattern === 2 || (pattern === 4 && i % 2 === 0)
      const x = pattern < 2 ? 180 + offset * 51 : west ? 28 : 332
      const y = pattern < 2 ? 108 + pattern * (76 - Math.abs(offset) * 28) : 154 + i * 42
      const boss = this.wave === this.waves && i === Math.floor(count / 2)
      const hp = (44 + this.sea * 3 + this.wave * 2) * (boss ? 3 : 1)
      const enemy = ship(x, y, hp, pattern < 2 ? Math.PI : west ? Math.PI / 2 : -Math.PI / 2)
      if (boss) {
        enemy.boss = true
      }
      this.enemies.push(enemy)
    }
  }

  private reinforce(count: number) {
    const { x, y, angle } = this.leader
    for (let i = 0; i < count; i++) {
      this.allies.push(ship(x, y, this.escort === 1 ? 74 : 46, angle))
    }
  }

  private repair(unit: Ship) {
    unit.hp += repairAmount(unit)
    this.effect(unit, 'heal', 24)
  }

  private effect(at: Point, kind: Effect['kind'], r: number) {
    this.effects.push({ x: at.x, y: at.y, kind, r, life: 1 })
  }

  private sail(unit: Ship, x: number, y: number, speed: number) {
    const dx = x - unit.x
    const dy = y - unit.y
    const d = Math.hypot(dx, dy)
    if (!d) {
      return true
    }
    for (const reef of this.reefs) {
      if (gap2(unit, reef) < reef.r ** 2) {
        speed *= 0.48
        break
      }
    }
    const step = Math.min(1, speed / (60 * d))
    unit.angle = Math.atan2(dx, -dy)
    unit.x += dx * step
    unit.y += dy * step
    return step === 1
  }

  private follow(speed: number) {
    const { x, y, angle } = this.leader
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (let i = 0; i < this.allies.length; i++) {
      const rank = 1 + Math.floor(i / 2)
      let side = (i % 2 ? 34 : -34) * rank
      let back = 27 * rank
      if (this.formation === 1) {
        side = 0
        back = 25 * (i + 1)
      }
      else if (this.formation === 2) {
        const arc = (i * 2 * Math.PI) / this.allies.length
        side = Math.sin(arc) * 44
        back = -Math.cos(arc) * 44
      }
      const ally = this.allies[i]
      if (this.sail(ally, seaX(x + side * cos - back * sin), seaY(y + side * sin + back * cos), speed)) {
        ally.angle = angle
      }
    }
  }

  private launch(from: Ship, target: Ship | Point, damage: number, hostile: boolean) {
    const duration = 15 + Math.round(Math.sqrt(gap2(from, target)) / 10)
    this.pulses.push({ x: from.x, y: from.y, target, hostile, damage, age: 0, duration })
  }

  /** 光弹保留出发点，追踪原目标；命中时才判定护阵，已离场的目标不转移伤害。 */
  private advancePulses() {
    let live = 0
    for (const pulse of this.pulses) {
      const { target, damage, hostile } = pulse
      const unit = 'hp' in target ? target : undefined
      if ((unit ? unit.hp : this.light) === 0) {
        continue
      }
      pulse.age++
      if (pulse.age < pulse.duration) {
        this.pulses[live++] = pulse
        continue
      }
      if (unit && hostile && this.guard > 0) {
        this.effect(unit, 'block', 26)
        continue
      }
      const amount = Math.min(damage, unit ? unit.hp : this.light)
      if (unit) {
        unit.hp -= amount
      }
      else {
        this.light -= amount
      }
      this.effects.push({
        x: target.x,
        y: target.y,
        r: unit?.hp === 0 ? 32 : 16,
        kind: hostile ? 'hurt' : 'hit',
        life: 1,
        amount,
      })
    }
    this.pulses.length = live
  }

  private engage(unit: Ship, range: number, damage: number) {
    const enemy = nearest(unit, this.enemies, range ** 2)
    if (enemy) {
      this.launch(unit, enemy, damage, false)
    }
  }

  private pursue(enemy: Ship, index: number) {
    const defender = nearest(enemy, this.allies, gap2(enemy, this.leader)) ?? this.leader
    const raid = this.mode === '守卫' && gap2(enemy, defender) > 96 ** 2
    // 破围的首领守住出口；不主动北上就无法在出生点清场。
    const blockade = this.mode === '破围' && enemy.boss && gap2(defender, this.beacon) > 128 ** 2
    const target = raid || blockade ? this.beacon : defender
    if (gap2(enemy, target) > (enemy.boss ? 40 : 28) ** 2) {
      this.sail(enemy, target.x, target.y, 44 + this.sea * 5)
    }

    // 倒序推进，已移动的船先占位，避免同一路追兵重叠围攻。
    for (let i = index + 1; i < this.enemies.length; i++) {
      const other = this.enemies[i]
      const spacing = enemy.boss || other.boss ? 34 : 25
      if (gap2(enemy, other) < spacing ** 2) {
        const angle = Math.atan2(enemy.y - other.y, enemy.x - other.x)
        enemy.x = seaX(other.x + Math.cos(angle) * spacing)
        enemy.y = seaY(other.y + Math.sin(angle) * spacing)
      }
    }
    if (blockade || (this.frame + index * 7) % 45 || gap2(enemy, target) > (enemy.boss ? 60 : 43) ** 2) {
      return
    }
    const damage = (6 + Math.floor(this.sea / 2)) * (enemy.boss ? 2 : 1)
    this.launch(enemy, target, damage, true)
  }

  private tick() {
    this.frame++
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].life -= this.effects[i].amount ? 1 / 26 : 0.05
      if (this.effects[i].life <= 0) {
        this.effects.splice(i, 1)
      }
    }
    if (this.target) {
      const rushing = this.frame - this.dashAt <= 10
      if (this.frame % (rushing ? 2 : 7) === 0) {
        this.effect(this.leader, 'wake', rushing ? 26 : 10)
      }
      if (this.sail(this.leader, this.target.x, this.target.y, rushing ? 540 : this.captain === 0 ? 146 : 118)) {
        this.target = undefined
      }
    }
    this.follow(this.escort === 0 ? 218 : 168)
    this.advancePulses()
    for (let i = this.allies.length - 1; i >= 0; i--) {
      if (this.allies[i].hp <= 0) {
        this.allies.splice(i, 1)
      }
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].hp <= 0) {
        this.enemies.splice(i, 1)
        this.kills++
      }
    }
    if (!this.leader.hp || !this.light || this.seconds <= 0) {
      this.phase = 'lost'
      this.pulses.length = 0
      return
    }
    if (this.frame % 30 === 0) {
      this.engage(this.leader, 78, this.captain === 2 ? 16 : 11)
    }
    for (let i = 0; i < this.allies.length; i++) {
      if ((this.frame + i * 5) % 30 === 3) {
        this.engage(this.allies[i], this.escort === 2 ? 98 : 72, 6)
      }
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      this.pursue(this.enemies[i], i)
    }

    const arrived = gap2(this.leader, this.beacon) <= 30 ** 2
    if (this.mode === '引航' && !this.lit && arrived) {
      this.lit = true
      this.effect(this.beacon, 'heal', 42)
    }
    if (!this.enemies.length && !this.pulses.length && (this.mode !== '引航' || this.lit)) {
      if (this.wave === 1) {
        this.phase = 'choice'
      }
      else if (this.wave < this.waves) {
        this.wave++
        this.spawn()
      }
      else if (this.mode !== '破围' || arrived) {
        this.phase = 'won'
      }
    }
  }
}
