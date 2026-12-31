export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  return `${mm}:${String(s % 60).padStart(2, '0')}`
}

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))

/** Sunucudaki count_words ile aynı kural: harf veya rakam içeren parçalar. */
export const countWords = (text: string) => text.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length

export const interval = (days: number) => {
  if (days < 1 / 24) return `${Math.round(days * 1440)} dk`
  if (days < 1) return `${Math.round(days * 24)} sa`
  if (days < 30) return `${Math.round(days)} gün`
  return `${Math.round(days / 30)} ay`
}

export const SKILLS: Record<string, string> = {
  vocabulary: 'Vocabulary', grammar: 'Grammar', cloze: 'Cloze Test', restatement: 'Restatement',
  reading: 'Reading', listening: 'Listening',
}

export const SUBSKILLS: Record<string, string> = {
  main_idea: 'Ana fikir', purpose: 'Amaç', attitude: 'Tutum', inference: 'Çıkarım', reference: 'Gönderme',
  meaning_in_context: 'Bağlamdan anlam', detail: 'Ayrıntı', word_formation: 'Kelime türetme',
}

/** "b2-w3" -> "B2, 3. hafta" */
export const weekLabel = (id: string) => id.replace(/^(b\d)-w(\d+)$/, (_, l: string, w: string) => `${l.toUpperCase()}, ${w}. hafta`)
export const levelLabel = (level: string) => (level === 'EXAM' ? 'Sınav düzeyi' : level)
