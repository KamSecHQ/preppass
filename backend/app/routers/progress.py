from collections import Counter
from datetime import timedelta
from typing import Any

from fastapi import APIRouter
from sqlalchemy import func, select

from ..db import day_start, local_day, utcnow
from ..deps import CurrentUser, Db
from ..models import CardState, ExamAttempt, QuestionAttempt, Recording, ReviewLog, Word, WritingSubmission
from ..srs import MASTERED_DAYS
from .learn import skill_stats

router = APIRouter(prefix="/api/progress", tags=["progress"])


@router.get("")
def progress(user: CurrentUser, db: Db) -> dict[str, Any]:
    today = local_day(utcnow())
    questions: Counter = Counter()
    reviews: Counter = Counter()
    for model, bucket in ((QuestionAttempt, questions), (ReviewLog, reviews)):
        for moment in db.scalars(select(model.created_at).where(model.user_id == user.id)):
            bucket[local_day(moment)] += 1
    active = set(questions) | set(reviews)
    streak, day = 0, today if today in active else today - timedelta(days=1)
    while day in active:
        streak += 1
        day -= timedelta(days=1)

    def count(model, *where) -> int:
        return db.scalar(select(func.count()).select_from(model).where(*where)) or 0

    mine = CardState.user_id == user.id
    last_exam = db.scalar(
        select(ExamAttempt).where(ExamAttempt.user_id == user.id, ExamAttempt.finished_at.is_not(None))
        .order_by(ExamAttempt.id.desc()).limit(1))
    return {
        "today": {"done": questions[today] + reviews[today], "goal": user.daily_goal},
        "streak": streak,
        "days_to_exam": (user.exam_date - today).days if user.exam_date else None,
        "activity": [
            {"date": d.isoformat(), "questions": questions[d], "reviews": reviews[d]}
            for d in (today - timedelta(days=i) for i in range(13, -1, -1))
        ],
        "skills": skill_stats(db, user.id),
        "vocabulary": {
            "total": count(Word), "started": count(CardState, mine),
            "mastered": count(CardState, mine, CardState.interval_days >= MASTERED_DAYS),
            "due": count(CardState, mine, CardState.due_at <= utcnow()),
            "new_today": count(CardState, mine, CardState.created_at >= day_start()),
        },
        "writing_submitted": count(
            WritingSubmission, WritingSubmission.user_id == user.id, WritingSubmission.status == "submitted"),
        "recordings": count(Recording, Recording.user_id == user.id),
        "last_exam": {"id": last_exam.id, "correct": last_exam.result["correct"], "total": last_exam.result["total"]}
        if last_exam and last_exam.result else None,
    }
