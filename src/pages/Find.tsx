import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { Court } from '../court/Court'
import type { Snapshot } from '../data/repo'
import { emptySeat, gone, players, price, whyNot } from '../data/rules'
import { act } from '../data/store'
import type { Match, Player } from '../data/types'
import { easeOut } from '../lib/motion'
import { go } from '../lib/route'
import { clock, dayName, lasts } from '../lib/time'

const listed = (names: string[]) =>
  names.length < 2 ? (names[0] ?? 'Somebody') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

const others = (m: Match) => players(m.seats).filter((p) => p.id !== m.leavingId)

export function Find({ snap }: { snap: Snapshot }) {
  const { me, clubs, today } = snap
  const [anyLevel, setAny] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [taken, setTaken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const open = useMemo(
    () =>
      snap.matches
        .filter((m) => m.start >= gone(m.day, today) && (m.id === taken || ((m.open || m.leavingId) && emptySeat(m) >= 0 && !m.seats.some((s) => s?.id === me.id))))
        .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start),
    [snap.matches, taken, me.id, today],
  )
  const shown = open.filter((m) => anyLevel || m.id === taken || !whyNot(m, me))
  const m = shown.find((x) => x.id === picked) ?? shown[0]
  const days = [...new Set(shown.map((x) => x.day))]

  if (!m)
    return (
      <div className="stopped">
        <h1>Every match has its four</h1>
        <p>Book a court and leave a spot open. Somebody will want it.</p>
        <button className="button" onClick={() => go('book')}>
          Book a court
        </button>
      </div>
    )

  const club = clubs.find((c) => c.id === m.clubId)!
  const seat = m.id === taken ? -1 : emptySeat(m)
  const seats = m.leavingId && m.id !== taken ? (m.seats.map((s) => (s?.id === m.leavingId ? null : s)) as Match['seats']) : m.seats
  const no = whyNot(m, me)
  const mine = m.id === taken

  const take = async () => {
    if (busy || no) return
    setBusy(true)
    setTaken(m.id)
    setPicked(m.id)
    if (!(await act((r) => r.take(m.id)))) setTaken(null)
    setBusy(false)
  }

  return (
    <div className="find">
      <Court seats={seats} empty={seat} meId={me.id} onSeat={no ? undefined : take} />

      <section className="pick" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={m.id + mine}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.42, ease: easeOut } }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.14 } }}
          >
            <h1>{mine ? `You're in with ${listed(others(m).filter((p) => p.id !== me.id).map((p) => p.name))}` : `${listed(others(m).map((p) => p.name))} need a fourth`}</h1>
            <p className="when">
              {dayName(m.day, today)} at {clock(m.start)} for {lasts(m.minutes)}, {club.courts[m.court]} at {club.name} in {club.area}.
            </p>
          </motion.div>
        </AnimatePresence>
        <div className="go">
          {mine ? (
            <button className="button" onClick={() => go('mine')}>
              See my matches
            </button>
          ) : (
            <button className="button" onClick={() => void take()} disabled={!!no}>
              Take the spot
            </button>
          )}
          <p>
            <b>{Math.round(price(club, m.start, m.minutes) / 4)} EGP</b>
            <span>{no && !mine ? no : 'your share, paid at the club'}</span>
          </p>
        </div>
      </section>

      <section className="open" aria-label="Open matches">
        <div className="row spread">
          <h2>One short</h2>
          <label className="check">
            <input type="checkbox" checked={anyLevel} onChange={(e) => setAny(e.target.checked)} />
            Show every level
          </label>
        </div>
        {days.map((d) => (
          <div key={d} className="day">
            <h3>{dayName(d, today)}</h3>
            <ul>
              {shown
                .filter((x) => x.day === d)
                .map((x) => (
                  <Row key={x.id} m={x} me={me} club={clubs.find((c) => c.id === x.clubId)!.name} on={x.id === m.id} mine={x.id === taken} onPick={() => setPicked(x.id)} />
                ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  )
}

function Row({ m, me, club, on, mine, onPick }: { m: Match; me: Player; club: string; on: boolean; mine: boolean; onPick: () => void }) {
  return (
    <li>
      <button className="match" aria-pressed={on} onClick={onPick}>
        <time>{clock(m.start)}</time>
        <span className="who">
          <b>{others(m).filter((p) => p.id !== me.id).map((p) => p.name).join(', ')}</b>
          <span>
            {club}, level {m.levels[0]} to {m.levels[1]}
          </span>
        </span>
        <Four seat={mine ? -1 : emptySeat(m)} />
        {on && <motion.span layoutId="on" className="on" transition={{ type: 'spring', duration: 0.4, bounce: 0.1 }} />}
      </button>
    </li>
  )
}

/** A court the size of a letter: who's there and which corner isn't. */
export const Four = ({ seat }: { seat: number }) => (
  <svg className="four" viewBox="0 0 40 28" aria-hidden>
    <rect width="40" height="28" rx="3" fill="#2B6A54" />
    <path d="M20 0v28" stroke="#F7F3F1" strokeWidth="1.4" />
    {/* Pairs left and right of the net. */}
    {[[10, 8], [10, 20], [30, 8], [30, 20]].map(([x, y], i) =>
      i === seat ? (
        <circle key={i} cx={x} cy={y} r="3.4" fill="none" stroke="#F7F3F1" strokeWidth="1.3" strokeDasharray="2.2 1.8" />
      ) : (
        <circle key={i} cx={x} cy={y} r="3.6" fill="#F7F3F1" />
      ),
    )}
  </svg>
)
