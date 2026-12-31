import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pause, Play } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Clock, ErrorNote, Loaded, Page, RubricForm, SampleBadge } from '@/components/common'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api, type Submission, type WritingTask } from '@/lib/api'
import { countWords, dateTime, levelLabel, weekLabel } from '@/lib/format'
import { clearLast, saveLast } from '@/lib/resume'
import { cn } from '@/lib/utils'

export function WritingList() {
  const tasks = useQuery({ queryKey: ['writing-tasks'], queryFn: () => api<WritingTask[]>('/writing/tasks') })
  const submissions = useQuery({ queryKey: ['submissions'], queryFn: () => api<Submission[]>('/writing/submissions') })
  return (
    <Page art="sal" title="Writing" intro="Sınavdaki gibi: 70 dakikada 300-350 kelimelik bir essay. Taslağın yazarken kaydedilir.">
      <Loaded query={tasks}>
        {(data) => (
          <ul className="panel divide-y">
            {data.map((t) => {
              const mine = submissions.data?.filter((s) => s.task_id === t.id) ?? []
              return (
                <li key={t.id} className="relative p-5 hover:bg-accent/50 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link lang="en" to={`/writing/${t.id}`} className="font-semibold after:absolute after:inset-0">{t.title}</Link>
                    <SampleBadge show={t.is_sample} />
                    {mine.some((s) => s.status === 'draft') && <Badge variant="secondary">Taslak var</Badge>}
                    {mine.some((s) => s.status === 'submitted') && <Badge>Teslim edildi</Badge>}
                  </div>
                  <p lang="en" className="mt-1 max-w-3xl font-serif text-muted-foreground">{t.prompt}</p>
                  <p className="mt-2 text-sm text-muted-foreground"><span lang="en">{t.kind}</span>, {levelLabel(t.level)}{t.week_id && ` (${weekLabel(t.week_id)})`}</p>
                </li>
              )
            })}
          </ul>
        )}
      </Loaded>
    </Page>
  )
}

export function WordCounter({ words, min, max }: { words: number; min: number; max: number }) {
  const state = words < min ? `En az ${min - words} kelime daha` : words > max ? `${words - max} kelime fazla` : 'Kelime sınırı içinde'
  const scale = max * 1.15
  return (
    <div>
      <p className="flex justify-between gap-3 text-sm">
        <span className="font-semibold tabular-nums">{words} kelime</span>
        <span className={cn(words > max ? 'text-destructive' : words >= min ? 'text-success' : 'text-muted-foreground')}>{state}</span>
      </p>
      <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="absolute inset-y-0 bg-marker" style={{ left: `${(min / scale) * 100}%`, width: `${((max - min) / scale) * 100}%` }} />
        <div className={cn('absolute inset-y-0 left-0 opacity-90', words > max ? 'bg-destructive' : 'bg-primary')} style={{ width: `${Math.min(100, (words / scale) * 100)}%` }} />
      </div>
    </div>
  )
}

export function WritingEditor() {
  const { id } = useParams()
  const task = useQuery({ queryKey: ['writing-task', id], queryFn: () => api<WritingTask>(`/writing/tasks/${id}`) })
  const history = useQuery({ queryKey: ['submissions', id], queryFn: () => api<Submission[]>(`/writing/submissions?task_id=${id}`), refetchOnWindowFocus: false })
  const [fresh, setFresh] = useState(0)
  return (
    <Page title={task.data?.title ?? 'Writing'} back={{ to: '/writing', label: 'Writing görevleri' }} wide>
      <Loaded query={task}>
        {(t) => (
          <Loaded query={history}>
            {(subs) => {
              const draft = subs.find((s) => s.status === 'draft')
              const done = subs.filter((s) => s.status === 'submitted')
              return (
                <>
                  <Editor key={`${t.id}-${fresh}`} task={t} draft={draft} onSubmitted={() => setFresh(fresh + 1)} />
                  {done.length > 0 && (
                    <section className="mt-10">
                      <h2 className="mb-3 text-lg font-semibold">Teslim ettiklerin</h2>
                      <div className="space-y-3">{done.map((s, i) => <Submitted key={s.id} task={t} item={s} open={i === 0} />)}</div>
                    </section>
                  )}
                </>
              )
            }}
          </Loaded>
        )}
      </Loaded>
    </Page>
  )
}

