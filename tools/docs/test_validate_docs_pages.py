#!/usr/bin/env python3
"""Fixture tests for validate_docs_pages.py (VF-019): one fixture per rule."""
import importlib.util
from pathlib import Path
import tempfile
import unittest


MODULE_PATH = Path(__file__).with_name("validate_docs_pages.py")
SPEC = importlib.util.spec_from_file_location("validate_docs_pages", MODULE_PATH)
assert SPEC and SPEC.loader
validator = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(validator)

SIDEBAR = "module.exports = { docsSidebar: ['guide/index', 'guide/second'] };\n"
GOOD = "# Title\n\nThis page is complete.\n"


def build(root: Path, en: dict[str, str], es: dict[str, str], sidebar: str = SIDEBAR) -> None:
    (root / "docs").mkdir(parents=True, exist_ok=True)
    (root / "docs/sidebars.js").write_text(sidebar)
    for base, pages in ((validator.EN_DIR, en), (validator.ES_DIR, es)):
        for relative, text in pages.items():
            path = root / base / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)


class DocsPageValidatorTests(unittest.TestCase):
    def run_validator(self, en: dict[str, str], es: dict[str, str] | None = None, sidebar: str = SIDEBAR) -> list[str]:
        """Without `es` every page has a Spanish twin that repeats it, and only the errors of the English pages are returned."""
        with tempfile.TemporaryDirectory() as directory:
            build(Path(directory), en, en if es is None else es, sidebar)
            errors = validator.validate(Path(directory))
            return errors if es is not None else [error for error in errors if not error.startswith("es:")]

    def test_clean_pair_passes(self) -> None:
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD}
        self.assertEqual(self.run_validator(pages, pages), [])

    # Rule 1: the last non-empty line must end the page.

    def test_page_that_stops_mid_sentence_fails(self) -> None:
        errors = self.run_validator({"guide/index.md": "# Title\n\nCurrent six profiles are\n", "guide/second.md": GOOD})
        self.assertEqual(len(errors), 1)
        self.assertIn("guide/index.md", errors[0])
        self.assertIn("mid-sentence", errors[0])

    def test_spanish_page_is_checked_too(self) -> None:
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD}
        errors = self.run_validator(pages, {**pages, "guide/second.md": "# Titulo\n\nLos seis perfiles actuales\n"})
        self.assertEqual(len(errors), 1)
        self.assertIn("es:guide/second.md", errors[0])

    def test_endings_the_spec_accepts(self) -> None:
        endings = {
            "sentence": "Done.",
            "question": "Ready?",
            "sentence in parentheses": "(See the page.)",
            "sentence in bold": "**Done.**",
            "sentence in quotes": "He said “done.”",
            "sentence ending in code": "Run `bun test`.",
            "table row": "| a | b |",
            "list item": "- [Next page](./next.md)",
            "numbered list item": "3. Press Run",
            "closing code fence": "```bash\nbun test\n```",
            "admonition end": ":::note\nRead this.\n:::",
            "image": "![The Build button](./build.png)",
            "image with a title": '![The Build button](./build.png "Build")',
        }
        for name, ending in endings.items():
            with self.subTest(name):
                self.assertEqual(self.run_validator({"guide/index.md": f"# Title\n\n{ending}\n", "guide/second.md": GOOD}), [])

    def test_endings_the_spec_rejects(self) -> None:
        endings = {
            "link without a full stop": "Read [AI and privacy](./ai-privacy.md)",
            "word": "before",
            "heading": "## Next steps",
            "thematic break": "---",
            "colon": "The steps are:",
            "open code fence": "```bash\nbun test",
            "header of a table with no row": "| Board | Flash |\n|---|---|",
            "image without a closing parenthesis": "![The Build button](./build.png",
        }
        for name, ending in endings.items():
            with self.subTest(name):
                errors = self.run_validator({"guide/index.md": f"# Title\n\nIntro.\n\n{ending}\n", "guide/second.md": GOOD})
                self.assertEqual(len(errors), 1, errors)

    def test_empty_page_fails(self) -> None:
        errors = self.run_validator({"guide/index.md": "\n\n", "guide/second.md": GOOD})
        self.assertEqual(len(errors), 1)
        self.assertIn("empty", errors[0])

    # Rule 2: every page is in the sidebar, or shows it and is reached by links from a page that is.

    def test_page_missing_from_sidebar_fails(self) -> None:
        errors = self.run_validator({"guide/index.md": GOOD, "guide/second.md": GOOD, "guide/orphan.md": GOOD})
        self.assertEqual(len(errors), 1)
        self.assertIn("guide/orphan", errors[0])
        self.assertIn("sidebar", errors[0])

    def test_page_that_only_a_comment_of_the_sidebar_names_fails(self) -> None:
        sidebar = "module.exports = { docsSidebar: [\n  'guide/index',\n  // 'guide/orphan',\n  /* 'guide/second' */\n] };\n"
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD, "guide/orphan.md": GOOD}
        errors = self.run_validator(pages, sidebar=sidebar)
        self.assertEqual(sorted(error.split(":")[0] for error in errors), ["guide/orphan.md", "guide/second.md"])

    def test_front_matter_id_names_the_sidebar_entry(self) -> None:
        pages = {"guide/index.md": GOOD, "guide/second.md": "---\nid: renamed\n---\n\nComplete.\n"}
        errors = self.run_validator(pages, pages, sidebar="x = ['guide/index', 'guide/renamed'];")
        self.assertEqual(errors, [])

    OUTSIDE = "---\ndisplayed_sidebar: docsSidebar\n---\n\n# Outside\n\nReached by links.\n"

    def test_a_page_outside_the_sidebar_shows_it_and_is_reached_by_links_from_a_listed_page(self) -> None:
        # index (listed) leads to a module in a table, the module to a lesson with an anchor, a folder up
        pages = {
            "guide/index.md": "# Title\n\n| Module |\n| --- |\n| [One](./modules/one.md) |\n",
            "guide/second.md": GOOD,
            "guide/modules/one.md": f"{self.OUTSIDE}\n[Lesson](../lessons/a.md#facts).\n",
            "guide/lessons/a.md": self.OUTSIDE,
        }
        self.assertEqual(self.run_validator(pages, pages), [])

    def test_a_page_outside_the_sidebar_that_does_not_show_it_fails(self) -> None:
        pages = {"guide/index.md": "# Title\n\n[Orphan](./orphan.md).\n", "guide/second.md": GOOD, "guide/orphan.md": GOOD}
        errors = self.run_validator(pages)
        self.assertEqual(len(errors), 1, errors)
        self.assertIn("displayed_sidebar", errors[0])

    def test_a_page_outside_the_sidebar_that_no_listed_page_leads_to_fails(self) -> None:
        pages = {
            # a link inside code is not a link
            "guide/index.md": "# Title\n\n```md\n[Quoted](./a.md)\n```\n\nWrite `[Quoted](./a.md)`.\n",
            "guide/second.md": GOOD,
            # two pages that only link each other are an island
            "guide/a.md": f"{self.OUTSIDE}\n[B](./b.md).\n",
            "guide/b.md": f"{self.OUTSIDE}\n[A](./a.md).\n",
        }
        errors = self.run_validator(pages)
        self.assertEqual(sorted(error.split(":")[0] for error in errors), ["guide/a.md", "guide/b.md"])
        self.assertIn("no page of the sidebar leads to it", errors[0])

    def test_each_language_must_lead_to_the_page_by_its_own_links(self) -> None:
        en = {"guide/index.md": "# Title\n\n[Out](./out.md).\n", "guide/second.md": GOOD, "guide/out.md": self.OUTSIDE}
        errors = self.run_validator(en, {**en, "guide/index.md": GOOD})
        self.assertEqual([error.split(": ")[0] for error in errors], ["es:guide/out.md"])

    def test_an_unlisted_page_fails_even_when_it_is_in_the_sidebar(self) -> None:
        # every spelling that YAML reads as true
        for value in ("true", "True", "TRUE", "true # for now"):
            with self.subTest(value):
                pages = {"guide/index.md": GOOD, "guide/second.md": f"---\nunlisted: {value}\n---\n\nHidden from search engines.\n"}
                errors = self.run_validator(pages)
                self.assertEqual(len(errors), 1, errors)
                self.assertIn("unlisted", errors[0])

    def test_a_link_inside_a_comment_leads_nowhere(self) -> None:
        for comment in ("{/* [Out](./out.md) */}", "{/* a note\n[Out](./out.md)\n*/}", "<!-- [Out](./out.md) -->"):
            with self.subTest(comment):
                pages = {"guide/index.md": f"# Title\n\n{comment}\n\nDone.\n", "guide/second.md": GOOD, "guide/out.md": self.OUTSIDE}
                errors = self.run_validator(pages)
                self.assertEqual([error.split(":")[0] for error in errors], ["guide/out.md"])

    # Rule 3: English and Spanish pairs have the same shape.

    def test_heading_structure_difference_fails(self) -> None:
        en = {"guide/index.md": "# A\n\n## B\n\nText.\n\n## C\n\nText.\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "# A\n\n## B\n\nTexto.\n\n### C\n\nTexto.\n", "guide/second.md": GOOD}
        errors = self.run_validator(en, es)
        self.assertEqual(len(errors), 1)
        self.assertIn("heading structure", errors[0])

    def test_headings_inside_code_blocks_do_not_count(self) -> None:
        en = {"guide/index.md": "# A\n\n```sh\n# a comment\n```\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "# A\n\n```sh\n# un comentario\n# otro\n```\n", "guide/second.md": GOOD}
        self.assertEqual(self.run_validator(en, es), [])

    def test_code_block_count_difference_fails(self) -> None:
        en = {"guide/index.md": "# A\n\n```sh\nls\n```\n\nText.\n\n```sh\npwd\n```\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "# A\n\n```sh\nls\n```\n\nTexto.\n", "guide/second.md": GOOD}
        errors = self.run_validator(en, es)
        self.assertEqual(len(errors), 1)
        self.assertIn("code blocks", errors[0])

    def test_front_matter_is_not_read_as_headings(self) -> None:
        en = {"guide/index.md": "---\ntitle: A\n# a yaml comment\n---\n\n# A\n\nText.\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "---\ntitle: A\n---\n\n# A\n\nTexto.\n", "guide/second.md": GOOD}
        self.assertEqual(self.run_validator(en, es), [])

    # Rule 4 (DOC-016): a page exists in both languages, or it is a draft.

    def test_english_page_without_a_spanish_twin_fails(self) -> None:
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD}
        errors = self.run_validator(pages, {"guide/index.md": GOOD})
        self.assertEqual(len(errors), 1)
        self.assertIn("guide/second.md", errors[0])
        self.assertIn("no Spanish page", errors[0])

    def test_spanish_page_without_an_english_twin_fails(self) -> None:
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD}
        errors = self.run_validator({"guide/index.md": GOOD}, pages)
        self.assertEqual(len(errors), 1)
        self.assertIn("es:guide/second.md", errors[0])
        self.assertIn("no English page", errors[0])

    def test_a_draft_may_exist_in_one_language(self) -> None:
        draft = "---\ndraft: true\n---\n\nNot published yet.\n"
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD}
        self.assertEqual(self.run_validator({**pages, "guide/draft.md": draft}, pages), [])

    def test_a_page_outside_the_sidebar_is_published_so_it_needs_both_languages(self) -> None:
        pages = {"guide/index.md": "# Title\n\n[Old](./old.md).\n", "guide/second.md": GOOD}
        errors = self.run_validator({**pages, "guide/old.md": self.OUTSIDE}, pages)
        self.assertEqual(len(errors), 1)
        self.assertIn("guide/old.md", errors[0])

    # Rule 3, continued: a pair is one page.

    def test_a_pair_has_one_address_and_one_listing(self) -> None:
        for key, english, spanish in (("slug", "/a", "/b"), ("id", "one", "two"), ("draft", "true", "false"), ("displayed_sidebar", "docsSidebar", "other")):
            with self.subTest(key):
                en = {"guide/index.md": f"---\n{key}: {english}\n---\n\nComplete.\n", "guide/second.md": GOOD}
                es = {"guide/index.md": f"---\n{key}: {spanish}\n---\n\nCompleta.\n", "guide/second.md": GOOD}
                errors = [error for error in self.run_validator(en, es, sidebar="x = ['guide/index', 'guide/one', 'guide/two', 'guide/second'];") if key in error]
                self.assertEqual(len(errors), 1, errors)

    def test_table_and_admonition_counts_must_match(self) -> None:
        table = "| A | B |\n| - | - |\n| 1 | 2 |\n"
        note = ":::note\nRead this.\n:::\n"
        en = {"guide/index.md": f"# A\n\n{table}\n{note}\nDone.\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "# A\n\nHecho.\n", "guide/second.md": GOOD}
        errors = self.run_validator(en, es)
        self.assertEqual(sorted(error.split(":")[1].strip().split(" differs")[0] for error in errors), ["number of admonitions", "number of tables"])

    def test_a_table_inside_a_code_block_is_not_a_table(self) -> None:
        en = {"guide/index.md": "# A\n\n```text\n| A | B |\n```\n", "guide/second.md": GOOD}
        es = {"guide/index.md": "# A\n\n```text\n| A | B |\n| C | D |\n```\n", "guide/second.md": GOOD}
        self.assertEqual(self.run_validator(en, es), [])

    def test_a_spanish_page_that_repeats_the_english_prose_is_not_translated(self) -> None:
        sentences = "\n\n".join(f"This is the sentence number {number} of the page." for number in range(6))
        page = f"# Title\n\n{sentences}\n"
        translated = "# Titulo\n\n" + "\n\n".join(f"Esta es la oracion numero {number} de la pagina." for number in range(6)) + "\n"
        self.assertEqual(self.run_validator({"guide/index.md": page, "guide/second.md": GOOD}, {"guide/index.md": translated, "guide/second.md": GOOD}), [])
        errors = self.run_validator({"guide/index.md": page, "guide/second.md": GOOD}, {"guide/index.md": page, "guide/second.md": GOOD})
        self.assertEqual(len(errors), 1)
        self.assertIn("translate it", errors[0])

    # Rule 6 (DOC-001): a published page speaks to its reader, not to whoever wrote it.

    def test_pages_that_address_their_author_fail(self) -> None:
        # the sentences of the pages that said so before DOC-001 was closed, in both languages
        notes = {
            "a section that is a rule for the writer": "## Why this matters for docs\n\nKeep claims anchored.",
            "what a page may claim": "## What this page should and should not claim\n\nNothing.",
            "an instruction about claims": "When documentation talks about memory safety, claims should be anchored to the header.",
            "a page that says what it is safe ground for": "This page is safe ground for the compiler input path.",
            "a page that tells the writer what to avoid": "Do not invent a second undocumented memory model in prose.",
            "a note to the writer": "Note to the author: add the real numbers.",
            "an unfinished marker": "The limit is TODO for now.",
            "the same in Spanish": "Cuando la documentación habla de la memoria, las afirmaciones deben apoyarse en el encabezado.",
        }
        for name, note in notes.items():
            with self.subTest(name):
                errors = self.run_validator({"guide/index.md": f"# Title\n\nIntro.\n\n{note}\n\nDone.\n", "guide/second.md": GOOD})
                self.assertEqual(len(errors), 1, errors)
                self.assertIn("guide/index.md", errors[0])
                self.assertIn("author", errors[0])

    def test_pages_that_speak_to_their_reader_pass(self) -> None:
        text = (
            "# Title\n\n"
            "When the scan ends, the outputs are written. Do not wire a relay to 24 V on this board.\n\n"
            "```text\nTODO is only a word in this listing\n```\n\n"
            "The page `TODO` of the tracker is a name, and Todo el mundo lo sabe.\n"
        )
        self.assertEqual(self.run_validator({"guide/index.md": text, "guide/second.md": GOOD}), [])

    def test_a_contributor_page_may_speak_to_its_writers(self) -> None:
        page = "# Writing pages\n\nWhen documentation talks about a board, claims should be anchored to the manifest.\n"
        pages = {"guide/index.md": GOOD, "guide/second.md": GOOD, "contributing/index.md": page}
        sidebar = "module.exports = { docsSidebar: ['guide/index', 'guide/second', 'contributing/index'] };\n"
        self.assertEqual(self.run_validator(pages, pages, sidebar=sidebar), [])


if __name__ == "__main__":
    unittest.main()
