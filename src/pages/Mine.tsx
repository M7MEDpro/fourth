import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react'
import { useRef, useState } from 'react'
import type { Snapshot } from '../data/repo'
import { blocker, CLOSES, evenest, gone, lean, OPENS, players, price, STEP } from '../data/rules'
import { act } from '../data/store'
import type { Match, Seats } from '../data/types'
import { easeOut, heavy, spring } from '../lib/motion'
import { go } from '../lib/route'
import { addDays, clock, dayName, shortDay } from '../lib/time'

export function Mine({ snap }: { snap: Snapshot }) {
  const mine = snap.matches
    .filter((m) => m.seats.some((s) => s?.id === snap.me.id))
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
  return (
    <div className="mine">
      <h1>{mine.length === 0 ? 'Nothing booked' : mine.length === 1 ? 'One match ahead' : `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six'][mine.length] ?? mine.length} matches ahead`}</h1>
      {mine.length === 0 && (
        <button className="button" onClick={() => go('find')}>
          Find one
        </button>
      )}
      <AnimatePresence initial={false}>
        {mine.map((m) => (
          <motion.article key={m.id} layout="position" exit={{ opacity: 0, height: 0 }} transition={spring}>
            <Ticket m={m} snap={snap} />
          </motion.article>
        ))}
      </AnimatePresence>
    </div>
  )
}

