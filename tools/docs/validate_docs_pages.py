#!/usr/bin/env python3
"""Docs page checks (VF-019, DOC-016). Fails on:

1. a page whose last non-empty line is not a complete sentence, table row, list item,
   closing code fence, image or admonition end (a page cut off mid-sentence, or in the
   header of a table, or inside an open code block);
2. a page that a reader cannot find: one that is neither in docs/sidebars.js (a name that only a comment mentions is not
   listed) nor shown beside it (front matter `displayed_sidebar`) and reached by links from a page of the sidebar, or one
   that hides from search engines with `unlisted: true`; `draft: true` opts out;
3. an English and Spanish pair whose heading levels, number of code blocks, tables or admonitions
   differ, or whose `id`, `slug`, `draft` or `displayed_sidebar` differ;
4. a page that exists in one language only (DOC-016: a page is published when both are complete;
   front matter `draft: true` keeps a page out of the published site and so out of this rule);
5. a Spanish page that repeats the English prose instead of translating it;
6. a page that speaks to the person who writes it (DOC-001): a section that is a rule for the writer, a sentence
   that tells the writer what a page may claim, a note to the author, or an unfinished marker. The pages under
   `contributing/` are for contributors and are exempt.

    python3 tools/docs/validate_docs_pages.py [--root <repository root>]
"""
from __future__ import annotations

import argparse
from pathlib import Path
import posixpath
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
EN_DIR = "docs/docs"
ES_DIR = "docs/i18n/es/docusaurus-plugin-content-docs/current"
SIDEBAR = "docs/sidebars.js"

FENCE = re.compile(r"^\s*(`{3,}|~{3,})")
HEADING = re.compile(r"^(#{1,6})\s+\S")
LIST_ITEM = re.compile(r"^\s*([-*+]|\d+[.)])\s+\S")
IMAGE = re.compile(r"^!\[[^\]]*\]\([^)\s]+(\s+\"[^\"]*\")?\)$")
TABLE_RULE = re.compile(r"^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$")
CLOSERS = "\"')]}*_`”’»"


def pages(root: Path, base: str) -> dict[str, Path]:
    # Docusaurus skips files and folders that start with an underscore.
    return {
        path.relative_to(root / base).as_posix(): path
        for path in sorted((root / base).rglob("*"))
        if path.suffix in {".md", ".mdx"}
        and not any(part.startswith("_") for part in path.relative_to(root / base).parts)
    }


def split_front_matter(text: str) -> tuple[dict[str, str], list[str]]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, lines
    for end in range(1, len(lines)):
        if lines[end].strip() == "---":
            meta = {}
            for line in lines[1:end]:
                key, separator, value = line.partition(":")
                if separator:
                    meta[key.strip()] = value.strip()
            return meta, lines[end + 1 :]
    return {}, lines


def scan(lines: list[str]) -> tuple[list[int], int, bool]:
    """Heading levels outside code, number of code blocks, and whether a block is still open at the end."""
    levels: list[int] = []
    blocks = 0
    fence = ""
    for line in lines:
        marker = FENCE.match(line)
        if fence:
            if marker and marker.group(1)[0] == fence[0] and len(marker.group(1)) >= len(fence):
                fence = ""
        elif marker:
            fence = marker.group(1)
            blocks += 1
        elif heading := HEADING.match(line):
            levels.append(len(heading.group(1)))
    return levels, blocks, bool(fence)


def ending_error(text: str) -> str | None:
    lines = text.splitlines()
    non_empty = [line.strip() for line in lines if line.strip()]
    if not non_empty:
        return "page is empty"
    last = non_empty[-1]
    if scan(lines)[2]:
        return f'ends inside a code block, at "{last[-60:]}"'
    if FENCE.match(last) or last == ":::":
        return None
    if IMAGE.match(last):
        return None
    if last.startswith("|") and last.endswith("|") and TABLE_RULE.match(last):
        return f'ends in the header of a table, with no row after it: "{last[-60:]}"'
    if (last.startswith("|") and last.endswith("|")) or LIST_ITEM.match(last):
        return None
    if last.rstrip(CLOSERS)[-1:] in {".", "!", "?", "…"} and not HEADING.match(last):
        return None
    return f'ends mid-sentence (the last line is not a complete sentence, table row, list item, code fence or admonition end): "{last[-60:]}"'


