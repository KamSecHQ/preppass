import json

import pytest
from jsonschema import Draft202012Validator
from sqlalchemy import func, select

from app.config import ROOT
from app.content import ContentError, grade, import_paths, json_schema
from app.db import Base, engine
from app.models import Exam, Question, SpeakingCard, WritingTask

from .conftest import BANK, SAMPLE


def write(tmp_path, **parts):
    path = tmp_path / "paket.json"
    path.write_text(json.dumps({"schema_version": 1, **parts}), "utf-8")
    return path


def mc(**changes):
    return {"id": "t-1", "skill": "grammar", "type": "multiple_choice", "prompt": "x ___", "level": "B1",
            "options": {"A": "a", "B": "b"}, "correct": "A", "explanation_tr": "y", **changes}


def test_schema_file_is_current_and_accepts_all_content():
    on_disk = json.loads((ROOT / "content/schema/content.schema.json").read_text("utf-8"))
    assert on_disk == json_schema(), "python -m app.content schema çalıştırın"
    validator = Draft202012Validator(on_disk)
    for path in [*BANK, SAMPLE]:
        validator.validate(json.loads(path.read_text("utf-8")))


def test_migration_matches_models(db):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext

    with engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


def test_import_is_idempotent(db):
    before = db.scalar(select(func.count()).select_from(Question))
    import_paths(db, [*BANK, SAMPLE])
    assert db.scalar(select(func.count()).select_from(Question)) == before


@pytest.mark.parametrize(
    ("question", "message"),
    [
        (mc(correct="D"), "correct"),
        (mc(options={"A": "same", "B": "Same"}), "farklı"),
        (mc(topic_id="yok"), "'yok' grammar_topics içinde yok"),
        (mc(type="fill_blank", options=None, correct=None, blanks=[["a"], ["b"]]), "eşit"),
        (mc(skill="reading"), "passage_id"),
    ],
)
def test_invalid_bundle_writes_nothing(db, tmp_path, question, message):
    valid = mc(id="t-valid")
    with pytest.raises(ContentError, match=message):
        import_paths(db, [write(tmp_path, questions=[valid, question])])
    assert db.get(Question, "t-valid") is None


def test_dry_run_writes_nothing(db, tmp_path):
    assert import_paths(db, [write(tmp_path, questions=[mc()])], dry_run=True)["questions"] == 1
    assert db.get(Question, "t-1") is None


def test_every_question_is_linked_to_a_week(db):
    assert db.scalars(select(Question.id).where(Question.week_id.is_(None), ~Question.is_sample)).all() == []


def test_mock_exam_follows_bau_format(db):
    exam = db.get(Exam, "deneme-1")
    assert [s["minutes"] for s in exam.sections] == [70, 30, 70]
    sizes = [[len(g["question_ids"]) for g in s["groups"]] for s in exam.sections]
    reading, listening, writing = sizes
    assert reading[0] == 10 and sum(reading[1:]) == 35
    assert sum(listening) == 15 and writing == []
    ids = [i for s in exam.sections for g in s["groups"] for i in g["question_ids"]]
    assert len(set(ids)) == 60
    for task_id in exam.sections[2]["writing_task_ids"]:
        task = db.get(WritingTask, task_id)
        assert (task.min_words, task.max_words, task.duration_minutes) == (300, 350, 70)


def test_speaking_covers_all_exam_themes(db):
    themes = set(db.scalars(select(SpeakingCard.theme).where(SpeakingCard.level == "EXAM")))
    assert themes == {"Society", "Environment", "Education", "Family", "Sports", "Arts", "Work and Business", "Travel",
                      "Media", "Current Affairs", "Language", "Advertising", "Crime", "Health"}


def test_grading_ignores_case_spacing_and_apostrophe_style():
    q = Question(type="fill_blank", blanks=[["haven't decided", "have not decided"], ["since"]])
    assert grade(q, [" Haven’t  decided. ", "SINCE"]) == [True, True]
    assert grade(q, ["haven't decided"]) == [True, False]
    assert grade(Question(type="multiple_choice", correct="B"), []) == [False]
