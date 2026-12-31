import type { Question } from '@/lib/api'

/** Cloze metninde seçilen yanıtları boşluğun içinde göstermek için. */
export function filledGaps(questions: Question[], answers: Record<string, string[]>) {
  const out: Record<string, string> = {}
  for (const q of questions) {
    const gap = /\((\d+)\)/.exec(q.prompt)?.[1]
    const text = q.options?.[answers[q.id]?.[0] ?? '']
    if (gap && text) out[gap] = text
  }
  return out
}
