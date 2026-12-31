import { AudioLines, BookOpenText, Headphones, LayoutDashboard, Layers, Map, Menu, PenLine, Settings, SpellCheck, Timer } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const NAV = [
  [
    { to: '/', label: 'Panel', icon: LayoutDashboard },
    { to: '/mufredat', label: 'Müfredat', icon: Map },
  ],
  [
    { to: '/grammar', label: 'Grammar', icon: SpellCheck, en: true },
    { to: '/vocabulary', label: 'Vocabulary', icon: Layers, en: true },
    { to: '/reading', label: 'Reading', icon: BookOpenText, en: true },
    { to: '/listening', label: 'Listening', icon: Headphones, en: true },
    { to: '/writing', label: 'Writing', icon: PenLine, en: true },
    { to: '/speaking', label: 'Speaking', icon: AudioLines, en: true },
  ],
  [
    { to: '/deneme', label: 'Deneme sınavı', icon: Timer },
    { to: '/ayarlar', label: 'Ayarlar', icon: Settings },
  ],
]

export const Logo = () => (
  <span className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
    <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" /> PrepPass
  </span>
)

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Ana menü" className="flex flex-col gap-5">
      {NAV.map((group, i) => (
        <ul key={i} className="space-y-0.5">
          {group.map(({ to, label, icon: Icon, ...rest }) => (
            <li key={to}>
              <NavLink to={to} onClick={onNavigate} end={to === '/'} className={({ isActive }) => cn(
                'flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
                isActive && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}>
                <Icon className="size-4.5" aria-hidden /> <span lang={'en' in rest ? 'en' : undefined}>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      ))}
    </nav>
  )
}

export function Shell() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    window.scrollTo(0, 0)
    // Sayfa değişince ekran okuyucu odağı içeriğe taşınır (ilk açılış hariç)
    if (first.current) first.current = false
    else main.current?.focus({ preventScroll: true })
  }, [pathname])
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_1fr]">
      <a href="#icerik" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3">İçeriğe geç</a>
      <aside className="glass sticky top-4 my-4 ml-4 hidden h-[calc(100dvh-2rem)] flex-col gap-8 overflow-y-auto rounded-3xl px-3 py-6 lg:flex">
        <div className="px-3"><Logo /></div>
        <Nav />
      </aside>
      <header className="glass sticky top-2 z-30 mx-2 mt-2 flex h-14 items-center justify-between rounded-2xl pr-2 pl-4 lg:hidden">
        <Logo />
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Menüyü aç" />}><Menu /></SheetTrigger>
          <SheetContent side="left" className="px-3 py-6">
            <SheetTitle className="px-3"><Logo /></SheetTitle>
            <Nav onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
      </header>
      <main id="icerik" ref={main} tabIndex={-1} className="min-w-0 outline-none"><Outlet /></main>
    </div>
  )
}
