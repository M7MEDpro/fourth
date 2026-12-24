import type { Figure, Rally } from './sim'
import { seatAt } from './sim'

const GREEN = '#2B6A54'
const GREEN_OUT = '#245A48'
const CHALK = '#F7F3F1'
const PINK = '#F3C9CF'
const DEEP = '#17392E'
const BALL = '#EFE04E'

export type View = { p: (x: number, y: number, z?: number) => [number, number, number]; w: number; h: number }

/** A fixed camera above and behind the near glass. */
export function view(w: number, h: number): View {
  const eye = [0, -20.5, 19.5] as const
  const look = [0, -0.4, 0] as const
  const fy = look[1] - eye[1]
  const fz = look[2] - eye[2]
  const len = Math.hypot(fy, fz)
  const [f1, f2] = [fy / len, fz / len]
  const raw = (x: number, y: number, z = 0): [number, number, number] => {
    const dy = y - eye[1]
    const dz = z - eye[2]
    const depth = dy * f1 + dz * f2
    const up = dy * -f2 + dz * f1
    return [x / depth, -up / depth, 1 / depth]
  }
  // Fit the slab, the glass and a little air.
  const pts = [raw(-6, -11), raw(6, -11), raw(-6, 11), raw(6, 11), raw(0, 10, 3), raw(0, -11, 0)]
  const xs = pts.map((q) => q[0])
  const ys = pts.map((q) => q[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const s = Math.min((w * 0.97) / (x1 - x0), (h * 0.96) / (y1 - y0))
  const ox = w / 2 - ((x0 + x1) / 2) * s
  const oy = h / 2 - ((y0 + y1) / 2) * s
  return { w, h, p: (x, y, z = 0) => (([a, b, k]) => [ox + a * s, oy + b * s, k * s] as [number, number, number])(raw(x, y, z)) }
}

export function draw(c: CanvasRenderingContext2D, v: View, r: Rally, empty: number, time: number, meId: string) {
  const { p } = v
  c.clearRect(0, 0, v.w, v.h)
  const path = (pts: [number, number, number?][], close = true) => {
    c.beginPath()
    pts.forEach(([x, y, z], i) => {
      const [a, b] = p(x, y, z)
      i ? c.lineTo(a, b) : c.moveTo(a, b)
    })
    if (close) c.closePath()
  }
  const quad = (x0: number, y0: number, x1: number, y1: number, fill: string) => {
    path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])
    c.fillStyle = fill
    c.fill()
  }

  // Slab, court, lines.
  quad(-6, -11, 6, 11, GREEN_OUT)
  quad(-5, -10, 5, 10, GREEN)
  const L = 0.05
  for (const y of [-6.95, 6.95]) quad(-5, y - L, 5, y + L, CHALK)
  quad(-L, -6.95, L, 6.95, CHALK)

  // The seat nobody has taken.
  if (empty >= 0) {
    const [x, y] = seatAt(empty)
    const beat = (Math.sin(time * 2.1) + 1) / 2
    c.lineWidth = Math.max(1.5, p(x, y)[2] * 0.06)
    for (const [rad, a] of [[0.95, 0.95], [0.95 + beat * 0.32, 0.45 * (1 - beat)]] as const) {
      c.beginPath()
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * Math.PI * 2
        const [a1, b1] = p(x + Math.cos(t) * rad, y + Math.sin(t) * rad)
        i ? c.lineTo(a1, b1) : c.moveTo(a1, b1)
      }
      c.globalAlpha = a
      c.strokeStyle = CHALK
      c.stroke()
    }
    c.globalAlpha = 0.14
    c.fillStyle = CHALK
    c.fill()
    c.globalAlpha = 1
  }

  // Far glass, behind everyone.
  path([[-5, 10, 0], [5, 10, 0], [5, 10, 3], [-5, 10, 3]])
  c.fillStyle = 'rgba(247,243,241,.26)'
  c.fill()
  c.strokeStyle = 'rgba(23,57,46,.55)'
  c.lineWidth = 1.5
  for (let x = -5; x <= 5; x += 2.5) {
    path([[x, 10, 0], [x, 10, 3]], false)
    c.stroke()
  }
  path([[-5, 10, 3], [5, 10, 3]], false)
  c.stroke()
  for (const s of [-1, 1]) {
    for (const [a, b] of [[10, 6], [-6, -10]] as const) {
      path([[5 * s, a, 0], [5 * s, b, 0], [5 * s, b, 3], [5 * s, a, 3]])
      c.fillStyle = 'rgba(247,243,241,.13)'
      c.fill()
      c.stroke()
    }
  }

  // Back to front, with the net in the middle.
  const things: { y: number; draw: () => void }[] = r.figures.map((f) => ({ y: f.y, draw: () => figure(c, v, f, time, meId) }))
  things.push({ y: 0, draw: () => net(c, v) })
  const b = r.ball
  if (b) {
    things.push({
      y: b.y - 0.02,
      draw: () => {
        const [x, y, k] = p(b.x, b.y, b.z)
        c.fillStyle = BALL
        c.beginPath()
        c.arc(x, y, Math.max(3.2, k * 0.16), 0, 7)
        c.fill()
      },
    })
    const [x, y, k] = p(b.x, b.y)
    c.fillStyle = `rgba(12,34,27,${0.4 / (1 + b.z * 0.5)})`
    c.beginPath()
    c.ellipse(x, y, k * 0.17, k * 0.09, 0, 0, 7)
    c.fill()
  }
  things.sort((a, z) => z.y - a.y).forEach((t) => t.draw())

  // Near glass, thin enough to see through.
  path([[-5, -10, 0], [5, -10, 0], [5, -10, 3], [-5, -10, 3]])
  c.fillStyle = 'rgba(247,243,241,.07)'
  c.fill()
  c.strokeStyle = 'rgba(247,243,241,.4)'
  c.lineWidth = 1.5
  c.stroke()
}

