import { useSyncExternalStore } from 'react'
import { DemoRepo } from './demo'
import type { Repo, Snapshot } from './repo'
import { Refused } from './types'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env

// The Supabase client is only downloaded when there is a project to talk to.
const repo: Promise<Repo> =
  url && key ? import('./supabase').then((m) => m.connect(url, key)) : Promise.resolve(new DemoRepo())

type State = { snap: Snapshot | null; failed: boolean; said: { text: string; at: number } | null }
let state: State = { snap: null, failed: false, said: null }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((f) => f())
}

export async function refresh() {
  try {
    set({ snap: await (await repo).load(), failed: false })
  } catch {
    set({ failed: state.snap === null })
  }
}

export const say = (text: string) => set({ said: { text, at: Date.now() } })
export const hush = () => set({ said: null })

/** Runs one change and reloads. False means it was refused, and says why. */
export async function act(change: (r: Repo) => Promise<unknown>): Promise<boolean> {
  let ok = true
  try {
    await change(await repo)
  } catch (e) {
    ok = false
    say(e instanceof Refused ? e.message : "That didn't go through. Check your connection and try again.")
  }
  await refresh()
  return ok
}

void refresh()
void repo.then((r) => r.watch(() => void refresh()))

export const useStore = () =>
  useSyncExternalStore(
    (f) => (listeners.add(f), () => void listeners.delete(f)),
    () => state,
  )
