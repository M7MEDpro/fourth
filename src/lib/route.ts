import { useSyncExternalStore } from 'react'

export const pages = ['find', 'book', 'mine', 'club'] as const
export type Page = (typeof pages)[number]

const read = (): Page => {
  const h = location.hash.replace(/^#\/?/, '') as Page
  return pages.includes(h) ? h : 'find'
}

export const usePage = () =>
  useSyncExternalStore((f) => {
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, read)

export const go = (p: Page) => void (location.hash = `/${p}`)
