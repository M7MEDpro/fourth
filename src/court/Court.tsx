import { useEffect, useRef, useState } from 'react'
import type { Seats } from '../data/types'
import { draw, view } from './draw'
import { Rally, seatAt } from './sim'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Court({ seats, empty, meId, onSeat }: { seats: Seats; empty: number; meId: string; onSeat?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const rally = useRef<Rally>(null)
  const live = useRef({ empty, meId })
  live.current = { empty, meId }
  const [spot, setSpot] = useState<{ x: number; y: number; r: number } | null>(null)
  const key = seats.map((s) => s?.id ?? '-').join()

  useEffect(() => {
    const first = !rally.current
    rally.current ??= new Rally()
    rally.current.seat(seats, first || calm())
    // eslint-disable-next-line -- the ids say everything about the seats
  }, [key])

  useEffect(() => {
    const el = canvas.current!
    const c = el.getContext('2d')!
    let v = view(1, 1)
    let frame = 0
    let last = 0
    let seen = true
    const still = calm()

    const paint = (t: number) => {
      const dpr = Math.min(devicePixelRatio, 2.5)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw(c, v, rally.current!, live.current.empty, still ? 0 : t / 1000, live.current.meId)
    }
    const tick = (t: number) => {
      frame = requestAnimationFrame(tick)
      if (!seen) return
      // Small fixed steps: the same rally at 60 and 144 Hz.
      let dt = Math.min(0.05, (t - (last || t)) / 1000)
      last = t
      if (!still) while (dt > 0) (rally.current!.step(Math.min(dt, 1 / 120)), (dt -= 1 / 120))
      paint(t)
    }
    const size = () => {
      const { width, height } = el.getBoundingClientRect()
      const dpr = Math.min(devicePixelRatio, 2.5)
      el.width = width * dpr
      el.height = height * dpr
      v = view(width, height)
      place()
      paint(performance.now())
    }
    const place = () => {
      const { empty } = live.current
      if (empty < 0) return setSpot(null)
      const [x, y, k] = v.p(...seatAt(empty))
      setSpot({ x, y, r: k * 1.1 })
    }
    el.addEventListener('place', place)
    const ro = new ResizeObserver(size)
    ro.observe(el)
    const io = new IntersectionObserver(([e]) => (seen = e!.isIntersecting))
    io.observe(el)
    frame = requestAnimationFrame(tick)
    void document.fonts.ready.then(() => paint(performance.now()))
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('place', place)
      ro.disconnect()
      io.disconnect()
    }
  }, [])

  useEffect(() => void canvas.current?.dispatchEvent(new Event('place')), [empty])

  return (
    <div className="court">
      <canvas ref={canvas} aria-hidden />
      {spot && onSeat && (
        <button
          className="spot"
          style={{ left: spot.x, top: spot.y, width: spot.r * 2, height: Math.max(44, spot.r * 1.5), fontSize: Math.max(13, Math.min(18, spot.r * 0.6)) }}
          onClick={onSeat}
        >
          You
          <span className="hidden">, take this spot</span>
        </button>
      )}
    </div>
  )
}
