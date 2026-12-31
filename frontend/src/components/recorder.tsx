import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mic, Square, Trash2 } from 'lucide-react'
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Clock, ErrorNote, RubricForm } from '@/components/common'
import { Button } from '@/components/ui/button'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { api, type Criterion, type Recording, type SpeakingCard, recordingUrl, WEB } from '@/lib/api'
import { clock, dateTime } from '@/lib/format'
import { useCountdown } from '@/lib/hooks'

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']

function micError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return new Error('Mikrofon izni verilmedi. Adres çubuğundaki mikrofon simgesinden izin verip yeniden dene.')
  if (name === 'NotFoundError') return new Error('Mikrofon bulunamadı. Bağlı olduğundan emin ol.')
  return new Error('Ses kaydı başlatılamadı. Mikrofonu başka bir uygulama kullanıyor olabilir.')
}

type Phase = { name: 'idle' } | { name: 'prep'; until: number } | { name: 'recording'; since: number; until: number } | { name: 'saving' }

/** Hazırlık süresi, kayıt ve yükleme. Üst süre dolunca kayıt kendiliğinden durur. */
export function Recorder({ card, onSaved }: { card: SpeakingCard; onSaved?: () => void }) {
  const client = useQueryClient()
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const [error, setError] = useState<Error | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const [failed, setFailed] = useState<{ blob: Blob; seconds: number } | null>(null)
  const alive = useRef(true)

  const release = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
      release()
    }
  }, [])

  const upload = useCallback(async (blob: Blob, seconds: number) => {
    setPhase({ name: 'saving' })
    setError(null)
    const body = new FormData()
    body.append('file', blob, 'kayit')
    body.append('duration_seconds', String(seconds))
    try {
      await api(`/speaking/cards/${card.id}/recordings`, { body })
      setFailed(null)
      void client.invalidateQueries({ queryKey: ['recordings'] })
      void client.invalidateQueries({ queryKey: ['progress'] })
      onSaved?.()
    } catch (e) {
      setFailed({ blob, seconds })
      setError(e as Error)
    }
    setPhase({ name: 'idle' })
  }, [card.id, client, onSaved])

  const prepare = async () => {
    setError(null)
    setFailed(null)
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setError(new Error(`Bu tarayıcı veya adres ses kaydına izin vermiyor. ${WEB ? 'Chrome, Safari veya Firefox ile dene.' : 'Uygulamayı http://localhost üzerinden aç.'}`))
      return
    }
    try {
      // İzin hazırlık başlamadan istenir ki konuşma süresinden çalmasın
      const media = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) return media.getTracks().forEach((t) => t.stop())
      stream.current = media
      setPhase({ name: 'prep', until: Date.now() + card.prep_seconds * 1000 })
    } catch (e) {
      setError(micError(e))
    }
  }

  const record = () => {
    if (!stream.current) return
    try {
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t))
      const media = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined)
      const chunks: Blob[] = []
      const since = Date.now()
      media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      media.onstop = () => {
        release()
        if (alive.current) void upload(new Blob(chunks, { type: media.mimeType }), Math.round((Date.now() - since) / 1000))
      }
      media.start(1000)
      recorder.current = media
      setPhase({ name: 'recording', since, until: since + card.speak_seconds_max * 1000 })
    } catch (e) {
      release()
      setPhase({ name: 'idle' })
      setError(micError(e))
    }
  }
  const stop = () => { if (recorder.current?.state === 'recording') recorder.current.stop() }
  const left = useCountdown('until' in phase ? phase.until : null, () => (phase.name === 'prep' ? record() : stop()))
  const spoken = card.speak_seconds_max - left

  return (
    <div className="panel p-6 text-center">
      {phase.name === 'idle' && (
        <>
          <p className="mb-4 text-muted-foreground">{card.prep_seconds} saniye hazırlık, ardından {card.speak_seconds_min / 60}-{card.speak_seconds_max / 60} dakika konuşma</p>
          <Button size="lg" onClick={prepare}><Mic /> Hazırlığı başlat</Button>
        </>
      )}
      {phase.name === 'prep' && (
        <>
          <p className="text-muted-foreground">Hazırlan</p>
          <p role="timer" className="my-2 text-5xl font-semibold "><Clock seconds={left} /></p>
          <Button onClick={record}><Mic /> Hazırım, kaydı başlat</Button>
        </>
      )}
      {phase.name === 'recording' && (
        <>
          <p className="flex items-center justify-center gap-2 font-medium text-destructive"><span className="size-2.5 animate-pulse rounded-full bg-destructive" /> Kayıt yapılıyor</p>
          <p role="timer" className="my-2 text-5xl font-semibold "><Clock seconds={spoken} /></p>
          <p className="mb-4 text-muted-foreground">{spoken < card.speak_seconds_min ? `En az ${clock(card.speak_seconds_min - spoken)} daha konuş` : `Yeterli süreye ulaştın, ${clock(left)} sonra kayıt durur`}</p>
          <Button variant="destructive" size="lg" onClick={stop}><Square /> Kaydı bitir</Button>
        </>
      )}
      {phase.name === 'saving' && <p role="status">Kayıt saklanıyor</p>}
      {error && <div className="mt-4 text-left"><ErrorNote error={error} retry={failed ? () => void upload(failed.blob, failed.seconds) : undefined} /></div>}
    </div>
  )
}

