import re
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from ..db import utcnow
from ..deps import CurrentUser, Db, UtcTime, found
from ..models import WritingSubmission, WritingTask

router = APIRouter(prefix="/api/writing", tags=["writing"])


def count_words(text: str) -> int:
    """İçinde harf/rakam olan boşlukla ayrılmış parçaları sayar (arayüzdeki sayaçla aynı kural)."""
    return sum(bool(re.search(r"[^\W_]", part)) for part in text.split())


def check_scores(scores: dict[str, int], rubric: list[dict[str, Any]]) -> None:
    limits = {c["id"]: c["max_points"] for c in rubric}
    for key, value in scores.items():
        if key not in limits or not 0 <= value <= limits[key]:
            raise HTTPException(422, f"Geçersiz rubrik puanı: {key}={value}")


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    title: str
    prompt: str
    kind: str
    level: str
    week_id: str | None
    unit: int | None
    duration_minutes: int
    min_words: int
    max_words: int
    rubric: list[dict[str, Any]]
    is_sample: bool


class SubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    task_id: str
    exam_attempt_id: int | None
    text: str
    word_count: int
    seconds_spent: int
    status: str
    rubric_scores: dict[str, int]
    notes: str
    created_at: UtcTime
    updated_at: UtcTime


class SubmissionIn(BaseModel):
    text: Annotated[str, Field(max_length=20_000)] = ""
    seconds_spent: Annotated[int, Field(ge=0)] = 0
    status: Literal["draft", "submitted"] = "draft"
    rubric_scores: dict[str, int] = {}
    notes: Annotated[str, Field(max_length=5_000)] = ""


@router.get("/tasks")
def tasks(db: Db) -> list[TaskOut]:
    return [TaskOut.model_validate(t) for t in db.scalars(select(WritingTask).order_by(WritingTask.id))]


@router.get("/tasks/{task_id}")
def task(task_id: str, db: Db) -> TaskOut:
    return TaskOut.model_validate(found(db.get(WritingTask, task_id), "Görev"))


@router.get("/submissions")
def submissions(user: CurrentUser, db: Db, task_id: str | None = None) -> list[SubmissionOut]:
    query = select(WritingSubmission).where(WritingSubmission.user_id == user.id)
    if task_id:
        query = query.where(WritingSubmission.task_id == task_id)
    return [SubmissionOut.model_validate(s) for s in db.scalars(query.order_by(WritingSubmission.id.desc()))]


@router.post("/tasks/{task_id}/submissions", status_code=201)
def create(task_id: str, body: SubmissionIn, user: CurrentUser, db: Db) -> SubmissionOut:
    target = found(db.get(WritingTask, task_id), "Görev")
    check_scores(body.rubric_scores, target.rubric)
    item = WritingSubmission(user_id=user.id, task_id=task_id, word_count=count_words(body.text), **body.model_dump())
    db.add(item)
    db.commit()
    return SubmissionOut.model_validate(item)


@router.put("/submissions/{submission_id}")
def update(submission_id: int, body: SubmissionIn, user: CurrentUser, db: Db) -> SubmissionOut:
    item = db.get(WritingSubmission, submission_id)
    item = found(item if item and item.user_id == user.id else None, "Yazı")
    check_scores(body.rubric_scores, found(db.get(WritingTask, item.task_id)).rubric)
    if item.status == "submitted" and (body.status != "submitted" or body.text != item.text):
        raise HTTPException(409, "Teslim edilen metin değiştirilemez")
    for key, value in body.model_dump().items():
        setattr(item, key, value)
    item.word_count = count_words(body.text)
    item.updated_at = utcnow()
    db.commit()
    return SubmissionOut.model_validate(item)
