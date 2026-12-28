#!/usr/bin/env python3
"""No print with the scheduler lock held (RT-030, review 43 and 25).

shell_print/shell_fprintf/shell_error/shell_warn/shell_info/shell_hexdump and the JSON_* macros write to the
console, which can wait for a cable with no limit (Zephyr shell z_shell_write waits for TX done with K_FOREVER). A
command or the legacy scan loop that holds the scheduler lock at that moment stops the scan, Stop and the release of
forces. This check reads firmware/app/src, takes the scheduler lock as held from its successful take to its last
release in the function, follows calls to functions defined in the same file, and reports a print while it is held.

It does not follow calls into other files or into libraries, and it does not evaluate macros: a function pointer in
a table that prints is not seen. Nor does it see a print after a switch or a loop that ends in break, a call that
prints inside a condition or a return, or an unlock in only one branch. A source-level rule, not a proof for that code.
Usage: check_print_under_lock.py            prints findings and exits 1 when there are any
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP_SRC = Path("firmware/app/src")

PRINT = {
    "shell_print",
    "shell_fprintf",
    "shell_fprintf_info",
    "shell_fprintf_normal",
    "shell_fprintf_warn",
    "shell_fprintf_error",
    "shell_info",
    "shell_hexdump",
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
    "JSON_HEX",
}
KEYWORDS = {
    "if", "else", "for", "while", "switch", "do", "return", "sizeof", "static", "const", "struct", "enum", "union",
    "void", "int", "char", "long", "short", "unsigned", "signed", "float", "double", "bool",
}
TOKEN = re.compile(
    r"[A-Za-z_][A-Za-z0-9_]*|\d+|!=|==|<=|>=|&&|\|\||->|\+\+|--|<<|>>|[{}()\[\];,=!<>+\-*/&|.:?%^~]"
)


def tokens(text: str) -> list[tuple[str, int]]:
    """Tokens with line numbers; comments, literals and preprocessor directive lines are skipped."""
    out: list[tuple[str, int]] = []
    i = 0
    line = 1
    at_line_start = True
    length = len(text)
    while i < length:
        ch = text[i]
        if ch == "\n":
            line += 1
            at_line_start = True
            i += 1
        elif ch in " \t\r":
            i += 1
        elif at_line_start and ch == "#":
            end = text.find("\n", i)
            i = length if end < 0 else end
        elif text.startswith("//", i):
            end = text.find("\n", i)
            i = length if end < 0 else end
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            end = length if end < 0 else end + 2
            line += text.count("\n", i, end)
            i = end
        elif ch in "\"'":
            at_line_start = False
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
                at_line_start = False
                out.append((match.group(0), line))
                i = match.end()
            else:
                at_line_start = False
                i += 1
    return out


def match_bracket(toks: list[tuple[str, int]], index: int, opening: str, closing: str) -> int:
    depth = 0
    for i in range(index, len(toks)):
        if toks[i][0] == opening:
            depth += 1
        elif toks[i][0] == closing:
            depth -= 1
            if depth == 0:
                return i
    return len(toks) - 1


def call_args(toks: list[tuple[str, int]], index: int) -> list[str]:
    if index + 1 >= len(toks) or toks[index + 1][0] != "(":
        return []
    end = match_bracket(toks, index + 1, "(", ")")
    return [tok for tok, _ in toks[index + 2 : end]]


def acquire_at(toks: list[tuple[str, int]], index: int) -> tuple[str | None, int]:
    """The scheduler lock that the call at index acquires, and the index after its arguments."""
    if index >= len(toks):
        return None, index
    name = toks[index][0]
    end = match_bracket(toks, index + 1, "(", ")") + 1 if index + 1 < len(toks) and toks[index + 1][0] == "(" else index + 1
    if name == "zplc_sched_lock":
        return "sched", end
    if name == "legacy_lock_take":
        return "legacy", end
    if name in ("zplc_lock_take", "k_mutex_lock"):
        if "legacy_runtime_lock" in call_args(toks, index):
            return "legacy", end
    return None, index + 1


def release_at(toks: list[tuple[str, int]], index: int) -> tuple[str | None, int]:
    if index >= len(toks):
        return None, index
    name = toks[index][0]
    end = match_bracket(toks, index + 1, "(", ")") + 1 if index + 1 < len(toks) and toks[index + 1][0] == "(" else index + 1
    if name == "zplc_sched_unlock":
        return "sched", end
    if name in ("sched_unlock_reported", "lk_sched_unlock_reported"):
        return "sched", end
    if name == "k_mutex_unlock" and "legacy_runtime_lock" in call_args(toks, index):
        return "legacy", end
    return None, index + 1


class Analyzer:
    def __init__(self, function_name: str, functions: dict[str, list[list[tuple[str, int]]]], findings: set[str]):
        self.function_name = function_name
        self.functions = functions
        self.findings = findings

    def print_at(self, toks: list[tuple[str, int]], i: int, state: frozenset[str]) -> None:
        if state:
            self.findings.add(f"{self.function_name}:{toks[i][1]}: {toks[i][0]} prints with the scheduler lock held")

    def scan(self, toks: list[tuple[str, int]], start: int, end: int, state: frozenset[str], pending: dict[str, str],
             callstack: tuple[str, ...]) -> tuple[frozenset[str], bool, int]:
        i = start
        while i < end:
            tok = toks[i][0]
            if tok == "{":
                j = match_bracket(toks, i, "{", "}")
                state, terminated, _ = self.scan(toks, i + 1, j, state, pending, callstack)
                if terminated:
                    return state, True, j + 1
                i = j + 1
                continue
            if tok == "if":
                i, state, terminated = self.handle_if(toks, i, end, state, pending, callstack)
                if terminated:
                    return state, True, i
                continue
            if tok in ("return", "continue", "break"):
                while i < end and toks[i][0] != ";":
                    i += 1
                return state, True, i + 1
            if tok in ("for", "while", "switch"):
                j = i + 1
                if j < end and toks[j][0] == "(":
                    j = match_bracket(toks, j, "(", ")") + 1
                body_start = j
                if body_start < end and toks[body_start][0] == "{":
                    j = match_bracket(toks, body_start, "{", "}")
                else:
                    while j < end and toks[j][0] != ";":
                        j += 1
                state, terminated = self.scan_piece(toks, body_start, j, state, pending, callstack)
                if terminated:
                    return state, True, j
                i = j + (1 if j < end and toks[j][0] == "{" else 0)
                if i <= body_start:
                    i = body_start + 1
                continue
            if tok == "=" and i + 1 < end and i > 0 and re.match(r"^[A-Za-z_]", toks[i - 1][0]):
                lock_id, after = acquire_at(toks, i + 1)
                if lock_id is not None:
                    pending[toks[i - 1][0]] = lock_id
                    i = after
                    continue
            lock_id, after = release_at(toks, i)
            if lock_id is not None:
                state = state - {lock_id}
                i = after
                continue
            lock_id, after = acquire_at(toks, i)
            if lock_id is not None:
                state = state | {lock_id}
                i = after
                continue
            if tok in PRINT:
                self.print_at(toks, i, state)
            if (
                re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", tok)
                and tok in self.functions
                and i + 1 < end
                and toks[i + 1][0] == "("
            ):
                if state and tok not in callstack:
                    for body in self.functions[tok]:
                        self.scan(body, 0, len(body), state, {}, callstack + (tok,))
                i = match_bracket(toks, i + 1, "(", ")") + 1 if False else i + 1
                continue
            i += 1
        return state, False, i

    def scan_piece(self, toks: list[tuple[str, int]], start: int, end: int, state: frozenset[str], pending: dict[str, str],
                   callstack: tuple[str, ...]) -> tuple[frozenset[str], bool]:
        if start < end and toks[start][0] == "{":
            inner_end = match_bracket(toks, start, "{", "}")
            state, terminated, _ = self.scan(toks, start + 1, inner_end, state, pending, callstack)
            return state, terminated
        # one statement, up to its semicolon (or a nested if)
        if start < end and toks[start][0] == "if":
            new_i, state, terminated = self.handle_if(toks, start, end, state, pending, callstack)
            return state, terminated
        depth = 0
        j = start
        while j < end:
            tok = toks[j][0]
            if tok in "([{":
                depth += 1
            elif tok in ")]}":
                depth = max(0, depth - 1)
            elif tok == ";" and depth == 0:
                j += 1
                break
            j += 1
        state, terminated, _ = self.scan(toks, start, j, state, pending, callstack)
        return state, terminated

    def handle_if(self, toks: list[tuple[str, int]], i: int, end: int, state: frozenset[str], pending: dict[str, str],
                  callstack: tuple[str, ...]) -> tuple[int, frozenset[str], bool]:
        if i + 1 >= end or toks[i + 1][0] != "(":
            return i + 1, state, False
        close = match_bracket(toks, i + 1, "(", ")")
        cond = toks[i + 2 : close]
        # Does the condition acquire a lock directly, or test the variable that received one?
        lock_id: str | None = None
        polarity: str | None = None  # "success" when true means acquired, "failure" when true means busy/failed
        for k, (tok, _) in enumerate(cond):
            if tok in pending:
                lock_id = pending[tok]
                rest = [c[0] for c in cond[k + 1 :]]
                if k > 0 and cond[k - 1][0] == "!":
                    polarity = "success"
                elif rest[:2] == ["==", "0"]:
                    polarity = "success"
                else:
                    polarity = "failure"
                break
            acquired, after = acquire_at(cond, k) if tok in ("zplc_sched_lock", "legacy_lock_take", "zplc_lock_take", "k_mutex_lock") else (None, 0)
            if acquired is not None:
                lock_id = acquired
                prev_bang = k > 0 and cond[k - 1][0] == "!"
                rest = [c[0] for c in cond[after:]]
                if prev_bang:
                    polarity = "success"
                elif rest[:2] == ["==", "0"]:
                    polarity = "success"
                elif rest[:2] == ["!=", "0"]:
                    polarity = "failure"
                else:
                    polarity = "failure"
                break
        after_cond = close + 1
        then_start = after_cond
        next_i, then_state, then_term = self.statement(toks, then_start, end, state if polarity != "success" else state | {lock_id} if lock_id else state, pending, callstack)
        else_pos = next_i
        if else_pos < end and toks[else_pos][0] == "else":
            else_start = else_pos + 1
            else_state_start = state if polarity != "failure" else state | {lock_id} if lock_id else state
            end_i, else_state, else_term = self.statement(toks, else_start, end, else_state_start, pending, callstack)
        else:
            end_i = next_i
            # The false path of an acquisition failure keeps the base state; of a success acquisition keeps the base state.
            else_state = state | {lock_id} if (lock_id is not None and polarity == "failure") else state
            else_term = False
        if lock_id is not None and polarity == "failure":
            # The then branch runs without the lock; the else path (or fall-through after a return) has it.
            if then_term:
                return end_i, state | {lock_id}, False
            return end_i, state, False
        if lock_id is not None and polarity == "success":
            # The then branch has the lock; the false path does not.
            if then_term and not else_term:
                return end_i, else_state, else_term
            if else_term and not then_term:
                return end_i, then_state, then_term
            if then_term and else_term:
                return end_i, state, True
            return end_i, then_state & else_state, False
        if then_term and else_term:
            return end_i, state, True
        if then_term:
            return end_i, else_state, False
        if else_term:
            return end_i, then_state, False
        return end_i, then_state & else_state, False

    def statement(self, toks: list[tuple[str, int]], start: int, end: int, state: frozenset[str], pending: dict[str, str],
                  callstack: tuple[str, ...]) -> tuple[int, frozenset[str], bool]:
        if start >= end:
            return start, state, False
        if toks[start][0] == "{":
            close = match_bracket(toks, start, "{", "}")
            new_state, terminated, _ = self.scan(toks, start + 1, close, state, pending, callstack)
            return close + 1, new_state, terminated
        if toks[start][0] == "if":
            return self.handle_if(toks, start, end, state, pending, callstack)
        if toks[start][0] in ("return", "continue", "break"):
            j = start
            while j < end and toks[j][0] != ";":
                j += 1
            return j + 1, state, True
        new_state, terminated = self.scan_piece(toks, start, end, state, pending, callstack)
        j = start
        depth = 0
        while j < end:
            tok = toks[j][0]
            if tok in "([{":
                depth += 1
            elif tok in ")]}":
                depth = max(0, depth - 1)
            elif tok == ";" and depth == 0:
                j += 1
                break
            j += 1
        return j, new_state, terminated


def extract_functions(toks: list[tuple[str, int]]) -> dict[str, list[list[tuple[str, int]]]]:
    functions: dict[str, list[list[tuple[str, int]]]] = {}
    i = 0
    depth = 0
    while i < len(toks):
        tok = toks[i][0]
        if tok == "{":
            if depth == 0:
                # A top-level brace that is not a function body: skip the initializer/struct.
                i = match_bracket(toks, i, "{", "}") + 1
                continue
            depth += 1
        elif tok == "}":
            depth -= 1
        elif depth == 0 and re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", tok) and tok not in KEYWORDS and i + 1 < len(toks) and toks[i + 1][0] == "(":
            close = match_bracket(toks, i + 1, "(", ")")
            if close + 1 < len(toks) and toks[close + 1][0] == "{":
                body_end = match_bracket(toks, close + 1, "{", "}")
                functions.setdefault(tok, []).append(toks[close + 2 : body_end])
                i = body_end + 1
                continue
        i += 1
    return functions


def check_text(text: str, name: str = "<text>") -> list[str]:
    toks = tokens(text)
    functions = extract_functions(toks)
    findings: set[str] = set()
    for func_name, bodies in functions.items():
        for body in bodies:
            Analyzer(func_name, functions, findings).scan(body, 0, len(body), frozenset(), {}, (func_name,))
    return sorted(findings, key=lambda line: int(line.split(":")[1]) if ":" in line else 0)


def check(root: Path) -> list[str]:
    findings: list[str] = []
    for path in sorted((root / APP_SRC).glob("*.c")):
        for finding in check_text(path.read_text(), str(path.relative_to(root))):
            findings.append(finding)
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
