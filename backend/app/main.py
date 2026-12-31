import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from .config import settings
from .content import default_paths, import_paths
from .db import SessionLocal, migrate
from .routers import exams, learn, profile, progress, speaking, vocabulary, writing

log = logging.getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    migrate()
    if settings.auto_import:
        with SessionLocal() as db:
            counts = import_paths(db, default_paths())
        log.info("İçerik hazır: %s", counts)
    yield


app = FastAPI(title="PrepPass API", version="0.1.0", lifespan=lifespan)
for module in (profile, learn, vocabulary, writing, speaking, exams, progress):
    app.include_router(module.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
