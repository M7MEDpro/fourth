import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const here = (p) => new URL(p, import.meta.url)
const [ana, ben, cat, dan, eve, sam] = [1, 2, 3, 4, 5, 6].map((n) => `00000000-0000-0000-0000-00000000000${n}`)

let db
const as = (uid, sql, params) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid ?? ''])
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
    return (await tx.query(sql, params)).rows
  })
const fails = (p, code) => assert.rejects(p, (e) => (assert.match(e.message, new RegExp(code)), true))
/** Tomorrow (or later) at a Cairo hour. */
const at = (hour, day = 1) => `((now() at time zone 'Africa/Cairo')::date + ${day} + time '${hour}') at time zone 'Africa/Cairo'`
const book = (uid, hour, { court = 0, minutes = 60, open = true, day = 1, lo = 1, hi = 7, club = 'gezira' } = {}) =>
  as(uid, `select book_match($1, $2, ${at(hour, day)}, $3, $4, $5, $6) as id`, [club, court, minutes, open, lo, hi]).then((r) => r[0].id)
const take = (uid, id) => as(uid, 'select take_spot($1) as seat', [id]).then((r) => r[0].seat)
const seats = async (id) => (await db.query('select player_id p from match_players where match_id=$1 order by seat', [id])).rows.map((r) => r.p)

before(async () => {
  db = new PGlite({ extensions: { btree_gist } })
  await db.exec(readFileSync(here('auth_stub.sql'), 'utf8'))
  for (const f of readdirSync(here('../migrations')).sort())
    await db.exec(readFileSync(here(`../migrations/${f}`), 'utf8'))
  await db.exec(readFileSync(here('../seed.sql'), 'utf8'))
  for (const [u, name] of [[ana, 'Ana'], [ben, 'Ben'], [cat, 'Cat'], [dan, 'Dan'], [eve, 'Eve'], [sam, 'Sam']])
    await db.query('insert into auth.users values ($1, $2)', [u, { name }])
  await db.query(`insert into staff values ('gezira', $1)`, [sam])
})

test('signing up makes a profile, with a level only the club can change', async () => {
  assert.deepEqual((await as(ana, 'select name, level::float from profiles where id=$1', [ana]))[0], { name: 'Ana', level: 3 })
  await fails(as(ana, 'update profiles set level = 7'), 'permission denied')
})

test('a court cannot be booked twice, but back to back is fine', async () => {
  await book(ana, '10:00', { minutes: 90 })
  await fails(book(ben, '11:00'), 'court_taken')
  await fails(book(ben, '09:30'), 'court_taken')
  await book(ben, '11:30')
  await book(ben, '10:00', { court: 1 })
})

test('even writing straight to the table cannot double book', async () => {
  await fails(
    db.query(`insert into matches (club_id, court, starts_at, ends_at, owner_id) select club_id, court, starts_at, ends_at, owner_id from matches limit 1`),
    'court_taken',
  )
})

test('only real lengths, real courts and opening hours', async () => {
  await fails(book(ana, '14:00', { minutes: 45 }), 'check constraint')
  await fails(book(ana, '14:00', { court: 9 }), 'unknown_court')
  await fails(book(ana, '07:00'), 'club_closed')
  await fails(book(ana, '23:30'), 'club_closed')
  await fails(book(ana, '14:10'), 'club_closed')
  await fails(book(ana, '14:00', { day: -2 }), 'club_closed')
  await book(ana, '23:00')
})

test('four people fit and a fifth does not', async () => {
  const id = await book(ana, '16:00')
  assert.deepEqual([await take(ben, id), await take(cat, id), await take(dan, id)], [1, 2, 3])
  await fails(take(ben, id), 'already_in')
  await fails(take(eve, id), 'match_full')
})

test('private matches and wrong levels are refused', async () => {
  const shut = await book(ana, '17:00', { open: false })
  await fails(take(ben, shut), 'not_open')
  assert.deepEqual(await as(ben, 'select * from matches where id=$1', [shut]), [])
  await as(ana, 'select open_match($1, true, 4, 5)', [shut])
  await fails(take(ben, shut), 'wrong_level')
})

test('someone who cannot come stays in until somebody takes over', async () => {
  const id = await book(ana, '18:00')
  for (const u of [ben, cat, dan]) await take(u, id)
  await as(ana, 'select offer_spot($1, true)', [id])
  assert.deepEqual(await seats(id), [ana, ben, cat, dan])
  await take(eve, id)
  assert.deepEqual(await seats(id), [eve, ben, cat, dan])
  // The booking needs an owner, and that was Ana.
  assert.equal((await db.query('select owner_id o from matches where id=$1', [id])).rows[0].o, eve)
})

test('moving keeps the length, needs a free court, and is the owner’s or the club’s to do', async () => {
  const id = await book(ana, '20:00', { minutes: 90, court: 2 })
  await book(ben, '20:00', { court: 3 })
  const move = (u, court, hour) => as(u, `select move_match($1, $2, ${at(hour)})`, [id, court])
  await fails(move(ben, 2, '12:00'), 'not_yours')
  await fails(move(ana, 3, '20:30'), 'court_taken')
  await move(ana, 2, '20:30')
  await move(sam, 2, '13:00')
  const { rows } = await db.query(`select extract(epoch from ends_at - starts_at) / 60 as m from matches where id=$1`, [id])
  assert.equal(Number(rows[0].m), 90)
})

test('sides can be swapped, but nobody slipped in or out', async () => {
  const id = await book(ana, '21:30', { court: 1 })
  for (const u of [ben, cat, dan]) await take(u, id)
  const put = (u, s) => as(u, 'select arrange_seats($1, $2::uuid[])', [id, s])
  await put(ana, [dan, cat, ben, ana])
  assert.deepEqual(await seats(id), [dan, cat, ben, ana])
  await fails(put(ana, [eve, cat, ben, ana]), 'not_the_same_players')
  await fails(put(ana, [null, cat, ben, ana]), 'not_the_same_players')
  await fails(put(ben, [ana, ben, cat, dan]), 'not_yours')
})

test('strangers see that a court is busy, not who booked it', async () => {
  const id = await book(ana, '15:00', { open: false, club: 'fifth' })
  const rows = await as(eve, `select * from taken_times(now(), now() + interval '7 days')`)
  assert.ok(rows.some((r) => r.id === id))
  assert.ok(!('owner_id' in rows[0]))
  assert.deepEqual(await as(eve, 'select * from match_players where match_id=$1', [id]), [])
  // Staff see their own club, not the others.
  assert.deepEqual(await as(sam, 'select * from matches where id=$1', [id]), [])
  assert.ok((await as(sam, `select * from matches where club_id='gezira'`)).length > 5)
})

test('no writing around the functions', async () => {
  await fails(as(ana, 'delete from matches'), 'permission denied')
  await fails(as(ana, 'update matches set open = true'), 'permission denied')
  await fails(as(ana, `select mine_to_change('${ana}')`), 'permission denied')
  await fails(as(null, 'select * from clubs'), 'permission denied')
})
