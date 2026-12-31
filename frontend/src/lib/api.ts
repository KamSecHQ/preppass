export type Level = 'B1' | 'B2' | 'EXAM'
export type Rating = 'again' | 'hard' | 'good' | 'easy'
export interface Tally { total: number; answered: number; correct: number }
export interface Profile { name: string; level: 'B1' | 'B2'; exam_date: string | null; daily_goal: number; onboarded: boolean }
export interface Passage { id: string; kind: 'reading' | 'cloze' | 'listening'; title: string; text: string; format: string | null; note_headings: string[] }
export interface PassageRow { id: string; kind: Passage['kind']; title: string; level: Level; week_id: string | null; format: string | null; words: number; is_sample: boolean; progress: Tally }
export interface Question {
  id: string; skill: string; subskill: string | null; type: 'multiple_choice' | 'fill_blank'; prompt: string
  options: Record<string, string> | null; level: Level; week_id: string | null; unit: number | null
  topic_id: string | null; passage_id: string | null; is_sample: boolean
}
export interface AnswerResult { correct: boolean; parts: boolean[]; correct_answer: string[]; explanation_tr: string }
export interface Topic {
  id: string; level: Level; title: string; title_tr: string; summary_tr: string; week_ids: string[]; is_sample: boolean
  sections: { heading: string; text_tr: string; examples: string[] }[]; progress: Tally
}
export interface Week {
  id: string; level: Level; week: number; unit: number | null; unit_title: string; chapters: number[]
  skills: Record<'V' | 'G' | 'L' | 'R' | 'W' | 'S', string[]>; grammar: string[]; word_formation: boolean
  target_words: string[]; exercise_types: string[]; note: string; questions: Record<string, Tally>
  word_lists: { id: string; title: string }[]; topics: { id: string; title: string }[]
}
export interface WordListRow {
  id: string; title: string; level: Level; unit: number | null; unit_title: string; chapter: number | null
  chapter_title: string; is_sample: boolean; total: number; started: number; due: number; mastered: number
}
export interface Word {
  id: string; term: string; pos: string[]; definition_en: string; meaning_tr: string; synonyms: string[]
  antonyms: string[]; word_forms: { form: string; pos: string }[]; collocations: string[]; examples: string[]
}
export interface ListWord extends Word { status: 'new' | 'learning' | 'mastered' }
export interface ReviewCard extends Word { list_id: string; is_new: boolean; intervals: Record<Rating, number> }
export interface Criterion { id: string; title: string; description_tr: string; max_points: number }
export interface WritingTask {
  id: string; title: string; prompt: string; kind: string; level: Level; week_id: string | null
  duration_minutes: number; min_words: number; max_words: number; rubric: Criterion[]; is_sample: boolean
}
export interface Submission {
  id: number; task_id: string; exam_attempt_id: number | null; text: string; word_count: number; seconds_spent: number
  status: 'draft' | 'submitted'; rubric_scores: Record<string, number>; notes: string; created_at: string; updated_at: string
}
export interface SpeakingCard {
  id: string; theme: string; prompt: string; follow_ups: string[]; target_words: string[]; level: Level
  week_id: string | null; prep_seconds: number; speak_seconds_min: number; speak_seconds_max: number; is_sample: boolean
}
export interface Recording { id: number; card_id: string; duration_seconds: number; rubric_scores: Record<string, number>; created_at: string }
export interface ExamSummary {
  id: string; title: string; description_tr: string; is_sample: boolean
  sections: { id: string; title: string; minutes: number; kind: 'questions' | 'writing'; questions: number; parts: { title: string; questions: number }[] }[]
}
export interface SectionResult {
  id: string; title: string; kind: 'questions' | 'writing'; correct?: number; total?: number
  parts?: { title: string; correct: number; total: number }[]; words?: number; task_id?: string | null
}
export interface ExamResult { sections: SectionResult[]; correct: number; total: number }
export interface AttemptRow { id: number; exam_id: string; started_at: string; finished_at: string | null; result: ExamResult | null }
export interface ReviewQuestion extends Question, AnswerResult { answer: string[] }
export interface Attempt {
  id: number; exam: ExamSummary; finished: boolean; section_index: number; result: ExamResult | null
  review?: { section: string; title: string; passage: Passage | null; questions: ReviewQuestion[] }[]
  seconds_left?: number; first_number?: number; answers?: Record<string, string[]>; writing?: Record<string, string>
  section?: {
    id: string; title: string; kind: 'questions' | 'writing'; minutes: number; writing_tasks: WritingTask[]
    groups: { title: string; instructions: string; passage: Passage | null; questions: Question[] }[]
  }
}
export interface Progress {
  today: { done: number; goal: number }; streak: number; days_to_exam: number | null
  activity: { date: string; questions: number; reviews: number }[]
  skills: Record<string, { answered: number; correct: number }>
  vocabulary: { total: number; started: number; mastered: number; due: number; new_today: number }
  writing_submitted: number; recordings: number; last_exam: { id: number; correct: number; total: number } | null
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Web sürümünde sunucu yoktur; aynı istekler tarayıcıda yanıtlanır. */
export const WEB = import.meta.env.VITE_WEB === '1'

export const recordingUrl = async (id: number) =>
  WEB ? (await import('./local')).recordingUrl(id) : `/api/speaking/recordings/${id}/audio`

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  if (WEB) return (await (await import('./local')).handle(init?.method ?? (init?.body === undefined ? 'GET' : 'POST'), path, init?.body)) as T
  const form = init?.body instanceof FormData
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: init?.method ?? (init?.body === undefined ? 'GET' : 'POST'),
      headers: init?.body === undefined || form ? undefined : { 'Content-Type': 'application/json' },
      body: form ? (init.body as FormData) : init?.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    throw new ApiError(0, 'Sunucuya ulaşılamadı. Uygulamanın çalıştığından emin ol.')
  }
  if (!response.ok) {
    const detail = await response.json().then((d) => d.detail, () => null)
    throw new ApiError(response.status, typeof detail === 'string' ? detail : `Beklenmeyen bir hata oluştu (${response.status}).`)
  }
  return response.status === 204 ? (undefined as T) : response.json()
}

export const query = (params: Record<string, string | number | boolean | null | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== '')
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : ''
}
