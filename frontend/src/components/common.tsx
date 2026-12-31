import { AlertCircle, ArrowLeft } from 'lucide-react'
import { type ComponentProps, type ReactNode, useEffect } from 'react'
import { Link } from 'react-router'
import type { UseQueryResult } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { Tally } from '@/lib/api'
import { clock, percent } from '@/lib/format'
import { cn } from '@/lib/utils'

export type Art = 'bogaz' | 'battal' | 'gelgit' | 'tarakli' | 'dalga' | 'sal' | 'bulbul' | 'hatip'

/** Ebru eseri; süs olduğu için ekran okuyucudan gizli. Kaynağı: frontend/art/ebru.html */
export const ArtLayer = ({ art, className }: { art: Art; className?: string }) => (
  <div aria-hidden className="absolute inset-0 -z-10 overflow-clip rounded-[inherit]">
    <div className={cn('eser eser-gir absolute inset-0', className)} style={{ backgroundImage: `url(${import.meta.env.BASE_URL}art/${art}.webp)` }} />
  </div>
)

export function Page({ title, intro, back, actions, children, wide, art }: {
  title: string; intro?: ReactNode; back?: { to: string; label: string }; actions?: ReactNode; children: ReactNode; wide?: boolean; art?: Art
}) {
  useEffect(() => {
    document.title = `${title} | PrepPass`
  }, [title])
  return (
    <div className={cn('mx-auto w-full px-4 py-6 sm:px-8 sm:py-10', wide ? 'max-w-7xl' : 'max-w-5xl')}>
      {back && (
        <Link to={back.to} className="mb-4 inline-flex min-h-9 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> {back.label}
        </Link>
      )}
      <header className={cn('mb-8 flex flex-wrap items-end justify-between gap-4',
        art && 'relative isolate min-h-88 content-end overflow-clip rounded-3xl p-3 shadow-[0_24px_60px_-24px_var(--glass-shadow)] sm:min-h-80 sm:p-5')}>
        {art && <ArtLayer art={art} />}
        <div className={cn('max-w-2xl', art && 'glass glass-strong rounded-2xl px-5 py-4 sm:max-w-xl sm:px-6 sm:py-5')}>
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
          {intro && <div className="mt-2 text-muted-foreground">{intro}</div>}
        </div>
        {actions && <div className={cn('flex flex-wrap gap-2', art && 'glass glass-strong rounded-2xl p-2')}>{actions}</div>}
      </header>
      {children}
    </div>
  )
}

export function LinkButton({ variant, size, className, ...props }: ComponentProps<typeof Link> & {
  variant?: 'default' | 'outline' | 'secondary' | 'ghost'; size?: 'default' | 'sm' | 'lg'
}) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

export function ErrorNote({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="panel flex flex-wrap items-center gap-3 border-destructive/40 p-4">
      <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden />
      <p className="grow">{error.message}</p>
      {retry && <Button variant="outline" size="sm" onClick={retry}>Yeniden dene</Button>}
    </div>
  )
}

/** Sorgunun yükleniyor ve hata durumlarını tek yerde gösterir. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data)
  if (query.error) return <ErrorNote error={query.error} retry={() => query.refetch()} />
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Yükleniyor</span>
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="panel border-dashed px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-muted-foreground">{children}</div>}
    </div>
  )
}

export const SampleBadge = ({ show }: { show: boolean }) => (show ? <Badge variant="outline">ÖRNEK</Badge> : null)

/** Optik form şeridi: doğru dolu, yanlış çarpılı, çözülmemiş boş. */
export function BubbleStrip({ tally }: { tally: Tally }) {
  const wrong = tally.answered - tally.correct
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-wrap gap-1" aria-hidden>
        {Array.from({ length: tally.total }, (_, i) => (
          <span key={i} className={cn('size-2.5 rounded-full border border-input',
            i < tally.correct && 'border-primary bg-primary',
            i >= tally.correct && i < tally.correct + wrong && 'border-destructive bg-destructive/25')} />
        ))}
      </div>
      <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
        {tally.answered ? `${tally.total} sorudan ${tally.correct} doğru` : `${tally.total} soru`}
      </span>
    </div>
  )
}

/** Rakamlar eş genişlikte, iki nokta doğal genişlikte: saat her saniye titremez. */
export function Clock({ seconds }: { seconds: number }) {
  const [minutes, rest] = clock(seconds).split(':')
  return <span className="tabular-nums">{minutes}<span className="proportional-nums">:</span>{rest}</span>
}

export function Meter({ label, value, max, text }: { label: string; value: number; max: number; text?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-valuetext={text}
      className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-r-sm bg-primary transition-[width]" style={{ width: `${Math.min(100, percent(value, max))}%` }} />
    </div>
  )
}

/** Tek seçimli düğme grubu (seviye, tema, filtre). */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void
}) {
  return (
    <fieldset className="flex flex-wrap gap-1 rounded-xl bg-muted p-1">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground has-checked:bg-popover has-checked:text-foreground has-checked:shadow-xs dark:has-checked:bg-white/15 has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
          <input type="radio" className="sr-only" name={label} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  )
}

export function RubricForm({ rubric, scores, onChange, disabled }: {
  rubric: { id: string; title: string; description_tr: string; max_points: number }[]
  scores: Record<string, number>; onChange: (scores: Record<string, number>) => void; disabled?: boolean
}) {
  const total = rubric.reduce((sum, c) => sum + (scores[c.id] ?? 0), 0)
  const max = rubric.reduce((sum, c) => sum + c.max_points, 0)
  return (
    <div>
      <ul className="divide-y">
        {rubric.map((c) => (
          <li key={c.id} className="py-3 first:pt-0">
            <fieldset disabled={disabled}>
              <legend className="font-medium" lang="en">{c.title}</legend>
              <p className="text-sm text-muted-foreground">{c.description_tr}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Array.from({ length: c.max_points + 1 }, (_, n) => (
                  <label key={n} className="grid size-9 cursor-pointer place-items-center rounded-full border border-input text-sm tabular-nums has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                    <input type="radio" className="sr-only" name={`rubrik-${c.id}`} checked={scores[c.id] === n} onChange={() => onChange({ ...scores, [c.id]: n })} />
                    {n}
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      <p className="border-t pt-3 font-medium">Toplam: {total} / {max}</p>
    </div>
  )
}
