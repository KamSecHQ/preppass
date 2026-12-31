from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, utcnow

# --- İçerik (content/ altındaki JSON paketlerinden gelir) ---


class CurriculumWeek(Base):
    __tablename__ = "curriculum_weeks"
    id: Mapped[str] = mapped_column(primary_key=True)
    level: Mapped[str]
    week: Mapped[int]
    unit: Mapped[int | None]
    unit_title: Mapped[str]
    chapters: Mapped[list[int]] = mapped_column(JSON)
    skills: Mapped[dict[str, list[str]]] = mapped_column(JSON)
    grammar: Mapped[list[str]] = mapped_column(JSON)
    word_formation: Mapped[bool] = mapped_column(default=False)
    target_words: Mapped[list[str]] = mapped_column(JSON)
    exercise_types: Mapped[list[str]] = mapped_column(JSON)
    note: Mapped[str] = mapped_column(default="")


class GrammarTopic(Base):
    __tablename__ = "grammar_topics"
    id: Mapped[str] = mapped_column(primary_key=True)
    level: Mapped[str]
    title: Mapped[str]
    title_tr: Mapped[str]
    summary_tr: Mapped[str]
    sections: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    week_ids: Mapped[list[str]] = mapped_column(JSON)
    position: Mapped[int] = mapped_column(default=0)
    is_sample: Mapped[bool] = mapped_column(default=False)


class Passage(Base):
    __tablename__ = "passages"
    id: Mapped[str] = mapped_column(primary_key=True)
    kind: Mapped[str]  # reading | cloze | listening
    title: Mapped[str]
    text: Mapped[str]
    level: Mapped[str]
    week_id: Mapped[str | None] = mapped_column(ForeignKey("curriculum_weeks.id"))
    format: Mapped[str | None]  # listening: while_listening | note_taking
    note_headings: Mapped[list[str]] = mapped_column(JSON)
    exam_only: Mapped[bool] = mapped_column(default=False)
    is_sample: Mapped[bool] = mapped_column(default=False)


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (Index("ix_questions_lookup", "skill", "exam_only", "week_id"),)
    id: Mapped[str] = mapped_column(primary_key=True)
    skill: Mapped[str]
    subskill: Mapped[str | None]
    type: Mapped[str]  # multiple_choice | fill_blank
    prompt: Mapped[str]
    options: Mapped[dict[str, str] | None] = mapped_column(JSON)
    correct: Mapped[str | None]
    blanks: Mapped[list[list[str]] | None] = mapped_column(JSON)
    explanation_tr: Mapped[str]
    level: Mapped[str]
    week_id: Mapped[str | None] = mapped_column(ForeignKey("curriculum_weeks.id"))
    unit: Mapped[int | None]
    topic_id: Mapped[str | None] = mapped_column(ForeignKey("grammar_topics.id"), index=True)
    passage_id: Mapped[str | None] = mapped_column(ForeignKey("passages.id"), index=True)
    position: Mapped[int] = mapped_column(default=0)
    exam_only: Mapped[bool] = mapped_column(default=False)
    is_sample: Mapped[bool] = mapped_column(default=False)
    passage: Mapped[Passage | None] = relationship()


class WordList(Base):
    __tablename__ = "word_lists"
    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    level: Mapped[str]
    week_id: Mapped[str | None] = mapped_column(ForeignKey("curriculum_weeks.id"))
    unit: Mapped[int | None]
    unit_title: Mapped[str]
    chapter: Mapped[int | None]
    chapter_title: Mapped[str] = mapped_column(default="")
    is_sample: Mapped[bool] = mapped_column(default=False)
    words: Mapped[list["Word"]] = relationship(back_populates="word_list", order_by="Word.position")


class Word(Base):
    __tablename__ = "words"
    id: Mapped[str] = mapped_column(primary_key=True)
    list_id: Mapped[str] = mapped_column(ForeignKey("word_lists.id"), index=True)
    position: Mapped[int]
    term: Mapped[str]
    pos: Mapped[list[str]] = mapped_column(JSON)
    definition_en: Mapped[str]
    meaning_tr: Mapped[str]
    synonyms: Mapped[list[str]] = mapped_column(JSON)
    antonyms: Mapped[list[str]] = mapped_column(JSON)
    word_forms: Mapped[list[dict[str, str]]] = mapped_column(JSON)
    collocations: Mapped[list[str]] = mapped_column(JSON)
    examples: Mapped[list[str]] = mapped_column(JSON)
    word_list: Mapped[WordList] = relationship(back_populates="words")


