import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { BubbleStrip, Choice, LinkButton, Loaded, Page } from '@/components/common'
import { api, type Tally, type Week } from '@/lib/api'

const SKILL_NAMES = { V: 'Vocabulary', G: 'Grammar', L: 'Listening', R: 'Reading', W: 'Writing', S: 'Speaking' } as const

export function Curriculum({ level: initial }: { level: 'B1' | 'B2' }) {
  const [level, setLevel] = useState(initial)
  const weeks = useQuery({ queryKey: ['curriculum'], queryFn: () => api<Week[]>('/curriculum') })
  return (
    <Page art="bogaz" title="Müfredat haritası" intro="Haftalık ders paketlerinden çıkarıldı. Her haftanın konuları, kelimeleri ve özgün soruları burada."
      actions={<Choice label="Seviye" value={level} onChange={setLevel} options={[{ value: 'B1', label: 'M1 / B1' }, { value: 'B2', label: 'M2 / B2' }]} />}>
      <Loaded query={weeks}>
        {(data) => (
          <ol className="space-y-4">
            {data.filter((w) => w.level === level).map((w) => {
              const tally = Object.values(w.questions).reduce<Tally>((a, t) => ({ total: a.total + t.total, answered: a.answered + t.answered, correct: a.correct + t.correct }), { total: 0, answered: 0, correct: 0 })
              return (
                <li key={w.id} className="panel p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">{w.week}. hafta{w.unit && `, ünite ${w.unit}`}{w.chapters.length > 0 && `, chapter ${w.chapters.join(' ve ')}`}</p>
                      <h2 lang="en" className="text-xl font-semibold">{w.unit_title}</h2>
                      <div className="mt-2"><BubbleStrip tally={tally} /></div>
                    </div>
                    <LinkButton to={`/pratik?week_id=${w.id}`}>Soruları çöz</LinkButton>
                  </div>
                  <dl className="mt-5 grid gap-x-8 gap-y-4 border-t pt-5 sm:grid-cols-2">
                    {(Object.keys(SKILL_NAMES) as (keyof typeof SKILL_NAMES)[]).map((key) => (
                      <div key={key}>
                        <dt lang="en" className="text-sm font-semibold">{SKILL_NAMES[key]}</dt>
                        <dd className="text-sm text-muted-foreground">{w.skills[key]?.join(' · ') || 'Bu pakette yok'}</dd>
                      </div>
                    ))}
                  </dl>
                  <details className="mt-5 border-t pt-4">
                    <summary className="cursor-pointer text-sm font-medium">Kelimeler ({w.target_words.length}) ve alıştırma tipleri</summary>
                    <p lang="en" className="mt-3 font-serif">{w.target_words.join(', ')}</p>
                    <p className="mt-3 text-sm text-muted-foreground">{w.exercise_types.join(' · ')}</p>
                    {w.note && <p className="mt-3 text-sm text-muted-foreground">{w.note}</p>}
                  </details>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    {w.word_lists.map((l) => <Link key={l.id} lang="en" to={`/vocabulary/${l.id}`} className="py-1 text-primary underline-offset-4 hover:underline">{l.title}</Link>)}
                    {w.topics.map((t) => <Link key={t.id} lang="en" to={`/grammar/${t.id}`} className="py-1 text-primary underline-offset-4 hover:underline">{t.title}</Link>)}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </Loaded>
    </Page>
  )
}
