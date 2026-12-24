# Fourth

Padel booking for clubs, built around the most common problem in padel: you have a court and three players. React, TypeScript and Supabase.

[![Watch the promo](media/preview.webp)](media/promo.mp4)

[Watch the full promo, with sound](media/promo.mp4)

![Fourth](media/cover.png)

## What's in it

For players:

- Matches that are one short, shown as a rally with an empty place in it. Click another match and its players walk on. Take the spot and you do.
- Booking by pulling the time you want out of the day, on a board of every court.
- Matches you can open to a range of levels, move, or hand over. If you can't make it, you stay in until someone takes your place, so three people aren't left without a game.
- "Make it fair" swaps sides until the levels balance.

For the club:

- One board for the day. Drag a booking to another court or hour, and it won't land on top of someone else's.
- What's booked, how full each hour is, and what it's worth.

It works on a phone, by keyboard, and with reduced motion switched on.

## Running it

```
npm install
npm run dev
```

That runs on demo data, in the browser, with no keys. To use a real backend, run `supabase/migrations` and `supabase/seed.sql` in a Supabase project, then create `.env`:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-key
```

The Supabase client is only downloaded when those are set.

## The database

Double booking is impossible at the lowest level: an exclusion constraint on court and time range, so even two requests in the same millisecond can't both win. Everything else, such as levels, opening hours and who may move what, goes through functions behind row level security. Other people can see that a court is busy, but not who booked it.

## Tests

```
npm test          # booking and level rules
npm run test:db   # the real migration, on PGlite
```

## Good to know

- The clubs are invented. You pay at the club, and the site takes no card details.
- In the demo, other players joining your match are simulated.
- The Supabase side is covered by the SQL tests. It has not been run against a hosted project.

`film/` holds the script that recorded the promo from the real site, frame by frame.
