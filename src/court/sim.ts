import type { Player, Seats } from '../data/types'

/**
 * A calm rally seen from above. Metres; the net is y = 0, the near pair plays
 * y < 0. When a seat is empty the partner covers the whole side alone, and you
 * can watch them run.
 */
export type Figure = {
  who: Player
  seat: number
  x: number
  y: number
  vx: number
  vy: number
  goalX: number
  goalY: number
  leaving: boolean
  wait: number
  /** Seconds since the last hit; the swing plays over the first bit. */
  since: number
  reach: number
}

type Flight = { from: [number, number, number]; to: [number, number, number]; bounce: number; time: number; t: number; hitter: Figure }

const HOME: [number, number][] = [[-2.5, -5.6], [2.5, -5.6], [-2.5, 5.6], [2.5, 5.6]]
const near = (seat: number) => seat < 2
const LEAD = 0.16

export class Rally {
  figures: Figure[] = []
  ball: { x: number; y: number; z: number } | null = null
  private flight: Flight | null = null
  private pause = 0.5
  private seed = 7
  private hits = 0

  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647
    return this.seed / 2147483647
  }

  /** Whoever stays, stays. Others walk off, new ones run on. */
  seat(seats: Seats, instantly = false) {
    const keep = new Set<Figure>()
    seats.forEach((who, seat) => {
      if (!who) return
      const same = this.figures.find((f) => !f.leaving && f.who.id === who.id)
      if (same) {
        if (same.seat !== seat) [same.seat, same.goalX, same.goalY] = [seat, ...HOME[seat]!]
        keep.add(same)
        return
      }
      const [hx, hy] = HOME[seat]!
      const f: Figure = {
        who, seat, vx: 0, vy: 0, goalX: hx, goalY: hy, leaving: false, since: 9, reach: 1,
        x: instantly ? hx : Math.sign(hx) * 9.4, y: instantly ? hy : hy * 0.35, wait: instantly ? 0 : 0.18 + seat * 0.13,
      }
      this.figures.push(f)
      keep.add(f)
    })
    for (const f of this.figures)
      if (!keep.has(f) && !f.leaving) {
        f.leaving = true
        f.goalX = Math.sign(HOME[f.seat]![0]) * 9.6
        f.goalY = f.y * 0.4
      }
    const lost = this.flight && (this.flight.hitter.leaving || !this.figures.includes(this.flight.hitter))
    if (!this.flight || lost || !instantly) {
      this.flight = null
      this.ball = null
      this.pause = 0.55
    }
  }

  private on() {
    return this.figures.filter((f) => !f.leaving)
  }

  private receiver(x: number, toNear: boolean) {
    const side = this.on().filter((f) => near(f.seat) === toNear)
    return side.sort((a, b) => Math.abs(HOME[a.seat]![0] - x) - Math.abs(HOME[b.seat]![0] - x))[0]
  }

  private shoot(from: Figure, x: number, y: number, z: number) {
    const toNear = !near(from.seat)
    const sgn = toNear ? -1 : 1
    // Mostly crosscourt, sometimes down the line.
    const cross = this.rnd() < 0.62 ? -Math.sign(x || 1) : Math.sign(x || 1)
    const tx = cross * (1.5 + this.rnd() * 2.1)
    const ty = sgn * (4.4 + this.rnd() * 3)
    const hitter = this.receiver(tx, toNear)
    if (!hitter) return
    // Far to run means a slower, higher ball: the others are being kind.
    const run = Math.abs(hitter.x - tx)
    this.flight = {
      from: [x, y, z],
      to: [tx, ty, 0.85 + this.rnd() * 0.35],
      bounce: 0.7,
      time: 1.12 + Math.max(0, run - 2) * 0.17 + this.rnd() * 0.16,
      t: 0,
      hitter,
    }
    for (const f of this.on()) {
      const [hx, hy] = HOME[f.seat]!
      const alone = !this.on().some((o) => o !== f && near(o.seat) === near(f.seat))
      if (f === hitter) {
        // Stand so the ball meets the racket, not the chest.
        f.reach = tx >= f.x ? 1 : -1
        f.goalX = tx - f.reach * 0.62
        f.goalY = ty + sgn * 0.25
      } else {
        f.goalX = alone ? hx * 0.25 : hx * 0.86 + tx * 0.1
        f.goalY = near(f.seat) === toNear ? hy * 0.94 : hy * 0.86
      }
    }
  }

  step(dt: number) {
    for (const f of this.figures) {
      f.since += dt
      if ((f.wait -= dt) > 0) continue
      const k = f.leaving ? 9 : 26
      const d = 2 * Math.sqrt(k)
      const cap = f.leaving ? 5.2 : 7.5
      f.vx += (k * (f.goalX - f.x) - d * f.vx) * dt
      f.vy += (k * (f.goalY - f.y) - d * f.vy) * dt
      const v = Math.hypot(f.vx, f.vy)
      if (v > cap) [f.vx, f.vy] = [(f.vx / v) * cap, (f.vy / v) * cap]
      f.x += f.vx * dt
      f.y += f.vy * dt
    }
    this.figures = this.figures.filter((f) => !(f.leaving && Math.abs(f.x) > 9))

    if (!this.flight) {
      const on = this.on()
      const ready = on.length > 2 && on.every((f) => Math.hypot(f.x - f.goalX, f.y - f.goalY) < 0.5)
      if (ready && !this.figures.some((f) => f.leaving) && (this.pause -= dt) < 0) {
        const server = on[this.hits % on.length]!
        server.since = LEAD
        this.shoot(server, server.x + 0.55, server.y, 1.1)
      }
      return
    }

    const s = this.flight
    s.t += dt
    if (s.t > s.time - LEAD && s.hitter.since > 0.7) s.hitter.since = 0
    if (s.t >= s.time) {
      this.hits++
      this.shoot(s.hitter, s.to[0], s.to[1], s.to[2])
      return
    }
    const u = s.t / s.time
    const x = s.from[0] + (s.to[0] - s.from[0]) * u
    const y = s.from[1] + (s.to[1] - s.from[1]) * u
    let z: number
    if (u < s.bounce) {
      const v = u / s.bounce
      z = s.from[2] * (1 - v) + 0.04 * v + (1.1 + s.time * 1.05) * 4 * v * (1 - v) * 0.8
    } else {
      const v = (u - s.bounce) / (1 - s.bounce)
      z = 0.04 * (1 - v) + s.to[2] * v + 0.55 * 4 * v * (1 - v) * 0.6
    }
    this.ball = { x, y, z }
  }
}

export const seatAt = (seat: number) => HOME[seat]!
