import { describe, expect, it, vi } from 'vitest'
import { Rally } from '../court/sim'
import { clubs, DemoRepo, people } from './demo'
import { blocker, evenest, insideHours, lean, price, whyNot } from './rules'
import type { Match, Seats } from './types'

const seats = (...l: number[]) => l.map((level, i) => ({ id: `p${i}`, name: `p${i}`, level })) as unknown as Seats
const match = (o: Partial<Match> = {}): Match => ({
  id: 'x', clubId: 'gezira', court: 0, day: '2027-06-01', start: 600, minutes: 90, seats: seats(3, 3, 3, 3),
  ownerId: 'p0', open: true, levels: [3, 4], leavingId: null, ...o,
})

describe('courts', () => {
  it('touching is not overlapping', () => {
    const m = match()
    expect(blocker({ ...m, start: 690 }, [m])).toBeUndefined()
    expect(blocker({ ...m, start: 660 }, [m])).toBe(m)
    expect(blocker({ ...m, court: 1 }, [m])).toBeUndefined()
    expect(blocker(m, [m], 'x')).toBeUndefined()
  })
  it('charges each half hour at its own rate', () => {
    expect(price(clubs[0]!, 10 * 60, 90)).toBe(600)
    expect(price(clubs[0]!, 16 * 60 + 30, 60)).toBe(200 + 280)
  })
})

describe('sides', () => {
  it('finds the most even split', () => {
    const best = evenest(seats(5, 4, 2, 3))
    expect(lean(best)).toBeCloseTo(0)
    expect(new Set(best.map((p) => p!.id)).size).toBe(4)
  })
  it('leaves an even match alone', () => {
    const s = seats(3, 4, 4, 3)
    expect(evenest(s)).toEqual(s)
  })
})

describe('the demo club', () => {
  it('starts without a single clash', async () => {
    const all = (await new DemoRepo().load()).taken
    for (const t of all) {
      expect(blocker(t, all, t.id)).toBeUndefined()
      expect(insideHours(t)).toBe(true)
    }
  })
  it('takes a spot once', async () => {
    const r = new DemoRepo()
    const m = (await r.load()).matches.find((x) => x.open && !whyNot(x, people.me))!
    await r.take(m.id)
    expect((await r.load()).matches.find((x) => x.id === m.id)!.seats).toContain(people.me)
    await expect(r.take(m.id)).rejects.toThrow("already in")
  })
  it('keeps you in until somebody takes over', async () => {
    vi.useFakeTimers()
    const r = new DemoRepo()
    const id = (await r.load()).matches.find((x) => x.ownerId === 'me' && !x.seats.includes(null))!.id
    const has = async () => (await r.load()).taken && (await r.load()).matches.find((x) => x.id === id)?.seats.some((s) => s?.id === 'me')
    await r.leave(id, true)
    expect(await has()).toBe(true)
    vi.runAllTimers()
    expect(await has()).toBeFalsy()
    vi.useRealTimers()
  })
})

describe('the rally', () => {
  const play = (s: Seats, seconds: number) => {
    const r = new Rally()
    r.seat(s, true)
    let wide = 0
    let seen = 0
    for (let i = 0; i < seconds * 120; i++) {
      r.step(1 / 120)
      for (const f of r.figures) if (Math.abs(f.x) > 5 || Math.abs(f.y) > 10) wide++
      if (r.ball) (seen++, expect(r.ball.z).toBeGreaterThan(0))
    }
    return { r, wide, seen }
  }
  it('goes on for minutes with nobody leaving the court', () => {
    const { wide, seen } = play(seats(3, 3, 3, 3), 120)
    expect(wide).toBe(0)
    expect(seen).toBeGreaterThan(100 * 120)
  })
  it('three can keep it going too, just with more running', () => {
    const s = seats(3, 3, 3, 3)
    expect(play([s[0], s[1], s[2], null], 60).seen).toBeGreaterThan(50 * 120)
  })
  it('lets people walk off when the match changes', () => {
    const { r } = play(seats(3, 3, 3, 3), 3)
    r.seat([people.omar, people.salma, null, people.karim])
    for (let i = 0; i < 6 * 120; i++) r.step(1 / 120)
    expect(r.figures.map((f) => f.who.name).sort()).toEqual(['Karim', 'Omar', 'Salma'])
  })
})
