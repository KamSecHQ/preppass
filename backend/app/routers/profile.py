from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from ..deps import CurrentUser, Db

router = APIRouter(prefix="/api/profile", tags=["profile"])


class Profile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: Annotated[str, Field(max_length=80)]
    level: Literal["B1", "B2"]
    exam_date: date | None
    daily_goal: Annotated[int, Field(ge=5, le=200)]
    onboarded: bool


@router.get("")
def read_profile(user: CurrentUser) -> Profile:
    return Profile.model_validate(user)


@router.put("")
def update_profile(body: Profile, user: CurrentUser, db: Db) -> Profile:
    for key, value in body.model_dump().items():
        setattr(user, key, value)
    user.name = user.name.strip()
    db.commit()
    return Profile.model_validate(user)
