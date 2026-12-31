import random
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from ..config import settings
from ..deps import CurrentUser, Db, UtcTime, found
from ..models import Recording, SpeakingCard
from .writing import check_scores

router = APIRouter(prefix="/api/speaking", tags=["speaking"])

EXTENSIONS = {"audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav"}

# BAU yeterlik sınavı kılavuzundaki dört ölçüt. Puan aralığı kılavuzda yok; 0-5 öz değerlendirme içindir.
RUBRIC = [
    {"id": "vocabulary", "title": "Vocabulary", "max_points": 5,
     "description_tr": "Konuya uygun, çeşitli ve doğru sözcük kullanımı"},
    {"id": "relevance", "title": "Relevance and expansion", "max_points": 5,
     "description_tr": "Konuya bağlı kalma, fikirleri neden ve örneklerle geliştirme"},
    {"id": "fluency", "title": "Fluency, delivery, intelligibility", "max_points": 5,
     "description_tr": "Akıcılık, ses ve tempo, anlaşılır telaffuz"},
    {"id": "grammar", "title": "Grammar", "max_points": 5,
     "description_tr": "Yapıların doğruluğu ve çeşitliliği"},
]


class CardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    theme: str
    prompt: str
    follow_ups: list[str]
    target_words: list[str]
    level: str
    week_id: str | None
    unit: int | None
    prep_seconds: int
    speak_seconds_min: int
    speak_seconds_max: int
    is_sample: bool


class RecordingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    card_id: str
    mime_type: str
    duration_seconds: int
    rubric_scores: dict[str, int]
    created_at: UtcTime


class ScoresIn(BaseModel):
    rubric_scores: dict[str, int]


@router.get("/rubric")
def rubric() -> list[dict[str, Any]]:
    return RUBRIC


@router.get("/cards")
def cards(db: Db) -> list[CardOut]:
    query = select(SpeakingCard).order_by(SpeakingCard.theme, SpeakingCard.id)
    return [CardOut.model_validate(c) for c in db.scalars(query)]


@router.get("/draw")
def draw(db: Db) -> list[CardOut]:
    """Sınavdaki zarf: farklı temalardan rastgele iki konu."""
    by_theme: dict[str, list[SpeakingCard]] = {}
    for card in db.scalars(select(SpeakingCard)):
        by_theme.setdefault(card.theme, []).append(card)
    themes = random.sample(sorted(by_theme), min(2, len(by_theme)))
    return [CardOut.model_validate(random.choice(by_theme[t])) for t in themes]


@router.get("/recordings")
def recordings(user: CurrentUser, db: Db, card_id: str | None = None) -> list[RecordingOut]:
    query = select(Recording).where(Recording.user_id == user.id).order_by(Recording.id.desc())
    if card_id:
        query = query.where(Recording.card_id == card_id)
    return [RecordingOut.model_validate(r) for r in db.scalars(query)]


@router.post("/cards/{card_id}/recordings", status_code=201)
def upload(
    card_id: str, user: CurrentUser, db: Db,
    file: Annotated[UploadFile, File()], duration_seconds: Annotated[int, Form(ge=0, le=3600)],
) -> RecordingOut:
    found(db.get(SpeakingCard, card_id), "Konu")
    mime = (file.content_type or "").split(";")[0].strip()
    if mime not in EXTENSIONS:
        raise HTTPException(415, f"Desteklenmeyen ses biçimi: {mime or 'bilinmiyor'}")
    limit = settings.max_recording_mb * 1024 * 1024
    data = file.file.read(limit + 1)
    if not data:
        raise HTTPException(422, "Ses kaydı boş")
    if len(data) > limit:
        raise HTTPException(413, f"Kayıt {settings.max_recording_mb} MB sınırını aşıyor")
    name = f"{uuid.uuid4().hex}.{EXTENSIONS[mime]}"
    (settings.recordings_dir / name).write_bytes(data)
    item = Recording(user_id=user.id, card_id=card_id, filename=name, mime_type=mime,
                     duration_seconds=duration_seconds)
    db.add(item)
    db.commit()
    return RecordingOut.model_validate(item)


def own(recording_id: int, user: CurrentUser, db: Db) -> Recording:
    item = db.get(Recording, recording_id)
    return found(item if item and item.user_id == user.id else None, "Kayıt")


@router.get("/recordings/{recording_id}/audio")
def audio(recording_id: int, user: CurrentUser, db: Db) -> FileResponse:
    item = own(recording_id, user, db)
    path = settings.recordings_dir / item.filename
    if not path.exists():
        raise HTTPException(404, "Ses dosyası bulunamadı")
    return FileResponse(path, media_type=item.mime_type)


@router.put("/recordings/{recording_id}/scores")
def score(recording_id: int, body: ScoresIn, user: CurrentUser, db: Db) -> RecordingOut:
    item = own(recording_id, user, db)
    check_scores(body.rubric_scores, RUBRIC)
    item.rubric_scores = body.rubric_scores
    db.commit()
    return RecordingOut.model_validate(item)


@router.delete("/recordings/{recording_id}", status_code=204)
def delete(recording_id: int, user: CurrentUser, db: Db) -> None:
    item = own(recording_id, user, db)
    (settings.recordings_dir / item.filename).unlink(missing_ok=True)
    db.delete(item)
    db.commit()
