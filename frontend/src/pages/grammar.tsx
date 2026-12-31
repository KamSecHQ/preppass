import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { BubbleStrip, Empty, LinkButton, Loaded, Page, SampleBadge } from '@/components/common'
import { api, type Topic } from '@/lib/api'
import { weekLabel } from '@/lib/format'

const useTopics = () => useQuery({ queryKey: ['topics'], queryFn: () => api<Topic[]>('/grammar/topics') })

export function GrammarList() {
  const topics = useTopics()
  return (
    <Page art="gelgit" title="Grammar" intro="Konuyu oku, ardından özgün sorularla pekiştir. Her yanıtın Türkçe açıklaması var."
      actions={<LinkButton variant="outline" to="/pratik?skill=grammar&only_wrong=true">Yanlışlarımı çöz</LinkButton>}>
      <Loaded query={topics}>
        {(data) => (['B1', 'B2'] as const).map((level) => (
          <section key={level} className="mb-10" aria-labelledby={`seviye-${level}`}>
            <h2 id={`seviye-${level}`} className="mb-3 text-lg font-semibold">{level}</h2>
            <ul className="panel divide-y">
              {data.filter((t) => t.level === level).map((t) => (
                <li key={t.id} className="relative grid gap-3 p-5 hover:bg-accent/50 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <Link to={`/grammar/${t.id}`} lang="en" className="font-semibold after:absolute after:inset-0">{t.title}</Link> <SampleBadge show={t.is_sample} />
                    <p className="text-muted-foreground">{t.title_tr}</p>
                  </div>
                  <BubbleStrip tally={t.progress} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Loaded>
    </Page>
  )
}

export function GrammarTopic() {
  const { id } = useParams()
  const topics = useTopics()
  const topic = topics.data?.find((t) => t.id === id)
  const back = { to: '/grammar', label: 'Grammar konuları' }
  if (!topic) return <Page title="Grammar" back={back}><Loaded query={topics}>{() => <Empty title="Bu konu bulunamadı" />}</Loaded></Page>
  return (
    <Page title={topic.title} back={back} intro={topic.summary_tr}
      actions={topic.progress.total > 0 && <LinkButton size="lg" to={`/pratik?topic_id=${topic.id}`}>{topic.progress.total} soruyu çöz</LinkButton>}>
      <div className="panel divide-y">
        {topic.sections.map((s) => (
          <section key={s.heading} className="grid gap-3 p-5 sm:p-6 md:grid-cols-[13rem_1fr] md:gap-8">
            <h2 className="font-semibold">{s.heading}</h2>
            <div>
              <p>{s.text_tr}</p>
              <ul lang="en" className="en mt-3 space-y-1 border-l-2 border-primary pl-4">{s.examples.map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          </section>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">Müfredattaki yeri: {topic.week_ids.map(weekLabel).join(' · ')}</p>
    </Page>
  )
}
