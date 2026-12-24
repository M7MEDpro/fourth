import { animate, motion, useMotionValue } from 'motion/react'
import { type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { CLOSES, OPENS, STEP } from '../data/rules'
import type { Club } from '../data/types'
import { heavy, spring } from '../lib/motion'
import { clock } from '../lib/time'

export type At = { court: number; start: number }
const SPAN = CLOSES - OPENS

/** Courts across, hours along. On a phone the hours run down instead. */
export function Board({
  club, children, grid, label, onPointerDown, onPointerMove, onPointerUp, onKeyDown,
}: {
  club: Club
  children: ReactNode
  grid: RefObject<HTMLDivElement | null>
  label: string
  onPointerDown?: (e: PointerEvent) => void
  onPointerMove?: (e: PointerEvent) => void
  onPointerUp?: (e: PointerEvent) => void
  onKeyDown?: (e: KeyboardEvent) => void
}) {
  const hours = Array.from({ length: SPAN / 60 + 1 }, (_, i) => OPENS + i * 60)
  return (
    <div className="board" style={{ '--courts': club.courts.length } as React.CSSProperties}>
      <div className="hours" aria-hidden>
        {hours.map((h) => (
          <span key={h} style={{ '--at': (h - OPENS) / SPAN } as React.CSSProperties}>
            {clock(h)}
          </span>
        ))}
      </div>
      <div className="courts" aria-hidden>
        {club.courts.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <div
        ref={grid}
        className="grid"
        role="group"
        aria-label={label}
        tabIndex={onKeyDown ? 0 : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </div>
  )
}

export const upright = (el: HTMLElement) => getComputedStyle(el).getPropertyValue('--upright').trim() === '1'

/** Which court and minute a point of the grid is. */
export function locate(el: HTMLElement, x: number, y: number, courts: number) {
  const r = el.getBoundingClientRect()
  const u = upright(el)
  const along = u ? (y - r.top) / r.height : (x - r.left) / r.width
  const across = u ? (x - r.left) / r.width : (y - r.top) / r.height
  return {
    court: Math.max(0, Math.min(courts - 1, Math.floor(across * courts))),
    minute: OPENS + Math.max(0, Math.min(1, along)) * SPAN,
  }
}

export const snap = (min: number) => Math.round(min / STEP) * STEP

export const place = (b: { court: number; start: number; minutes: number }) =>
  ({
    '--court': b.court,
    '--at': (b.start - OPENS) / SPAN,
    '--long': b.minutes / SPAN,
  }) as React.CSSProperties

/** A booking you can pick up. It follows the hand and lands on the half hour. */
export function Piece({
  grid, courts, at, minutes, className, label, children, selected, shaking, onHover, onDrop, onPick,
}: {
  grid: RefObject<HTMLDivElement | null>
  courts: number
  at: At
  minutes: number
  className: string
  label: string
  children: ReactNode
  selected?: boolean
  shaking?: number
  onHover: (to: At | null) => void
  /** Return false to send it back. */
  onDrop: (to: At) => boolean
  onPick?: () => void
}) {
  const el = useRef<HTMLButtonElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const lift = useMotionValue(1)
  const hold = useRef<{ px: number; py: number; dx: number; dy: number; moved: boolean } | null>(null)
  const landed = useRef<{ left: number; top: number } | null>(null)
  const [held, setHeld] = useState(false)

  // After a drop the block's own place changes under it. Take the difference
  // off the transform in the same frame, then let the spring finish.
  useLayoutEffect(() => {
    if (!landed.current || !el.current) return
    const { left, top } = landed.current
    landed.current = null
    x.set(x.get() + left - el.current.offsetLeft)
    y.set(y.get() + top - el.current.offsetTop)
    void animate(x, 0, spring)
    void animate(y, 0, spring)
  }, [at.court, at.start, x, y])

  useLayoutEffect(() => {
    if (shaking) void animate(x, [0, -5, 5, -3, 2, 0], { duration: 0.34 })
  }, [shaking, x])

  const target = (e: PointerEvent): At => {
    const g = grid.current!
    const h = hold.current!
    // Where the middle of the first half hour is now.
    const b = el.current!
    const u = upright(g)
    const r = g.getBoundingClientRect()
    const half = ((u ? r.height : r.width) * STEP) / SPAN / 2
    const px = r.left + b.offsetLeft + (e.clientX - h.px) + (u ? b.offsetWidth / 2 : half)
    const py = r.top + b.offsetTop + (e.clientY - h.py) + (u ? half : b.offsetHeight / 2)
    const to = locate(g, px, py, courts)
    return { court: to.court, start: Math.max(OPENS, Math.min(CLOSES - minutes, snap(to.minute - STEP / 2))) }
  }

  return (
    <motion.button
      ref={el}
      type="button"
      className={`piece ${className}`}
      data-held={held || undefined}
      aria-pressed={selected}
      aria-label={label}
      style={{ ...place({ ...at, minutes }), x, y, scale: lift }}
      onClick={() => onPick?.()}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        el.current!.setPointerCapture(e.pointerId)
        hold.current = { px: e.clientX - x.get(), py: e.clientY - y.get(), dx: e.clientX, dy: e.clientY, moved: false }
      }}
      onPointerMove={(e) => {
        const h = hold.current
        if (!h) return
        if (!h.moved && Math.hypot(e.clientX - h.dx, e.clientY - h.dy) < 5) return
        if (!h.moved) {
          h.moved = true
          setHeld(true)
          void animate(lift, 1.03, spring)
        }
        x.set(e.clientX - h.px)
        y.set(e.clientY - h.py)
        onHover(target(e))
      }}
      onPointerUp={(e) => {
        const h = hold.current
        if (h?.moved) {
          const to = target(e)
          const same = to.court === at.court && to.start === at.start
          landed.current = { left: el.current!.offsetLeft, top: el.current!.offsetTop }
          if (same || !onDrop(to)) {
            landed.current = null
            void animate(x, 0, heavy)
            void animate(y, 0, heavy)
          }
        }
        hold.current = null
        setHeld(false)
        void animate(lift, 1, spring)
        onHover(null)
      }}
      onPointerCancel={() => {
        hold.current = null
        setHeld(false)
        void animate(x, 0, heavy)
        void animate(y, 0, heavy)
        void animate(lift, 1, spring)
        onHover(null)
      }}
    >
      {children}
    </motion.button>
  )
}

/** Days of the week ahead. */
export function Days({ days, day, onDay }: { days: { key: string; label: string }[]; day: string; onDay: (d: string) => void }) {
  return (
    <div className="tabs" role="group" aria-label="Day">
      {days.map((d) => (
        <button key={d.key} aria-pressed={d.key === day} onClick={() => onDay(d.key)}>
          {d.key === day && <motion.span layoutId="day" className="tab" transition={spring} />}
          <span>{d.label}</span>
        </button>
      ))}
    </div>
  )
}