export function Recordings({ card }: { card: SpeakingCard }) {
  const list = useQuery({ queryKey: ['recordings', card.id], queryFn: () => api<Recording[]>(`/speaking/recordings?card_id=${card.id}`) })
  const rubric = useQuery({ queryKey: ['speaking-rubric'], queryFn: () => api<Criterion[]>('/speaking/rubric'), staleTime: Infinity })
  if (list.error) return <ErrorNote error={list.error} />
  if (!list.data?.length || !rubric.data) return null
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Kayıtların</h2>
      {list.data.map((r, i) => <RecordingRow key={r.id} item={r} rubric={rubric.data} open={i === 0} />)}
    </section>
  )
}

/** MediaRecorder dosyaya süre yazmaz; sona sarmak tarayıcıya gerçek süreyi buldurur. */
function fixDuration(event: SyntheticEvent<HTMLAudioElement>) {
  const audio = event.currentTarget
  if (audio.duration !== Infinity) return
  audio.addEventListener('durationchange', () => { audio.currentTime = 0 }, { once: true })
  audio.currentTime = Number.MAX_SAFE_INTEGER
}

function RecordingRow({ item, rubric, open }: { item: Recording; rubric: Criterion[]; open: boolean }) {
  const client = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const done = () => {
    void client.invalidateQueries({ queryKey: ['recordings'] })
    void client.invalidateQueries({ queryKey: ['progress'] })
  }
  const score = useMutation({ mutationFn: (rubric_scores: Record<string, number>) => api(`/speaking/recordings/${item.id}/scores`, { method: 'PUT', body: { rubric_scores } }), onSuccess: done })
  const remove = useMutation({ mutationFn: () => api(`/speaking/recordings/${item.id}`, { method: 'DELETE' }), onSuccess: done })
  const [scores, setScores] = useState(item.rubric_scores)
  const audio = useQuery({ queryKey: ['audio', item.id], queryFn: () => recordingUrl(item.id), staleTime: Infinity, gcTime: Infinity })
  return (
    <article className="panel p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">{dateTime(item.created_at)} <span className="font-normal text-muted-foreground">({clock(item.duration_seconds)})</span></h3>
        <Button variant="ghost" size="icon" aria-label="Kaydı sil" onClick={() => setConfirm(true)}><Trash2 /></Button>
      </div>
      <audio controls preload="metadata" onLoadedMetadata={fixDuration} src={audio.data} className="mt-3 w-full" />
      <details className="mt-4" open={open}>
        <summary className="cursor-pointer font-medium">Kendini değerlendir</summary>
        <div className="mt-4"><RubricForm rubric={rubric} scores={scores} onChange={(s) => { setScores(s); score.mutate(s) }} /></div>
      </details>
      {(score.error ?? remove.error ?? audio.error) && <div className="mt-3"><ErrorNote error={(score.error ?? remove.error ?? audio.error)!} /></div>}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Kayıt silinsin mi?</AlertDialogTitle><AlertDialogDescription>Ses dosyası kalıcı olarak silinir.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Vazgeç</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>Kaydı sil</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  )
}
