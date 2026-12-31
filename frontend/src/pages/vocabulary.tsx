import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { Choice, Empty, ErrorNote, LinkButton, Loaded, Meter, Page } from '@/components/common'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, type ListWord, query, type Rating, type ReviewCard, type Word, type WordListRow } from '@/lib/api'
import { interval } from '@/lib/format'

const sum = (rows: WordListRow[], key: 'total' | 'started' | 'due' | 'mastered') => rows.reduce((n, r) => n + r[key], 0)

export function VocabularyList({ level: initial }: { level: 'B1' | 'B2' }) {
  const [level, setLevel] = useState(initial)
  const [search, setSearch] = useState('')
  const lists = useQuery({ queryKey: ['lists'], queryFn: () => api<WordListRow[]>('/vocabulary/lists') })
  const term = search.trim()
  const found = useQuery({ queryKey: ['word-search', term], enabled: term.length > 1, queryFn: () => api<Word[]>(`/vocabulary/search${query({ q: term })}`) })
  return (
    <Page art="battal" title="Vocabulary" intro="Kelimeler seviye, ünite ve chapter sırasıyla. Tekrar zamanlarını aralıklı tekrar belirler."
      actions={<LinkButton size="lg" to={`/vocabulary/tekrar?level=${level}`}>{level} kelimelerini çalış</LinkButton>}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Choice label="Seviye" value={level} onChange={setLevel} options={[{ value: 'B1', label: 'B1' }, { value: 'B2', label: 'B2' }]} />
        <Input type="search" aria-label="Kelime ara" placeholder="İngilizce veya Türkçe ara" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 w-full sm:w-72" />
      </div>
      {term.length > 1 ? (
        <Loaded query={found}>{(words) => words.length ? <WordTable words={words} /> : <Empty title={`"${term}" listelerde yok`} />}</Loaded>
      ) : (
        <Loaded query={lists}>
          {(all) => {
            const rows = all.filter((l) => l.level === level)
            if (!rows.length) return <Empty title="Kelime listesi yüklenmemiş">Kaynak dosyalar <code>kaynak/</code> altındayken README'deki dönüştürme adımını çalıştır.</Empty>
            const units = [...new Set(rows.map((r) => r.unit))]
            return (
              <div className="space-y-4">
                {units.map((unit) => {
                  const chapters = rows.filter((r) => r.unit === unit)
                  return (
                    <section key={unit ?? 'ek'} className="panel p-5 sm:p-6">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm text-muted-foreground">{unit ? `Ünite ${unit}` : 'Sınavlara dahil ek kelimeler'}</p>
                          <h2 lang="en" className="text-lg font-semibold">{chapters[0].unit_title}</h2>
                        </div>
                        {unit && <LinkButton variant="outline" size="sm" to={`/vocabulary/tekrar?level=${level}&unit=${unit}`}>Üniteyi çalış{sum(chapters, 'due') > 0 && ` (${sum(chapters, 'due')} tekrar)`}</LinkButton>}
                      </div>
                      <ul className="divide-y border-t">
                        {chapters.map((c) => (
                          <li key={c.id} className="relative grid gap-2 py-3 sm:grid-cols-[1fr_14rem] sm:items-center">
                            <Link to={`/vocabulary/${c.id}`} className="font-medium after:absolute after:inset-0 hover:underline">
                              <span lang="en">{c.chapter ? `Chapter ${c.chapter}` : 'Additional Words'}{c.chapter_title && `: ${c.chapter_title}`}</span>
                            </Link>
                            <div>
                              <p className="mb-1 text-sm text-muted-foreground tabular-nums">{c.total} kelimeden {c.started} başlandı{c.due > 0 && `, ${c.due} tekrar`}</p>
                              <Meter label={`${c.title} ilerlemesi`} value={c.started} max={c.total} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )
          }}
        </Loaded>
      )}
    </Page>
  )
}

const STATUS = { new: 'Yeni', learning: 'Öğreniliyor', mastered: 'Oturdu' }

function WordTable({ words }: { words: (Word & { status?: ListWord['status'] })[] }) {
  return (
    <ul className="panel divide-y">
      {words.map((w) => (
        <li key={w.id}>
          <details className="group">
            <summary className="grid cursor-pointer gap-1 p-4 hover:bg-accent/50 sm:grid-cols-[14rem_1fr_auto] sm:items-baseline sm:px-6">
              <span lang="en"><span className="font-serif text-lg font-semibold">{w.term}</span> <span className="text-sm text-muted-foreground">{w.pos.join(', ')}</span></span>
              <span>{w.meaning_tr}</span>
              {w.status && <Badge variant={w.status === 'new' ? 'outline' : 'secondary'} className="w-fit">{STATUS[w.status]}</Badge>}
            </summary>
            <div className="px-4 pb-5 sm:px-6"><WordDetails word={w} /></div>
          </details>
        </li>
      ))}
    </ul>
  )
}

function WordDetails({ word }: { word: Word }) {
  const rows: [string, string][] = [
    ['Eş anlamlı', word.synonyms.join(', ')], ['Zıt anlamlı', word.antonyms.join(', ')],
    ['Türevler', word.word_forms.map((f) => `${f.form} (${f.pos})`).join(', ')], ['Kalıplar', word.collocations.join(' · ')],
  ]
  return (
    <div className="space-y-4">
      <p lang="en" className="en">{word.definition_en}</p>
      <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[7rem_1fr]">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-sm text-muted-foreground sm:pt-0.5">{k}</dt><dd lang="en" className="font-serif">{v}</dd></div>
        ))}
      </dl>
      <ul lang="en" className="en space-y-1 border-l-2 border-primary pl-4">{word.examples.map((e) => <li key={e}>{e}</li>)}</ul>
    </div>
  )
}

export function VocabularyUnit() {
  const { id } = useParams()
  const list = useQuery({ queryKey: ['list', id], queryFn: () => api<WordListRow & { words: ListWord[] }>(`/vocabulary/lists/${id}`) })
  return (
    <Page title={list.data?.title ?? 'Kelime listesi'} back={{ to: '/vocabulary', label: 'Vocabulary' }}
      intro={list.data && `${list.data.level}, ${list.data.words.length} kelime${list.data.chapter_title && `. ${list.data.chapter_title}`}`}
      actions={<LinkButton size="lg" to={`/vocabulary/tekrar?list_id=${id}`}>Kartlarla çalış</LinkButton>}>
      <Loaded query={list}>{(data) => <WordTable words={data.words} />}</Loaded>
    </Page>
  )
}

const RATINGS: { rating: Rating; label: string }[] = [
  { rating: 'again', label: 'Tekrar' }, { rating: 'hard', label: 'Zor' }, { rating: 'good', label: 'İyi' }, { rating: 'easy', label: 'Kolay' },
]

export function FlashcardReview() {
  const [params] = useSearchParams()
  const [round, setRound] = useState(0)
  const search = params.toString()
  const queue = useQuery({
    queryKey: ['review', search, round], queryFn: () => api<{ cards: ReviewCard[]; new_left_today: number }>(`/vocabulary/review?${search}`),
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
  })
  return (
    <Page title="Kelime kartları" back={{ to: '/vocabulary', label: 'Vocabulary' }}>
      <Loaded query={queue}>
        {(data) => data.cards.length
          ? <Deck key={`${search}-${round}`} initial={data.cards} restart={() => setRound(round + 1)} />
          : <Empty title="Şimdilik çalışılacak kart yok">{data.new_left_today === 0 ? 'Bugünkü yeni kelime sınırına ulaştın. Tekrarların yarın gelecek.' : 'Buradaki tüm kelimelere başladın. Tekrar zamanı gelince kartlar yeniden görünür.'}</Empty>}
      </Loaded>
    </Page>
  )
}

function Deck({ initial, restart }: { initial: ReviewCard[]; restart: () => void }) {
  const client = useQueryClient()
  const [cards, setCards] = useState(initial)
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const card = cards[index] as ReviewCard | undefined
  const rate = useMutation({
    mutationFn: (rating: Rating) => api(`/vocabulary/review/${card!.id}`, { body: { rating } }),
    onSuccess: (_, rating) => {
      // "Tekrar" denen kart aynı oturumda bir kez daha gelir
      if (rating === 'again') setCards([...cards, { ...card!, is_new: false, intervals: { again: 10 / 1440, hard: 0.5, good: 1, easy: 4 } }])
      setIndex(index + 1)
      setOpen(false)
      for (const key of ['progress', 'lists', 'list']) client.invalidateQueries({ queryKey: [key] })
    },
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || e.repeat || e.metaKey || e.ctrlKey || e.altKey || rate.isPending) return
      if (!open && e.key === ' ' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        e.preventDefault()
        setOpen(true)
      } else if (open && '1234'.includes(e.key)) rate.mutate(RATINGS[Number(e.key) - 1].rating)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })
  if (!card) {
    return (
      <div className="panel mx-auto max-w-xl p-8 text-center" role="status">
        <p className="text-xl font-semibold">Oturum tamam</p>
        <p className="mt-2 text-muted-foreground">{initial.length} kelime çalıştın.</p>
        <Button className="mt-6" onClick={restart}>Başka kart var mı?</Button>
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-2xl">
      <p className="mb-1.5 text-sm text-muted-foreground tabular-nums">{index + 1} / {cards.length}</p>
      <Meter label="Oturum ilerlemesi" value={index} max={cards.length} />
      <section className="panel mt-5 flex min-h-96 flex-col p-6 sm:p-8" aria-live="polite">
        <div className={open ? 'mb-5 border-b pb-5' : 'grid grow place-content-center text-center'}>
          {card.is_new && !open && <Badge variant="outline" className="mx-auto mb-4">Yeni kelime</Badge>}
          <h2 lang="en" className={`font-serif font-semibold text-balance ${open ? 'text-3xl' : 'text-4xl sm:text-5xl'}`}>{card.term}</h2>
          <p lang="en" className="mt-2 text-muted-foreground">{card.pos.join(', ')}</p>
          {open && <p className="mt-2 text-lg font-medium">{card.meaning_tr}</p>}
        </div>
        {open && <WordDetails word={card} />}
      </section>
      {rate.error && <div className="mt-4"><ErrorNote error={rate.error} /></div>}
      <div className="glass sticky bottom-3 mt-4 rounded-2xl p-3">
        {open ? (
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Ne kadar hatırladın?">
            {RATINGS.map(({ rating, label }) => (
              <Button key={rating} variant={rating === 'good' ? 'default' : 'outline'} disabled={rate.isPending} onClick={() => rate.mutate(rating)} className="h-14 flex-col gap-0 px-1">
                {label}<span className="text-xs font-normal opacity-80">{interval(card.intervals[rating])}</span>
              </Button>
            ))}
          </div>
        ) : <Button size="lg" className="w-full" onClick={() => setOpen(true)}>Anlamı göster</Button>}
        <p className="mt-2 hidden text-center text-sm text-muted-foreground sm:block">Klavye: boşluk çevirir, 1-4 puanlar</p>
      </div>
    </div>
  )
}