def check_endings(root: Path) -> list[str]:
    errors = []
    for prefix, base in (("", EN_DIR), ("es:", ES_DIR)):
        for name, path in pages(root, base).items():
            if message := ending_error(path.read_text()):
                errors.append(f"{prefix}{name}: {message}")
    return errors


def without_comments(source: str) -> str:
    """The script with its // and /* */ comments removed, strings left alone, so a name that only a comment mentions is not listed."""
    out: list[str] = []
    index = 0
    while index < len(source):
        pair = source[index : index + 2]
        char = source[index]
        if char in {"'", '"', "`"}:
            end = index + 1
            while end < len(source) and source[end] != char:
                end += 2 if source[end] == "\\" else 1
            out.append(source[index : end + 1])
            index = end + 1
        elif pair == "//":
            index = source.find("\n", index)
            index = len(source) if index < 0 else index
        elif pair == "/*":
            end = source.find("*/", index + 2)
            index = len(source) if end < 0 else end + 2
        else:
            out.append(char)
            index += 1
    return "".join(out)


PAGE_LINK = re.compile(r"\]\(([^)\s#:]+\.mdx?)[#)\s]")


def linked_pages(name: str, lines: list[str]) -> set[str]:
    """The pages that a page links by their file (`[text](../folder/page.md#heading)`), outside code and comments.

    ponytail: a link written as an address (`/docs/...`) or in JSX is not followed; resolve slugs here if a page is reached only so.
    """
    prose: list[str] = []
    fence = ""
    for line in lines:
        marker = FENCE.match(line)
        if fence:
            if marker and marker.group(1)[0] == fence[0] and len(marker.group(1)) >= len(fence):
                fence = ""
        elif marker:
            fence = marker.group(1)
        else:
            prose.append(re.sub(r"`[^`]*`", "", line))
    shown = re.sub(r"\{/\*.*?\*/\}|<!--.*?-->", "", "\n".join(prose), flags=re.DOTALL)
    return {posixpath.normpath(posixpath.join(posixpath.dirname(name), target)) for target in PAGE_LINK.findall(shown)}


def check_sidebar(root: Path) -> list[str]:
    # ponytail: reads every quoted string of sidebars.js as a doc id, so it cannot follow autogenerated
    # sidebars or ids built in code; switch to `node -e` on the evaluated sidebar if sidebars.js grows logic.
    listed = set(re.findall(r"""['"]([A-Za-z0-9_./-]+)['"]""", without_comments((root / SIDEBAR).read_text())))
    errors = []
    for prefix, base in (("", EN_DIR), ("es:", ES_DIR)):
        read = {name: split_front_matter(path.read_text()) for name, path in pages(root, base).items()}
        published = {name: page for name, page in read.items() if page[0].get("draft") != "true"}
        outside: dict[str, str] = {}
        for name, (meta, _) in published.items():
            if re.match(r"true\b", meta.get("unlisted", ""), re.IGNORECASE):  # YAML reads True and TRUE as true
                errors.append(f"{prefix}{name}: `unlisted: true` hides the page from search engines and shows a warning: remove it")
            folder = Path(name).parent.as_posix()
            doc_id = meta.get("id") or Path(name).stem
            full_id = doc_id if folder == "." else f"{folder}/{doc_id}"
            if full_id not in listed:
                outside[name] = full_id
        to_read = [name for name in published if name not in outside]
        reached = set(to_read)
        while to_read:
            name = to_read.pop()
            for target in linked_pages(name, published[name][1]) - reached:
                if target in published:
                    reached.add(target)
                    to_read.append(target)
        for name, full_id in outside.items():
            if not published[name][0].get("displayed_sidebar"):
                errors.append(
                    f"{prefix}{name}: is not in the sidebar (add '{full_id}' to {SIDEBAR}, or set `displayed_sidebar: docsSidebar` "
                    "and link the page from one that is)"
                )
            elif name not in reached:
                errors.append(f"{prefix}{name}: is not in the sidebar and no page of the sidebar leads to it by links")
    return errors


