"""Deneme sınavı. Süreyi ve bölüm sırasını sunucu belirler; biten bölüme dönülemez."""

from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..content import grade
from ..db import utcnow
from ..deps import CurrentUser, Db, UtcTime, found
from ..models import Exam, ExamAttempt, Passage, Question, QuestionAttempt, User, WritingSubmission, WritingTask
from .learn import PassageOut, QuestionOut, solution
from .writing import TaskOut, count_words

router = APIRouter(prefix="/api/exams", tags=["exams"])

# Son otomatik kaydın ağda gecikmesine tanınan pay
GRACE = timedelta(seconds=10)


class ExamOut(BaseModel):
    id: str
    title: str
    description_tr: str
    is_sample: bool
    sections: list[dict[str, Any]]


class AttemptRow(BaseModel):
    id: int
    exam_id: str
    started_at: UtcTime
    finished_at: UtcTime | None
    result: dict[str, Any] | None


class SaveIn(BaseModel):
    section_index: int
    answers: dict[str, list[str]] = {}
    writing: dict[str, Annotated[str, Field(max_length=20_000)]] = {}


class SectionIn(BaseModel):
    section_index: int


def section_ids(section: dict[str, Any]) -> list[str]:
    return [qid for group in section["groups"] for qid in group["question_ids"]]


def summary(exam: Exam) -> ExamOut:
    return ExamOut(
        id=exam.id, title=exam.title, description_tr=exam.description_tr, is_sample=exam.is_sample,
        sections=[
            {"id": s["id"], "title": s["title"], "minutes": s["minutes"], "kind": s["kind"],
             "questions": len(section_ids(s)),
             "parts": [{"title": g["title"], "questions": len(g["question_ids"])} for g in s["groups"]]}
            for s in exam.sections
        ],
    )


def deadline(attempt: ExamAttempt, exam: Exam):
    return attempt.section_started_at + timedelta(minutes=exam.sections[attempt.section_index]["minutes"])


def finish(db: Session, attempt: ExamAttempt, exam: Exam) -> None:
    now = utcnow()
    result = []
    for section in exam.sections:
        if section["kind"] == "writing":
            chosen = next(((k, v) for k, v in attempt.writing.items() if v.strip()), None)
            words = 0
            if chosen:
                words = count_words(chosen[1])
                db.add(WritingSubmission(
                    user_id=attempt.user_id, task_id=chosen[0], exam_attempt_id=attempt.id, text=chosen[1],
                    word_count=words, status="submitted", rubric_scores={}))
            result.append({"id": section["id"], "title": section["title"], "kind": "writing", "words": words,
                           "task_id": chosen[0] if chosen else None})
            continue
        parts = []
        for group in section["groups"]:
            correct = 0
            for qid in group["question_ids"]:
                given = attempt.answers.get(qid, [])
                ok = all(grade(found(db.get(Question, qid)), given))
                correct += ok
                if any(given):
                    db.add(QuestionAttempt(user_id=attempt.user_id, question_id=qid, exam_attempt_id=attempt.id,
                                           answer=given, correct=ok))
            parts.append({"title": group["title"], "correct": correct, "total": len(group["question_ids"])})
        result.append({"id": section["id"], "title": section["title"], "kind": "questions", "parts": parts,
                       "correct": sum(p["correct"] for p in parts), "total": sum(p["total"] for p in parts)})
    attempt.finished_at = now
    attempt.result = {
        "sections": result,
        "correct": sum(s.get("correct", 0) for s in result),
        "total": sum(s.get("total", 0) for s in result),
    }


def advance(db: Session, attempt: ExamAttempt, exam: Exam, started_at) -> None:
    if attempt.section_index + 1 < len(exam.sections):
        attempt.section_index += 1
        attempt.section_started_at = started_at
    else:
        finish(db, attempt, exam)


def catch_up(db: Session, attempt: ExamAttempt, exam: Exam) -> None:
    """Sekme kapalıyken süresi dolan bölümü kapatır; sonraki bölüm öğrenci döndüğünde başlar."""
    if attempt.finished_at is None and utcnow() > deadline(attempt, exam) + GRACE:
        advance(db, attempt, exam, utcnow())
        db.commit()


def own(db: Session, user: User, attempt_id: int) -> tuple[ExamAttempt, Exam]:
    attempt = db.get(ExamAttempt, attempt_id)
    attempt = found(attempt if attempt and attempt.user_id == user.id else None, "Deneme")
    return attempt, found(db.get(Exam, attempt.exam_id), "Sınav")