function Ticket({ m, snap }: { m: Match; snap: Snapshot }) {
  const { me, clubs, today, taken } = snap
  const club = clubs.find((c) => c.id === m.clubId)!
  const [moving, setMoving] = useState(false)
  const [sure, setSure] = useState(false)
  const owner = m.ownerId === me.id
  const missing = 4 - players(m.seats).length
  const leaving = m.leavingId === me.id

  return (
    <div className="ticket">
      <div className="what">
        <h2>
          {dayName(m.day, today)}, {clock(m.start)}
        </h2>
        <p>
          {club.name}, {club.courts[m.court]}, until {clock(m.start + m.minutes)}. Your share is{' '}
          {Math.round(price(club, m.start, m.minutes) / 4)} EGP.
        </p>

        {owner && missing > 0 && (
          <label className="switch">
            <input type="checkbox" role="switch" checked={m.open} onChange={(e) => void act((r) => r.setOpen(m.id, e.target.checked, m.levels))} />
            <span className="track" aria-hidden>
              <span />
            </span>
            <span>
              {m.open ? `Listed for level ${m.levels[0]} to ${m.levels[1]}` : missing === 1 ? 'Look for a fourth' : `Look for ${missing} more`}
            </span>
          </label>
        )}
        {leaving && <p className="note">You're still in until somebody takes your spot.</p>}

        <div className="acts">
          {owner && (
            <button className="link" aria-expanded={moving} onClick={() => setMoving(!moving)}>
              {moving ? 'Keep the time' : 'Change the time'}
            </button>
          )}
          {!(m.ownerId === me.id && missing === 3) && (
            <button className="link" onClick={() => void act((r) => r.leave(m.id, !leaving))}>
              {leaving ? "I'm coming after all" : "I can't make it"}
            </button>
          )}
          {owner && (
            <button className="link" onBlur={() => setSure(false)} onClick={() => (sure ? void act((r) => r.cancel(m.id)) : setSure(true))}>
              {sure ? 'Yes, cancel it for everyone' : 'Cancel the booking'}
            </button>
          )}
        </div>
      </div>

      <Sides m={m} meId={me.id} fixed={!owner} />

      <AnimatePresence initial={false}>
        {moving && (
          <motion.div className="times" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: easeOut }}>
            <Times
              m={m}
              courts={club.courts}
              today={today}
              taken={taken}
              onPick={async (to) => {
                if (await act((r) => r.move(m.id, to))) setMoving(false)
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Times({ m, courts, today, taken, onPick }: { m: Match; courts: string[]; today: string; taken: Snapshot['taken']; onPick: (to: { court: number; day: string; start: number }) => void }) {
  const [day, setDay] = useState(m.day)
  const free: { court: number; start: number }[] = []
  for (let start = Math.max(OPENS, 15 * 60, Math.ceil(gone(day, today) / STEP) * STEP); start + m.minutes <= CLOSES; start += STEP) {
    // Stay on the same court if it can be done.
    const order = [m.court, ...courts.keys()].filter((c, i, a) => a.indexOf(c) === i)
    const court = order.find((c) => !blocker({ clubId: m.clubId, court: c, day, start, minutes: m.minutes }, taken, m.id))
    if (court !== undefined && !(day === m.day && start === m.start)) free.push({ court, start })
  }
  return (
    <div>
      <div className="tabs" role="group" aria-label="Day">
        {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d, i) => (
          <button key={d} aria-pressed={d === day} onClick={() => setDay(d)}>
            {d === day && <motion.span layoutId={`day-${m.id}`} className="tab" transition={spring} />}
            <span>{i < 2 ? dayName(d, today) : shortDay(d)}</span>
          </button>
        ))}
      </div>
      <ul className="slots">
        {free.map((f) => (
          <li key={f.start}>
            <button onClick={() => onPick({ ...f, day })}>
              <b>{clock(f.start)}</b>
              <span>{courts[f.court]}</span>
            </button>
          </li>
        ))}
        {free.length === 0 && <li className="hint">Nothing that long is free. Try another day.</li>}
      </ul>
    </div>
  )
}

/** Drag people across the net until it's a fair fight. The net tells you. */
function Sides({ m, meId, fixed }: { m: Match; meId: string; fixed: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const full = players(m.seats).length === 4
  const tilt = full ? lean(m.seats) : 0
  const even = evenest(m.seats)
  const canEven = full && !fixed && Math.abs(lean(even)) < Math.abs(tilt) - 0.05
  const swap = (a: number, b: number) => {
    if (a === b) return
    const s = [...m.seats] as Seats
    ;[s[a], s[b]] = [s[b]!, s[a]!]
    void act((r) => r.arrange(m.id, s))
  }
  const click = (i: number) => {
    if (fixed) return
    if (picked === null) return setPicked(m.seats[i] ? i : null)
    swap(picked, i)
    setPicked(null)
  }

  return (
    <div className="sides">
      <div className="mini" ref={box}>
        <motion.span className="net" aria-hidden animate={{ rotate: Math.max(-8, Math.min(8, -tilt * 5)) }} transition={heavy} />
        {m.seats.map((_, i) => (
          <div key={`hole${i}`} className="hole" data-seat={i} aria-hidden />
        ))}
        {m.seats.map((p, i) =>
          p ? (
            <Chip
              key={p.id}
              seat={i}
              name={p.name}
              level={p.level}
              mine={p.id === meId}
              fading={p.id === m.leavingId}
              picked={picked === i}
              fixed={fixed}
              box={box}
              onSwap={(to) => swap(i, to)}
              onClick={() => click(i)}
            />
          ) : (
            <button key={`free${i}`} className="chip free" data-at={i} onClick={() => click(i)} disabled={fixed || picked === null}>
              {m.open ? 'Looking' : 'Free'}
            </button>
          ),
        )}
      </div>
      <p className="fair" aria-live="polite">
        {!full
          ? 'Sides settle once all four are in.'
          : Math.abs(tilt) < 0.15
            ? 'An even match.'
            : `${tilt > 0 ? m.seats[0]!.name + ' and ' + m.seats[1]!.name : m.seats[2]!.name + ' and ' + m.seats[3]!.name} are ${Math.abs(tilt).toFixed(1)} stronger.`}
        {canEven && (
          <button className="link" onClick={() => void act((r) => r.arrange(m.id, even))}>
            Make it fair
          </button>
        )}
      </p>
    </div>
  )
}

function Chip({ seat, name, level, mine, fading, picked, fixed, box, onSwap, onClick }: {
  seat: number; name: string; level: number; mine: boolean; fading: boolean; picked: boolean; fixed: boolean
  box: React.RefObject<HTMLDivElement | null>; onSwap: (to: number) => void; onClick: () => void
}) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const moved = useRef(false)
  return (
    <motion.button
      layout
      transition={spring}
      className="chip"
      data-at={seat}
      data-mine={mine || undefined}
      data-fading={fading || undefined}
      aria-pressed={picked}
      aria-label={`${name}, level ${level.toFixed(1)}${fixed ? '' : '. Press, then press who to swap with'}`}
      style={{ x, y }}
      drag={!fixed}
      dragMomentum={false}
      dragElastic={0.6}
      whileDrag={{ scale: 1.06, zIndex: 3 }}
      onDragStart={() => (moved.current = true)}
      onDragEnd={(_, i) => {
        const holes = [...box.current!.querySelectorAll<HTMLElement>('.hole')].map((h) => h.getBoundingClientRect())
        const px = i.point.x - scrollX
        const py = i.point.y - scrollY
        const to = holes.findIndex((r) => px > r.left && px < r.right && py > r.top && py < r.bottom)
        if (to >= 0 && to !== seat) onSwap(to)
        void animate(x, 0, heavy)
        void animate(y, 0, heavy)
        setTimeout(() => (moved.current = false))
      }}
      onClick={() => !moved.current && onClick()}
    >
      <b>{name}</b>
      <span>{level.toFixed(1)}</span>
    </motion.button>
  )
}
