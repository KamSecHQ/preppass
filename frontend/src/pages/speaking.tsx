import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Empty, ErrorNote, LinkButton, Loaded, Page, SampleBadge } from '@/components/common'
import { Recorder, Recordings } from '@/components/recorder'
import { Button } from '@/components/ui/button'
import { api, type SpeakingCard } from '@/lib/api'
import { levelLabel, weekLabel } from '@/lib/format'

const useCards = () => useQuery({ queryKey: ['speaking-cards'], queryFn: () => api<SpeakingCard[]>('/speaking/cards') })

export function SpeakingList() {
  const cards = useCards()
  const [theme, setTheme] = useState('')
  return (
    <Page art="bulbul" title="Speaking" intro="Sınavda zarftan iki konu çekilir ve her biri hakkında 2-3 dakika konuşulur. Kendini kaydet, dinle, dört ölçütle puanla."
      actions={<LinkButton size="lg" to="/speaking/sinav">Zarftan 2 konu çek</LinkButton>}>
      <Loaded query={cards}>
        {(data) => (
          <>
            <label className="mb-5 flex flex-wrap items-center gap-3 text-sm font-medium">Tema
              <select value={theme} onChange={(e) => setTheme(e.target.value)} className="h-10 rounded-lg border border-input bg-card px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <option value="">Tüm temalar</option>
                {[...new Set(data.map((c) => c.theme))].map((t) => <option key={t} lang="en">{t}</option>)}
              </select>
            </label>
            <ul className="panel divide-y">
              {data.filter((c) => !theme || c.theme === theme).map((c) => (
                <li key={c.id} className="relative p-5 hover:bg-accent/50">
                  <p className="text-sm text-muted-foreground"><span lang="en">{c.theme}</span>, {levelLabel(c.level)}{c.week_id && ` (${weekLabel(c.week_id)})`} <SampleBadge show={c.is_sample} /></p>
                  <Link lang="en" to={`/speaking/${c.id}`} className="en font-medium after:absolute after:inset-0">{c.prompt}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Loaded>
    </Page>
  )
}

const CardFace = ({ card }: { card: SpeakingCard }) => (
  <section className="panel p-6 sm:p-8">
    <p lang="en" className="text-sm font-medium text-muted-foreground">{card.theme}</p>
    <h2 lang="en" className="mt-2 font-serif text-2xl leading-snug font-semibold text-balance">{card.prompt}</h2>
    {card.follow_ups.length > 0 && <ul lang="en" className="en mt-5 list-disc space-y-1 pl-5">{card.follow_ups.map((f) => <li key={f}>{f}</li>)}</ul>}
    {card.target_words.length > 0 && <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">Kullanmayı dene: <span lang="en" className="font-serif text-base text-foreground">{card.target_words.join(', ')}</span></p>}
  </section>
)

export function SpeakingTopic() {
  const { id } = useParams()
  const cards = useCards()
  return (
    <Page title="Konuşma kartı" back={{ to: '/speaking', label: 'Speaking konuları' }}>
      <Loaded query={cards}>
        {(data) => {
          const card = data.find((c) => c.id === id)
          return card ? <div className="mx-auto max-w-2xl space-y-6"><CardFace card={card} /><Recorder card={card} /><Recordings card={card} /></div> : <Empty title="Bu konu bulunamadı" />
        }}
      </Loaded>
    </Page>
  )
}

export function SpeakingExam() {
  const [cards, setCards] = useState<SpeakingCard[]>([])
  const [step, setStep] = useState(0)
  const [error, setError] = useState<Error | null>(null)
  const draw = async () => {
    try {
      setCards(await api<SpeakingCard[]>('/speaking/draw'))
      setStep(0)
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
  }
  const next = useCallback(() => setStep((s) => s + 1), [])
  return (
    <Page title="Sözlü sınav provası" back={{ to: '/speaking', label: 'Speaking konuları' }} intro="İki farklı temadan birer konu. Toplam 4-6 dakika konuşursun.">
      <div className="mx-auto max-w-2xl space-y-6">
        {error && <ErrorNote error={error} />}
        {!cards.length && <div className="panel p-10 text-center"><p className="mb-5 text-muted-foreground">Konuları görünce ilk sorudan başlayacaksın.</p><Button size="lg" onClick={draw}>Zarfı aç</Button></div>}
        {cards.length > 0 && step < cards.length && (
          <>
            <p className="font-medium tabular-nums">Konu {step + 1} / {cards.length}</p>
            <CardFace card={cards[step]} />
            <Recorder key={cards[step].id} card={cards[step]} onSaved={next} />
          </>
        )}
        {cards.length > 0 && step >= cards.length && (
          <>
            <div role="status" className="panel flex flex-wrap items-center justify-between gap-3 p-5"><p className="font-medium">Prova bitti. Şimdi dinle ve puanla.</p><Button variant="outline" onClick={draw}>Yeni zarf</Button></div>
            {cards.map((c) => <div key={c.id} className="space-y-4"><CardFace card={c} /><Recordings card={c} /></div>)}
          </>
        )}
      </div>
    </Page>
  )
}
