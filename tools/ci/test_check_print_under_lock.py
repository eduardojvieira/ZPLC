#!/usr/bin/env python3
"""Tests of tools/ci/check_print_under_lock.py: the rule on synthetic sources and the repository."""
from __future__ import annotations

import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("check_print_under_lock", ROOT / "tools/ci/check_print_under_lock.py")
assert spec and spec.loader
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class RuleTests(unittest.TestCase):
    def findings(self, source: str) -> list[str]:
        return checker.check_text(source)

    def test_a_print_without_a_lock_is_allowed(self) -> None:
        self.assertEqual([], self.findings("void f(void) { shell_print(sh, \"ok\"); }\n"))

    def test_a_print_between_lock_and_unlock_is_reported(self) -> None:
        found = self.findings(
            "void f(void) { if (zplc_sched_lock(5) != 0) { return; } shell_print(sh, \"x\"); sched_unlock_reported(sh); }\n"
        )
        self.assertEqual(1, len(found))
        self.assertIn("shell_print", found[0])

    def test_the_failure_branch_of_a_lock_is_not_locked(self) -> None:
        source = 'void f(void) { if (legacy_lock_take(sh) != 0) { shell_error(sh, "no"); return; } k_mutex_unlock(&l); }\n'
        self.assertEqual([], self.findings(source))

    def test_a_print_after_the_unlock_is_allowed(self) -> None:
        source = "void f(void) { if (zplc_sched_lock(5) != 0) { return; } k_mutex_unlock(&m); shell_print(sh, \"ok\"); }\n"
        self.assertEqual([], self.findings(source))

    def test_json_macros_count_as_prints(self) -> None:
        source = "void f(void) { if (legacy_lock_take(sh) != 0) return; JSON_UINT(sh, \"x\", 1, false); k_mutex_unlock(&l); }\n"
        found = self.findings(source)
        self.assertEqual(1, len(found))
        self.assertIn("JSON_UINT", found[0])

    def test_a_comment_or_string_does_not_count(self) -> None:
        source = 'void f(void) { /* shell_print(sh, "x"); */ const char *s = "zplc_sched_lock("; }\n'
        self.assertEqual([], self.findings(source))


class RepositoryTests(unittest.TestCase):
    def test_the_repository_has_no_print_with_the_scheduler_lock_held(self) -> None:
        self.assertEqual([], checker.check(ROOT))


if __name__ == "__main__":
    unittest.main()
