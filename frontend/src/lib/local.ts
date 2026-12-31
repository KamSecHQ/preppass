/**
 * Web sürümünün arka ucu. FastAPI uçlarının aynısını tarayıcıda çalıştırır; ilerleme localStorage'da,
 * ses kayıtları IndexedDB'de durur, dışarıya hiçbir şey gönderilmez. Kurallar backend/app ile aynı tutulmalı.
 */
import {
  ApiError, type Criterion, type ExamResult, type ListWord, type Passage, type Profile, type Question,
  type Rating, type Recording, type SpeakingCard, type Submission, type Topic, type Week, type Word, type WritingTask,
} from './api'
import { countWords } from './format'

type StoredPassage = Passage & { level: string; week_id: string | null; exam_only?: boolean; is_sample?: boolean }
type StoredQuestion = Question & { correct?: string; blanks?: string[][]; explanation_tr: string; position: number; exam_only?: boolean }
interface WordList { id: string; title: string; level: string; week_id: string | null; unit: number | null; unit_title: string; chapter: number | null; chapter_title: string; words: Word[] }
interface Exam {
  id: string; title: string; description_tr: string
  sections: { id: string; title: string; minutes: number; kind: 'questions' | 'writing'; writing_task_ids?: string[]
    groups?: { title: string; instructions: string; passage_id?: string | null; question_ids: string[] }[] }[]
}
interface Content {
  curriculum: Week[]; grammar_topics: (Topic & { position: number })[]; passages: StoredPassage[]; questions: StoredQuestion[]
  word_lists: WordList[]; writing_tasks: WritingTask[]; speaking_cards: SpeakingCard[]; exams: Exam[]
}
interface Card { ease: number; interval: number; reps: number; due: number; created: number }
interface Attempt {
  id: number; exam_id: string; section_index: number; section_started: number; started_at: string; finished_at: string | null
  answers: Record<string, string[]>; writing: Record<string, string>; result: ExamResult | null
}
interface State {
  seq: number; profile: Profile; attempts: { q: string; ok: boolean; at: number }[]; cards: Record<string, Card>
  reviews: number[]; submissions: Submission[]; recordings: Recording[]; exams: Attempt[]
}

const KEY = 'preppass'
const DAY = 86_400_000
const GRACE = 10_000
const MASTERED = 21
const RUBRIC: Criterion[] = [
  { id: 'vocabulary', title: 'Vocabulary', max_points: 5, description_tr: 'Konuya uygun, çeşitli ve doğru sözcük kullanımı' },
  { id: 'relevance', title: 'Relevance and expansion', max_points: 5, description_tr: 'Konuya bağlı kalma, fikirleri neden ve örneklerle geliştirme' },
  { id: 'fluency', title: 'Fluency, delivery, intelligibility', max_points: 5, description_tr: 'Akıcılık, ses ve tempo, anlaşılır telaffuz' },
  { id: 'grammar', title: 'Grammar', max_points: 5, description_tr: 'Yapıların doğruluğu ve çeşitliliği' },
]

let content: Promise<Content> | undefined
const loadContent = () => (content ??= fetch(`${import.meta.env.BASE_URL}icerik.json`).then((r): Promise<Content> => {
  if (!r.ok) throw new Error()
  return r.json()
}).catch(() => {
  content = undefined
  throw new ApiError(0, 'İçerik yüklenemedi. Bağlantını kontrol edip yeniden dene.')
}))

// Her istekte yeniden okunur; iki sekme açıkken biri diğerinin kaydını ezmez
function load(): State {
  const saved = localStorage.getItem(KEY)
  return saved ? JSON.parse(saved) : {
    seq: 0, profile: { name: '', level: 'B1', exam_date: null, daily_goal: 20, onboarded: false },
    attempts: [], cards: {}, reviews: [], submissions: [], recordings: [], exams: [],
  }
}
function store(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    throw new ApiError(507, 'Tarayıcının depolama alanı dolu veya kapalı, değişiklik kaydedilemedi.')
  }
}

