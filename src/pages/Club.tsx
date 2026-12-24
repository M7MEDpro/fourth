import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { type At, Board, Days, Piece, place } from '../board/Board'
import type { Snapshot } from '../data/repo'
import { blocker, CLOSES, OPENS, players, price, STEP } from '../data/rules'
import { act, say } from '../data/store'
import type { Match } from '../data/types'
import { spring } from '../lib/motion'
import { addDays, clock, dayName, shortDay } from '../lib/time'

/** The desk: every booking of the day, and it all moves. */
export function Club({ snap }: { snap: Snapshot }) {
  const { today, desk, clubs } = snap
  const club = clubs.find((c) => c.id === desk[0]?.clubId)
  const [day, setDay] = useState(today)
  const [picked, setPicked] = useState<string | null>(null)
  const [hover, setHover] = useState<(At & { id: string; minutes: number }) | null>(null)
  const [moved, setMoved] = useState<Record<string, At>>({})
  const [bump, setBump] = useState<{ id: string; n: number }>({ id: '', n: 0 })
  const grid = useRef<HTMLDivElement>(null)

  const all = useMemo(() => desk.map((m) => ({ ...m, ...moved[m.id] })), [desk, moved])
  if (!club)
    return (
      <div className="stopped">
        <h1>This is for club staff</h1>
        <p>Ask your club to add you, and its bookings show up here.</p>
      </div>
    )

  const here = all.filter((m) => m.day === day)
  const sel = here.find((m) => m.id === picked)
  const inTheWay = hover && blocker({ ...hover, clubId: club.id, day }, here, hover.id)

  // The bars follow the booking while it's still in your hand.
  const live = here.map((m) => (hover?.id === m.id && !inTheWay ? { ...m, ...hover } : m))
  const halves = Array.from({ length: (CLOSES - OPENS) / STEP }, (_, i) => OPENS + i * STEP)
  const load = halves.map((t) => live.filter((m) => m.start <= t && t < m.start + m.minutes).length / club.courts.length)
  const full = Math.round((load.reduce((a, b) => a + b, 0) / load.length) * 100)
  const sum = live.reduce((a, m) => a + price(club, m.start, m.minutes), 0)

  const drop = (m: Match) => (to: At) => {
    const wall = blocker({ ...m, ...to }, here, m.id)
    if (wall) {
      setBump((b) => ({ id: wall.id, n: b.n + 1 }))
      say(`${players(wall.seats)[0]?.name ?? 'Somebody'} has ${club.courts[wall.court]} until ${clock(wall.start + wall.minutes)}`)
      return false
    }
    setMoved((x) => ({ ...x, [m.id]: to }))
    void act((r) => r.move(m.id, { ...to, day })).then(() => setMoved(({ [m.id]: _, ...rest }) => rest))
    return true
  }

  return (
    <div className="desk">
      <div className="row spread wrap">
        <h1>{club.name}</h1>
        <p className="sum">
          <b>{sum.toLocaleString('en')} EGP</b> booked, courts {full}% full
        </p>
      </div>
      <Days
        day={day}
        onDay={(d) => (setDay(d), setPicked(null))}
        days={Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((key, i) => ({ key, label: i < 2 ? dayName(key, today) : shortDay(key) }))}
      />
      <div className="load" aria-hidden>
        {load.map((v, i) => (
          <motion.span key={i} animate={{ scaleY: Math.max(0.03, v) }} transition={spring} />
        ))}
      </div>
      <Board club={club} grid={grid} label={`Bookings, ${dayName(day, today)}`}>
        {hover && <div className="target" data-no={inTheWay ? '' : undefined} style={place(hover)} />}
        {here.map((m) => (
          <Piece
            key={m.id}
            grid={grid}
            courts={club.courts.length}
            at={{ court: m.court, start: m.start }}
            minutes={m.minutes}
            className={players(m.seats).length < 4 ? 'short' : 'booked'}
            label={`${players(m.seats).map((p) => p.name).join(', ')}, ${club.courts[m.court]}, ${clock(m.start)} to ${clock(m.start + m.minutes)}`}
            selected={m.id === picked}
            shaking={bump.id === m.id ? bump.n : 0}
            onHover={(to) => setHover(to && { ...to, id: m.id, minutes: m.minutes })}
            onDrop={drop(m)}
            onPick={() => setPicked(m.id === picked ? null : m.id)}
          >
            <b>{players(m.seats)[0]?.name}</b>
            <span>{clock(m.start)}</span>
          </Piece>
        ))}
      </Board>
      <div className="under">
        <AnimatePresence mode="wait" initial={false}>
          {sel ? (
            <Detail key={sel.id} m={sel} snap={snap} at={club.courts[sel.court]!} here={here} />
          ) : (
            <motion.p key="hint" className="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              Drag a booking to another court or hour. Players see the change straight away.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Detail({ m, snap, at, here }: { m: Match; snap: Snapshot; at: string; here: Match[] }) {
  const club = snap.clubs.find((c) => c.id === m.clubId)!
  const [sure, setSure] = useState(false)
  const nudge = (by: At) => {
    const to = { court: m.court + by.court, start: m.start + by.start }
    if (to.court < 0 || to.court >= club.courts.length || to.start < OPENS || to.start + m.minutes > CLOSES) return
    if (blocker({ ...m, ...to }, here, m.id)) return say("There's something there already")
    void act((r) => r.move(m.id, { ...to, day: m.day }))
  }
  return (
    <motion.div className="ask" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: spring }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
      <div>
        <p className="big">
          {at}, {clock(m.start)} to {clock(m.start + m.minutes)}
        </p>
        <p>
          {players(m.seats).map((p) => p.name).join(', ')}
          {players(m.seats).length < 4 && `, ${4 - players(m.seats).length} short`}
        </p>
      </div>
      <div className="acts">
        <button className="link" onClick={() => nudge({ court: 0, start: -STEP })}>Half an hour earlier</button>
        <button className="link" onClick={() => nudge({ court: 0, start: STEP })}>Half an hour later</button>
        <button className="link" onBlur={() => setSure(false)} onClick={() => (sure ? void act((r) => r.cancel(m.id)) : setSure(true))}>
          {sure ? 'Yes, cancel it' : 'Cancel the booking'}
        </button>
      </div>
      <p className="big">{price(club, m.start, m.minutes).toLocaleString("en")} EGP</p>
    </motion.div>
  )
}
