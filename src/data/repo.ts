import type { Club, Match, NewMatch, Player, Seats, Taken } from './types'

export type Snapshot = {
  me: Player
  today: string
  clubs: Club[]
  /** Open matches, and the ones I'm in. */
  matches: Match[]
  /** Every booking of the week, without saying whose. */
  taken: Taken[]
  /** Only for people who run a club: all of its bookings in full. */
  desk: Match[]
}

/** Anything refused throws `Refused` with a sentence a person can read. */
export interface Repo {
  load(): Promise<Snapshot>
  book(m: NewMatch): Promise<string>
  take(matchId: string): Promise<void>
  leave(matchId: string, wants: boolean): Promise<void>
  setOpen(matchId: string, open: boolean, levels: [number, number]): Promise<void>
  move(matchId: string, to: { court: number; day: string; start: number }): Promise<void>
  arrange(matchId: string, seats: Seats): Promise<void>
  cancel(matchId: string): Promise<void>
  /** Calls back whenever something changed for somebody else. */
  watch(changed: () => void): () => void
}
