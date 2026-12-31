"""Müfredat, gramer konuları, metinler ve alıştırma soruları."""

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from ..content import grade
from ..deps import CurrentUser, Db, found
from ..models import CurriculumWeek, GrammarTopic, Passage, Question, QuestionAttempt, WordList

router = APIRouter(prefix="/api", tags=["learn"])


class PassageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    kind: str
    title: str
    text: str
    format: str | None
    note_headings: list[str]


class QuestionOut(BaseModel):
    """Doğru yanıtı bilerek içermez."""

    model_config = ConfigDict(from_attributes=True)
    id: str
    skill: str
    subskill: str | None
    type: str
    prompt: str
    options: dict[str, str] | None
    level: str
    week_id: str | None
    unit: int | None
    topic_id: str | None
    passage_id: str | None
    is_sample: bool


class PracticeSet(BaseModel):
    questions: list[QuestionOut]
    passages: list[PassageOut]


class AnswerIn(BaseModel):
    answer: Annotated[list[str], Field(max_length=20)]


class AnswerOut(BaseModel):
    correct: bool
    parts: list[bool]
    correct_answer: list[str]
    explanation_tr: str


def solution(question: Question) -> list[str]:
    if question.type == "multiple_choice":
        return [question.correct or ""]
    return [accepted[0] for accepted in question.blanks or []]


def latest_results(db: Session, user_id: int) -> dict[str, bool]:
    """Her sorunun son denemesinin sonucu."""
    last = (
        select(func.max(QuestionAttempt.id)).where(QuestionAttempt.user_id == user_id)
        .group_by(QuestionAttempt.question_id)
    )
    rows = db.execute(select(QuestionAttempt.question_id, QuestionAttempt.correct).where(QuestionAttempt.id.in_(last)))
    return {qid: correct for qid, correct in rows}


def tally(ids: list[str], results: dict[str, bool]) -> dict[str, int]:
    done = [results[i] for i in ids if i in results]
    return {"total": len(ids), "answered": len(done), "correct": sum(done)}


@router.get("/curriculum")
def curriculum(user: CurrentUser, db: Db) -> list[dict[str, Any]]:
    results = latest_results(db, user.id)
    by_week: dict[str, dict[str, list[str]]] = {}
    for qid, week, skill in db.execute(
        select(Question.id, Question.week_id, Question.skill).where(~Question.exam_only)
    ):
        by_week.setdefault(week, {}).setdefault(skill, []).append(qid)
    lists: dict[str, list[dict[str, Any]]] = {}
    for entry in db.scalars(select(WordList).order_by(WordList.id)):
        lists.setdefault(entry.week_id or "", []).append({"id": entry.id, "title": entry.title})
    topics: dict[str, list[dict[str, str]]] = {}
    for topic in db.scalars(select(GrammarTopic).order_by(GrammarTopic.position)):
        for week in topic.week_ids:
            topics.setdefault(week, []).append({"id": topic.id, "title": topic.title})
    out = []
    for w in db.scalars(select(CurriculumWeek).order_by(CurriculumWeek.level, CurriculumWeek.week)):
        data = {c.key: getattr(w, c.key) for c in CurriculumWeek.__table__.columns}
        data["questions"] = {s: tally(ids, results) for s, ids in by_week.get(w.id, {}).items()}
        data["word_lists"] = lists.get(w.id, [])
        data["topics"] = topics.get(w.id, [])
        out.append(data)
    return out


@router.get("/grammar/topics")
def grammar_topics(user: CurrentUser, db: Db) -> list[dict[str, Any]]:
    results = latest_results(db, user.id)
    ids: dict[str, list[str]] = {}
    for qid, topic in db.execute(select(Question.id, Question.topic_id).where(~Question.exam_only)):
        ids.setdefault(topic, []).append(qid)
    return [
        {
            "id": t.id, "level": t.level, "title": t.title, "title_tr": t.title_tr, "summary_tr": t.summary_tr,
            "sections": t.sections, "week_ids": t.week_ids, "is_sample": t.is_sample,
            "progress": tally(ids.get(t.id, []), results),
        }
        for t in db.scalars(select(GrammarTopic).order_by(GrammarTopic.position))
    ]


@router.get("/passages")
def passages(user: CurrentUser, db: Db, kind: list[str] = Query(default=[])) -> list[dict[str, Any]]:
    results = latest_results(db, user.id)
    query = select(Passage).where(~Passage.exam_only).order_by(Passage.level, Passage.week_id)
    if kind:
        query = query.where(Passage.kind.in_(kind))
    out = []
    for p in db.scalars(query):
        ids = list(db.scalars(select(Question.id).where(Question.passage_id == p.id)))
        out.append({"id": p.id, "kind": p.kind, "title": p.title, "level": p.level, "week_id": p.week_id,
                    "format": p.format, "words": len(p.text.split()), "is_sample": p.is_sample,
                    "progress": tally(ids, results)})
    return out


@router.get("/questions")
def questions(
    user: CurrentUser, db: Db,
    skill: str | None = None, topic_id: str | None = None, week_id: str | None = None,
    passage_id: str | None = None, level: str | None = None, only_wrong: bool = False,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> PracticeSet:
    query = select(Question).where(~Question.exam_only)
    filters = {"skill": skill, "topic_id": topic_id, "week_id": week_id, "passage_id": passage_id, "level": level}
    for name, value in filters.items():
        if value:
            query = query.where(getattr(Question, name) == value)
    items = list(db.scalars(query.order_by(Question.passage_id, Question.position, Question.id)))
    results = latest_results(db, user.id)
    if only_wrong:
        items = [q for q in items if results.get(q.id) is False]
    elif not passage_id:
        # Önce hiç çözülmeyenler, sonra yanlışlar, en son doğrular
        items.sort(key=lambda q: {None: 0, False: 1, True: 2}[results.get(q.id)])
    items = items[:limit]
    used = {q.passage.id: q.passage for q in items if q.passage}
    return PracticeSet(
        questions=[QuestionOut.model_validate(q) for q in items],
        passages=[PassageOut.model_validate(p) for p in used.values()],
    )


@router.post("/questions/{question_id}/answer")
def answer(question_id: str, body: AnswerIn, user: CurrentUser, db: Db) -> AnswerOut:
    question = found(db.get(Question, question_id), "Soru")
    if question.exam_only:
        raise HTTPException(403, "Bu soru yalnızca deneme sınavında kullanılır")
    parts = grade(question, body.answer)
    db.add(QuestionAttempt(user_id=user.id, question_id=question.id, answer=body.answer, correct=all(parts)))
    db.commit()
    return AnswerOut(correct=all(parts), parts=parts, correct_answer=solution(question),
                     explanation_tr=question.explanation_tr)


def skill_stats(db: Session, user_id: int) -> dict[str, dict[str, int]]:
    rows = db.execute(
        select(Question.skill, func.count(), func.sum(case((QuestionAttempt.correct, 1), else_=0)))
        .join(Question, Question.id == QuestionAttempt.question_id)
        .where(QuestionAttempt.user_id == user_id).group_by(Question.skill)
    )
    return {skill: {"answered": total, "correct": correct} for skill, total, correct in rows}
