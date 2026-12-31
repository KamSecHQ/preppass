import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { ErrorNote, LinkButton, Loaded, Page, SampleBadge } from '@/components/common'
import { Button } from '@/components/ui/button'
import { api, type AttemptRow, type ExamSummary } from '@/lib/api'
import { dateTime } from '@/lib/format'

export function ExamList() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const exams = useQuery({ queryKey: ['exams'], queryFn: () => api<ExamSummary[]>('/exams') })
  const attempts = useQuery({ queryKey: ['attempts'], queryFn: () => api<AttemptRow[]>('/exams/attempts') })
  const start = useMutation({
    mutationFn: (id: string) => api<{ id: number }>(`/exams/${id}/attempts`, { method: 'POST' }),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: ['attempts'] })
      navigate(`/deneme/${id}`)
    },
  })
  return (
    <Page art="hatip" title="Deneme sınavı" intro="Yazılı bölüm 170 dakika sürer ve notun %80'ini oluşturur. Kalan %20 sözlü sınavdır, Speaking bölümünde prova edebilirsin.">
      <Loaded query={exams}>
        {(data) => (
          <div className="space-y-6">
            {data.map((exam) => {
              const open = attempts.data?.find((a) => a.exam_id === exam.id && !a.finished_at)
              const minutes = exam.sections.reduce((n, s) => n + s.minutes, 0)
              return (
                <section key={exam.id} className="panel p-5 sm:p-6">
                  <h2 className="text-xl font-semibold">{exam.title} <SampleBadge show={exam.is_sample} /></h2>
                  <p className="mt-1 max-w-2xl text-muted-foreground">{exam.description_tr}</p>
                  <table className="mt-5 w-full text-left">
                    <thead className="text-sm text-muted-foreground"><tr><th scope="col" className="pb-2 font-medium">Bölüm</th><th scope="col" className="pb-2 font-medium">İçerik</th><th scope="col" className="pb-2 text-right font-medium">Süre</th></tr></thead>
                    <tbody>
                      {exam.sections.map((s) => (
                        <tr key={s.id} className="border-t align-top">
                          <th scope="row" lang="en" className="py-3 pr-4 font-medium">{s.title}</th>
                          <td className="py-3 pr-4 text-muted-foreground">{s.kind === 'writing' ? '1 essay, 300-350 kelime' : `${s.questions} soru`}</td>
                          <td className="py-3 text-right whitespace-nowrap tabular-nums">{s.minutes} dk</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr className="border-t font-semibold"><td className="py-3">Toplam</td><td className="py-3">{exam.sections.reduce((n, s) => n + s.questions, 0)} soru + essay</td><td className="py-3 text-right tabular-nums">{minutes} dk</td></tr></tfoot>
                  </table>
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Button size="lg" disabled={start.isPending} onClick={() => start.mutate(exam.id)}>{open ? 'Yarım kalan denemeye dön' : 'Denemeyi başlat'}</Button>
                    <p className="text-sm text-muted-foreground">{open ? 'Süre sen yokken de işledi.' : 'Başlayınca süre durmaz ve biten bölüme geri dönülmez.'}</p>
                  </div>
                  {start.error && <div className="mt-4"><ErrorNote error={start.error} /></div>}
                </section>
              )
            })}
            {attempts.data?.some((a) => a.finished_at) && (
              <section>
                <h2 className="mb-3 text-lg font-semibold">Sonuçların</h2>
                <ul className="panel divide-y">
                  {attempts.data.filter((a) => a.finished_at && a.result).map((a) => (
                    <li key={a.id} className="relative flex items-center justify-between gap-4 p-5 hover:bg-accent/50">
                      <Link to={`/deneme/${a.id}`} className="font-medium after:absolute after:inset-0">{data.find((e) => e.id === a.exam_id)?.title}, {dateTime(a.started_at)}</Link>
                      <span className="text-lg font-semibold tabular-nums">{a.result!.correct} / {a.result!.total}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <LinkButton variant="outline" to="/speaking/sinav">Sözlü sınav provasına git</LinkButton>
          </div>
        )}
      </Loaded>
    </Page>
  )
}
