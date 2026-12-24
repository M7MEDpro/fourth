import { addDays, dayKey } from '../lib/time'
import type { Repo, Snapshot } from './repo'
import { blocker, emptySeat, gone, insideHours, LENGTHS, whyNot } from './rules'
import { type Club, type Match, type NewMatch, type Player, Refused, type Seats } from './types'

const p = (id: string, name: string, level: number): Player => ({ id, name, level })

export const people = {
  me: p('me', 'You', 3.5),
  omar: p('omar', 'Omar', 3.6),
  salma: p('salma', 'Salma', 3.4),
  karim: p('karim', 'Karim', 3.9),
  nadine: p('nadine', 'Nadine', 4.2),
  youssef: p('youssef', 'Youssef', 2.8),
  farida: p('farida', 'Farida', 3.1),
  tarek: p('tarek', 'Tarek', 4.6),
  laila: p('laila', 'Laila', 3.3),
  hassan: p('hassan', 'Hassan', 2.5),
  dina: p('dina', 'Dina', 3.8),
  adam: p('adam', 'Adam', 4.4),
  mona: p('mona', 'Mona', 2.9),
  ziad: p('ziad', 'Ziad', 3.7),
}

export const clubs: Club[] = [
  { id: 'gezira', name: 'Gezira Padel', area: 'Zamalek', courts: ['Court 1', 'Court 2', 'Court 3', 'Court 4'], hour: 400, peak: 560 },
  { id: 'corniche', name: 'Corniche Courts', area: 'Maadi', courts: ['River', 'Garden', 'Indoor'], hour: 360, peak: 480 },
  { id: 'fifth', name: 'Fifth Wall', area: 'New Cairo', courts: ['North', 'South', 'East', 'West'], hour: 440, peak: 600 },
]

function week(today: string): Match[] {
  const { me, omar, salma, karim, nadine, youssef, farida, tarek, laila, hassan, dina, adam, mona, ziad } = people
  let n = 0
  const m = (
    clubId: string, court: number, in_: number, start: number, minutes: number, seats: Seats,
    o: Partial<Match> = {},
  ): Match => ({
    id: `m${++n}`, clubId, court, day: addDays(today, in_), start, minutes, seats,
    ownerId: seats.find((s) => s)?.id ?? 'desk', open: false, levels: [2, 5], leavingId: null, ...o,
  })
  const h = (hour: number, min = 0) => hour * 60 + min

  const all = [
    // One short.
    m('gezira', 1, 0, h(20), 90, [omar, salma, karim, null], { open: true, levels: [3, 4] }),
    m('corniche', 0, 0, h(21), 60, [laila, null, dina, ziad], { open: true, levels: [3, 4] }),
    m('fifth', 2, 0, h(22), 90, [null, tarek, adam, nadine], { open: true, levels: [4, 5] }),
    m('gezira', 3, 1, h(18, 30), 90, [youssef, mona, null, farida], { open: true, levels: [2.5, 3.5] }),
    m('fifth', 0, 1, h(20), 120, [ziad, dina, karim, null], { open: true, levels: [3, 4.5] }),
    m('corniche', 2, 2, h(19), 90, [null, omar, laila, salma], { open: true, levels: [3, 4] }),
    m('gezira', 0, 3, h(17), 60, [hassan, mona, youssef, null], { open: true, levels: [2, 3.5] }),
    // Mine.
    m('gezira', 2, 2, h(20, 30), 90, [me, nadine, hassan, farida], { ownerId: 'me' }),
    m('corniche', 1, 4, h(19, 30), 60, [me, ziad, laila, null], { ownerId: 'me' }),
  ]

  // Everybody else's bookings, the same every time.
  const crowd = [omar, salma, karim, nadine, youssef, farida, tarek, laila, hassan, dina, adam, mona, ziad]
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let day = 0; day < 7; day++)
    for (const c of clubs)
      c.courts.forEach((_, court) => {
        for (let t = 8 * 60; t < 23 * 60; ) {
          const minutes = LENGTHS[Math.floor(rnd() * 3)]!
          const busy = t < h(16) ? 0.24 : t < h(18) ? 0.42 : 0.62
          const from = Math.floor(rnd() * crowd.length)
          const four = [0, 3, 5, 9].map((k) => crowd[(from + k) % crowd.length]!) as Seats
          const one = m(c.id, court, day, t, minutes, four)
          if (rnd() < busy && insideHours(one) && !blocker(one, all)) {
            all.push(one)
            t += minutes + (rnd() < 0.5 ? 0 : 30)
          } else t += 30
        }
      })
  return all
}

