import os
import tempfile
from pathlib import Path

import pytest

# Ayarlar modül yüklenirken okunduğu için uygulama içe aktarılmadan önce kurulmalı
_tmp = tempfile.TemporaryDirectory()
os.environ["PREPPASS_DATA_DIR"] = _tmp.name
os.environ["PREPPASS_AUTO_IMPORT"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

from app.config import ROOT  # noqa: E402
from app.content import import_paths  # noqa: E402
from app.db import SessionLocal, engine, migrate  # noqa: E402
from app.main import app  # noqa: E402

BANK = sorted((ROOT / "content" / "bank").glob("[!.]*.json"))
SAMPLE = ROOT / "content" / "ornek" / "ornek.json"


@pytest.fixture
def db():
    engine.dispose()
    for name in ("preppass.db", "preppass.db-wal", "preppass.db-shm"):
        (Path(_tmp.name) / name).unlink(missing_ok=True)
    migrate()
    with SessionLocal() as session:
        # Testler depodaki içerikle çalışır; BAU'dan üretilen content/local gerekmez
        import_paths(session, [*BANK, SAMPLE])
        yield session


@pytest.fixture
def client(db):
    with TestClient(app) as c:
        yield c