function net(c: CanvasRenderingContext2D, { p }: View) {
  const line = (a: [number, number, number], b: [number, number, number]) => {
    const [x0, y0] = p(...a)
    const [x1, y1] = p(...b)
    c.beginPath()
    c.moveTo(x0, y0)
    c.lineTo(x1, y1)
    c.stroke()
  }
  c.strokeStyle = 'rgba(16,42,34,.5)'
  c.lineWidth = 1
  for (let x = -5; x <= 5.01; x += 0.25) line([x, 0, 0.05], [x, 0, 0.88])
  for (let z = 0.15; z < 0.88; z += 0.18) line([-5, 0, z], [5, 0, z])
  c.strokeStyle = CHALK
  c.lineWidth = 3
  line([-5, 0, 0.9], [5, 0, 0.9])
  c.strokeStyle = DEEP
  c.lineWidth = 4
  for (const s of [-5, 5]) line([s, 0, 0], [s, 0, 1])
}

/** The pieces are a bit larger than life, so faces of a court this size read. */
const BIG = 1.24

function figure(c: CanvasRenderingContext2D, v: View, f: Figure, time: number, meId: string) {
  const p: View['p'] = (x, y, z = 0) => {
    const [a, b, k] = v.p(f.x + (x - f.x) * BIG, f.y + (y - f.y) * BIG, z * BIG)
    return [a, b, k * BIG]
  }
  const mine = f.who.id === meId
  const shirt = mine ? DEEP : f.seat < 2 ? CHALK : PINK
  const speed = Math.hypot(f.vx, f.vy)
  const hop = Math.abs(Math.sin(time * 9 + f.seat)) * Math.min(0.13, speed * 0.035)
  const [fx, fy, k] = p(f.x, f.y)

  c.fillStyle = 'rgba(12,34,27,.34)'
  c.beginPath()
  c.ellipse(fx, fy, k * 0.44, k * 0.23, 0, 0, 7)
  c.fill()

  // A turned wooden piece: narrow foot, wide shoulders, round head.
  const lean = Math.max(-0.3, Math.min(0.3, f.vx * 0.05))
  const [bx, by] = p(f.x, f.y, 0.06 + hop)
  const [sx, sy, sk] = p(f.x + lean, f.y, 1.28 + hop)
  const [hx, hy, hk] = p(f.x + lean * 1.25, f.y, 1.74 + hop)
  const foot = k * 0.17
  const wide = sk * 0.36

  // Racket, on whichever side the ball comes.
  const s = f.since
  const swing = s < 0.16 ? -1.0 + (s / 0.16) * 1.1 : s < 0.5 ? 0.1 + 1.25 * (1 - Math.pow(1 - (s - 0.16) / 0.34, 3)) : 1.35 * Math.max(0, 1 - (s - 0.5) / 0.5) - 0.35 * Math.min(1, (s - 0.5) / 0.5)
  const up = f.seat < 2 ? 1 : -1
  const hand = { x: f.x + lean + f.reach * 0.42, y: f.y, z: 0.98 + hop }
  const tip = {
    x: hand.x + f.reach * Math.cos(swing) * 0.5,
    y: hand.y + up * Math.sin(swing) * 0.62,
    z: hand.z + 0.16 + Math.max(0, swing) * 0.22,
  }
  const racket = () => {
    const [ax, ay, ak] = p(hand.x, hand.y, hand.z)
    const [tx, ty, tk] = p(tip.x, tip.y, tip.z)
    c.lineCap = 'round'
    c.strokeStyle = shirt
    c.lineWidth = sk * 0.17
    c.beginPath()
    c.moveTo(sx + f.reach * wide * 0.72, sy + sk * 0.08)
    c.lineTo(ax, ay)
    c.stroke()
    c.strokeStyle = '#10291F'
    c.lineWidth = ak * 0.09
    c.beginPath()
    c.moveTo(ax, ay)
    c.lineTo(tx, ty)
    c.stroke()
    c.fillStyle = '#10291F'
    c.beginPath()
    c.ellipse(tx, ty, tk * 0.25, tk * 0.21, Math.atan2(ty - ay, tx - ax), 0, 7)
    c.fill()
  }
  const behind = up * Math.sin(swing) > 0
  if (behind) racket()

  c.fillStyle = shirt
  c.beginPath()
  c.moveTo(bx - foot, by)
  c.bezierCurveTo(bx - foot * 0.9, by - (by - sy) * 0.55, sx - wide, sy + (by - sy) * 0.45, sx - wide, sy)
  c.arc(sx, sy, wide, Math.PI, 0)
  c.bezierCurveTo(sx + wide, sy + (by - sy) * 0.45, bx + foot * 0.9, by - (by - sy) * 0.55, bx + foot, by)
  c.quadraticCurveTo(bx, by + foot * 0.8, bx - foot, by)
  c.fill()
  // One soft side, so it reads as round.
  c.save()
  c.clip()
  c.fillStyle = mine ? 'rgba(0,0,0,.28)' : 'rgba(70,30,45,.12)'
  c.beginPath()
  c.ellipse(sx + wide * 0.95, (sy + by) / 2, wide * 0.8, by - sy, 0, 0, 7)
  c.fill()
  c.restore()

  c.fillStyle = shirt
  c.beginPath()
  c.arc(hx, hy, hk * 0.235, 0, 7)
  c.fill()
  c.strokeStyle = GREEN
  c.lineWidth = Math.max(1, hk * 0.045)
  c.beginPath()
  c.arc(hx, hy, hk * 0.255, 0.35, Math.PI - 0.35)
  c.stroke()
  if (!behind) racket()

  // Named at their feet.
  const fade = Math.max(0, 1 - Math.max(0, Math.abs(f.x) - 4.5) / 2)
  c.globalAlpha = fade
  c.font = `600 ${Math.max(13, k * 0.33)}px "Special Gothic Variable", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'top'
  c.fillStyle = CHALK
  c.fillText(f.who.name, fx, fy + k * 0.3)
  c.globalAlpha = 1
}
