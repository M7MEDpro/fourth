import { AnimatePresence, animate, motion, MotionConfig, useMotionValue, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { hush, refresh, useStore } from './data/store'
import { easeOut, spring } from './lib/motion'
import { type Page, usePage } from './lib/route'
import { Book } from './pages/Book'
import { Club } from './pages/Club'
import { Find } from './pages/Find'
import { Mine } from './pages/Mine'

const short: Record<Page, string> = { find: 'Find', book: 'Book', mine: 'Mine', club: 'Club' }
const names: Record<Page, string> = { find: 'Find a match', book: 'Book a court', mine: 'My matches', club: 'Club desk' }

export function App() {
  const page = usePage()
  const { snap, failed } = useStore()
  const Screen = { find: Find, book: Book, mine: Mine, club: Club }[page]

  useEffect(() => {
    document.title = page === 'find' ? 'Fourth' : `${names[page]} | Fourth`
    scrollTo(0, 0)
  }, [page])

  return (
    <MotionConfig reducedMotion="user">
      <Nav page={page} />
      <main>
        {snap ? (
          <Screen snap={snap} key={page} />
        ) : failed ? (
          <div className="stopped">
            <h1>Can't reach the club</h1>
            <p>Check your connection.</p>
            <button className="button" onClick={() => void refresh()}>
              Try again
            </button>
          </div>
        ) : null}
      </main>
      <Said />
    </MotionConfig>
  )
}

/** The ball sits under the page you're on, and bounces over when you change. */
function Nav({ page }: { page: Page }) {
  const list = useRef<HTMLUListElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const placed = useRef(false)
  const still = useReducedMotion()

  useLayoutEffect(() => {
    const spot = () => {
      const a = list.current?.querySelector<HTMLElement>('[aria-current]')
      return a ? a.offsetLeft + a.offsetWidth / 2 - 5 : 0
    }
    const to = spot()
    if (!placed.current || still) x.set(to)
    else {
      const far = Math.abs(to - x.get())
      animate(x, to, { duration: 0.46, ease: [0.4, 0, 0.4, 1] })
      animate(y, [0, -10 - far * 0.05, 0, -5, 0], { duration: 0.62, times: [0, 0.37, 0.74, 0.87, 1], ease: ['easeOut', 'easeIn', 'easeOut', 'easeIn'] })
    }
    placed.current = true
    const again = () => x.set(spot())
    void document.fonts.ready.then(again)
    addEventListener('resize', again)
    return () => removeEventListener('resize', again)
  }, [page, still, x, y])

  return (
    <header className="top">
      <a className="brand" href="#/find">
        Fourth
      </a>
      <nav aria-label="Main">
        <ul ref={list}>
          {(Object.keys(names) as Page[]).map((p) => (
            <li key={p}>
              <a href={`#/${p}`} aria-current={p === page ? 'page' : undefined}>
                <span className="long">{names[p]}</span>
                <span className="brief" aria-hidden>
                  {short[p]}
                </span>
              </a>
            </li>
          ))}
          <motion.span className="ball" style={{ x, y }} aria-hidden />
        </ul>
      </nav>
    </header>
  )
}

function Said() {
  const { said } = useStore()
  useEffect(() => {
    if (!said) return
    const t = setTimeout(hush, 4200)
    return () => clearTimeout(t)
  }, [said])
  return (
    <div className="said" role="status">
      <AnimatePresence>
        {said && (
          <motion.p
            key={said.at}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1, transition: spring }}
            exit={{ y: 16, opacity: 0, transition: { duration: 0.16, ease: easeOut } }}
          >
            {said.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