class WritingTask(Base):
    __tablename__ = "writing_tasks"
    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    prompt: Mapped[str]
    kind: Mapped[str]
    level: Mapped[str]
    week_id: Mapped[str | None] = mapped_column(ForeignKey("curriculum_weeks.id"))
    unit: Mapped[int | None]
    duration_minutes: Mapped[int]
    min_words: Mapped[int]
    max_words: Mapped[int]
    rubric: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    is_sample: Mapped[bool] = mapped_column(default=False)


class SpeakingCard(Base):
    __tablename__ = "speaking_cards"
    id: Mapped[str] = mapped_column(primary_key=True)
    theme: Mapped[str]
    prompt: Mapped[str]
    follow_ups: Mapped[list[str]] = mapped_column(JSON)
    target_words: Mapped[list[str]] = mapped_column(JSON)
    level: Mapped[str]
    week_id: Mapped[str | None] = mapped_column(ForeignKey("curriculum_weeks.id"))
    unit: Mapped[int | None]
    prep_seconds: Mapped[int]
    speak_seconds_min: Mapped[int]
    speak_seconds_max: Mapped[int]
    is_sample: Mapped[bool] = mapped_column(default=False)


class Exam(Base):
    __tablename__ = "exams"
    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    description_tr: Mapped[str]
    sections: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    is_sample: Mapped[bool] = mapped_column(default=False)


# --- Kullanıcı verisi ---


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(default="")
    level: Mapped[str] = mapped_column(default="B1")
    exam_date: Mapped[date | None]
    daily_goal: Mapped[int] = mapped_column(default=20)
    onboarded: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class QuestionAttempt(Base):
    __tablename__ = "question_attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    question_id: Mapped[str] = mapped_column(ForeignKey("questions.id"), index=True)
    exam_attempt_id: Mapped[int | None] = mapped_column(ForeignKey("exam_attempts.id"))
    answer: Mapped[list[str]] = mapped_column(JSON)
    correct: Mapped[bool]
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)


class CardState(Base):
    __tablename__ = "card_states"
    __table_args__ = (UniqueConstraint("user_id", "word_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    word_id: Mapped[str] = mapped_column(ForeignKey("words.id"))
    ease: Mapped[float] = mapped_column(default=2.5)
    interval_days: Mapped[float] = mapped_column(default=0)
    repetitions: Mapped[int] = mapped_column(default=0)
    lapses: Mapped[int] = mapped_column(default=0)
    due_at: Mapped[datetime] = mapped_column(index=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class ReviewLog(Base):
    __tablename__ = "review_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    word_id: Mapped[str] = mapped_column(ForeignKey("words.id"))
    rating: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(default=utcnow, index=True)


class WritingSubmission(Base):
    __tablename__ = "writing_submissions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    task_id: Mapped[str] = mapped_column(ForeignKey("writing_tasks.id"))
    exam_attempt_id: Mapped[int | None] = mapped_column(ForeignKey("exam_attempts.id"))
    text: Mapped[str] = mapped_column(default="")
    word_count: Mapped[int] = mapped_column(default=0)
    seconds_spent: Mapped[int] = mapped_column(default=0)
    status: Mapped[str] = mapped_column(default="draft")
    rubric_scores: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    notes: Mapped[str] = mapped_column(default="")
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow)


class Recording(Base):
    __tablename__ = "recordings"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    card_id: Mapped[str] = mapped_column(ForeignKey("speaking_cards.id"))
    filename: Mapped[str]
    mime_type: Mapped[str]
    duration_seconds: Mapped[int]
    rubric_scores: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class ExamAttempt(Base):
    __tablename__ = "exam_attempts"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    exam_id: Mapped[str] = mapped_column(ForeignKey("exams.id"))
    section_index: Mapped[int] = mapped_column(default=0)
    section_started_at: Mapped[datetime] = mapped_column(default=utcnow)
    answers: Mapped[dict[str, list[str]]] = mapped_column(JSON, default=dict)
    writing: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    started_at: Mapped[datetime] = mapped_column(default=utcnow)
    finished_at: Mapped[datetime | None]
