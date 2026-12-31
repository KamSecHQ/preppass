import re
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import day_start, utcnow
from ..deps import CurrentUser, Db, UtcTime, found
from ..models import CardState, ReviewLog, Word, WordList
from ..srs import MASTERED_DAYS, Rating, next_interval, review

router = APIRouter(prefix="/api/vocabulary", tags=["vocabulary"])


def word_out(word: Word) -> dict[str, Any]:
    keys = ("id", "list_id", "term", "pos", "definition_en", "meaning_tr", "synonyms", "antonyms",
            "word_forms", "collocations", "examples")
    return {k: getattr(word, k) for k in keys}


def new_left_today(db: Session, user_id: int) -> int:
    started = db.scalar(
        select(func.count()).select_from(CardState)
        .where(CardState.user_id == user_id, CardState.created_at >= day_start())
    )
    return max(0, settings.new_words_per_day - (started or 0))


@router.get("/lists")
def lists(user: CurrentUser, db: Db) -> list[dict[str, Any]]:
    states = {c.word_id: c for c in db.scalars(select(CardState).where(CardState.user_id == user.id))}
    now = utcnow()
    out = []
    for entry in db.scalars(select(WordList)):
        cards = [states[w.id] for w in entry.words if w.id in states]
        out.append({
            "id": entry.id, "title": entry.title, "level": entry.level, "week_id": entry.week_id,
            "unit": entry.unit, "unit_title": entry.unit_title, "chapter": entry.chapter,
            "chapter_title": entry.chapter_title, "is_sample": entry.is_sample,
            "total": len(entry.words), "started": len(cards),
            "due": sum(c.due_at <= now for c in cards),
            "mastered": sum(c.interval_days >= MASTERED_DAYS for c in cards),
        })
    # Ünitesiz ek listeler seviyenin sonunda
    return sorted(out, key=lambda x: (x["level"], x["unit"] or 99, x["chapter"] or 0))


@router.get("/lists/{list_id}")
def list_detail(list_id: str, user: CurrentUser, db: Db) -> dict[str, Any]:
    entry = found(db.get(WordList, list_id), "Liste")
    states = {
        c.word_id: c for c in db.scalars(
            select(CardState).join(Word, Word.id == CardState.word_id)
            .where(CardState.user_id == user.id, Word.list_id == list_id))
    }
    words = []
    for word in entry.words:
        state = states.get(word.id)
        status = "new" if not state else "mastered" if state.interval_days >= MASTERED_DAYS else "learning"
        words.append({**word_out(word), "status": status})
    return {"id": entry.id, "title": entry.title, "level": entry.level, "unit": entry.unit,
            "unit_title": entry.unit_title, "chapter": entry.chapter, "chapter_title": entry.chapter_title,
            "words": words}


@router.get("/review")
def review_queue(
    user: CurrentUser, db: Db, level: str | None = None, unit: int | None = None,
    list_id: str | None = None, limit: int = 30,
) -> dict[str, Any]:
    limit = max(1, min(limit, 100))
    words = select(Word).join(WordList, WordList.id == Word.list_id)
    if list_id:
        words = words.where(WordList.id == list_id)
    if level:
        words = words.where(WordList.level == level)
    if unit is not None:
        words = words.where(WordList.unit == unit)
    now = utcnow()
    due = db.execute(
        words.add_columns(CardState)
        .join(CardState, (CardState.word_id == Word.id) & (CardState.user_id == user.id))
        .where(CardState.due_at <= now).order_by(CardState.due_at).limit(limit)
    ).all()
    left = new_left_today(db, user.id)
    known = select(CardState.word_id).where(CardState.user_id == user.id)
    fresh = db.scalars(
        words.where(Word.id.not_in(known))
        .order_by(WordList.level, WordList.unit.is_(None), WordList.unit, WordList.chapter, Word.position)
        .limit(min(left, limit - len(due)))
    ).all()
    cards = [(w, c, False) for w, c in due] + [(w, blank_card(user.id, w.id), True) for w in fresh]
    return {
        "new_left_today": left,
        "cards": [
            {**word_out(w), "is_new": is_new,
             "intervals": {r: next_interval(c, r) for r in ("again", "hard", "good", "easy")}}
            for w, c, is_new in cards
        ],
    }


def blank_card(user_id: int, word_id: str) -> CardState:
    return CardState(user_id=user_id, word_id=word_id, ease=2.5, interval_days=0.0, repetitions=0, lapses=0,
                     due_at=utcnow())


class ReviewIn(BaseModel):
    rating: Rating


class ReviewOut(BaseModel):
    due_at: UtcTime
    interval_days: float


@router.post("/review/{word_id}")
def submit_review(word_id: str, body: ReviewIn, user: CurrentUser, db: Db) -> ReviewOut:
    word = found(db.get(Word, word_id), "Kelime")
    card = db.scalar(select(CardState).where(CardState.user_id == user.id, CardState.word_id == word.id))
    if card is None:
        card = blank_card(user.id, word.id)
        db.add(card)
    review(card, body.rating, utcnow())
    db.add(ReviewLog(user_id=user.id, word_id=word.id, rating=body.rating))
    db.commit()
    return ReviewOut(due_at=card.due_at, interval_days=card.interval_days)


@router.get("/search")
def search(db: Db, q: str) -> list[dict[str, Any]]:
    term = re.sub(r"[%_]", "", q.strip())
    if len(term) < 2:
        return []
    pattern = f"%{term}%"
    query = select(Word).where(Word.term.ilike(pattern) | Word.meaning_tr.ilike(pattern)).order_by(Word.term).limit(30)
    return [word_out(w) for w in db.scalars(query)]
