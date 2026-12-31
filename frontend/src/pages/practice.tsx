import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Empty, ErrorNote, Loaded, Meter, Page } from '@/components/common'
import { PassageView, QuestionCard } from '@/components/question'
import { Button } from '@/components/ui/button'
import { type AnswerResult, api, type Passage, type Question } from '@/lib/api'
import { filledGaps } from '@/lib/cloze'
import { SKILLS, weekLabel } from '@/lib/format'
import { cn } from '@/lib/utils'

interface PracticeSet { questions: Question[]; passages: Passage[] }

export function Practice() {
  const [params] = useSearchParams()
  const [round, setRound] = useState(0)
  const search = params.toString()
  const set = useQuery({
    queryKey: ['practice', search, round], queryFn: () => api<PracticeSet>(`/questions?${search}`),
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
  })
  const week = params.get('week_id')
  const skill = params.get('skill')
  const title = set.data?.passages.length === 1 && params.has('passage_id') ? set.data.passages[0].title
    : week ? `${weekLabel(week)} soruları` : skill ? `${SKILLS[skill] ?? skill} soruları` : 'Alıştırma'
  return (
    <Page title={title} wide={Boolean(set.data?.passages.length)}>
      <Loaded query={set}>
        {(data) => data.questions.length === 0
          ? <Empty title={params.has('only_wrong') ? 'Bekleyen yanlışın yok' : 'Burada henüz soru yok'}>{params.has('only_wrong') && 'Yanlış yaptığın sorular düzeltene kadar burada toplanır.'}</Empty>
          : <Session key={`${search}-${round}`} set={data} restart={() => setRound(round + 1)} />}
      </Loaded>
    </Page>
  )
}

function Session({ set, restart }: { set: PracticeSet; restart: () => void }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string[]>>({})
  const [results, setResults] = useState<Record<string, AnswerResult>>({})
  const check = useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: string[] }) => api<AnswerResult>(`/questions/${id}/answer`, { body: { answer } }),
    onSuccess: (result, { id }) => {
      setResults((r) => ({ ...r, [id]: result }))
      for (const key of ['progress', 'topics', 'curriculum', 'passages']) client.invalidateQueries({ queryKey: [key] })
    },
  })
  const total = set.questions.length
  const done = Object.keys(results).length
  if (index >= total) {
    const correct = Object.values(results).filter((r) => r.correct).length
    return (
      <div className="panel mx-auto max-w-xl p-8 text-center" role="status">
        <p className="text-4xl font-semibold tabular-nums">{correct} / {total}</p>
        <p className="mt-2 text-muted-foreground">
          {correct === total ? 'Hepsi doğru.' : 'Yanlış ve boş kalan sorular bir sonraki turda önce gelir.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button onClick={restart}>Yeniden çöz</Button>
          <Button variant="outline" onClick={() => navigate(-1)}>Geri dön</Button>
        </div>
      </div>
    )
  }
  const question = set.questions[index]
  const passage = set.passages.find((p) => p.id === question.passage_id)
  const answer = answers[question.id] ?? []
  const blanks = question.prompt.split('___').length - 1
  const ready = question.type === 'multiple_choice' ? Boolean(answer[0]) : Array.from({ length: blanks }, (_, i) => answer[i]?.trim()).every(Boolean)
  const result = results[question.id]
  return (
    <div className={cn(passage && 'grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]')}>
      {passage && <div className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto"><PassageView key={passage.id} passage={passage} filled={filledGaps(set.questions, answers)} /></div>}
      <form className="panel p-5 sm:p-6" onSubmit={(e) => {
        e.preventDefault()
        if (result) setIndex(index + 1)
        else if (ready && !check.isPending) check.mutate({ id: question.id, answer })
      }}>
        <div className="mb-6">
          <p className="mb-1.5 text-sm text-muted-foreground tabular-nums">{index + 1} / {total}</p>
          <Meter label="Alıştırma ilerlemesi" value={done} max={total} />
        </div>
        <QuestionCard key={question.id} question={question} number={index + 1} value={answer} result={result}
          onChange={(value) => setAnswers({ ...answers, [question.id]: value })} />
        {check.error && <div className="mt-4"><ErrorNote error={check.error} /></div>}
        <div className="mt-8 flex justify-end gap-2">
          {!result && <Button variant="ghost" onClick={() => setIndex(index + 1)}>Atla</Button>}
          {result ? <Button key="sonraki" type="submit" autoFocus>{index + 1 === total ? 'Sonucu gör' : 'Sonraki soru'}</Button>
            : <Button key="kontrol" type="submit" disabled={!ready || check.isPending}>Yanıtı kontrol et</Button>}
        </div>
      </form>
    </div>
  )
}