def check_parity(root: Path) -> list[str]:
    spanish = pages(root, ES_DIR)
    errors = []
    for name, path in pages(root, EN_DIR).items():
        if name not in spanish:
            continue  # not a pair: check_twins says so
        en_levels, en_blocks, _ = scan(split_front_matter(path.read_text())[1])
        es_levels, es_blocks, _ = scan(split_front_matter(spanish[name].read_text())[1])
        if en_levels != es_levels:
            errors.append(f"{name}: heading structure differs, EN {en_levels} and ES {es_levels}")
        if en_blocks != es_blocks:
            errors.append(f"{name}: number of code blocks differs, EN {en_blocks} and ES {es_blocks}")
    return errors


def is_draft(path: Path) -> bool:
    return split_front_matter(path.read_text())[0].get("draft") == "true"


def check_twins(root: Path) -> list[str]:
    """DOC-016: a page that exists in one language only is published half-finished, unless it is a draft."""
    english = pages(root, EN_DIR)
    spanish = pages(root, ES_DIR)
    errors = []
    for name, path in english.items():
        if name not in spanish and not is_draft(path):
            errors.append(
                f"{name}: has no Spanish page (write {ES_DIR}/{name}, or set `draft: true` so that the page is not published)"
            )
    for name, path in spanish.items():
        if name not in english and not is_draft(path):
            errors.append(
                f"es:{name}: has no English page (write {EN_DIR}/{name}, or set `draft: true` so that the page is not published)"
            )
    return errors


def page_features(lines: list[str]) -> tuple[int, int]:
    """Number of tables and of admonitions outside code blocks."""
    tables = admonitions = 0
    fence = ""
    in_table = False
    for line in lines:
        marker = FENCE.match(line)
        if fence:
            if marker and marker.group(1)[0] == fence[0] and len(marker.group(1)) >= len(fence):
                fence = ""
            continue
        if marker:
            fence = marker.group(1)
            in_table = False
            continue
        if re.match(r":::\s*\w", line):
            admonitions += 1
        if line.lstrip().startswith("|"):
            if not in_table:
                tables += 1
            in_table = True
        else:
            in_table = False
    return tables, admonitions


def prose_lines(lines: list[str]) -> list[str]:
    """The sentences of a page: no code, tables, generated-block markers or admonition fences."""
    out: list[str] = []
    fence = ""
    for line in lines:
        marker = FENCE.match(line)
        if fence:
            if marker and marker.group(1)[0] == fence[0] and len(marker.group(1)) >= len(fence):
                fence = ""
            continue
        if marker:
            fence = marker.group(1)
            continue
        text = line.strip()
        if not text or text.startswith(("|", "{/*", ":::", "import ")):
            continue
        text = re.sub(r"`[^`]*`", "", text)
        text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
        out.append(text)
    return out


UNTRANSLATED_SHARE = 0.5
UNTRANSLATED_MIN_LINES = 5


