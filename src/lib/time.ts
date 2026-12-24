export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const dayFrom = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export const addDays = (key: string, n: number) => {
  const d = dayFrom(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export const clock = (min: number) => `${Math.floor(min / 60) % 24}:${String(min % 60).padStart(2, '0')}`

export const dayName = (key: string, today: string) => {
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  return dayFrom(key).toLocaleDateString('en-GB', { weekday: 'long' })
}

export const shortDay = (key: string) => dayFrom(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })

export const lasts = (min: number) => (min === 60 ? 'an hour' : min === 90 ? 'an hour and a half' : 'two hours')
