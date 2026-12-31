"""BAU B1 (PDF) ve B2 (DOCX) kelime listelerini PrepPass içerik paketine (JSON) çevirir.

Kullanım (proje kökünden):
    backend/.venv/bin/python backend/scripts/convert_wordlist.py

B1 PDF'i iPad'den dışa aktarıldığı için her sayfa belgenin tamamını gizli olarak taşır.
Bu yüzden 1. ve 20. sayfanın tam tuvali okunur; el yazısı notlar (SFUI yazı tipi) atlanır.
Çıktı content/local/ altındadır ve depoya girmez.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import docx
import pdfplumber

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "kaynak"
TRANSLATIONS = ROOT / "content" / "vocabulary"
OUT = ROOT / "content" / "local"

# Üniteye göre sütunların sol kenarları (PDF puanı)
COLUMNS = {
    1: (30, 88, 133, 284, 357, 415, 503),
    2: (30, 104, 149, 300, 371, 419, 507),
    3: (30, 95, 140, 284, 338, 399, 482),
    4: (30, 93, 138, 311, 378, 424, 500),
    5: (22, 90, 136, 283, 349, 398, 472),
    6: (30, 109, 154, 305, 375, 421, 511),
}
# (sayfa indeksi, ünite, dikey aralık)
SPANS = [
    (0, 1, 105, 2712), (0, 2, 2875, 6746), (0, 3, 6768, 10120), (0, 4, 10143, 12686),
    (0, 5, 12759, 14480), (19, 5, -740, 510), (19, 6, 530, 2570),
]
TITLES = {
    "B1": {1: "Learning", 2: "The Mind", 3: "Ideas", 4: "Business", 5: "Social Issues", 6: "The Environment"},
    "B2": {1: "Sport", 2: "Psychology", 3: "Social Issues", 4: "Artificial Intelligence", 6: "Ethics"},
}
# (ünite, chapter) -> haftalık paket
WEEKS = {
    "B1": {(1, 1): 1, (1, 2): 1, (2, 1): 2, (2, 2): 3, (3, 1): 4, (3, 2): 4,
           (4, 1): 5, (4, 2): 5, (5, 1): 6, (5, 2): 6, (6, 1): 7},
    "B2": {(1, 1): 1, (1, 2): 1, (2, 1): 2, (2, 2): 2, (3, 1): 3, (3, 2): 3,
           (4, 1): 4, (4, 2): 4, (6, 1): 5, (6, 2): 6, (None, None): 7},
}
# Kaynak belgedeki yazım hataları
SOURCE_FIXES = {"preforcise": "precise"}
BULLETS = {"▪", "•", "", "\x00", "·"}
POS = {"noun": "noun", "verb": "verb", "adj": "adjective", "adv": "adverb",
       "phr. verb": "phrasal verb", "phrase": "phrase", "idiom": "idiom", "prefix": "prefix", "suffix": "suffix"}


def is_bullet(char: dict) -> bool:
    return char["text"] in BULLETS or char["text"].startswith("(cid:") or "Symbol" in char["fontname"]


def text_lines(chars: list[dict]) -> list[tuple[str, bool, bool]]:
    """Karakterleri satırlara böler: (metin, kalın mı, madde işaretiyle mi başlıyor)."""
    rows: list[list[dict]] = []
    for c in sorted(chars, key=lambda c: (c["top"] + c["bottom"]) / 2):
        mid = (c["top"] + c["bottom"]) / 2
        if rows and abs((rows[-1][0]["top"] + rows[-1][0]["bottom"]) / 2 - mid) < 5:
            rows[-1].append(c)
        else:
            rows.append([c])
    out = []
    for row in rows:
        row.sort(key=lambda c: c["x0"])
        bullet = any(is_bullet(c) for c in row)
        body = [c for c in row if not is_bullet(c)]
        text, prev = "", None
        for c in body:
            if prev is not None and c["x0"] - prev["x1"] > 1.5:
                text += " "
            text += c["text"]
            prev = c
        text = re.sub(r"\s+", " ", text).strip()
        text = re.sub(r"\s+([.,;!?])", r"\1", text)
        letters = [c for c in body if c["text"].isalpha()]
        bold = bool(letters) and all("Bold" in c["fontname"] for c in letters)
        if text:
            out.append((text, bold, bullet))
    return out


def glue(left: str, right: str) -> str:
    """Satır sonunda bölünmüş metni birleştirir; tireli sözcüklerde boşluk koymaz."""
    return left + right if re.search(r"\w-$", left) and right[:1].islower() else f"{left} {right}".strip()


def join(lines: list[tuple[str, bool, bool]]) -> str:
    text = ""
    for part, *_ in lines:
        text = glue(text, part)
    return text


def split_terms(lines: list[str]) -> list[str]:
    """Eş/zıt anlamlıları ayırır. Ayraç yoksa her satır tek sözcükse satır = terim."""
    lines = [re.sub(r"\s*\((n|v|adj|adv)\)", "", x) for x in lines]
    text = " ".join(lines)
    if not re.search(r"[;,/\d]", text) and len(lines) > 1 and all(" " not in x for x in lines) \
            and text not in {"become extinct", "vicious circle", "make sure", "deal with", "think about"}:
        return lines
    text = re.sub(r"(^|\s)\d\s*[-.]?\s*(?=[a-z])", ";", text)
    for wrong, right in SOURCE_FIXES.items():
        text = text.replace(wrong, right)
    return [t.strip(" .") for t in re.split(r"[;,/]", text) if t.strip(" .")]


def parse_pos(text: str) -> list[str]:
    text = re.sub(r"[\s.]", "", text).lower().replace("phr/verb", "phrverb") or "noun"
    names = {**POS, "phrverb": "phrasal verb"}
    try:
        return [names[part] for part in text.split("/")]
    except KeyError:
        raise SystemExit(f"Bilinmeyen kelime türü: {text!r}") from None


def parse_usage(lines: list[tuple[str, bool, bool]]) -> tuple[list[str], list[str]]:
    """Son sütunu eşdizimlere (kalın, madde işaretsiz) ve örnek cümlelere ayırır."""
    collocations: list[str] = []
    examples: list[str] = []
    for text, bold, bullet in lines:
        open_example = bool(examples) and not re.search(r"[.!?][\"”’)]?$", examples[-1])
        if bullet:
            (collocations if text[:1].islower() else examples).append(text)
        elif open_example and (not bold or re.search(r"[.!?]$", text) or examples[-1].endswith("-")):
            examples[-1] = glue(examples[-1], text)
        elif collocations and collocations[-1].endswith("/"):
            collocations[-1] = glue(collocations[-1], text)
        elif not bold and re.match(r"[A-Z]", text):
            examples.append(text)
        elif bold or (not collocations and not examples and not re.search(r"[.!?]$", text)):
            collocations.append(text)
        elif collocations and not examples and text[:1].islower():
            collocations[-1] = glue(collocations[-1], text)
        elif examples and not re.match(r"[A-Z]", text) and re.search(r"[/ ]", text) and not re.search(r"[.!?]$", text):
            collocations.append(text)
        elif examples and text[:1].islower():
            examples[-1] = glue(examples[-1], text)
        else:
            examples.append(text)
    tidy = lambda t: re.sub(r"(\w)- (?=\w)", r"\1-", re.sub(r"\s+", " ", t)).strip()  # noqa: E731
    finish = lambda t: t if re.search(r"[.!?][\"”’)]?$", t) else t + "."  # noqa: E731
    return list(dict.fromkeys(tidy(c) for c in collocations)), list(dict.fromkeys(finish(tidy(e)) for e in examples))


def parse_page(page, unit: int, top: float, bottom: float):
    cols = COLUMNS[unit]
    chars = [c for c in page.chars if "SFUI" not in c["fontname"] and top <= c["top"] < bottom]
    lines: list[float] = []
    for e in sorted((e for e in page.edges if e["orientation"] == "h"), key=lambda e: e["top"]):
        if top - 5 <= e["top"] <= bottom + 5 and e["x0"] <= cols[0] + 12:
            if not lines or e["top"] - lines[-1] > 4:
                lines.append(e["top"])
    for y0, y1 in zip(lines, lines[1:]):
        row = [c for c in chars if y0 - 1 <= (c["top"] + c["bottom"]) / 2 < y1]
        if not row:
            continue
        flat = re.sub(r"\s", "", "".join(c["text"] for c in sorted(row, key=lambda c: (round(c["top"]), c["x0"]))))
        if m := re.search(r"UNIT(\d)-CHAPTER(\d)", flat):
            yield "chapter", int(m[2]), None
            continue
        if "EnglishMeaning" in flat:
            continue
        # Taşan satırlarda örnek cümleler sütun sınırının soluna kayabiliyor
        bullets = [c["x0"] for c in row if is_bullet(c) and c["x0"] > cols[4]]
        edges = [*cols[:6], min([cols[6], *[b - 1 for b in bullets]])]
        cells = []
        for i in range(7):
            right = edges[i + 1] if i < 6 else 760
            if i == 5:
                right = edges[6]
            cells.append(text_lines([c for c in row if edges[i] <= c["x0"] < right]))
        yield "row", None, cells


def make_entry(level: str, unit: int | None, term: str, pos: str, definition: str, synonyms: list[str],
               antonyms: list[str], forms: str, usage: list[tuple[str, bool, bool]], translations: dict) -> dict:
    if term not in translations:
        raise SystemExit(f"Türkçe karşılığı eksik: {term!r} ({level}, ünite {unit})")
    slug = re.sub(r"[^a-z0-9]+", "-", re.sub(r"\(.*?\)", "", term).lower()).strip("-")
    word_forms = [
        {"form": form.strip(), "pos": p}
        for form, tags in re.findall(r"([A-Za-z][A-Za-z -]*?)\s*\(([a-z/, .]+)\)", forms)
        for p in re.split(r"[/, .]+", tags) if p
    ]
    collocations, examples = parse_usage(usage)
    return {
        "id": f"{level.lower()}-{f'u{unit}' if unit else 'ek'}-{slug}", "term": term, "pos": parse_pos(pos),
        "definition_en": definition.replace("\u200b", ""), "meaning_tr": translations[term],
        "synonyms": split_terms(synonyms), "antonyms": split_terms(antonyms),
        "word_forms": word_forms, "collocations": collocations, "examples": examples,
    }


def word_list(level: str, unit: int | None, chapter: int | None, chapter_title: str = "") -> dict:
    title = f"Unit {unit}: {TITLES[level][unit]}, Chapter {chapter}" if unit else "Additional Words"
    return {
        "id": f"{level.lower()}-u{unit}-c{chapter}" if unit else f"{level.lower()}-ek", "title": title,
        "level": level, "week_id": f"{level.lower()}-w{WEEKS[level][(unit, chapter)]}", "unit": unit,
        "unit_title": TITLES[level][unit] if unit else "Additional Words", "chapter": chapter,
        "chapter_title": chapter_title, "words": [],
    }


def convert_b1(path: Path, translations: dict) -> list[dict]:
    lists: dict = {}
    chapter, raw = 0, []
    with pdfplumber.open(path) as pdf:
        for page_index, unit, top, bottom in SPANS:
            for kind, value, cells in parse_page(pdf.pages[page_index], unit, top, bottom):
                if kind == "chapter":
                    chapter = value
                elif join(cells[0]):
                    raw.append([unit, chapter, cells])
                elif raw:  # sayfa sonunda bölünen satırın devamı
                    raw[-1][2][6] += cells[6]
    for unit, ch, c in raw:
        target = lists.setdefault((unit, ch), word_list("B1", unit, ch))
        target["words"].append(make_entry(
            "B1", unit, join(c[0]), join(c[1]), join(c[2]), [t for t, *_ in c[3]], [t for t, *_ in c[4]],
            join(c[5]), c[6], translations))
    return list(lists.values())


def convert_b2(path: Path, translations: dict) -> list[dict]:
    lists: list[dict] = []
    for table in docx.Document(str(path)).tables:
        if "UNIT" not in table.rows[0].cells[0].text:
            lists.append(word_list("B2", None, None))
        for row in table.rows:
            cells = row.cells
            head = cells[0].text.strip()
            if m := re.match(r"UNIT (\d) \(.*?\)\s*[-–]\s*CHAPTER (\d) \((.+)\)", head):
                lists.append(word_list("B2", int(m[1]), int(m[2]), m[3]))
                continue
            if head == "Word" or not head:
                continue
            usage = []
            for p in cells[6].paragraphs:
                if text := p.text.strip():
                    bullet = p._p.pPr is not None and p._p.pPr.numPr is not None
                    usage.append((text, all(r.bold for r in p.runs if r.text.strip()), bullet))
            text = [" ".join(c.text.split()) for c in cells]
            rows = [[x.strip() for x in cells[i].text.split("\n") if x.strip()] for i in (3, 4)]
            lists[-1]["words"].append(make_entry(
                "B2", lists[-1]["unit"], text[0], text[1], text[2], *rows, text[5], usage, translations))
    return lists


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for level, name, convert in (("B1", "b1-word-list.pdf", convert_b1), ("B2", "b2-word-list.docx", convert_b2)):
        path = SOURCES / name
        if not path.exists():
            print(f"Atlandı, kaynak yok: {path.relative_to(ROOT)}", file=sys.stderr)
            continue
        translations = json.loads((TRANSLATIONS / f"{level.lower()}-tr.json").read_text("utf-8"))
        lists = convert(path, translations)
        terms = {w["term"] for entry in lists for w in entry["words"]}
        if unused := set(translations) - terms:
            print("Listede bulunamayan çeviriler:", sorted(unused), file=sys.stderr)
        out = OUT / f"{level.lower()}-words.json"
        bundle = {"schema_version": 1, "source": f"BAU 2026-2027 {level} Word List (yerel, dağıtılmaz)",
                  "word_lists": lists}
        out.write_text(json.dumps(bundle, ensure_ascii=False, indent=1), "utf-8")
        print(f"{level}: {sum(len(x['words']) for x in lists)} kelime, {len(lists)} liste -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
