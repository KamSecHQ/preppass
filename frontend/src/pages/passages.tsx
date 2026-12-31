import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { BubbleStrip, Loaded, LinkButton, Page, SampleBadge } from '@/components/common'
import { api, type PassageRow } from '@/lib/api'
import { weekLabel } from '@/lib/format'

const MODES = {
  reading: { title: 'Reading ve Use of English', intro: 'Okuma metinleri, cloze testleri ve eş anlamlı cümle (restatement) soruları.', kinds: 'kind=reading&kind=cloze', art: 'tarakli' },
  listening: { title: 'Listening', intro: 'Ses dosyaları eklenene kadar transkriptle çalışılır: dinlerken cevaplama ve not alma.', kinds: 'kind=listening', art: 'dalga' },
} as const
const KIND: Record<string, string> = { reading: 'Okuma metni', cloze: 'Cloze Test', while_listening: 'Dinlerken cevaplama', note_taking: 'Not alma' }

export function PassageList({ mode }: { mode: keyof typeof MODES }) {
  const { title, intro, kinds, art } = MODES[mode]
  const passages = useQuery({ queryKey: ['passages', mode], queryFn: () => api<PassageRow[]>(`/passages?${kinds}`) })
  return (
    <Page art={art} title={title} intro={intro} actions={mode === 'reading' && <LinkButton variant="outline" to="/pratik?skill=restatement">Restatement soruları</LinkButton>}>
      <Loaded query={passages}>
        {(data) => (
          <ul className="panel divide-y">
            {data.map((p) => (
              <li key={p.id} className="relative grid gap-3 p-5 hover:bg-accent/50 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <Link lang="en" to={`/pratik?passage_id=${p.id}`} className="font-semibold after:absolute after:inset-0">{p.title}</Link> <SampleBadge show={p.is_sample} />
                  <p className="text-sm text-muted-foreground">{KIND[p.format ?? p.kind]}, {p.words} kelime{p.week_id && ` (${weekLabel(p.week_id)})`}</p>
                </div>
                <BubbleStrip tally={p.progress} />
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </Page>
  )
}
