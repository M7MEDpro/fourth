import type { Club, Match, Player, Seats, Taken } from './types'

export const OPENS = 8 * 60
export const CLOSES = 24 * 60
export const STEP = 30
export const LENGTHS = [60, 90, 120]
const PEAK_FROM = 17 * 60

export const overlaps = (a: Pick<Taken, 'start' | 'minutes'>, b: Pick<Taken, 'start' | 'minutes'>) =>
  a.start < b.start + b.minutes && b.start < a.start + a.minutes

export type Slot = Pick<Taken, 'clubId' | 'court' | 'day' | 'start' | 'minutes'>

/** Whatever is in the way of `slot`, or nothing. */
export const blocker = <T extends Taken>(slot: Slot, all: T[], self?: string): T | undefined =>
  all.find(
    (t) => t.id !== self && t.clubId === slot.clubId && t.court === slot.court && t.day === slot.day && overlaps(t, slot),
  )

/** Minutes gone today; nothing before that can be booked. */
export const gone = (day: string, today: string, now = new Date()) =>
  day > today ? 0 : day < today ? CLOSES : now.getHours() * 60 + now.getMinutes()

export const insideHours = (s: Pick<Slot, 'start' | 'minutes'>) => s.start >= OPENS && s.start + s.minutes <= CLOSES

/** Courts cost more after five. Billed by the half hour. */
export function price(club: Club, start: number, minutes: number) {
  let sum = 0
  for (let t = start; t < start + minutes; t += STEP) sum += (t >= PEAK_FROM ? club.peak : club.hour) / 2
  return sum
}

export const players = (seats: Seats) => seats.filter((p): p is Player => p !== null)
export const emptySeat = (m: Match) => {
  const free = m.seats.indexOf(null)
  if (free >= 0) return free
  return m.leavingId ? m.seats.findIndex((p) => p?.id === m.leavingId) : -1
}

export const average = (seats: Seats) => {
  const all = players(seats)
  return all.length ? all.reduce((a, p) => a + p.level, 0) / all.length : 0
}

/** How much stronger the first pair is. Negative means the second is. */
export const lean = (s: Seats) => (s[0]?.level ?? 0) + (s[1]?.level ?? 0) - (s[2]?.level ?? 0) - (s[3]?.level ?? 0)

/** The most even way to split four players. There are only three. */
export function evenest(s: Seats): Seats {
  const [a, b, c, d] = s
  const ways: Seats[] = [
    [a, b, c, d],
    [a, c, b, d],
    [a, d, c, b],
  ]
  return ways.reduce((best, w) => (Math.abs(lean(w)) < Math.abs(lean(best)) - 1e-9 ? w : best))
}

export function whyNot(m: Match, me: Player): string | null {
  if (m.seats.some((p) => p?.id === me.id)) return "You're already in this one"
  if (emptySeat(m) < 0) return 'All four are in'
  const [lo, hi] = m.levels
  if (me.level < lo || me.level > hi) return `They asked for level ${lo.toFixed(1)} to ${hi.toFixed(1)}`
  return null
}
