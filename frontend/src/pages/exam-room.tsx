import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { Clock, ErrorNote, LinkButton, Loaded, Page } from '@/components/common'
import { PassageView, QuestionCard } from '@/components/question'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api, type Attempt } from '@/lib/api'
import { filledGaps } from '@/lib/cloze'
import { countWords } from '@/lib/format'
import { useCountdown } from '@/lib/hooks'
import { clearLast, saveLast } from '@/lib/resume'
import { cn } from '@/lib/utils'
import { WordCounter } from './writing'

export function ExamRoom() {
  const { attemptId } = useParams()
  const client = useQueryClient()
  const key = ['attempt', attemptId]
  const attempt = useQuery({
    queryKey: key, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
    // Kalan süre sunucudan saniye olarak gelir; bilgisayar saati yanlış olsa da doğru işler
    queryFn: async () => stamp(await api<Attempt>(`/exams/attempts/${attemptId}`)),
  })
  const moveOn = useCallback((next: Attempt) => {
    client.setQueryData(['attempt', attemptId], stamp(next))
    for (const k of ['attempts', 'progress', 'submissions']) void client.invalidateQueries({ queryKey: [k] })
    window.scrollTo(0, 0)
  }, [attemptId, client])
  if (!attempt.data) return <main><Page title="Deneme sınavı"><Loaded query={attempt}>{() => null}</Loaded></Page></main>
  if (attempt.data.finished) return <main><Result attempt={attempt.data} /></main>
  return <Section key={attempt.data.section_index} attempt={attempt.data} moveOn={moveOn} reload={() => attempt.refetch()} />
}

type Stamped = Attempt & { deadline: number }
const stamp = (a: Attempt): Stamped => ({ ...a, deadline: Date.now() + (a.seconds_left ?? 0) * 1000 })

