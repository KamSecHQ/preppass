import { Check, X } from 'lucide-react'
import { Fragment, type ReactNode, useState } from 'react'
import { SampleBadge } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { AnswerResult, Passage, Question } from '@/lib/api'
import { SUBSKILLS } from '@/lib/format'
import { cn } from '@/lib/utils'

const BLANK = '___'

export function QuestionCard({ question, number, value, onChange, result, children }: {
  question: Question; number: number; value: string[]; onChange?: (value: string[]) => void
  result?: AnswerResult; children?: ReactNode
}) {
  const locked = !onChange || Boolean(result)
  const parts = question.prompt.split(BLANK)
  const set = (index: number, text: string) => {
    const next = Array.from({ length: parts.length - 1 }, (_, i) => value[i] ?? '')
    next[index] = text
    onChange?.(next)
  }
  // "Boşluk (n)" soruları Türkçe, diğer tüm kökler İngilizce
  const cloze = question.skill === 'cloze'
  return (
    <section id={`soru-${number}`} aria-labelledby={`kok-${question.id}`} className="scroll-mt-24">
      <div className="mb-3 flex gap-3">
        <span className="pt-0.5 font-semibold text-muted-foreground">{number}.</span>
        <div className="min-w-0 grow">
          <div id={`kok-${question.id}`} lang={cloze ? 'tr' : 'en'} className={cloze ? 'font-medium' : 'en'}>
            {parts.map((part, i) => (
              <Fragment key={i}>
                {part}
                {i < parts.length - 1 && (question.type === 'fill_blank' ? (
                  <Input aria-label={`${i + 1}. boşluk`} value={value[i] ?? ''} readOnly={locked} onChange={(e) => set(i, e.target.value)}
                    autoComplete="off" autoCapitalize="off" spellCheck={false}
                    className={cn('mx-1 inline-block h-9 w-44 max-w-full align-baseline font-serif text-base md:text-base',
                      result && (result.parts[i] ? 'border-success' : 'border-destructive'))} />
                ) : (
                  <span className="mx-0.5 inline-block w-14 border-b-2 border-foreground/50"><span className="sr-only">boşluk</span></span>
                ))}
              </Fragment>
            ))}
          </div>
          {(question.is_sample || (result && question.subskill && SUBSKILLS[question.subskill])) && (
            <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <SampleBadge show={question.is_sample} /> {result && question.subskill && SUBSKILLS[question.subskill]}
            </div>
          )}
        </div>
      </div>
      {question.options && (
        <div role="radiogroup" aria-labelledby={`kok-${question.id}`} className="space-y-1 pl-6 sm:pl-7">
          {Object.entries(question.options).map(([key, text]) => {
            const chosen = value[0] === key
            const right = result?.correct_answer[0] === key
            return (
              <label key={key} className={cn('flex min-h-11 items-start gap-3 rounded-lg px-2 py-2 has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                !locked && 'cursor-pointer hover:bg-accent', right && 'bg-success/10', result && chosen && !right && 'bg-destructive/10')}>
                <input type="radio" className="sr-only" name={question.id} checked={chosen} disabled={locked} onChange={() => onChange?.([key])} />
                <span aria-hidden className={cn('grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] border-input bg-popover/60 text-xs font-semibold transition-colors',
                  chosen && 'balon border-primary bg-primary text-primary-foreground',
                  right && 'border-success bg-success text-background', result && chosen && !right && 'border-destructive bg-destructive text-background')}>
                  {right ? <Check className="size-4" /> : result && chosen ? <X className="size-4" /> : key}
                </span>
                <span lang="en" className="en pt-px">{text}</span>
                {result && (right || chosen) && <span className="sr-only">{right ? 'Doğru yanıt' : 'Senin yanıtın, yanlış'}</span>}
              </label>
            )
          })}
        </div>
      )}
      {result && (
        <div role="status" className="mt-3 ml-6 border-l-2 pl-4 sm:ml-7">
          <p className={cn('font-semibold', result.correct ? 'text-success' : 'text-destructive')}>
            {result.correct ? 'Doğru' : value.some(Boolean) ? 'Yanlış' : 'Boş bırakıldı'}
          </p>
          {question.type === 'fill_blank' && !result.correct && (
            <p>Doğru yanıt: <span lang="en" className="font-serif font-semibold">{result.correct_answer.join(', ')}</span></p>
          )}
          <p className="mt-1 text-muted-foreground">{result.explanation_tr}</p>
        </div>
      )}
      {children}
    </section>
  )
}

/** Metindeki "(1)" paragraf numaralarını, "___(11)___" boşluklarını ve konuşmacı adlarını biçimlendirir. */
function PassageText({ passage, filled }: { passage: Passage; filled?: Record<string, string> }) {
  const blocks = passage.text.split(passage.kind === 'listening' && passage.format === 'while_listening' ? '\n' : /\n{2,}/)
  return (
    <div lang="en" className="en space-y-4">
      {blocks.filter(Boolean).map((block, i) => {
        const [, para, body] = /^\((\d+)\)\s*([\s\S]*)$/.exec(block) ?? [null, null, block]
        const [, speaker, speech] = passage.format === 'while_listening' ? (/^([A-Z]\w+):\s*(.*)$/.exec(body) ?? [null, null, body]) : [null, null, body]
        return (
          <p key={i} className={cn(para && 'relative pl-8')}>
            {para && <span className="absolute top-0 left-0 font-sans text-sm leading-[1.9rem] font-semibold text-muted-foreground">{para}</span>}
            {speaker && <strong className="mr-1.5 font-sans text-sm font-semibold">{speaker}</strong>}
            {speech.split(/(___\(\d+\)___)/).map((part, j) => {
              const gap = /^___\((\d+)\)___$/.exec(part)?.[1]
              if (!gap) return part
              return (
                <span key={j} className="mx-0.5 rounded bg-marker px-1.5 font-sans text-sm font-semibold whitespace-nowrap">
                  ({gap}) {filled?.[gap] ?? '……'}
                </span>
              )
            })}
          </p>
        )
      })}
    </div>
  )
}

export function PassageView({ passage, filled, notesKey }: { passage: Passage; filled?: Record<string, string>; notesKey?: string }) {
  const listening = passage.kind === 'listening'
  const [open, setOpen] = useState(true)
  return (
    <article className="panel p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 lang="en" className="text-lg font-semibold">{passage.title}</h2>
        {listening && (
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Transkripti gizle' : 'Transkripti göster'}
          </Button>
        )}
      </div>
      {listening && (
        <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          Ses kaydı henüz yok, transkriptle çalışıyorsun. Bir arkadaşın metni okursa transkripti gizleyip gerçek sınavdaki gibi dinleyebilirsin.
        </p>
      )}
      {(!listening || open) && <PassageText passage={passage} filled={filled} />}
      {listening && passage.note_headings.length > 0 && <Notes key={notesKey ?? passage.id} headings={passage.note_headings} storageKey={`notlar-${notesKey ?? passage.id}`} />}
    </article>
  )
}

function Notes({ headings, storageKey }: { headings: string[]; storageKey: string }) {
  const [notes, setNotes] = useState<string[]>(() => JSON.parse(localStorage.getItem(storageKey) ?? '[]'))
  const change = (index: number, text: string) => {
    const next = headings.map((_, i) => (i === index ? text : (notes[i] ?? '')))
    setNotes(next)
    localStorage.setItem(storageKey, JSON.stringify(next))
  }
  return (
    <div className="mt-6 space-y-3 border-t pt-4">
      <h3 className="font-semibold">Notların</h3>
      {headings.map((heading, i) => (
        <label key={heading} className="block">
          <span lang="en" className="text-sm font-medium">{heading}</span>
          <textarea lang="en" rows={2} value={notes[i] ?? ''} onChange={(e) => change(i, e.target.value)}
            className="mt-1 w-full resize-y rounded-lg border border-input bg-transparent px-3 py-2 font-serif outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" />
        </label>
      ))}
    </div>
  )
}