def check_pair_metadata(root: Path) -> list[str]:
    """DOC-016: the two halves of a pair are one page: same address, same listing, same shape, translated."""
    spanish = pages(root, ES_DIR)
    errors = []
    for name, path in pages(root, EN_DIR).items():
        if name not in spanish:
            continue
        en_meta, en_lines = split_front_matter(path.read_text())
        es_meta, es_lines = split_front_matter(spanish[name].read_text())
        stem = Path(name).stem
        for key, fallback in (("id", stem), ("slug", None), ("draft", None), ("displayed_sidebar", None)):
            en_value = en_meta.get(key, fallback)
            es_value = es_meta.get(key, fallback)
            if en_value != es_value:
                errors.append(f"{name}: front matter `{key}` differs, EN {en_value!r} and ES {es_value!r}")
        en_tables, en_admonitions = page_features(en_lines)
        es_tables, es_admonitions = page_features(es_lines)
        if en_tables != es_tables:
            errors.append(f"{name}: number of tables differs, EN {en_tables} and ES {es_tables}")
        if en_admonitions != es_admonitions:
            errors.append(f"{name}: number of admonitions differs, EN {en_admonitions} and ES {es_admonitions}")
        english_prose = prose_lines(en_lines)
        spanish_prose = set(prose_lines(es_lines))
        long_lines = [line for line in english_prose if len(line.split()) >= 4]
        repeated = [line for line in long_lines if line in spanish_prose]
        if len(long_lines) >= UNTRANSLATED_MIN_LINES and len(repeated) / len(long_lines) > UNTRANSLATED_SHARE:
            errors.append(
                f"{name}: the Spanish page repeats {len(repeated)} of {len(long_lines)} English sentences: translate it"
            )
    return errors


# Rule 6 (DOC-001). The lines that the pages of the first drafts carried ("What this page should and should not
# claim", "Why this matters for docs", "Do not invent a second undocumented memory model in prose") and the markers
# of a page that is not finished, in both languages. A line of a code block, a table, a link target or an inline
# code span is not read (prose_lines).
ADDRESSED_TO_THE_AUTHOR = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"^#{1,6}\s+.*\b(why this matters for docs|documentation rules?|what this page should|rules? for (docs|documentation|authors?|writers?)|notes? for (authors?|writers?))\b",
        r"\b(when|if) (the )?(docs|documentation|a page|this page) (make|makes|talk|talks|claim|claims|describe|describes)\b",
        r"\bthis page (should|must|is safe ground)\b",
        r"\b(docs|documentation|pages|authors?|writers?) (should|must) (not )?(claim|state|say|anchor|be anchored|cite)\b",
        r"\bdo not (invent|pretend|document an aspirational)\b",
        r"\bnote to (the )?(author|writer|editor)\b",
        r"^#{1,6}\s+.*\b(por qué importa para la documentación|reglas? de (la )?documentación|notas? para (los )?(autores|redactores))\b",
        r"\bcuando (la )?documentaci[oó]n (hace|habla|afirma|describe)\b",
        r"\besta página (debe|debería|no debe|no debería)\b",
        r"\bno invente\b",
        r"\bnota para (el|la) (autor|autora|redactor|redactora)\b",
    )
) + (re.compile(r"\b(TODO|FIXME|TBD)\b"),)
CONTRIBUTOR_PAGES = "contributing/"


def check_author_notes(root: Path) -> list[str]:
    errors = []
    for prefix, base in (("", EN_DIR), ("es:", ES_DIR)):
        for name, path in pages(root, base).items():
            if name.startswith(CONTRIBUTOR_PAGES):
                continue
            for line in prose_lines(split_front_matter(path.read_text())[1]):
                if any(rule.search(line) for rule in ADDRESSED_TO_THE_AUTHOR):
                    errors.append(
                        f'{prefix}{name}: speaks to its author, not to its reader (DOC-001): "{line[:80]}" '
                        "(say it to the reader, or move it to the contributor pages)"
                    )
                    break
    return errors


def validate(root: Path = ROOT) -> list[str]:
    return (
        check_endings(root)
        + check_sidebar(root)
        + check_twins(root)
        + check_parity(root)
        + check_pair_metadata(root)
        + check_author_notes(root)
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--root", type=Path, default=ROOT, help="repository root to validate (default: this repository)")
    root = parser.parse_args().root.resolve()
    errors = validate(root)
    for error in errors:
        print(f"ERROR: {error}")
    if errors:
        return 1
    print(
        f"Validated page endings, notes to the author, sidebar membership, EN/ES pairs and shape for "
        f"{len(pages(root, EN_DIR))} English and {len(pages(root, ES_DIR))} Spanish pages"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