function Editor({ task, draft, onSubmitted }: { task: WritingTask; draft?: Submission; onSubmitted: () => void }) {
  const client = useQueryClient()
  const [text, setText] = useState(draft?.text ?? '')
  const [seconds, setSeconds] = useState(draft?.seconds_spent ?? 0)
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<Error | null>(null)
  const draftId = useRef(draft?.id)
  const latest = useRef({ text, seconds })
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const dirty = useRef(false)
  useEffect(() => {
    latest.current = { text, seconds }
  })
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  // Kayıtlar sıraya girer; ilk kayıt taslağı oluşturur, sonrakiler günceller
  const save = useCallback((final = false) => {
    const run = async () => {
      if (!final && !dirty.current) return
      dirty.current = false
      setStatus('saving')
      const body = { text: latest.current.text, seconds_spent: latest.current.seconds, status: final ? 'submitted' : 'draft' }
      try {
        const saved = draftId.current
          ? await api<Submission>(`/writing/submissions/${draftId.current}`, { method: 'PUT', body })
          : await api<Submission>(`/writing/tasks/${task.id}/submissions`, { body })
        draftId.current = saved.id
        setError(null)
        setStatus('saved')
        const to = `/writing/${task.id}`
        if (final) clearLast(to)
        else saveLast({ to, title: task.title, note: `Writing taslağı, ${countWords(body.text)} kelime` })
      } catch (e) {
        dirty.current = true
        setStatus('dirty')
        setError(e as Error)
        throw e
      }
    }
    const next = chain.current.then(run, run)
    chain.current = next.catch(() => undefined)
    return next
  }, [task.id, task.title])

  useEffect(() => {
    if (!dirty.current) return
    const timer = setTimeout(() => void save().catch(() => undefined), 1200)
    return () => clearTimeout(timer)
  }, [text, save])
  // Sayfadan çıkarken bekleyen değişiklik kaybolmasın
  useEffect(() => () => {
    void save().then(() => client.invalidateQueries({ queryKey: ['submissions'] }), () => undefined)
  }, [save, client])

  const submit = async () => {
    setRunning(false)
    try {
      await save(true)
      await client.invalidateQueries({ queryKey: ['submissions'] })
      void client.invalidateQueries({ queryKey: ['progress'] })
      onSubmitted()
    } catch { /* hata zaten ekranda */ }
  }
  const words = countWords(text)
  const left = task.duration_minutes * 60 - seconds
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
      <section className="panel p-5 sm:p-6">
        <p lang="en" id="gorev" className="en text-lg">{task.prompt}</p>
        <Textarea lang="en" aria-labelledby="gorev" value={text} spellCheck={false} placeholder="Start writing here"
          onChange={(e) => { dirty.current = true; setText(e.target.value); setStatus('dirty'); setRunning(true) }}
          className="en mt-5 min-h-[28rem] resize-y p-4 md:text-[1.0625rem]" />
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {{ idle: draft ? 'Taslağın yüklendi' : 'Yazmaya başlayınca süre işler ve taslak kaydedilir', dirty: 'Kaydedilmemiş değişiklik var', saving: 'Kaydediliyor', saved: 'Taslak kaydedildi' }[status]}
        </p>
        {error && <div className="mt-3"><ErrorNote error={error} retry={() => void save().catch(() => undefined)} /></div>}
      </section>
      <aside className="panel space-y-6 p-5 lg:sticky lg:top-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{left >= 0 ? 'Kalan süre' : 'Süre aşımı'}</p>
            <p role="timer" className={cn('text-3xl font-semibold tabular-nums', left < 300 && 'text-destructive')}><Clock seconds={Math.abs(left)} /></p>
          </div>
          <Button variant="outline" size="icon" aria-label={running ? 'Süreyi duraklat' : 'Süreyi başlat'} onClick={() => setRunning(!running)}>{running ? <Pause /> : <Play />}</Button>
        </div>
        <WordCounter words={words} min={task.min_words} max={task.max_words} />
        <div>
          <h2 className="font-semibold">Değerlendirme ölçütleri</h2>
          <ul className="mt-2 space-y-2 text-sm">{task.rubric.map((c) => <li key={c.id}><span lang="en" className="font-medium">{c.title}</span><br /><span className="text-muted-foreground">{c.description_tr}</span></li>)}</ul>
        </div>
        <Button size="lg" className="w-full" disabled={!words} onClick={submit}>Teslim et</Button>
        <p className="text-sm text-muted-foreground">Teslimden sonra metin kilitlenir, kendini rubrikle puanlarsın.</p>
      </aside>
    </div>
  )
}

function Submitted({ task, item, open }: { task: WritingTask; item: Submission; open: boolean }) {
  const client = useQueryClient()
  const [scores, setScores] = useState(item.rubric_scores)
  const [notes, setNotes] = useState(item.notes)
  const save = useMutation({
    mutationFn: () => api(`/writing/submissions/${item.id}`, { method: 'PUT', body: { text: item.text, seconds_spent: item.seconds_spent, status: 'submitted', rubric_scores: scores, notes } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['submissions'] }),
  })
  return (
    <details className="panel" open={open}>
      <summary className="cursor-pointer p-5 font-medium">{dateTime(item.updated_at)}, {item.word_count} kelime{item.exam_attempt_id ? ' (deneme sınavından)' : `, ${Math.max(1, Math.round(item.seconds_spent / 60))} dakika`}</summary>
      <div className="grid gap-8 border-t p-5 lg:grid-cols-[1fr_20rem]">
        <p lang="en" className="en whitespace-pre-wrap">{item.text}</p>
        <div>
          <h3 className="mb-1 font-semibold">Öz değerlendirme</h3>
          <p className="mb-4 text-sm text-muted-foreground">Bu rubrik PrepPass taslağıdır. BAU'nun resmî yazma rubriği elimizde yok.</p>
          <RubricForm rubric={task.rubric} scores={scores} onChange={setScores} />
          <label className="mt-4 block text-sm font-medium">Notların veya öğretmen geri bildirimi
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1.5" rows={3} />
          </label>
          {save.error && <div className="mt-3"><ErrorNote error={save.error} /></div>}
          <div className="mt-3 flex items-center gap-3">
            <Button onClick={() => save.mutate()} disabled={save.isPending}>Puanı kaydet</Button>
            <span role="status" className="text-sm text-muted-foreground">{save.isSuccess && 'Kaydedildi'}</span>
          </div>
        </div>
      </div>
    </details>
  )
}