def view(db: Session, attempt: ExamAttempt, exam: Exam) -> dict[str, Any]:
    base: dict[str, Any] = {
        "id": attempt.id, "exam": summary(exam), "finished": attempt.finished_at is not None,
        "result": attempt.result, "section_index": attempt.section_index,
    }
    if attempt.finished_at:
        review = []
        for section in exam.sections:
            for group in section["groups"]:
                passage = db.get(Passage, group["passage_id"]) if group["passage_id"] else None
                review.append({
                    "section": section["title"], "title": group["title"],
                    "passage": PassageOut.model_validate(passage) if passage else None,
                    "questions": [
                        {**QuestionOut.model_validate(q).model_dump(), "answer": attempt.answers.get(q.id, []),
                         "correct_answer": solution(q), "correct": all(grade(q, attempt.answers.get(q.id, []))),
                         "explanation_tr": q.explanation_tr}
                        for q in (found(db.get(Question, i)) for i in group["question_ids"])
                    ],
                })
        base["review"] = review
        return base
    section = exam.sections[attempt.section_index]
    base["seconds_left"] = max(0, int((deadline(attempt, exam) - utcnow()).total_seconds()))
    base["section"] = {
        "id": section["id"], "title": section["title"], "kind": section["kind"], "minutes": section["minutes"],
        "groups": [
            {"title": g["title"], "instructions": g["instructions"],
             "passage": PassageOut.model_validate(db.get(Passage, g["passage_id"])) if g["passage_id"] else None,
             "questions": [QuestionOut.model_validate(found(db.get(Question, i))) for i in g["question_ids"]]}
            for g in section["groups"]
        ],
        "writing_tasks": [TaskOut.model_validate(found(db.get(WritingTask, i))) for i in section["writing_task_ids"]],
    }
    ids = set(section_ids(section))
    base["answers"] = {k: v for k, v in attempt.answers.items() if k in ids}
    base["writing"] = attempt.writing
    # Soru numaraları sınav boyunca sürer (1-60)
    base["first_number"] = 1 + sum(len(section_ids(s)) for s in exam.sections[: attempt.section_index])
    return base


def store(attempt: ExamAttempt, exam: Exam, body: SaveIn) -> None:
    section = exam.sections[attempt.section_index]
    allowed = set(section_ids(section))
    attempt.answers = {**attempt.answers, **{k: v for k, v in body.answers.items() if k in allowed}}
    if section["kind"] == "writing":
        attempt.writing = {k: v for k, v in body.writing.items() if k in section["writing_task_ids"]}


@router.get("")
def exams(db: Db) -> list[ExamOut]:
    return [summary(e) for e in db.scalars(select(Exam).order_by(Exam.id))]


@router.get("/attempts")
def attempts(user: CurrentUser, db: Db) -> list[AttemptRow]:
    query = select(ExamAttempt).where(ExamAttempt.user_id == user.id).order_by(ExamAttempt.id.desc())
    return [AttemptRow.model_validate(a, from_attributes=True) for a in db.scalars(query)]


@router.post("/{exam_id}/attempts", status_code=201)
def start(exam_id: str, user: CurrentUser, db: Db) -> dict[str, int]:
    exam = found(db.get(Exam, exam_id), "Sınav")
    current = db.scalar(select(ExamAttempt).where(
        ExamAttempt.user_id == user.id, ExamAttempt.exam_id == exam_id, ExamAttempt.finished_at.is_(None)))
    if current:
        return {"id": current.id}
    attempt = ExamAttempt(user_id=user.id, exam_id=exam.id)
    db.add(attempt)
    db.commit()
    return {"id": attempt.id}


@router.get("/attempts/{attempt_id}")
def read(attempt_id: int, user: CurrentUser, db: Db) -> dict[str, Any]:
    attempt, exam = own(db, user, attempt_id)
    catch_up(db, attempt, exam)
    return view(db, attempt, exam)


@router.put("/attempts/{attempt_id}/answers", status_code=204)
def save(attempt_id: int, body: SaveIn, user: CurrentUser, db: Db) -> None:
    attempt, exam = own(db, user, attempt_id)
    if attempt.finished_at or body.section_index != attempt.section_index:
        raise HTTPException(409, "Bu bölüm kapandı")
    if utcnow() > deadline(attempt, exam) + GRACE:
        raise HTTPException(409, "Bölümün süresi doldu")
    store(attempt, exam, body)
    db.commit()


@router.post("/attempts/{attempt_id}/next")
def next_section(attempt_id: int, body: SectionIn, user: CurrentUser, db: Db) -> dict[str, Any]:
    """Geçerli bölümü bitirir. Aynı bölüm için ikinci çağrı etkisizdir."""
    attempt, exam = own(db, user, attempt_id)
    if attempt.finished_at is None and body.section_index == attempt.section_index:
        advance(db, attempt, exam, utcnow())
        db.commit()
    return view(db, attempt, exam)
