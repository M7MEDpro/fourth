// Films the site one frame at a time on a clock that only moves when told to,
// so the footage is a true 60 frames a second however long a frame takes.
//   npm run dev -- --port 5199 &   node film/shoot.mjs http://localhost:5199/
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const url = process.argv[2]
const only = process.argv[3]
const out = 'footage'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--use-angle=d3d11', '--font-render-hinting=none'],
})
const FRAME = 1000 / 60

async function set(name, { width, height, dpr, touch }, play) {
  if (only && only !== name) return
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: !!touch })
  await page.clock.install({ time: new Date(2027, 5, 10, 13, 12) })
  await page.goto(url)
  await page.clock.pauseAt(new Date(2027, 5, 10, 13, 12, 5))
  await page.evaluate((touch) => {
    const c = document.createElement('div')
    c.id = 'cursor'
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none;will-change:transform'
    c.innerHTML = touch
      ? '<div style="width:46px;height:46px;margin:-23px;border-radius:50%;background:#ffffff59;border:1.5px solid #0006"></div>'
      : '<svg width="30" height="36" viewBox="0 0 30 36" style="filter:drop-shadow(0 3px 5px #0005)"><path d="M3 2v26l7-6 5 11 5-2.4-5-10.6h9z" fill="#17392E" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>'
    document.body.append(c)
    window.__seen = new Map()
    // CSS transitions run on the compositor's own clock. Hold each by hand.
    window.__step = (ms, x, y, on) => {
      for (const a of document.getAnimations()) {
        if (!window.__seen.has(a)) { a.pause(); window.__seen.set(a, 0) }
        const t = window.__seen.get(a) + ms
        window.__seen.set(a, t)
        const end = a.effect.getComputedTiming().endTime
        if (t >= end) { a.finish(); window.__seen.delete(a) } else a.currentTime = t
      }
      c.style.transform = `translate(${x}px,${y}px)`
      c.style.opacity = on ? 1 : 0
    }
  }, touch)

  let ff = null
  let mouse = [width * 0.6, height * 0.55]
  let on = !touch
  const frame = async () => {
    await page.clock.runFor(FRAME)
    await page.evaluate(([ms, x, y, on]) => window.__step(ms, x, y, on), [FRAME, ...mouse, on])
    if (!ff) return
    const jpg = await page.screenshot({ type: 'jpeg', quality: 96 })
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  const hold = async (s) => { for (let i = 0; i < Math.round(s * 60); i++) await frame() }
  const roll = async (shot, f) => {
    ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-g', '15', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', `${out}/${name}_${shot}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((r) => ff.once('close', r))
    await f()
    ff.stdin.end()
    ff = null
    await done
    console.log(name, shot)
  }
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
  const glide = async (x, y, s) => {
    const [a, b] = mouse
    const n = Math.round(s * 60)
    for (let i = 1; i <= n; i++) {
      const k = ease(i / n)
      mouse = [a + (x - a) * k, b + (y - b) * k + Math.sin(k * Math.PI) * -14]
      await page.mouse.move(...mouse)
      await frame()
    }
  }
  const mid = async (sel, n = 0) => {
    const b = await page.locator(sel).nth(n).boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const press = async (s = 0.08) => { await page.mouse.down(); await hold(s); await page.mouse.up() }
  const jump = async (hash) => { await page.evaluate((h) => (location.hash = h), hash); await hold(1.2) }
  try {
    await hold(2.5)
    await play({ page, roll, hold, glide, mid, press, jump, show: (v) => (on = v), at: (x, y) => (mouse = [x, y]) })
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 400)) }
  await page.close()
}

const wide = { width: 1440, height: 900, dpr: 1.5 }
const phone = { width: 390, height: 844, dpr: 2.5, touch: true }

await Promise.all([
  set('find', wide, async ({ roll, hold, glide, mid, press }) => {
    await roll('rally', () => hold(4.5))
    await roll('switch', async () => { await glide(...(await mid('.match', 1)), 0.6); await press(); await hold(2.6) })
    await roll('take', async () => { await glide(...(await mid('.pick .button')), 0.7); await press(); await hold(5.2) })
  }),
  set('book', wide, async ({ page, roll, hold, glide, mid, press, jump, at }) => {
    await jump('/book')
    const spot = await page.evaluate(() => {
      const g = document.querySelector('.grid').getBoundingClientRect()
      for (const c of [2, 1, 3, 0]) for (let i = 20; i < 29; i++) {
        const x = (k) => g.left + ((i + k + 0.5) / 32) * g.width, y = g.top + ((c + 0.5) / 4) * g.height
        if ([0, 1, 2].every((k) => document.elementFromPoint(x(k), y)?.className === 'grid')) return [x(0), x(2), y]
      }
      for (let c = 0; c < 4; c++) for (let i = 11; i < 29; i++) {
        const x = (k) => g.left + ((i + k + 0.5) / 32) * g.width, y = g.top + ((c + 0.5) / 4) * g.height
        if ([0, 1, 2].every((k) => document.elementFromPoint(x(k), y)?.className === 'grid')) return [x(0), x(2), y]
      }
    })
    at(700, 700)
    await roll('pull', async () => {
      await glide(spot[0], spot[2], 0.7)
      await page.mouse.down(); await hold(0.12)
      await glide(spot[1] + 8, spot[2], 0.7); await hold(0.1); await page.mouse.up()
      await hold(0.6)
      await glide(...(await mid('.ask .button')), 0.6); await press(); await hold(1.2)
    })
    await roll('joined', () => hold(6))
    const fair = page.getByText('Make it fair').first()
    const b = await fair.boundingBox()
    await roll('fair', async () => { await glide(b.x + b.width / 2, b.y + b.height / 2, 0.6); await press(); await hold(1.8) })
  }),
  set('club', wide, async ({ page, roll, hold, glide, jump, at }) => {
    await jump('/club')
    at(900, 760)
    await roll('desk', async () => {
      await hold(0.3)
      const p = await page.evaluate(() => {
        const g = document.querySelector('.grid').getBoundingClientRect()
        const all = [...document.querySelectorAll('.piece')].map((e) => e.getBoundingClientRect())
        const free = (r) => !all.some((o) => o.left < r.right - 2 && r.left < o.right - 2 && o.top < r.bottom - 2 && r.top < o.bottom - 2)
        const half = g.width / 32, row = g.height / 4
        // One that can move to a free place on another court, and one that can't.
        let yes, no
        for (const r of all) for (const dy of [-1, 1, 2, -2]) for (const dx of [-4, -3, 4, 3, 5]) {
          const to = { left: r.left + dx * half, right: r.right + dx * half, top: r.top + dy * row, bottom: r.bottom + dy * row }
          if (to.top < g.top || to.bottom > g.bottom || to.left < g.left || to.right > g.right) continue
          const go = [r.left + 24, r.top + r.height / 2, dx * half, dy * row]
          if (free(to)) { if (!yes && r.left > g.left + g.width * 0.3) yes = go } else if (!no && r.left > g.left + g.width * 0.4) no = go
        }
        return { yes, no }
      })
      for (const [x, y, dx, dy] of [p.yes, p.no]) {
        await glide(x, y, 0.5); await page.mouse.down(); await hold(0.08)
        await glide(x + dx, y + dy, 0.75); await hold(0.22); await page.mouse.up(); await hold(1)
      }
    })
  }),
  set('phone', phone, async ({ page, roll, hold, jump, show, at, mid, press }) => {
    await roll('rally', () => hold(3.5))
    await roll('take', async () => {
      const [x, y] = await mid('.pick .button'); at(x, y); show(true); await page.mouse.move(x, y); await hold(0.1); await press(); show(false); await hold(4.5)
    })
    await jump('/mine')
    await roll('mine', async () => {
      const b = await page.getByText('Make it fair').first().boundingBox()
      at(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
      await hold(0.6); show(true); await hold(0.1); await press(); show(false); await hold(2)
    })
    await jump('/book')
    await roll('book', async () => {
      const g = await page.locator('.grid').boundingBox()
      const y = g.y + 60; const x = g.x + g.width * 0.88
      at(x, y); show(true); await hold(0.1); await page.touchscreen.tap(x, y); await hold(0.1); show(false); await hold(1.8)
    })
  }),
])
await browser.close()
