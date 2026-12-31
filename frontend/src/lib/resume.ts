import { useSyncExternalStore } from 'react'

/** Son çalışılan yer. Panelde "Kaldığın yer" olarak gösterilir. */
export interface Last { to: string; title: string; note: string; step?: number; total?: number }

const LAST = 'preppass-son'
const SESSION = 'preppass-oturum:'
const listeners = new Set<() => void>()

export const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* depolama kapalıysa yalnızca kaldığın yer hatırlanmaz */ }
}

export function saveLast(last: Last) {
  write(LAST, last)
  listeners.forEach((l) => l())
}
/** Yalnızca biten iş hâlâ "son yer" ise temizler. */
export function clearLast(to: string) {
  if (read<Last>(LAST)?.to !== to) return
  localStorage.removeItem(LAST)
  listeners.forEach((l) => l())
}
export function useLast(): Last | null {
  const raw = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => localStorage.getItem(LAST))
  return raw ? read<Last>(LAST) : null
}

export const loadSession = <T,>(id: string) => read<T>(SESSION + id)
export const saveSession = (id: string, value: unknown) => write(SESSION + id, value)
export const dropSession = (id: string) => localStorage.removeItem(SESSION + id)
