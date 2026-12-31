"""Aralıklı tekrar: SM-2'nin dört düğmeli (tekrar/zor/iyi/kolay) uyarlaması."""

from datetime import datetime, timedelta
from typing import Literal

from .models import CardState

Rating = Literal["again", "hard", "good", "easy"]
MIN_EASE = 1.3
MASTERED_DAYS = 21


def next_interval(card: CardState, rating: Rating) -> float:
    """Gün cinsinden bir sonraki aralık."""
    if rating == "again":
        return 10 / (24 * 60)
    if card.repetitions == 0:
        return {"hard": 0.5, "good": 1.0, "easy": 4.0}[rating]
    if card.repetitions == 1:
        return {"hard": 2.0, "good": 4.0, "easy": 7.0}[rating]
    factor = {"hard": 1.2, "good": card.ease, "easy": card.ease * 1.3}[rating]
    return min(round(max(card.interval_days, 1) * factor, 1), 365)


def review(card: CardState, rating: Rating, now: datetime) -> None:
    card.interval_days = next_interval(card, rating)
    if rating == "again":
        card.lapses += card.repetitions > 0
        card.repetitions = 0
        card.ease = max(MIN_EASE, card.ease - 0.2)
    else:
        card.repetitions += 1
        card.ease = max(MIN_EASE, card.ease + {"hard": -0.15, "good": 0.0, "easy": 0.15}[rating])
    card.due_at = now + timedelta(days=card.interval_days)
