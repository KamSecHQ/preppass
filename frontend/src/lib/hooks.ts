import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

/** Hedef zamana kalan saniye. Sekme uykuya geçse de duvar saatinden hesaplar. */
export function useCountdown(target: number | null, onEnd: () => void) {
  const [now, setNow] = useState(() => Date.now())
  const end = useRef(onEnd)
  useEffect(() => {
    end.current = onEnd
  })
  useEffect(() => {
    if (target === null) return
    let done = false
    const tick = () => {
      setNow(Date.now())
      if (!done && Date.now() >= target) {
        done = true
        clearInterval(timer)
        end.current()
      }
    }
    const timer = setInterval(tick, 250)
    tick()
    return () => clearInterval(timer)
  }, [target])
  return target === null ? 0 : Math.max(0, Math.ceil((target - now) / 1000))
}

export type Theme = 'light' | 'dark' | 'system'
const media = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
const readTheme = () => (localStorage.getItem('theme') as Theme | null) ?? 'system'
const applyTheme = () => {
  const theme = readTheme()
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches))
  listeners.forEach((l) => l())
}
media.addEventListener('change', applyTheme)

export function useTheme() {
  const theme = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), readTheme)
  const setTheme = (next: Theme) => {
    localStorage.setItem('theme', next)
    applyTheme()
  }
  return { theme, setTheme }
}
