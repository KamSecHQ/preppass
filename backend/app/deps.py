from datetime import UTC, datetime
from typing import Annotated, TypeVar

from fastapi import Depends, HTTPException
from pydantic import PlainSerializer
from sqlalchemy.orm import Session

from .db import get_db
from .models import User

Db = Annotated[Session, Depends(get_db)]
T = TypeVar("T")

# Veritabanındaki saat dilimsiz UTC değerleri istemciye "Z" ile gönderilir
UtcTime = Annotated[
    datetime, PlainSerializer(lambda v: v.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z"), return_type=str)
]


def current_user(db: Db) -> User:
    """Uygulama şimdilik tek kullanıcılı ve yerel.

    Hesap sistemi eklendiğinde yalnızca bu işlev değişir; tüm kullanıcı verisi zaten user_id taşır.
    """
    user = db.get(User, 1)
    if user is None:
        user = User(id=1)
        db.add(user)
        db.commit()
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def found(item: T | None, what: str = "Kayıt") -> T:
    if item is None:
        raise HTTPException(404, f"{what} bulunamadı")
    return item
