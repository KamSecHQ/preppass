"""İçerik paketi şeması ve içe aktarma.

Bu dosyadaki modeller tek doğru kaynaktır; content/schema/content.schema.json buradan üretilir:
    python -m app.content schema
İçe aktarma (varsayılan: content/bank ve content/local altındaki tüm paketler):
    python -m app.content import [--dry-run] [dosya.json ...]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from .config import settings

Id = Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]*$", max_length=80)]
Level = Literal["B1", "B2", "EXAM"]
Text = Annotated[str, Field(min_length=1)]
SkillCode = Literal["V", "G", "L", "R", "W", "S"]
BLANK = "___"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CurriculumWeekIn(Strict):
    id: Id
    level: Literal["B1", "B2"]
    week: Annotated[int, Field(ge=1, le=52)]
    unit: int | None = None
    unit_title: Text
    chapters: list[int] = []
    skills: dict[SkillCode, list[str]]
    grammar: list[str] = []
    word_formation: bool = False
    target_words: list[str] = []
    exercise_types: list[str] = []
    note: str = ""


class LessonSection(Strict):
    heading: Text
    text_tr: Text
    examples: list[str] = []


class GrammarTopicIn(Strict):
    id: Id
    level: Literal["B1", "B2"]
    title: Text
    title_tr: Text
    summary_tr: Text
    sections: list[LessonSection] = []
    week_ids: list[Id] = []
    position: int = 0
    is_sample: bool = False


class PassageIn(Strict):
    id: Id
    kind: Literal["reading", "cloze", "listening"]
    title: Text
    text: Text
    level: Level
    week_id: Id | None = None
    format: Literal["while_listening", "note_taking"] | None = None
    note_headings: list[str] = []
    exam_only: bool = False
    is_sample: bool = False


class QuestionIn(Strict):
    id: Id
    skill: Literal["vocabulary", "grammar", "cloze", "restatement", "reading", "listening"]
    subskill: str | None = None
    type: Literal["multiple_choice", "fill_blank"]
    prompt: Text
    options: dict[Literal["A", "B", "C", "D", "E"], Text] | None = None
    correct: Literal["A", "B", "C", "D", "E"] | None = None
    blanks: list[Annotated[list[Text], Field(min_length=1)]] | None = Field(
        default=None, description="Her boşluk için kabul edilen yanıtlar, soldan sağa"
    )
    explanation_tr: Text
    level: Level
    week_id: Id | None = None
    unit: int | None = None
    topic_id: Id | None = None
    passage_id: Id | None = None
    position: int = 0
    exam_only: bool = False
    is_sample: bool = False

    @model_validator(mode="after")
    def _check_shape(self) -> QuestionIn:
        if self.type == "multiple_choice":
            if not self.options or len(self.options) < 2 or self.correct not in self.options:
                raise ValueError("multiple_choice için en az 2 seçenek ve bunlardan biri olan 'correct' gerekir")
            if len({o.strip().casefold() for o in self.options.values()}) != len(self.options):
                raise ValueError("seçenekler birbirinden farklı olmalı")
            if self.blanks is not None:
                raise ValueError("multiple_choice sorusunda 'blanks' kullanılmaz")
        else:
            if not self.blanks or self.options is not None or self.correct is not None:
                raise ValueError("fill_blank için yalnızca 'blanks' gerekir")
            if self.prompt.count(BLANK) != len(self.blanks):
                raise ValueError(f"'{BLANK}' sayısı ile 'blanks' uzunluğu eşit olmalı")
        if self.skill in ("cloze", "reading", "listening") and not self.passage_id:
            raise ValueError(f"{self.skill} sorusu passage_id ister")
        return self


class WordFormIn(Strict):
    form: Text
    pos: Text


class WordIn(Strict):
    id: Id
    term: Text
    pos: list[Text]
    definition_en: Text
    meaning_tr: Text
    synonyms: list[str] = []
    antonyms: list[str] = []
    word_forms: list[WordFormIn] = []
    collocations: list[str] = []
    examples: list[str] = []


class WordListIn(Strict):
    id: Id
    title: Text
    level: Literal["B1", "B2"]
    week_id: Id | None = None
    unit: int | None = None
    unit_title: Text
    chapter: int | None = None
    chapter_title: str = ""
    is_sample: bool = False
    words: list[WordIn]


class RubricCriterion(Strict):
    id: Id
    title: Text
    description_tr: Text
    max_points: Annotated[int, Field(ge=1)] = 5


class WritingTaskIn(Strict):
    id: Id
    title: Text
    prompt: Text
    kind: Text = "essay"
    level: Level
    week_id: Id | None = None
    unit: int | None = None
    duration_minutes: int = 70
    min_words: int = 300
    max_words: int = 350
    rubric: list[RubricCriterion]
    is_sample: bool = False


class SpeakingCardIn(Strict):
    id: Id
    theme: Text
    prompt: Text
    follow_ups: list[str] = []
    target_words: list[str] = []
    level: Level
    week_id: Id | None = None
    unit: int | None = None
    prep_seconds: int = 30
    speak_seconds_min: int = 120
    speak_seconds_max: int = 180
    is_sample: bool = False


class ExamGroup(Strict):
    title: Text
    instructions: str = ""
    passage_id: Id | None = None
    question_ids: Annotated[list[Id], Field(min_length=1)]


class ExamSection(Strict):
    id: Id
    title: Text
    minutes: Annotated[int, Field(ge=1)]
    kind: Literal["questions", "writing"]
    groups: list[ExamGroup] = []
    writing_task_ids: list[Id] = []

    @model_validator(mode="after")
    def _check_kind(self) -> ExamSection:
        if (self.kind == "questions") != bool(self.groups) or (self.kind == "writing") != bool(self.writing_task_ids):
            raise ValueError("questions bölümü 'groups', writing bölümü 'writing_task_ids' ister")
        return self


class ExamIn(Strict):
    id: Id
    title: Text
    description_tr: str = ""
    sections: Annotated[list[ExamSection], Field(min_length=1)]
    is_sample: bool = False


class Bundle(Strict):
    model_config = ConfigDict(extra="forbid", title="PrepPass içerik paketi")

    schema_uri: str | None = Field(default=None, alias="$schema")
    schema_version: Literal[1]
    source: str = ""
    curriculum: list[CurriculumWeekIn] = []
    grammar_topics: list[GrammarTopicIn] = []
    passages: list[PassageIn] = []
    questions: list[QuestionIn] = []
    word_lists: list[WordListIn] = []
    writing_tasks: list[WritingTaskIn] = []
    speaking_cards: list[SpeakingCardIn] = []
    exams: list[ExamIn] = []


class ContentError(Exception):
    def __init__(self, problems: list[str]):
        super().__init__("\n".join(problems))
        self.problems = problems


# Yabancı anahtar sırasına göre
TABLES: list[tuple[str, type]] = [
    ("curriculum", m.CurriculumWeek),
    ("grammar_topics", m.GrammarTopic),
    ("passages", m.Passage),
    ("questions", m.Question),
    ("word_lists", m.WordList),
    ("writing_tasks", m.WritingTask),
    ("speaking_cards", m.SpeakingCard),
    ("exams", m.Exam),
]


def default_paths() -> list[Path]:
    return [
        p
        for folder in ("bank", "local")
        for p in sorted((settings.content_dir / folder).glob("*.json"))
        if not p.name.startswith("._")
    ]


def load(paths: list[Path]) -> dict[Path, Bundle]:
    bundles, problems = {}, []
    for path in paths:
        try:
            bundles[path] = Bundle.model_validate_json(path.read_text("utf-8"))
        except OSError as error:
            problems.append(f"{path}: okunamadı ({error.strerror})")
        except ValidationError as error:
            for item in error.errors():
                where = ".".join(str(part) for part in item["loc"]) or "dosya"
                problems.append(f"{path.name}: {where}: {item['msg']}")
    if problems:
        raise ContentError(problems)
    return bundles


def _check_references(db: Session, bundles: dict[Path, Bundle]) -> None:
    """Tekrarlanan kimlikleri ve olmayan kayıtlara verilen başvuruları bulur."""
    problems: list[str] = []
    known: dict[str, set[str]] = {}
    for name, model in TABLES:
        seen: set[str] = set()
        for path, bundle in bundles.items():
            for item in getattr(bundle, name):
                if item.id in seen:
                    problems.append(f"{path.name}: {name}: '{item.id}' birden fazla kez tanımlı")
                seen.add(item.id)
        known[name] = seen | set(db.scalars(select(model.id)))
    word_ids: set[str] = set()
    for path, bundle in bundles.items():
        for word in (w for entry in bundle.word_lists for w in entry.words):
            if word.id in word_ids:
                problems.append(f"{path.name}: words: '{word.id}' birden fazla kez tanımlı")
            word_ids.add(word.id)

    def need(path: Path, owner: str, table: str, ref: str | None) -> None:
        if ref is not None and ref not in known[table]:
            problems.append(f"{path.name}: {owner}: '{ref}' {table} içinde yok")

    for path, bundle in bundles.items():
        for name in ("passages", "questions", "word_lists", "writing_tasks", "speaking_cards"):
            for item in getattr(bundle, name):
                need(path, item.id, "curriculum", item.week_id)
        for topic in bundle.grammar_topics:
            for week in topic.week_ids:
                need(path, topic.id, "curriculum", week)
        for question in bundle.questions:
            need(path, question.id, "grammar_topics", question.topic_id)
            need(path, question.id, "passages", question.passage_id)
        for exam in bundle.exams:
            for section in exam.sections:
                for ref in section.writing_task_ids:
                    need(path, exam.id, "writing_tasks", ref)
                for group in section.groups:
                    need(path, exam.id, "passages", group.passage_id)
                    for ref in group.question_ids:
                        need(path, exam.id, "questions", ref)
    if problems:
        raise ContentError(problems)


def import_paths(db: Session, paths: list[Path], dry_run: bool = False) -> dict[str, int]:
    """Paketleri kimliğe göre ekler/günceller. Hata varsa hiçbir şey yazılmaz."""
    bundles = load(paths)
    _check_references(db, bundles)
    counts: dict[str, int] = {}
    if dry_run:
        for name, _ in TABLES:
            counts[name] = sum(len(getattr(b, name)) for b in bundles.values())
        counts["words"] = sum(len(x.words) for b in bundles.values() for x in b.word_lists)
        return counts
    try:
        for name, model in TABLES:
            items = [item for bundle in bundles.values() for item in getattr(bundle, name)]
            for item in items:
                db.merge(model(**item.model_dump(exclude={"words"} if name == "word_lists" else None)))
            db.flush()
            counts[name] = len(items)
            if name == "word_lists":
                counts["words"] = 0
                for entry in items:
                    for position, word in enumerate(entry.words):
                        db.merge(m.Word(list_id=entry.id, position=position, **word.model_dump()))
                        counts["words"] += 1
                db.flush()
        db.commit()
    except Exception:
        db.rollback()
        raise
    return counts


def json_schema() -> dict[str, Any]:
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", **Bundle.model_json_schema(by_alias=True)}


def normalize(answer: str) -> str:
    """Boşluk doldurma yanıtlarını karşılaştırmaya hazırlar."""
    text = answer.replace("’", "'").replace("‘", "'").strip().casefold()
    return re.sub(r"\s+", " ", text).strip(" .!?")


def grade(question: m.Question, answer: list[str]) -> list[bool]:
    """Her boşluk (veya tek seçenek) için doğru/yanlış döner."""
    if question.type == "multiple_choice":
        return [bool(answer) and answer[0] == question.correct]
    given = [*answer, *[""] * len(question.blanks or [])]
    return [normalize(given[i]) in {normalize(a) for a in accepted} for i, accepted in enumerate(question.blanks or [])]


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.content", description="PrepPass içerik aracı")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("schema", help="content/schema/content.schema.json dosyasını yeniden üretir")
    importer = commands.add_parser("import", help="içerik paketlerini veritabanına aktarır")
    importer.add_argument("paths", nargs="*", type=Path)
    importer.add_argument("--dry-run", action="store_true", help="yalnızca doğrula, yazma")
    args = parser.parse_args()

    if args.command == "schema":
        target = settings.content_dir / "schema" / "content.schema.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(json_schema(), ensure_ascii=False, indent=2) + "\n", "utf-8")
        print(target)
        return 0

    from .db import SessionLocal, migrate

    migrate()
    with SessionLocal() as db:
        try:
            counts = import_paths(db, args.paths or default_paths(), args.dry_run)
        except ContentError as error:
            print("İçerik geçersiz, hiçbir şey yazılmadı:", file=sys.stderr)
            for problem in error.problems:
                print(f"  - {problem}", file=sys.stderr)
            return 1
    print("Doğrulandı:" if args.dry_run else "Aktarıldı:", ", ".join(f"{k}={v}" for k, v in counts.items() if v))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