function Section({ attempt, moveOn, reload }: { attempt: Stamped; moveOn: (a: Attempt) => void; reload: () => void }) {
  const section = attempt.section!
  const [answers, setAnswers] = useState(attempt.answers ?? {})
  const [writing, setWriting] = useState(attempt.writing ?? {})
  const [taskId, setTaskId] = useState(Object.keys(attempt.writing ?? {})[0] ?? '')
  const [part, setPart] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    saveLast({ to: `/deneme/${attempt.id}`, title: attempt.exam.title, note: `Bölüm ${attempt.section_index + 1} / ${attempt.exam.sections.length}, süre işliyor`, step: attempt.section_index, total: attempt.exam.sections.length })
  }, [attempt])
  const latest = useRef({ answers, writing, taskId })
  const dirty = useRef(false)
  useEffect(() => {
    latest.current = { answers, writing, taskId }
  })

  const save = useCallback(async () => {
    if (!dirty.current) return
    dirty.current = false
    const { answers, writing, taskId } = latest.current
    try {
      await api(`/exams/attempts/${attempt.id}/answers`, {
        method: 'PUT',
        // Yalnızca seçilen konu teslim edilir
        body: { section_index: attempt.section_index, answers, writing: taskId ? { [taskId]: writing[taskId] ?? '' } : {} },
      })
      setError(null)
    } catch (e) {
      dirty.current = true
      setError(e as Error)
      throw e
    }
  }, [attempt.id, attempt.section_index])

  useEffect(() => {
    if (!dirty.current) return
    const timer = setTimeout(() => void save().catch(() => undefined), 700)
    return () => clearTimeout(timer)
  }, [answers, writing, taskId, save])

  const finish = async (timeUp = false) => {
    setClosing(true)
    setConfirm(false)
    try {
      // Süre dolduysa kayıt başarısız olsa bile bölüm kapanır; elle bitirirken yanıt kaybetmeyiz
      await save().catch((e) => { if (!timeUp) throw e })
      moveOn(await api<Attempt>(`/exams/attempts/${attempt.id}/next`, { body: { section_index: attempt.section_index } }))
    } catch (e) {
      setError(e as Error)
      setClosing(false)
    }
  }
  const left = useCountdown(attempt.deadline, () => void finish(true))

  const groups = section.groups
  const group = groups[part]
  const questions = groups.flatMap((g) => g.questions)
  const numbers = new Map(questions.map((q, i) => [q.id, (attempt.first_number ?? 1) + i]))
  const empty = questions.filter((q) => !answers[q.id]?.[0]).length
  const last = attempt.section_index === attempt.exam.sections.length - 1
  const words = countWords(writing[taskId] ?? '')
  const task = section.writing_tasks.find((t) => t.id === taskId)
  const change = (fn: () => void) => { dirty.current = true; fn() }
  const jump = (id: string) => {
    setPart(groups.findIndex((g) => g.questions.some((q) => q.id === id)))
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`soru-${numbers.get(id)}`)?.scrollIntoView({ block: 'start' })))
  }

  return (
    <div className="min-h-dvh">
      <header className="glass glass-strong sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Bölüm {attempt.section_index + 1} / {attempt.exam.sections.length}</p>
            <h1 lang="en" className="truncate font-semibold">{section.title}</h1>
          </div>
          <div className="flex items-center gap-4">
            <p role="timer" aria-label="Kalan süre" className={cn('text-2xl font-semibold tabular-nums', left <= 300 && 'text-destructive')}><Clock seconds={left} /></p>
            <Button disabled={closing} onClick={() => setConfirm(true)}>{last ? 'Sınavı bitir' : 'Bölümü bitir'}</Button>
          </div>
        </div>
        <p role="status" className="sr-only">{left === 300 && 'Son 5 dakika'}{left === 60 && 'Son 1 dakika'}</p>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
        {error && <div className="mb-5"><ErrorNote error={error} retry={() => { if (left <= 0) reload(); else void save().catch(() => undefined) }} /></div>}
        {section.kind === 'questions' && group && (
          <>
            <nav aria-label="Optik form" className="panel mb-6 p-4">
              <ul className="flex flex-wrap gap-x-5 gap-y-3">
                {groups.map((g, gi) => (
                  <li key={g.title}>
                    <button type="button" lang="en" aria-current={gi === part ? 'true' : undefined} onClick={() => { setPart(gi); window.scrollTo(0, 0) }}
                      className={cn('mb-1 min-h-6 rounded text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50', gi === part && 'font-semibold text-foreground')}>{g.title}</button>
                    <div className="flex flex-wrap gap-1">
                      {g.questions.map((q) => {
                        const filled = Boolean(answers[q.id]?.[0])
                        return (
                          <button key={q.id} type="button" onClick={() => jump(q.id)} aria-label={`Soru ${numbers.get(q.id)}, ${filled ? 'işaretlendi' : 'boş'}`}
                            className={cn('grid size-7 place-items-center rounded-full border border-input text-xs tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50', filled && 'border-primary bg-primary text-primary-foreground')}>{numbers.get(q.id)}</button>
                        )
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </nav>
            <div className={cn(group.passage ? 'grid items-start gap-6 lg:grid-cols-2' : 'mx-auto max-w-3xl')}>
              {group.passage && <div className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"><PassageView key={group.passage.id} passage={group.passage} filled={filledGaps(group.questions, answers)} notesKey={`${attempt.id}-${group.passage.id}`} /></div>}
              <div className="panel p-5 sm:p-6">
                <p lang="en" className="mb-6 border-b pb-4 font-medium">{group.instructions}</p>
                <div className="space-y-9">
                  {group.questions.map((q) => (
                    <QuestionCard key={q.id} question={q} number={numbers.get(q.id)!} value={answers[q.id] ?? []}
                      onChange={(v) => change(() => setAnswers({ ...answers, [q.id]: v }))} />
                  ))}
                </div>
                <div className="mt-8 flex justify-between border-t pt-5">
                  <Button variant="outline" disabled={part === 0} onClick={() => { setPart(part - 1); window.scrollTo(0, 0) }}>Önceki kısım</Button>
                  <Button variant="outline" disabled={part === groups.length - 1} onClick={() => { setPart(part + 1); window.scrollTo(0, 0) }}>Sonraki kısım</Button>
                </div>
              </div>
            </div>
          </>
        )}
        {section.kind === 'writing' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <fieldset className="panel p-5 sm:p-6">
              <legend className="sr-only">Konu seçimi</legend>
              <p lang="en" className="mb-3 font-medium">Discuss ONE of the following topics (300-350 words).</p>
              {section.writing_tasks.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-start gap-3 rounded-lg p-3 hover:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
                  <input type="radio" name="konu" className="mt-2 size-4 accent-primary" checked={taskId === t.id} onChange={() => change(() => setTaskId(t.id))} />
                  <span lang="en" className="en">{t.prompt}</span>
                </label>
              ))}
            </fieldset>
            {task && (
              <div className="panel p-5 sm:p-6">
                <WordCounter words={words} min={task.min_words} max={task.max_words} />
                <Textarea lang="en" aria-label="Essay" spellCheck={false} value={writing[taskId] ?? ''} onChange={(e) => change(() => setWriting({ ...writing, [taskId]: e.target.value }))} className="en mt-4 min-h-[30rem] resize-y p-4 md:text-[1.0625rem]" />
                <p className="mt-2 text-sm text-muted-foreground">Yazdıkların kendiliğinden kaydedilir. Yalnızca seçili konu teslim edilir.</p>
              </div>
            )}
          </div>
        )}
      </main>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{last ? 'Sınavı bitir' : 'Bölümü bitir'}</AlertDialogTitle>
            <AlertDialogDescription>
              {section.kind === 'writing' ? `Essay şu an ${words} kelime.` : empty ? `${empty} soru boş.` : 'Tüm soruları işaretledin.'} {last ? 'Sonrasında sonucunu görürsün.' : 'Bu bölüme geri dönemezsin ve sonraki bölümün süresi hemen başlar.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Devam et</AlertDialogCancel>
            <AlertDialogAction onClick={() => void finish()}>{last ? 'Sınavı bitir' : 'Bölümü bitir'}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Result({ attempt }: { attempt: Attempt }) {
  useEffect(() => clearLast(`/deneme/${attempt.id}`), [attempt.id])
  const result = attempt.result!
  const essay = result.sections.find((s) => s.kind === 'writing')
  return (
    <Page title={`${attempt.exam.title} sonucu`} back={{ to: '/deneme', label: 'Deneme sınavları' }} wide>
      <section className="panel mb-8 grid gap-8 p-6 md:grid-cols-[auto_1fr]">
        <div>
          <p className="text-5xl font-semibold tabular-nums">{result.correct} / {result.total}</p>
          <p className="mt-2 max-w-60 text-sm text-muted-foreground">Çoktan seçmeli doğru sayısı. Bölümlerin puan ağırlığı kılavuzda yazmadığı için tahminî not verilmez.</p>
        </div>
        <table className="w-full text-left">
          <tbody>
            {result.sections.flatMap((s) => s.parts ?? []).map((p) => (
              <tr key={p.title} className="border-b"><th scope="row" lang="en" className="py-2 font-medium">{p.title}</th><td className="py-2 text-right tabular-nums">{p.correct} / {p.total}</td></tr>
            ))}
            {essay && <tr><th scope="row" lang="en" className="py-2 font-medium">Writing</th><td className="py-2 text-right">{essay.task_id ? <>{essay.words} kelime, <LinkButton size="sm" variant="outline" to={`/writing/${essay.task_id}`}>Rubrikle puanla</LinkButton></> : 'yazılmadı'}</td></tr>}
          </tbody>
        </table>
      </section>
      <h2 className="mb-4 text-xl font-semibold">Açıklamalı çözümler</h2>
      <div className="space-y-4">
        {attempt.review!.map((g, gi, all) => {
          const start = all.slice(0, gi).reduce((n, x) => n + x.questions.length, 0)
          const answers = Object.fromEntries(g.questions.map((q) => [q.id, q.correct_answer]))
          return (
            <details key={g.title} className="panel">
              <summary className="cursor-pointer p-5 font-medium"><span lang="en">{g.title}</span> <span className="font-normal text-muted-foreground tabular-nums">({g.questions.filter((q) => q.correct).length} / {g.questions.length})</span></summary>
              <div className="space-y-8 border-t p-5">
                {g.passage && <PassageView passage={g.passage} filled={filledGaps(g.questions, answers)} notesKey={`${attempt.id}-${g.passage.id}`} />}
                {g.questions.map((q, i) => <QuestionCard key={q.id} question={q} number={start + i + 1} value={q.answer} result={{ ...q, parts: [q.correct] }} />)}
              </div>
            </details>
          )
        })}
      </div>
    </Page>
  )
}