/** Everything the real thing does, in this tab only. */
export class DemoRepo implements Repo {
  private today: string
  private all: Match[]
  private listeners = new Set<() => void>()
  private ids = 1000

  constructor(now = new Date()) {
    this.today = dayKey(now)
    this.all = week(this.today)
  }

  async load(): Promise<Snapshot> {
    const { me } = people
    return {
      me,
      today: this.today,
      clubs,
      matches: this.all.filter((m) => m.open || m.leavingId || m.seats.some((s) => s?.id === me.id)),
      taken: this.all,
      desk: this.all.filter((m) => m.clubId === 'gezira'),
    }
  }

  private get(id: string) {
    const m = this.all.find((x) => x.id === id)
    if (!m) throw new Refused('That match is gone')
    return m
  }
  private put(m: Match) {
    this.all = this.all.map((x) => (x.id === m.id ? m : x))
  }

  async book(n: NewMatch) {
    const id = `n${this.ids++}`
    const m: Match = { ...n, id, ownerId: 'me', seats: [people.me, null, null, null], leavingId: null }
    if (!insideHours(m)) throw new Refused('The club is closed then')
    if (m.start < gone(m.day, this.today)) throw new Refused('That hour is gone')
    if (blocker(m, this.all)) throw new Refused('Somebody just booked that court')
    this.all = [...this.all, m]
    if (n.open) this.someoneTurnsUp(id)
    return id
  }

  async take(id: string) {
    const m = this.get(id)
    const no = whyNot(m, people.me)
    if (no) throw new Refused(no)
    const at = emptySeat(m)
    this.put({ ...m, seats: m.seats.with(at, people.me) as Seats, leavingId: m.seats.includes(null) ? m.leavingId : null })
  }

  async leave(id: string, wants: boolean) {
    this.put({ ...this.get(id), leavingId: wants ? 'me' : null })
    if (wants) this.someoneTurnsUp(id)
  }

  async setOpen(id: string, open: boolean, levels: [number, number]) {
    this.put({ ...this.get(id), open, levels })
    if (open) this.someoneTurnsUp(id)
  }

  async move(id: string, to: { court: number; day: string; start: number }) {
    const m = { ...this.get(id), ...to }
    if (!insideHours(m)) throw new Refused('The club is closed then')
    if (blocker(m, this.all, id)) throw new Refused('That court is taken then')
    this.put(m)
  }

  async arrange(id: string, seats: Seats) {
    this.put({ ...this.get(id), seats })
  }

  async cancel(id: string) {
    this.all = this.all.filter((m) => m.id !== id)
  }

  watch(changed: () => void) {
    this.listeners.add(changed)
    return () => void this.listeners.delete(changed)
  }

  /** Stands in for the rest of the city: a few seconds later, somebody joins. */
  private someoneTurnsUp(id: string) {
    setTimeout(() => {
      const m = this.all.find((x) => x.id === id)
      if (!m || emptySeat(m) < 0 || (!m.open && !m.leavingId)) return
      const who = Object.values(people).find(
        (x) => x.id !== 'me' && !m.seats.some((s) => s?.id === x.id) && x.level >= m.levels[0] && x.level <= m.levels[1],
      )
      if (!who) return
      const free = m.seats.includes(null)
      this.put({ ...m, seats: m.seats.with(emptySeat(m), who) as Seats, leavingId: free ? m.leavingId : null })
      this.listeners.forEach((f) => f())
    }, 5200)
  }
}
