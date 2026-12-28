#!/usr/bin/env python3
"""Tests of tools/ci/check_print_under_lock.py: the probes of review 25, and the repository."""
from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("check_print_under_lock", ROOT / "tools/ci/check_print_under_lock.py")
assert spec and spec.loader
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

PROBES = {
    "direct print": 'void f(void) { if (zplc_sched_lock(5) != 0) { return; } shell_print(sh, "x"); zplc_sched_unlock(); }',
    "print in a function that is called": "static void show(void) { shell_print(sh, \"x\"); }\n"
    "void f(void) { if (zplc_sched_lock(5) != 0) { return; } show(); zplc_sched_unlock(); }",
    "print after an early return that unlocks": "void f(void) { if (zplc_sched_lock(5) != 0) { return; } "
    'if (json) { zplc_sched_unlock(); return; } shell_print(sh, "x"); zplc_sched_unlock(); }',
    "if (lock == 0)": 'void f(void) { if (zplc_sched_lock(5) == 0) { shell_print(sh, "x"); zplc_sched_unlock(); } }',
    "if (!lock)": 'void f(void) { if (!zplc_sched_lock(5)) { shell_print(sh, "x"); zplc_sched_unlock(); } }',
    "rc = lock; if (rc) return; print": "void f(void) { int rc; rc = zplc_sched_lock(5); if (rc != 0) { return; } "
    'shell_print(sh, "x"); zplc_sched_unlock(); }',
    "another mutex is given back in between": "void f(void) { if (zplc_sched_lock(5) != 0) { return; } "
    'k_mutex_unlock(&other); shell_print(sh, "x"); zplc_sched_unlock(); }',
    "k_mutex_lock on the runtime lock": "void f(void) { k_mutex_lock(&legacy_runtime_lock, K_FOREVER); "
    'shell_print(sh, "x"); k_mutex_unlock(&legacy_runtime_lock); }',
    "shell_info": 'void f(void) { if (zplc_sched_lock(5) != 0) { return; } shell_info(sh, "x"); zplc_sched_unlock(); }',
    "shell_hexdump": "void f(void) { if (zplc_sched_lock(5) != 0) { return; } shell_hexdump(sh, p, 4); "
    "zplc_sched_unlock(); }",
}


class RuleTests(unittest.TestCase):
    def test_every_probe_of_the_review_is_caught(self) -> None:
        for name, source in PROBES.items():
            with self.subTest(name=name):
                found = checker.check_text(source)
                self.assertTrue(found, name)

    def test_a_print_without_a_lock_is_allowed(self) -> None:
        self.assertEqual([], checker.check_text('void f(void) { shell_print(sh, "ok"); }\n'))

    def test_the_failure_branch_of_a_lock_is_not_locked(self) -> None:
        source = 'void f(void) { if (legacy_lock_take(sh) != 0) { shell_error(sh, "no"); return; } k_mutex_unlock(&l); }\n'
        self.assertEqual([], checker.check_text(source))

    def test_a_comment_or_string_does_not_count(self) -> None:
        source = 'void f(void) { /* shell_print(sh, "x"); */ const char *s = "zplc_sched_lock("; }\n'
        self.assertEqual([], checker.check_text(source))

    def test_the_two_real_mutations_are_caught(self) -> None:
        text = (ROOT / "firmware/app/src/shell_cmds.c").read_text()
        for name, old, new in (
            (
                "force set prints after the lock is taken",
                "  rc = zplc_force_set_bytes((uint16_t)addr, bytes, (uint16_t)decoded);",
                '  shell_print(sh, "x");\n  rc = zplc_force_set_bytes((uint16_t)addr, bytes, (uint16_t)decoded);',
            ),
            (
                "force list prints through a helper",
                "  total = zplc_force_get_count();\n",
                "  total = zplc_force_get_count();\n  trace_print_status(sh);\n",
            ),
        ):
            with self.subTest(name=name):
                self.assertEqual(1, text.count(old), name)
                self.assertTrue(checker.check_text(text.replace(old, new)))


class RepositoryTests(unittest.TestCase):
    def test_the_repository_has_no_print_with_the_scheduler_lock_held(self) -> None:
        self.assertEqual([], checker.check(ROOT))


if __name__ == "__main__":
    unittest.main()
