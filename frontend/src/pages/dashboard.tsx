import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Link } from 'react-router'
import { type Art, ArtLayer, LinkButton, Loaded, Meter, Page } from '@/components/common'
import { api, type Profile, type Progress, type Week } from '@/lib/api'
import { percent, SKILLS } from '@/lib/format'
import { useLast } from '@/lib/resume'
import { cn } from '@/lib/utils'

const day = (iso: string, style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('tr-TR', style).format(new Date(`${iso}T12:00`))

function Activity({ rows, goal }: { rows: Progress['activity']; goal: number }) {
  const max = Math.max(goal, ...rows.map((r) => r.questions + r.reviews))
  const height = (n: number) => `${(n / max) * 100}%`
  return (
    <section className="panel flex flex-col p-5 sm:p-6" aria-labelledby="etkinlik">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="etkinlik" className="font-semibold">Son 14 gün</h2>
        <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-1" /> Soru</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-2" /> Kelime kartı</li>
          <li className="flex items-center gap-1.5"><span className="w-4 border-t-[1.5px] border-dashed border-muted-foreground" /> Hedef {goal}</li>
        </ul>
      </div>
      <div className="relative flex h-40 items-end lg:h-auto lg:min-h-40 lg:grow border-b" aria-hidden>
        <div className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-muted-foreground" style={{ bottom: height(goal) }} />
        {rows.map((r) => (
          <div key={r.date} tabIndex={-1} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-0.5 hover:bg-muted/60">
            <div className="pointer-events-none absolute bottom-full z-20 mb-1 hidden rounded-lg border bg-popover px-3 py-2 text-sm whitespace-nowrap shadow-md group-first:left-0 group-last:right-0 group-hover:block">
              <p className="font-medium">{day(r.date, { day: 'numeric', month: 'long' })}</p>
              <p className="text-muted-foreground tabular-nums">{r.questions} soru, {r.reviews} kart</p>
            </div>
            {r.reviews > 0 && <div className="w-full max-w-5 rounded-t-[4px] bg-chart-2" style={{ height: height(r.reviews) }} />}
            {r.questions > 0 && <div className={`w-full max-w-5 bg-chart-1 ${r.reviews ? '' : 'rounded-t-[4px]'}`} style={{ height: height(r.questions) }} />}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex text-center text-xs text-muted-foreground tabular-nums" aria-hidden>
        {rows.map((r) => <span key={r.date} className="flex-1">{day(r.date, { day: 'numeric' })}</span>)}
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Tablo olarak göster</summary>
        <table className="mt-2 w-full max-w-sm tabular-nums">
          <thead><tr className="text-left"><th scope="col">Gün</th><th scope="col">Soru</th><th scope="col">Kart</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.date} className="border-t"><td className="py-1">{day(r.date, { day: 'numeric', month: 'long' })}</td><td>{r.questions}</td><td>{r.reviews}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  )
}

/** Seviyenin haftaları adım adım: biten, sıradaki, bekleyen */
function Path({ weeks, current }: { weeks: Week[]; current?: string }) {
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="adimlar">
      <h2 id="adimlar" className="mb-5 font-semibold">{weeks[0]?.level} adımların</h2>
      <ol className="grid gap-x-3 gap-y-4 sm:grid-cols-4 xl:grid-cols-7">
        {weeks.map((w) => {
          const all = Object.values(w.questions)
          const total = all.reduce((n, t) => n + t.total, 0), done = all.reduce((n, t) => n + t.answered, 0)
          const finished = done >= total, here = w.id === current
          return (
            <li key={w.id} aria-current={here ? 'step' : undefined} className={cn('relative flex items-center gap-3 rounded-xl p-2 hover:bg-accent sm:flex-col sm:items-start', here && 'bg-accent ring-2 ring-primary')}>
              <span aria-hidden className={cn('grid size-9 shrink-0 place-items-center rounded-full border-2 border-input font-semibold', here && 'border-primary text-primary', finished && 'border-primary bg-primary text-primary-foreground')}>
                {finished ? <Check className="size-5" /> : w.week}
              </span>
              <div className="min-w-0">
                <Link to={`/pratik?week_id=${w.id}`} className="text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50">{w.week}. hafta: <span lang="en">{w.unit_title}</span></Link>
                <p className="text-sm text-muted-foreground">{finished ? 'Tamamlandı' : here ? `Buradasın, ${done} / ${total}` : `${done} / ${total} soru`}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function Resume() {
  const last = useLast()
  if (!last) return null
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-4 border-2 border-primary p-5 sm:p-6" aria-labelledby="kaldigin-yer">
      <div className="min-w-0 grow">
        <p id="kaldigin-yer" className="text-sm font-medium text-primary">Kaldığın yer</p>
        <p className="text-lg font-semibold">{last.title}</p>
        <p className="text-muted-foreground">{last.note}</p>
        {last.total && <div className="mt-3 max-w-md"><Meter label="Kaldığın yer" value={last.step ?? 0} max={last.total} /></div>}
      </div>
      <LinkButton size="lg" to={last.to}>Devam et</LinkButton>
    </section>
  )
}

function Today({ data, profile, next }: { data: Progress; profile: Profile; next?: Week }) {
  const { due, new_today } = data.vocabulary
  return (
    <section className="panel grid gap-6 p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center">
      <div>
        <h2 className="text-lg font-semibold">
          {next ? <>Sırada {next.level} {next.week}. hafta: <span lang="en">{next.unit_title}</span></> : 'Bu seviyenin tüm sorularını çözdün'}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {due > 0 ? `Tekrar zamanı gelen ${due} kelimen var.` : new_today > 0 ? 'Bugünkü kelime tekrarların tamam.' : 'Yeni kelimelere başlayabilirsin.'}
        </p>
        <div className="mt-4 max-w-md">
          <div className="mb-1.5 flex justify-between text-sm"><span>Bugünkü hedef</span><span className="tabular-nums">{data.today.done} / {data.today.goal}</span></div>
          <Meter label="Bugünkü hedef" value={data.today.done} max={data.today.goal} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:flex-col">
        {next && <LinkButton size="lg" to={`/pratik?week_id=${next.id}`}>Haftanın sorularını çöz</LinkButton>}
        <LinkButton size="lg" variant="outline" to={`/vocabulary/tekrar?level=${profile.level}`}>Kelime çalış</LinkButton>
      </div>
    </section>
  )
}

const ROOMS: { to: string; name: string; art: Art; note: (p: Progress) => string }[] = [
  { to: '/grammar', name: 'Grammar', art: 'gelgit', note: (p) => accuracy(p, 'grammar') },
  { to: '/vocabulary', name: 'Vocabulary', art: 'battal', note: (p) => `${p.vocabulary.started} / ${p.vocabulary.total} kelime` },
  { to: '/reading', name: 'Reading', art: 'tarakli', note: (p) => accuracy(p, 'reading') },
  { to: '/listening', name: 'Listening', art: 'dalga', note: (p) => accuracy(p, 'listening') },
  { to: '/writing', name: 'Writing', art: 'sal', note: (p) => (p.writing_submitted ? `${p.writing_submitted} yazı` : 'Başlanmadı') },
  { to: '/speaking', name: 'Speaking', art: 'bulbul', note: (p) => (p.recordings ? `${p.recordings} kayıt` : 'Başlanmadı') },
]
const accuracy = (p: Progress, skill: string) => {
  const s = p.skills[skill]
  return s ? `%${percent(s.correct, s.answered)} doğru` : 'Başlanmadı'
}

/** Her beceri kendi ebrusuyla bir galeri duvarı */
function Gallery({ data }: { data: Progress }) {
  return (
    <ul aria-label="Bölümler" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
      {ROOMS.map(({ to, name, art, note }) => (
        <li key={to} className="group relative isolate flex h-40 items-end rounded-2xl p-2 shadow-[0_18px_40px_-18px_var(--glass-shadow)] has-focus-visible:ring-3 has-focus-visible:ring-ring sm:h-48 sm:p-3">
          <ArtLayer art={art} className="transition-transform duration-700 ease-out group-hover:scale-108" />
          <div className="glass glass-strong w-full rounded-xl px-3 py-2 sm:px-4">
            <Link lang="en" to={to} className="font-semibold outline-none after:absolute after:inset-0">{name}</Link>
            <p className="text-sm text-muted-foreground">{note(data)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function Dashboard({ profile }: { profile: Profile }) {
  const progress = useQuery({ queryKey: ['progress'], queryFn: () => api<Progress>('/progress') })
  const weeks = useQuery({ queryKey: ['curriculum'], queryFn: () => api<Week[]>('/curriculum') })
  const days = progress.data?.days_to_exam
  return (
    <Page art="bogaz" wide title={profile.name ? `Merhaba ${profile.name}` : 'Panel'}
      intro={days == null ? <>Sınav tarihini <Link to="/ayarlar" className="text-primary underline underline-offset-4">ayarlardan</Link> ekleyebilirsin.</>
        : days > 0 ? `Sınavına ${days} gün var.` : days === 0 ? 'Sınavın bugün. Başarılar!' : 'Sınav tarihin geçti, ayarlardan yenileyebilirsin.'}>
      <Loaded query={progress}>
        {(data) => (
          <div className="space-y-6">
            <Loaded query={weeks}>{(all) => {
              const mine = all.filter((w) => w.level === profile.level)
              // Sıradaki hafta: seçili seviyede bitmemiş ilk hafta
              const next = mine.find((w) => Object.values(w.questions).some((t) => t.answered < t.total))
              return <><Resume /><Today data={data} profile={profile} next={next} /><Path weeks={mine} current={next?.id} /></>
            }}</Loaded>
            <Gallery data={data} />
            <dl className="panel grid grid-cols-2 overflow-clip lg:grid-cols-4">
              {[
                ['Çalışma serisi', `${data.streak} gün`, 'üst üste'],
                ['Başlanan kelime', data.vocabulary.started, `${data.vocabulary.total} kelimeden`],
                ['Oturan kelime', data.vocabulary.mastered, 'aralığı 21 gün ve üstü'],
                ['Son deneme', data.last_exam ? `${data.last_exam.correct} / ${data.last_exam.total}` : 'Yok', data.last_exam ? 'doğru yanıt' : 'henüz deneme çözmedin'],
              ].map(([label, value, note]) => (
                <div key={label} className="flex flex-col p-5 sm:p-6">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-3xl font-semibold tracking-tight">{value}</dd>
                  <dd className="text-sm text-muted-foreground">{note}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
              <Activity rows={data.activity} goal={data.today.goal} />
              <section className="panel p-5 sm:p-6" aria-labelledby="beceriler">
                <h2 id="beceriler" className="mb-4 font-semibold">Beceriye göre doğruluk</h2>
                <ul className="space-y-4">
                  {Object.entries(SKILLS).map(([key, label]) => {
                    const s = data.skills[key]
                    return (
                      <li key={key}>
                        <div className="mb-1.5 flex justify-between text-sm">
                          <span lang="en">{label}</span>
                          <span className="text-muted-foreground tabular-nums">{s ? `%${percent(s.correct, s.answered)} (${s.answered} yanıt)` : 'yanıt yok'}</span>
                        </div>
                        <Meter label={label} value={s?.correct ?? 0} max={s?.answered ?? 1} />
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">{data.writing_submitted} teslim edilen yazı, {data.recordings} konuşma kaydı</p>
              </section>
            </div>
          </div>
        )}
      </Loaded>
    </Page>
  )
}
