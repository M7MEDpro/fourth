import { AnimatePresence, motion } from 'motion/react'
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react'
import { type At, Board, Days, locate, Piece, place } from '../board/Board'
import type { Snapshot } from '../data/repo'
import { blocker, CLOSES, gone, insideHours, LENGTHS, OPENS, price, STEP } from '../data/rules'
import { act, say } from '../data/store'
import { easeOut, spring } from '../lib/motion'
import { go } from '../lib/route'
import { addDays, clock, dayName, shortDay } from '../lib/time'

type Draft = At & { minutes: number }

export function Book({ snap }: { snap: Snapshot }) {
  const { clubs, today, taken, me } = snap
  const [clubId, setClub] = useState(clubs[0]!.id)
  const [day, setDay] = useState(today)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [open, setOpen] = useState(true)
  const [range, setRange] = useState(0.5)
  const [busy, setBusy] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const pull = useRef<{ court: number; start: number } | null>(null)

  const club = clubs.find((c) => c.id === clubId)!
  const here = taken.filter((t) => t.clubId === clubId && t.day === day)
  const past = gone(day, today)
  const fits = (d: Draft) => insideHours(d) && d.start >= past && !blocker({ ...d, clubId, day }, here)
  /** The longest of the three lengths that fits, up to `want`. */
  const longest = (at: At, want: number) => LENGTHS.filter((l) => l <= want && fits({ ...at, minutes: l })).at(-1)

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    const { court, minute } = locate(grid.current!, e.clientX, e.clientY, club.courts.length)
    const start = Math.floor(minute / STEP) * STEP
    // Pressing the end of a gap still finds the hour that fits.
    const at = [start, start - STEP].map((s) => ({ court, start: s })).find((a) => longest(a, 60))
    if (!at && start < past) return say('That hour is gone')
    if (!at) return void (here.some((t) => t.court === court && t.start <= minute && minute < t.start + t.minutes) || say('Courts go for an hour at least, and that gap is shorter'))
    setDraft({ ...at, minutes: 60 })
    if (e.pointerType === 'mouse') {
      pull.current = at
      grid.current!.setPointerCapture(e.pointerId)
    } else setDraft({ ...at, minutes: longest(at, 90)! })
  }
  const move = (e: PointerEvent) => {
    if (!pull.current) return
    const { minute } = locate(grid.current!, e.clientX, e.clientY, club.courts.length)
    const want = Math.max(60, Math.ceil((minute - pull.current.start) / STEP) * STEP)
    const minutes = longest(pull.current, want) ?? 60
    setDraft((d) => (d && d.minutes !== minutes ? { ...d, minutes } : d))
  }
  const keys = (e: KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }
    const by = step[e.key]
    if (!by) return
    e.preventDefault()
    if (!draft) {
      for (let t = 18 * 60; t < CLOSES; t += STEP)
        for (let c = 0; c < club.courts.length; c++) if (fits({ court: c, start: t, minutes: 60 })) return setDraft({ court: c, start: t, minutes: 60 })
      return
    }
    // Hops over what's taken to the next place that fits.
    let next = draft
    for (let i = 0; i < 40; i++) {
      next = { ...next, court: next.court + by[0], start: next.start + by[1] * STEP }
      if (next.court < 0 || next.court >= club.courts.length || next.start < OPENS || next.start >= CLOSES) return
      if (fits(next)) return setDraft(next)
    }
  }

  const book = async () => {
    if (!draft || busy) return
    setBusy(true)
    const levels: [number, number] = [Math.max(1, me.level - range), Math.min(7, me.level + range)]
    const ok = await act((r) => r.book({ clubId, day, ...draft, open, levels }))
    setBusy(false)
    setDraft(null)
    if (ok) go('mine')
  }

  return (
    <div className="desk">
      <div className="row spread wrap">
        <h1>Pull out the time you want</h1>
        <div className="clubs" role="group" aria-label="Club">
          {clubs.map((c) => (
            <button key={c.id} aria-pressed={c.id === clubId} onClick={() => (setClub(c.id), setDraft(null))}>
              <b>{c.name}</b>
              <span>{c.area}</span>
            </button>
          ))}
        </div>
      </div>
      <Days
        day={day}
        onDay={(d) => (setDay(d), setDraft(null))}
        days={Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((key, i) => ({ key, label: i < 2 ? dayName(key, today) : shortDay(key) }))}
      />

      <Board
        club={club}
        grid={grid}
        label={`${club.name}, ${dayName(day, today)}. Use the arrow keys to look for a free hour.`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (pull.current = null)}
        onKeyDown={keys}
      >
        {past > OPENS && <div className="past" style={{ '--long': Math.min(1, (past - OPENS) / (CLOSES - OPENS)) } as React.CSSProperties} />}
        <AnimatePresence initial={false} mode="popLayout">
          {here.map((t, i) => (
            <motion.div
              key={t.id}
              className="taken"
              style={place(t)}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1, transition: { delay: (i % 12) * 0.018, duration: 0.3, ease: easeOut } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
            />
          ))}
        </AnimatePresence>
        {draft && (
          <Piece
            grid={grid}
            courts={club.courts.length}
            at={draft}
            minutes={draft.minutes}
            className="draft"
            label={`Your time: ${club.courts[draft.court]}, ${clock(draft.start)} to ${clock(draft.start + draft.minutes)}`}
            onHover={() => {}}
            onDrop={(to) => {
              if (!fits({ ...to, minutes: draft.minutes })) return say('That overlaps somebody'), false
              setDraft({ ...draft, ...to })
              return true
            }}
          >
            <span>
              {clock(draft.start)} to {clock(draft.start + draft.minutes)}
            </span>
          </Piece>
        )}
      </Board>

      <div className="under">
        <AnimatePresence mode="wait" initial={false}>
          {draft ? (
            <motion.div
              key="form"
              className="ask"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0, transition: spring }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
            >
              <div>
                <p className="big" aria-live="polite">
                  {club.courts[draft.court]}, {clock(draft.start)} to {clock(draft.start + draft.minutes)}
                </p>
                <div className="lengths" role="group" aria-label="How long">
                  {LENGTHS.map((l) => (
                    <button key={l} aria-pressed={l === draft.minutes} disabled={!fits({ ...draft, minutes: l })} onClick={() => setDraft({ ...draft, minutes: l })}>
                      {l} min
                    </button>
                  ))}
                </div>
              </div>
              <fieldset>
                <legend>Who's playing?</legend>
                <label>
                  <input type="radio" name="who" checked={open} onChange={() => setOpen(true)} />
                  Anyone near my level
                </label>
                <label>
                  <input type="radio" name="who" checked={!open} onChange={() => setOpen(false)} />
                  Only people I bring
                </label>
                {open && (
                  <label className="range">
                    <span>
                      Level {(me.level - range).toFixed(1)} to {(me.level + range).toFixed(1)}
                    </span>
                    <input type="range" min={0.3} max={1.5} step={0.1} value={range} onChange={(e) => setRange(Number(e.target.value))} />
                  </label>
                )}
              </fieldset>
              <div className="go">
                <button className="button" onClick={() => void book()} disabled={busy}>
                  Book it
                </button>
                <p>
                  <b>{price(club, draft.start, draft.minutes)} EGP</b>
                  <span>{price(club, draft.start, draft.minutes) / 4} each, paid at the club</span>
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.p key="hint" className="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <span className="mouse">Press on a free time and pull.</span>
              <span className="touch">Tap a free time.</span> The darker blocks are taken.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
