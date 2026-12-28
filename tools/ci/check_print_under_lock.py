#!/usr/bin/env python3
"""No print with the scheduler lock held (RT-030, review 43).

shell_print/shell_fprintf/shell_error/shell_warn and the JSON_* macros write to the console, which can wait for a
cable with no limit (Zephyr shell z_shell_write waits for TX done with K_FOREVER). A command or the legacy scan loop
that holds the scheduler lock at that moment stops the scan, Stop and the release of forces. This check reads the
files of firmware/app/src and reports a print between a lock acquisition of the scheduler and its release.

Usage: check_print_under_lock.py            prints findings and exits 1 when there are any
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP_SRC = Path("firmware/app/src")

# Acquisitions of the scheduler lock (the scheduler memory mutex or the legacy runtime mutex).
ACQUIRE = {"zplc_sched_lock", "zplc_lock_take", "legacy_lock_take"}
# Releases, including the two helpers that unlock the scheduler lock and report a failure.
RELEASE = {"zplc_sched_unlock", "sched_unlock_reported", "lk_sched_unlock_reported", "k_mutex_unlock", "k_spin_unlock"}
PRINT = {
    "shell_print",
    "shell_fprintf",
    "shell_error",
    "shell_warn",
    "zplc_hal_log",
    "JSON_OBJ_START",
    "JSON_OBJ_END",
    "JSON_KEY",
    "JSON_STR",
    "JSON_INT",
    "JSON_UINT",
    "JSON_BOOL",
    "JSON_NEWLINE",
}

TOKEN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*|\d+|!=|==|=|[{}\(\);\n]")


def tokens(text: str) -> list[tuple[str, int]]:
    """Identifiers and the punctuation the check needs, with line numbers; comments and literals removed."""
    out: list[tuple[str, int]] = []
    i = 0
    line = 1
    length = len(text)
    while i < length:
        ch = text[i]
        if ch == "\n":
            out.append(("\n", line))
            line += 1
            i += 1
        elif ch.isspace():
            i += 1
        elif text.startswith("//", i):
            end = text.find("\n", i)
            i = length if end < 0 else end
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            end = length if end < 0 else end + 2
            line += text.count("\n", i, end)
            i = end
        elif ch in "\"'":
            quote = ch
            i += 1
            while i < length and text[i] != quote:
                if text[i] == "\\" and i + 1 < length:
                    i += 2
                else:
                    if text[i] == "\n":
                        line += 1
                    i += 1
            i += 1
        else:
            match = TOKEN.match(text, i)
            if match:
                out.append((match.group(0), line))
                i = match.end()
            else:
                i += 1
    return out


def check_text(text: str, name: str = "<text>") -> list[str]:
    toks = tokens(text)
    findings: list[str] = []
    locked = False
    # Each brace frame says whether closing it is the success path of a failure-branch lock check.
    stack: list[bool] = []
    types = {"int", "void", "bool", "char", "long", "unsigned", "size_t", "uint8_t", "uint16_t", "uint32_t", "int32_t"}
    pending_after_if: bool | None = None
    pending_if_block = False
    i = 0
    while i < len(toks):
        token, line = toks[i]
        if token == "if" and i + 1 < len(toks) and toks[i + 1][0] == "(":
            depth = 0
            j = i + 1
            condition: list[str] = []
            while j < len(toks):
                if toks[j][0] == "(":
                    depth += 1
                elif toks[j][0] == ")":
                    depth -= 1
                    if depth == 0:
                        break
                condition.append(toks[j][0])
                j += 1
            if any(word in ACQUIRE for word in condition):
                # The block guarded by `!= 0` is the failure path: the lock is held after it, not inside it.
                failure = "!=" in condition
                if failure:
                    if j + 1 < len(toks) and toks[j + 1][0] == "{":
                        pending_if_block = True
                    else:
                        pending_after_if = True
                    i = j + 1
                    continue
            i = j + 1
            continue
        if token == "{":
            stack.append(pending_if_block)
            pending_if_block = False
            i += 1
            continue
        if token == "}":
            if stack and stack.pop():
                locked = True
            if not stack:
                locked = False
            pending_after_if = None
            i += 1
            continue
        if token == ";":
            if pending_after_if is True:
                locked = True
                pending_after_if = None
            i += 1
            continue
        if token in ACQUIRE or token in RELEASE:
            previous = ""
            k = i - 1
            while k >= 0 and toks[k][0] == "\n":
                k -= 1
            if k >= 0:
                previous = toks[k][0]
            if previous not in types and not (token in ACQUIRE and previous == "="):
                locked = token in ACQUIRE
        elif token in PRINT and locked:
            findings.append(f"{name}:{line}: {token} prints with the scheduler lock held")
        i += 1
    return findings


def check(root: Path) -> list[str]:
    findings: list[str] = []
    for path in sorted((root / APP_SRC).glob("*.c")):
        findings.extend(check_text(path.read_text(), str(path.relative_to(root))))
    return findings


def main() -> int:
    findings = check(ROOT)
    for finding in findings:
        print(f"ERROR: {finding}")
    if findings:
        return 1
    print("No print with the scheduler lock held in firmware/app/src.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