function audioDb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new ApiError(507, 'Ses kaydı bu tarayıcıda saklanamadı.'))
    const open = indexedDB.open('preppass-ses', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('ses')
    open.onerror = fail
    open.onsuccess = () => {
      const tx = open.result.transaction('ses', mode)
      const request = run(tx.objectStore('ses'))
      tx.oncomplete = () => { open.result.close(); resolve(request.result) }
      tx.onerror = tx.onabort = fail
    }
  })
}
export async function recordingUrl(id: number) {
  const blob = await audioDb<Blob | undefined>('readonly', (s) => s.get(id))
  if (!blob) throw new ApiError(404, 'Ses dosyası bulunamadı')
  return URL.createObjectURL(blob)
}

function need<T>(item: T | undefined | null, what: string): T {
  if (item == null) throw new ApiError(404, `${what} bulunamadı`)
  return item
}
const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const by = <T,>(...keys: ((x: T) => string | number)[]) => (a: T, b: T) => {
  for (const key of keys) {
    const x = key(a), y = key(b)
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

const normalize = (s: string) => s.replace(/[’‘]/g, "'").trim().toLowerCase().replace(/\s+/g, ' ').replace(/^[ .!?]+|[ .!?]+$/g, '')
const grade = (q: StoredQuestion, answer: string[]) => q.type === 'multiple_choice'
  ? [answer[0] === q.correct]
  : (q.blanks ?? []).map((accepted, i) => accepted.map(normalize).includes(normalize(answer[i] ?? '')))
const solution = (q: StoredQuestion) => (q.type === 'multiple_choice' ? [q.correct ?? ''] : (q.blanks ?? []).map((b) => b[0]))
const publicQuestion = (q: StoredQuestion): Question => ({
  id: q.id, skill: q.skill, subskill: q.subskill ?? null, type: q.type, prompt: q.prompt, options: q.options ?? null, level: q.level,
  week_id: q.week_id ?? null, unit: q.unit ?? null, topic_id: q.topic_id ?? null, passage_id: q.passage_id ?? null, is_sample: false,
})
const publicPassage = (p: StoredPassage): Passage => ({ id: p.id, kind: p.kind, title: p.title, text: p.text, format: p.format ?? null, note_headings: p.note_headings ?? [] })
const fullWord = (w: Word): Word => ({
  id: w.id, term: w.term, pos: w.pos, definition_en: w.definition_en, meaning_tr: w.meaning_tr, synonyms: w.synonyms ?? [], antonyms: w.antonyms ?? [],
  word_forms: w.word_forms ?? [], collocations: w.collocations ?? [], examples: w.examples ?? [],
})

const latest = (s: State) => new Map(s.attempts.map((a) => [a.q, a.ok]))
const tally = (qs: { id: string }[], results: Map<string, boolean>) => ({
  total: qs.length, answered: qs.filter((q) => results.has(q.id)).length, correct: qs.filter((q) => results.get(q.id)).length,
})

const blankCard = (): Card => ({ ease: 2.5, interval: 0, reps: 0, due: Date.now(), created: Date.now() })
function nextInterval(c: Card, r: Rating): number {
  if (r === 'again') return 10 / 1440
  if (c.reps === 0) return { hard: 0.5, good: 1, easy: 4 }[r]
  if (c.reps === 1) return { hard: 2, good: 4, easy: 7 }[r]
  const factor = { hard: 1.2, good: c.ease, easy: c.ease * 1.3 }[r]
  return Math.min(Math.round(Math.max(c.interval, 1) * factor * 10) / 10, 365)
}
const orderLists = (lists: WordList[]) => [...lists].sort(by((l) => l.level, (l) => l.unit ?? 99, (l) => l.chapter ?? 0))
const newToday = (s: State) => Object.values(s.cards).filter((c) => dayKey(c.created) === dayKey(Date.now())).length

function checkScores(scores: Record<string, number>, rubric: Criterion[]) {
  for (const [k, v] of Object.entries(scores)) {
    const max = rubric.find((c) => c.id === k)?.max_points
    if (max === undefined || v < 0 || v > max) throw new ApiError(422, 'Geçersiz rubrik puanı')
  }
}

// --- Deneme sınavı ---
const ids = (section: Exam['sections'][number]) => (section.groups ?? []).flatMap((g) => g.question_ids)
const summary = (e: Exam) => ({
  id: e.id, title: e.title, description_tr: e.description_tr, is_sample: false,
  sections: e.sections.map((s) => ({
    id: s.id, title: s.title, minutes: s.minutes, kind: s.kind, questions: ids(s).length,
    parts: (s.groups ?? []).map((g) => ({ title: g.title, questions: g.question_ids.length })),
  })),
})
const deadline = (a: Attempt, e: Exam) => a.section_started + e.sections[a.section_index].minutes * 60_000

function advance(s: State, c: Content, a: Attempt, e: Exam) {
  if (a.section_index + 1 < e.sections.length) {
    a.section_index += 1
    a.section_started = Date.now()
    return
  }
  const now = new Date().toISOString()
  const sections = e.sections.map((section) => {
    if (section.kind === 'writing') {
      const chosen = Object.entries(a.writing).find(([, text]) => text.trim())
      const words = chosen ? countWords(chosen[1]) : 0
      if (chosen) s.submissions.push({
        id: ++s.seq, task_id: chosen[0], exam_attempt_id: a.id, text: chosen[1], word_count: words, seconds_spent: 0,
        status: 'submitted', rubric_scores: {}, notes: '', created_at: now, updated_at: now,
      })
      return { id: section.id, title: section.title, kind: section.kind, words, task_id: chosen?.[0] ?? null }
    }
    const parts = (section.groups ?? []).map((g) => {
      let correct = 0
      for (const id of g.question_ids) {
        const given = a.answers[id] ?? []
        const ok = grade(need(c.questions.find((q) => q.id === id), 'Soru'), given).every(Boolean)
        if (ok) correct += 1
        if (given.some(Boolean)) s.attempts.push({ q: id, ok, at: Date.now() })
      }
      return { title: g.title, correct, total: g.question_ids.length }
    })
    return { id: section.id, title: section.title, kind: section.kind, parts, correct: parts.reduce((n, p) => n + p.correct, 0), total: parts.reduce((n, p) => n + p.total, 0) }
  })
  a.finished_at = now
  a.result = { sections, correct: sections.reduce((n, x) => n + (x.correct ?? 0), 0), total: sections.reduce((n, x) => n + (x.total ?? 0), 0) }
}

function examView(c: Content, a: Attempt, e: Exam) {
  const question = (id: string) => need(c.questions.find((q) => q.id === id), 'Soru')
  const passage = (id?: string | null) => (id ? publicPassage(need(c.passages.find((p) => p.id === id), 'Metin')) : null)
  const base = { id: a.id, exam: summary(e), finished: a.finished_at !== null, result: a.result, section_index: a.section_index }
  if (a.finished_at) {
    return {
      ...base,
      review: e.sections.flatMap((s) => (s.groups ?? []).map((g) => ({
        section: s.title, title: g.title, passage: passage(g.passage_id),
        questions: g.question_ids.map(question).map((q) => {
          const answer = a.answers[q.id] ?? []
          return { ...publicQuestion(q), answer, correct_answer: solution(q), correct: grade(q, answer).every(Boolean), explanation_tr: q.explanation_tr }
        }),
      }))),
    }
  }
  const section = e.sections[a.section_index]
  const allowed = new Set(ids(section))
  return {
    ...base, seconds_left: Math.max(0, Math.floor((deadline(a, e) - Date.now()) / 1000)),
    section: {
      id: section.id, title: section.title, kind: section.kind, minutes: section.minutes,
      groups: (section.groups ?? []).map((g) => ({ title: g.title, instructions: g.instructions, passage: passage(g.passage_id), questions: g.question_ids.map(question).map(publicQuestion) })),
      writing_tasks: (section.writing_task_ids ?? []).map((id) => need(c.writing_tasks.find((t) => t.id === id), 'Görev')),
    },
    answers: Object.fromEntries(Object.entries(a.answers).filter(([k]) => allowed.has(k))), writing: a.writing,
    first_number: 1 + e.sections.slice(0, a.section_index).reduce((n, x) => n + ids(x).length, 0),
  }
}

function progress(s: State, c: Content) {
  const count = (times: number[]) => {
    const out = new Map<string, number>()
    for (const t of times) out.set(dayKey(t), (out.get(dayKey(t)) ?? 0) + 1)
    return out
  }
  const questions = count(s.attempts.map((a) => a.at)), reviews = count(s.reviews)
  // Öğle saatinden saymak yaz saati geçişinde gün atlamayı önler
  const noon = new Date().setHours(12, 0, 0, 0)
  const day = (back: number) => dayKey(noon - back * DAY)
  const active = (k: string) => questions.has(k) || reviews.has(k)
  let back = active(day(0)) ? 0 : 1, streak = 0
  while (active(day(back))) { streak += 1; back += 1 }
  const skillOf = new Map(c.questions.map((q) => [q.id, q.skill]))
  const skills: Record<string, { answered: number; correct: number }> = {}
  for (const a of s.attempts) {
    const skill = skillOf.get(a.q)
    if (!skill) continue
    const row = (skills[skill] ??= { answered: 0, correct: 0 })
    row.answered += 1
    if (a.ok) row.correct += 1
  }
  const cards = Object.values(s.cards)
  const last = s.exams.filter((a) => a.result).at(-1)
  return {
    today: { done: (questions.get(day(0)) ?? 0) + (reviews.get(day(0)) ?? 0), goal: s.profile.daily_goal }, streak,
    days_to_exam: s.profile.exam_date ? Math.round((new Date(`${s.profile.exam_date}T12:00`).getTime() - noon) / DAY) : null,
    activity: Array.from({ length: 14 }, (_, i) => day(13 - i)).map((date) => ({ date, questions: questions.get(date) ?? 0, reviews: reviews.get(date) ?? 0 })),
    skills,
    vocabulary: {
      total: c.word_lists.reduce((n, l) => n + l.words.length, 0), started: cards.length, mastered: cards.filter((x) => x.interval >= MASTERED).length,
      due: cards.filter((x) => x.due <= Date.now()).length, new_today: newToday(s),
    },
    writing_submitted: s.submissions.filter((x) => x.status === 'submitted').length, recordings: s.recordings.length,
    last_exam: last?.result ? { id: last.id, correct: last.result.correct, total: last.result.total } : null,
  }
}

export async function handle(method: string, url: string, body: unknown): Promise<unknown> {
  const c = await loadContent()
  const s = load()
  const { pathname, searchParams: params } = new URL(url, 'http://yerel')
  const route = `${method} ${pathname}`
  const match = (pattern: RegExp) => pattern.exec(route)?.slice(1)
  const input = body as Record<string, never>
  const practice = c.questions.filter((q) => !q.exam_only)
  let m: string[] | undefined

  if (route === 'GET /profile') return s.profile
  if (route === 'PUT /profile') {
    const p = body as Profile
    if (!(p.daily_goal >= 5 && p.daily_goal <= 200)) throw new ApiError(422, 'Günlük hedef 5 ile 200 arasında olmalı')
    s.profile = { name: p.name.trim().slice(0, 80), level: p.level, exam_date: p.exam_date, daily_goal: p.daily_goal, onboarded: p.onboarded }
    store(s)
    return s.profile
  }
  if (route === 'GET /progress') return progress(s, c)

  if (route === 'GET /curriculum') {
    const results = latest(s)
    return [...c.curriculum].sort(by((w) => w.level, (w) => w.week)).map((w) => {
      const mine = practice.filter((q) => q.week_id === w.id)
      return {
        ...w, unit: w.unit ?? null, chapters: w.chapters ?? [], grammar: w.grammar ?? [], target_words: w.target_words ?? [], exercise_types: w.exercise_types ?? [], note: w.note ?? '',
        questions: Object.fromEntries([...new Set(mine.map((q) => q.skill))].map((k) => [k, tally(mine.filter((q) => q.skill === k), results)])),
        word_lists: c.word_lists.filter((l) => l.week_id === w.id).map(({ id, title }) => ({ id, title })),
        topics: c.grammar_topics.filter((t) => t.week_ids.includes(w.id)).sort(by((t) => t.position)).map(({ id, title }) => ({ id, title })),
      }
    })
  }
  if (route === 'GET /grammar/topics') {
    const results = latest(s)
    return [...c.grammar_topics].sort(by((t) => t.position)).map((t) => ({ ...t, is_sample: false, progress: tally(practice.filter((q) => q.topic_id === t.id), results) }))
  }
  if (route === 'GET /passages') {
    const kinds = params.getAll('kind'), results = latest(s)
    return c.passages.filter((p) => !p.exam_only && (!kinds.length || kinds.includes(p.kind))).sort(by((p) => p.level, (p) => p.week_id ?? '')).map((p) => ({
      id: p.id, kind: p.kind, title: p.title, level: p.level, week_id: p.week_id ?? null, format: p.format ?? null, words: p.text.split(/\s+/).length,
      is_sample: false, progress: tally(c.questions.filter((q) => q.passage_id === p.id), results),
    }))
  }
  if (route === 'GET /questions') {
    const results = latest(s)
    let items = practice
    for (const key of ['skill', 'topic_id', 'week_id', 'passage_id', 'level'] as const) {
      const value = params.get(key)
      if (value) items = items.filter((q) => q[key] === value)
    }
    items = [...items].sort(by((q) => q.passage_id ?? '', (q) => q.position ?? 0, (q) => q.id))
    if (params.get('only_wrong') === 'true') items = items.filter((q) => results.get(q.id) === false)
    else if (!params.get('passage_id')) items.sort(by((q) => ({ undefined: 0, false: 1, true: 2 })[String(results.get(q.id)) as 'true']))
    items = items.slice(0, 50)
    const used = new Set(items.map((q) => q.passage_id))
    return { questions: items.map(publicQuestion), passages: c.passages.filter((p) => used.has(p.id)).map(publicPassage) }
  }
  if ((m = match(/^POST \/questions\/([^/]+)\/answer$/))) {
    const q = need(practice.find((x) => x.id === m![0]), 'Soru')
    const parts = grade(q, input.answer as string[])
    const correct = parts.every(Boolean)
    s.attempts.push({ q: q.id, ok: correct, at: Date.now() })
    store(s)
    return { correct, parts, correct_answer: solution(q), explanation_tr: q.explanation_tr }
  }

  if (route === 'GET /vocabulary/lists') {
    return orderLists(c.word_lists).map(({ words, ...l }) => {
      const cards = words.flatMap((w) => s.cards[w.id] ?? [])
      return { ...l, is_sample: false, total: words.length, started: cards.length, due: cards.filter((x) => x.due <= Date.now()).length, mastered: cards.filter((x) => x.interval >= MASTERED).length }
    })
  }
  if ((m = match(/^GET \/vocabulary\/lists\/([^/]+)$/))) {
    const l = need(c.word_lists.find((x) => x.id === m![0]), 'Liste')
    return { ...l, words: l.words.map((w): ListWord => ({ ...fullWord(w), status: !s.cards[w.id] ? 'new' : s.cards[w.id].interval >= MASTERED ? 'mastered' : 'learning' })) }
  }
  if (route === 'GET /vocabulary/review') {
    const words = orderLists(c.word_lists).filter((l) => (!params.get('list_id') || l.id === params.get('list_id')) && (!params.get('level') || l.level === params.get('level'))
      && (!params.get('unit') || l.unit === Number(params.get('unit')))).flatMap((l) => l.words.map((w) => ({ ...w, list_id: l.id })))
    const ahead = params.get('ahead') === 'true'
    const due = words.filter((w) => s.cards[w.id] && s.cards[w.id].due <= Date.now() !== ahead).sort(by((w) => s.cards[w.id].due)).slice(0, 30)
    const fresh = words.filter((w) => !s.cards[w.id]).slice(0, ahead ? 0 : 30 - due.length)
    return {
      cards: [...due, ...fresh].map((w) => {
        const card = s.cards[w.id] ?? blankCard()
        return { ...fullWord(w), list_id: w.list_id, is_new: !s.cards[w.id], intervals: { again: nextInterval(card, 'again'), hard: nextInterval(card, 'hard'), good: nextInterval(card, 'good'), easy: nextInterval(card, 'easy') } }
      }),
    }
  }
  if ((m = match(/^POST \/vocabulary\/review\/([^/]+)$/))) {
    const card = (s.cards[m[0]] ??= blankCard()), rating = input.rating as Rating
    card.interval = nextInterval(card, rating)
    card.reps = rating === 'again' ? 0 : card.reps + 1
    card.ease = Math.max(1.3, card.ease + { again: -0.2, hard: -0.15, good: 0, easy: 0.15 }[rating])
    card.due = Date.now() + card.interval * DAY
    s.reviews.push(Date.now())
    store(s)
    return { interval_days: card.interval }
  }
  if (route === 'GET /vocabulary/search') {
    const raw = (params.get('q') ?? '').trim(), en = raw.toLowerCase(), tr = raw.toLocaleLowerCase('tr')
    return c.word_lists.flatMap((l) => l.words).filter((w) => w.term.toLowerCase().includes(en) || w.meaning_tr.toLocaleLowerCase('tr').includes(tr)).sort(by((w) => w.term)).slice(0, 30).map(fullWord)
  }

  if (route === 'GET /writing/tasks') return [...c.writing_tasks].sort(by((t) => t.id))
  if ((m = match(/^GET \/writing\/tasks\/([^/]+)$/))) return need(c.writing_tasks.find((t) => t.id === m![0]), 'Görev')
  if (route === 'GET /writing/submissions') return s.submissions.filter((x) => !params.get('task_id') || x.task_id === params.get('task_id')).sort(by((x) => -x.id))
  if ((m = match(/^(?:POST \/writing\/tasks\/([^/]+)\/submissions|PUT \/writing\/submissions\/(\d+))$/))) {
    const patch = body as Pick<Submission, 'text' | 'seconds_spent' | 'status'> & Partial<Submission>
    const now = new Date().toISOString()
    let item = m[1] ? need(s.submissions.find((x) => x.id === Number(m![1])), 'Yazı') : undefined
    const task = need(c.writing_tasks.find((t) => t.id === (item?.task_id ?? m![0])), 'Görev')
    checkScores(patch.rubric_scores ?? {}, task.rubric)
    if (item?.status === 'submitted' && (patch.status !== 'submitted' || patch.text !== item.text)) throw new ApiError(409, 'Teslim edilen metin değiştirilemez')
    if (!item) {
      item = { id: ++s.seq, task_id: task.id, exam_attempt_id: null, created_at: now } as Submission
      s.submissions.push(item)
    }
    Object.assign(item, {
      text: patch.text, seconds_spent: patch.seconds_spent, status: patch.status, rubric_scores: patch.rubric_scores ?? {}, notes: patch.notes ?? '',
      word_count: countWords(patch.text), updated_at: now,
    })
    store(s)
    return item
  }

  if (route === 'GET /speaking/rubric') return RUBRIC
  if (route === 'GET /speaking/cards') return [...c.speaking_cards].sort(by((x) => x.theme, (x) => x.id))
  if (route === 'GET /speaking/draw') {
    const themes = [...new Set(c.speaking_cards.map((x) => x.theme))]
    const pick = <T,>(list: T[]) => list.splice(Math.floor(Math.random() * list.length), 1)[0]
    return [pick(themes), pick(themes)].map((t) => pick(c.speaking_cards.filter((x) => x.theme === t)))
  }
  if (route === 'GET /speaking/recordings') return s.recordings.filter((r) => !params.get('card_id') || r.card_id === params.get('card_id')).sort(by((r) => -r.id))
  if ((m = match(/^POST \/speaking\/cards\/([^/]+)\/recordings$/))) {
    const form = body as FormData, file = form.get('file') as Blob
    if (!file.size) throw new ApiError(422, 'Ses kaydı boş')
    const id = s.seq + 1
    await audioDb('readwrite', (db) => db.put(file, id))
    const fresh = load()
    fresh.seq = Math.max(fresh.seq, id)
    const item: Recording = { id, card_id: m[0], duration_seconds: Number(form.get('duration_seconds')), rubric_scores: {}, created_at: new Date().toISOString() }
    fresh.recordings.push(item)
    store(fresh)
    return item
  }
  if ((m = match(/^PUT \/speaking\/recordings\/(\d+)\/scores$/))) {
    const item = need(s.recordings.find((r) => r.id === Number(m![0])), 'Kayıt')
    checkScores(input.rubric_scores, RUBRIC)
    item.rubric_scores = input.rubric_scores
    store(s)
    return item
  }
  if ((m = match(/^DELETE \/speaking\/recordings\/(\d+)$/))) {
    const id = Number(m[0])
    s.recordings = s.recordings.filter((r) => r.id !== id)
    store(s)
    await audioDb('readwrite', (db) => db.delete(id))
    return undefined
  }

  if (route === 'GET /exams') return c.exams.map(summary)
  if (route === 'GET /exams/attempts') return [...s.exams].reverse().map(({ id, exam_id, started_at, finished_at, result }) => ({ id, exam_id, started_at, finished_at, result }))
  if ((m = match(/^POST \/exams\/([^/]+)\/attempts$/))) {
    const exam = need(c.exams.find((e) => e.id === m![0]), 'Sınav')
    let a = s.exams.find((x) => x.exam_id === exam.id && !x.finished_at)
    if (!a) {
      a = { id: ++s.seq, exam_id: exam.id, section_index: 0, section_started: Date.now(), started_at: new Date().toISOString(), finished_at: null, answers: {}, writing: {}, result: null }
      s.exams.push(a)
      store(s)
    }
    return { id: a.id }
  }
  if ((m = match(/^(?:GET|PUT|POST) \/exams\/attempts\/(\d+)(\/answers|\/next)?$/))) {
    const a = need(s.exams.find((x) => x.id === Number(m![0])), 'Deneme')
    const exam = need(c.exams.find((e) => e.id === a.exam_id), 'Sınav')
    const late = !a.finished_at && Date.now() > deadline(a, exam) + GRACE
    if (m[1] === '/answers') {
      if (a.finished_at || input.section_index !== a.section_index) throw new ApiError(409, 'Bu bölüm kapandı')
      if (late) throw new ApiError(409, 'Bölümün süresi doldu')
      const section = exam.sections[a.section_index], allowed = new Set(ids(section))
      for (const [k, v] of Object.entries(input.answers as Record<string, string[]>)) if (allowed.has(k)) a.answers[k] = v
      if (section.kind === 'writing') a.writing = input.writing
      store(s)
      return undefined
    }
    if (m[1] === '/next' ? !a.finished_at && input.section_index === a.section_index : late) {
      advance(s, c, a, exam)
      store(s)
    }
    return examView(c, a, exam)
  }
  throw new ApiError(404, 'Bulunamadı')
}
