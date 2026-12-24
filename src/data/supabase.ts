import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { addDays, dayFrom, dayKey } from '../lib/time'
import type { Repo, Snapshot } from './repo'
import { type Club, type Match, type NewMatch, type Player, Refused, type Seats, type Taken } from './types'

type Row = {
  id: string; club_id: string; court: number; starts_at: string; ends_at: string; owner_id: string; open: boolean
  level_min: number; level_max: number; leaving_id: string | null
  match_players: { seat: number; profiles: { id: string; name: string; level: number } }[]
}

/** What the database says no with, in words. */
const sentences: Record<string, string> = {
  court_taken: 'Somebody just booked that court',
  club_closed: 'The club is closed then',
  already_in: "You're already in this one",
  match_full: 'Somebody took it a moment ago',
  wrong_level: "Your level is outside what they asked for",
  not_open: 'That match is no longer open',
  not_yours: 'Only the person who booked can change that',
}

class SupabaseRepo implements Repo {
  constructor(private db: SupabaseClient) {}

  private async user() {
    const { data } = await this.db.auth.getUser()
    if (data.user) return data.user.id
    const { data: made, error } = await this.db.auth.signInAnonymously()
    if (error) throw error
    return made.user!.id
  }

  async load(): Promise<Snapshot> {
    const id = await this.user()
    const today = dayKey(new Date())
    const from = dayFrom(today).toISOString()
    const to = dayFrom(addDays(today, 7)).toISOString()
    const full = '*, match_players(seat, profiles(id, name, level))'
    const [me, clubs, matches, taken, staff] = await Promise.all([
      this.db.from('profiles').select('id, name, level').eq('id', id).single().throwOnError(),
      this.db.from('clubs').select('id, name, area, courts, hour, peak').order('position').throwOnError(),
      // Row level security already limits this to open matches, mine, and my club's.
      this.db.from('matches').select(full).gte('starts_at', from).lt('starts_at', to).throwOnError(),
      this.db.rpc('taken_times', { p_from: from, p_to: to }).throwOnError(),
      this.db.from('staff').select('club_id').throwOnError(),
    ])
    const all = (matches.data as unknown as Row[]).map((r) => toMatch(r, id))
    const mine = new Set((staff.data as { club_id: string }[]).map((s) => s.club_id))
    return {
      me: { ...(me.data as Player), name: 'You' },
      today,
      clubs: clubs.data as Club[],
      matches: all.filter((m) => m.open || m.leavingId || m.seats.some((s) => s?.id === id)),
      taken: (taken.data as { id: string; club_id: string; court: number; starts_at: string; ends_at: string }[]).map((t) => ({
        id: t.id, clubId: t.club_id, court: t.court, ...when(t.starts_at, t.ends_at),
      })),
      desk: all.filter((m) => mine.has(m.clubId)),
    }
  }

  private async call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await this.db.rpc(fn, args)
    if (!error) return data
    const known = Object.keys(sentences).find((k) => error.message.includes(k))
    throw known ? new Refused(sentences[known]) : error
  }

  book = async (n: NewMatch) =>
    (await this.call('book_match', {
      p_club: n.clubId, p_court: n.court, p_start: stamp(n.day, n.start), p_minutes: n.minutes,
      p_open: n.open, p_min: n.levels[0], p_max: n.levels[1],
    })) as string
  take = async (id: string) => void (await this.call('take_spot', { p_match: id }))
  leave = async (id: string, wants: boolean) => void (await this.call('offer_spot', { p_match: id, p_offer: wants }))
  setOpen = async (id: string, open: boolean, [lo, hi]: [number, number]) =>
    void (await this.call('open_match', { p_match: id, p_open: open, p_min: lo, p_max: hi }))
  move = async (id: string, to: { court: number; day: string; start: number }) =>
    void (await this.call('move_match', { p_match: id, p_court: to.court, p_start: stamp(to.day, to.start) }))
  arrange = async (id: string, seats: Seats) =>
    void (await this.call('arrange_seats', { p_match: id, p_seats: seats.map((s) => s?.id ?? null) }))
  cancel = async (id: string) => void (await this.call('cancel_match', { p_match: id }))

  watch(changed: () => void) {
    let wait: ReturnType<typeof setTimeout> | undefined
    const soon = () => (clearTimeout(wait), (wait = setTimeout(changed, 150)))
    const channel = this.db
      .channel('matches')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_players' }, soon)
      .subscribe()
    return () => void this.db.removeChannel(channel)
  }
}

const stamp = (day: string, min: number) => {
  const d = dayFrom(day)
  d.setMinutes(min)
  return d.toISOString()
}

const when = (from: string, to: string): Pick<Taken, 'day' | 'start' | 'minutes'> => {
  const a = new Date(from)
  return { day: dayKey(a), start: a.getHours() * 60 + a.getMinutes(), minutes: (Date.parse(to) - Date.parse(from)) / 60000 }
}

function toMatch(r: Row, me: string): Match {
  const seats: Seats = [null, null, null, null]
  for (const p of r.match_players)
    seats[p.seat] = { ...p.profiles, level: Number(p.profiles.level), name: p.profiles.id === me ? 'You' : p.profiles.name }
  return {
    id: r.id, clubId: r.club_id, court: r.court, ...when(r.starts_at, r.ends_at), seats, ownerId: r.owner_id,
    open: r.open, levels: [Number(r.level_min), Number(r.level_max)], leavingId: r.leaving_id,
  }
}

export const connect = (url: string, key: string): Repo => new SupabaseRepo(createClient(url, key))
