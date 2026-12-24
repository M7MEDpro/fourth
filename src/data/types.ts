export type Player = { id: string; name: string; level: number }

export type Club = { id: string; name: string; area: string; courts: string[]; hour: number; peak: number }

/** Sides 0 and 1 play together against 2 and 3. */
export type Seats = [Player | null, Player | null, Player | null, Player | null]

export type Match = {
  id: string
  clubId: string
  court: number
  /** Local day, YYYY-MM-DD. */
  day: string
  /** Minutes after midnight. */
  start: number
  minutes: number
  seats: Seats
  ownerId: string
  /** Open matches are listed; anyone in the level range can take a seat. */
  open: boolean
  levels: [number, number]
  /** Who wants out, but stays until somebody takes over. */
  leavingId: string | null
}

/** What a stranger can know about a booking: that it's there. */
export type Taken = Pick<Match, 'id' | 'clubId' | 'court' | 'day' | 'start' | 'minutes'>

export type NewMatch = Pick<Match, 'clubId' | 'court' | 'day' | 'start' | 'minutes' | 'open' | 'levels'>

export class Refused extends Error {}
