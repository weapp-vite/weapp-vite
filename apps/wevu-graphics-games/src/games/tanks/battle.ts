import type { GameSnapshot } from '../../types'

export interface Point { x: number, z: number }
export interface Tank extends Point {
  hp: number
  heading: number
  aim: number
  cooldown: number
  hit: number
  recoil: number
}

interface Shot extends Point { dx: number, dz: number, friendly: boolean }
interface Burst extends Point { age: number, size: number }

export const waves = 3
export const armor = 5
const radius = 0.55
const speed = 4.6
const reload = 0.24

function tank(x: number, z: number, hp: number, heading: number): Tank {
  return { x, z, hp, heading, aim: heading, cooldown: 0, hit: 0, recoil: 0 }
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function turn(current: number, target: number, step: number) {
  const delta = target - current
  return current + Math.max(-step, Math.min(step, Math.atan2(Math.sin(delta), Math.cos(delta))))
}

export class Battle {
  phase: GameSnapshot['phase'] = 'ready'
  readonly player = tank(0, 3.65, armor, 0)
  readonly enemies: Tank[] = []
  readonly shots: Shot[] = []
  readonly bursts: Burst[] = []
  readonly crates = [
    [-2.75, -4.55],
    [-1.6, -4.55],
    [2.55, -3.65],
    [-0.55, -1.35],
    [0.55, -1.35],
    [-2.85, 1],
    [2.85, 1],
  ].map(([x, z]) => ({ x, z, hp: 2 }))

  wave = 0
  score = 0
  elapsed = 0
  intermission = 0
  destination?: Point
  salvo = 0

  constructor() {
    this.spawn()
  }

  private spawn() {
    this.wave++
    // 从远离玩家的一端出场，避免重叠出生或在玩家身上命中。
    const far = this.player.z > -2
    const z = far ? -7.65 : 4.1
    const count = this.wave === 1 ? 2 : 3
    for (let i = 0; i < count; i++) {
      const enemy = tank((i - (count - 1) / 2) * (count === 2 ? 4.6 : 2.75), z, this.wave === waves ? 3 : 2, far ? Math.PI : 0)
      enemy.cooldown = 1.05 + i * 0.48
      this.enemies.push(enemy)
    }
  }

  private free(unit: Tank, x: number, z: number) {
    if (Math.abs(x) > 3.72 || z < -8.72 || z > 4.88) {
      return false
    }
    for (const crate of this.crates) {
      if (Math.abs(x - crate.x) < 1.04 && Math.abs(z - crate.z) < 1.04) {
        return false
      }
    }
    if (unit !== this.player && Math.hypot(this.player.x - x, this.player.z - z) < radius * 2) {
      return false
    }
    for (const other of this.enemies) {
      if (unit !== other && Math.hypot(other.x - x, other.z - z) < radius * 2) {
        return false
      }
    }
    return true
  }

  private move(unit: Tank, dx: number, dz: number, dt: number) {
    if (this.free(unit, unit.x + dx, unit.z)) {
      unit.x += dx
    }
    if (this.free(unit, unit.x, unit.z + dz)) {
      unit.z += dz
    }
    if (dx || dz) {
      unit.heading = turn(unit.heading, Math.atan2(-dx, -dz), dt * 9)
    }
  }

  private fire(unit: Tank) {
    const friendly = unit === this.player
    const velocity = friendly ? 16 : 3.2 + this.wave * 0.42
    this.shots.push({ x: unit.x, z: unit.z, dx: -Math.sin(unit.aim) * velocity, dz: -Math.cos(unit.aim) * velocity, friendly })
    unit.cooldown = friendly ? reload : 2.55 - this.wave * 0.24
    unit.recoil = 0.14
  }

  private impact(shot: Shot) {
    for (const [i, crate] of this.crates.entries()) {
      if (Math.abs(shot.x - crate.x) < 0.59 && Math.abs(shot.z - crate.z) < 0.59) {
        if (--crate.hp === 0) {
          this.crates.splice(i, 1)
        }
        this.bursts.push({ x: shot.x, z: shot.z, age: 0, size: crate.hp ? 0.5 : 1 })
        return true
      }
    }
    const target = shot.friendly ? this.enemies.find(enemy => distance(shot, enemy) < 0.69) : this.player
    if (!target || distance(shot, target) >= 0.69) {
      return false
    }
    if (target !== this.player || target.hit <= 0) {
      target.hit = shot.friendly ? 0.1 : 0.82
      if (--target.hp === 0) {
        if (shot.friendly) {
          this.enemies.splice(this.enemies.indexOf(target), 1)
          this.score += 100
        }
        else {
          this.phase = 'lost'
        }
      }
    }
    this.bursts.push({ x: target.x, z: target.z, age: 0, size: target.hp ? 0.55 : 1.55 })
    return true
  }

  step(dt: number, dx: number, dz: number, firing: boolean) {
    if (this.phase !== 'playing') {
      return
    }
    this.elapsed += dt
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i].age += dt
      if (this.bursts[i].age > 0.46) {
        this.bursts.splice(i, 1)
      }
    }
    const player = this.player
    player.hit -= dt
    player.recoil -= dt
    player.cooldown -= dt
    if (dx || dz) {
      this.destination = undefined
    }
    else if (this.destination) {
      dx = this.destination.x - player.x
      dz = this.destination.z - player.z
      if (Math.hypot(dx, dz) < speed * dt) {
        this.destination = undefined
      }
    }
    const travel = speed * dt / (Math.hypot(dx, dz) || 1)
    this.move(player, dx * travel, dz * travel, dt)
    if (this.intermission > 0) {
      this.intermission -= dt
      if (this.intermission <= 0) {
        this.spawn()
      }
      return
    }
    let nearest = Infinity
    for (const [i, enemy] of this.enemies.entries()) {
      enemy.hit -= dt
      enemy.recoil -= dt
      enemy.cooldown -= dt
      const range = distance(player, enemy)
      const heading = Math.atan2(enemy.x - player.x, enemy.z - player.z)
      const patrol = Math.sin(this.elapsed * 1.55 + i * 2) * 0.87
      const approach = range > 3.5 ? 0.83 + this.wave * 0.14 : 0
      this.move(enemy, dt * (patrol - Math.sin(heading) * approach), -dt * Math.cos(heading) * approach, dt)
      enemy.aim = Math.atan2(enemy.x - player.x, enemy.z - player.z)
      if (enemy.cooldown <= 0) {
        this.fire(enemy)
      }
      if (range < nearest) {
        nearest = range
        player.aim = enemy.aim + Math.PI
      }
    }
    if ((firing || this.salvo > 0) && player.cooldown <= 0) {
      this.fire(player)
      this.salvo = Math.max(0, this.salvo - 1)
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]
      shot.x += shot.dx * dt
      shot.z += shot.dz * dt
      if (Math.abs(shot.x) > 4.35 || shot.z < -9.35 || shot.z > 5.5 || this.impact(shot)) {
        this.shots.splice(i, 1)
      }
      if (!player.hp) {
        return
      }
      if (!this.enemies.length) {
        this.shots.length = 0
        this.salvo = 0
        if (this.wave === waves) {
          this.phase = 'won'
        }
        else {
          this.intermission = 1.1
        }
        return
      }
    }
  }
}
