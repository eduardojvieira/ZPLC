#!/usr/bin/env python3
"""A line that names an address or a value is safe against one damaged byte of the line or its Enter.

The shell of the firmware behind the tests edits the line as shell.c does: printable bytes append, Backspace and
Delete remove, Ctrl+U clears, Ctrl+W removes a word, an early Enter runs the prefix, and quotes are removed as
make_argv does. It echoes the raw VT100 bytes of those edits, so stripping them would hide a changed line.
"""
from __future__ import annotations

import binascii
import os
import queue
import re
import struct
import sys
import threading
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("ZPLC_HIL_FORBID_SERIAL", "1")
sys.path.insert(0, str(Path(__file__).resolve().parent))

import checked_line  # noqa: E402

HERE = Path(__file__).resolve().parent
FIRMWARE_SIM = Path(os.environ.get("ZPLC_FIRMWARE_SIM", ""))
needs_firmware_sim = unittest.skipUnless(FIRMWARE_SIM.is_file(), "ZPLC_FIRMWARE_SIM does not name a built firmware application")

PROMPT = "zplc:~$ "
WIDTH = 80

COMMANDS = [
    "zplc dbg force set 0x1000 01",
    "zplc dbg force clear 0x1000",
    "zplc dbg poke 0x28 12",
    "zplc dbg peek 0x1000 4",
    "zplc config set modbus_id 12",
    "zplc config set wifi_ssid plant",
    "zplc load 136",
    "zplc data 01020304",
    "zplc cert chunk 68756e746572",
    'wifi connect -s "net" -k 1 -p "hunter 22"',
]

# The handler arguments of firmware/app/src/shell_cmds.c: command path -> (mandatory including the command name,
# optional, action). A mandatory count of 0 is SHELL_CMD, which the shell does not check.
HANDLERS = {
    ("zplc", "dbg", "force", "set"): (3, 0),
    ("zplc", "dbg", "force", "clear"): (2, 0),
    ("zplc", "dbg", "force", "clear_all"): (0, 0),
    ("zplc", "dbg", "poke"): (3, 0),
    ("zplc", "dbg", "peek"): (2, 1),
    ("zplc", "config", "set"): (3, 0),
    ("zplc", "load"): (2, 0),
    ("zplc", "data"): (2, 0),
    ("zplc", "cert", "chunk"): (2, 0),
    ("wifi", "connect"): (0, 0),
}


def tokens_of(line: str) -> tuple[list[str], str]:
    """The tokens and an open quote of the line, as z_shell_make_argv and make_argv read it."""
    tokens: list[str] = []
    quote = ""
    index, length = 0, len(line)
    while index < length:
        while index < length and line[index].isspace():
            index += 1
        if index >= length:
            break
        out: list[str] = []
        quote = ""
        while index < length:
            char = line[index]
            if not quote:
                if char.isspace():
                    break
                if char == "\\":
                    index += 1
                    if index < length:
                        out.append(line[index])
                        index += 1
                    continue
                if char in "'\"":
                    quote = char
                    index += 1
                    continue
                out.append(char)
                index += 1
                continue
            if char == quote:
                quote = ""
                index += 1
                continue
            if char == "\\":
                nxt = line[index + 1] if index + 1 < length else ""
                if nxt == quote:
                    out.append(quote)
                    index += 2
                    continue
                if nxt == "0":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 3 and line[end] in "01234567":
                        value = (value << 3) | int(line[end])
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                if nxt == "x":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 2 and line[end] in "0123456789abcdefABCDEF":
                        value = (value << 4) | int(line[end], 16)
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                out.append("\\")
                index += 1
                continue
            out.append(char)
            index += 1
        tokens.append("".join(out))
    return tokens, quote


COMMAND_TREE = {
    (): ["zplc", "shell", "help", "history"],
    ("zplc",): ["load", "data", "start", "stop", "status", "reset", "version", "link", "dbg", "config", "cert", "net", "wifi",
                "ntp", "mqtt", "comm", "sched", "sys", "adc", "hil"],
    ("zplc", "dbg"): ["pause", "resume", "step", "bp", "force", "peek", "mpeek", "poke", "ticks", "mem", "info", "task", "watch",
                      "timer", "trace"],
    ("zplc", "dbg", "force"): ["set", "clear", "clear_all", "list"],
    ("zplc", "dbg", "bp"): ["add", "remove", "clear", "list"],
    ("zplc", "dbg", "trace"): ["arm", "status", "dump", "clear"],
    ("zplc", "config"): ["get", "set", "save", "reset"],
    ("zplc", "cert"): ["begin", "chunk", "commit", "erase", "status"],
    ("zplc", "net"): ["status"],
    ("zplc", "wifi"): ["connect"],
    ("zplc", "ntp"): ["status", "enable", "disable", "server", "sync"],
    ("zplc", "mqtt"): ["status", "reset_backoff"],
    ("zplc", "comm"): ["map", "set", "clear"],
    ("zplc", "sched"): ["status", "tasks", "load", "data"],
    ("zplc", "sys"): ["info", "build", "io", "reset", "reboot"],
    ("zplc", "adc"): ["temp", "read"],
    ("zplc", "hil"): ["mode", "status", "watch", "reset"],
    ("shell",): ["echo", "backends", "history", "resize", "colors", "vt100", "prompt", "stats"],
    ("shell", "echo"): ["on", "off"],
}


def tab_complete(line: bytearray, pos: int) -> tuple[bytearray, int]:
    """Complete the token at the cursor as the shell does: unique command or common prefix, then a space."""
    text = bytes(line).decode("latin-1")
    before = text[:pos]
    tokens, quote = tokens_of(before)
    if quote:
        return line, pos
    if before and before[-1].isspace():
        parent, word = tuple(tokens), ""
    elif tokens:
        parent, word = tuple(tokens[:-1]), tokens[-1]
    else:
        parent, word = (), ""
    choices = [name for name in COMMAND_TREE.get(parent, []) if name.startswith(word)]
    if not choices:
        return line, pos
    if len(choices) == 1:
        insert = choices[0][len(word):]
        replacement = text[:pos] + insert
        at = pos + len(insert)
        if at >= len(text) or not text[at].isspace():
            replacement += " "
            at += 1
        else:
            at += 1
        return bytearray(replacement.encode("latin-1")), at
    common = choices[0]
    for choice in choices[1:]:
        while not choice.startswith(common):
            common = common[:-1]
    insert = common[len(word):]
    if not insert:
        return line, pos
    replacement = text[:pos] + insert + text[pos:]
    return bytearray(replacement.encode("latin-1")), pos + len(insert)


class SimShell:
    """The shell of firmware/app, small enough to edit a line and run the commands that the tools send."""

    def __init__(self) -> None:
        self.rx = bytearray()
        self.line = bytearray()
        self.pos = 0
        self.echo = True
        self.last_nl = 0
        self.esc = 0
        self.history: list[str] = []
        self.history_at = -1
        self.actions: list[tuple] = []
        self.executed: list[list[str]] = []
        self.logs = True

    # pyserial subset, for the tests that call send_line
    @property
    def in_waiting(self) -> int:
        return len(self.rx)

    def read(self, size: int = 1) -> bytes:
        chunk = bytes(self.rx[:size])
        del self.rx[:size]
        return chunk

    def reset_input_buffer(self) -> None:
        self.rx.clear()

    def close(self) -> None:
        pass

    def log_line(self, text: str) -> None:
        """Write a log line as the shell does: erase the current line, print the log, reprint prompt and line."""
        line = bytes(self.line).decode("latin-1")
        total = len(PROMPT) + len(line)
        out = bytearray()
        col = total % WIDTH
        if col:
            out += f"\x1b[{col}D".encode()
        rows = total // WIDTH
        if rows:
            out += f"\x1b[{rows}A".encode()
        out += b"\x1b[J"
        log = text if text.endswith("\n") else text + "\n"
        out += log.replace("\r\n", "\n").replace("\n", "\r\n").encode("latin-1")
        out += b"\x1b[1;32m" + PROMPT.encode() + b"\x1b[m"
        if self.echo:
            for index, char in enumerate(line):
                out += char.encode("latin-1")
                if (len(PROMPT) + index + 1) % WIDTH == 0:
                    out += b"\r\n"
            if self.pos < len(line):
                out += f"\x1b[{len(line) - self.pos}D".encode()
        self.rx += out

    def emit(self, text: bytes | str) -> None:
        if not self.echo:
            return
        self.rx += text.encode("latin-1") if isinstance(text, str) else text

    def wrap(self) -> None:
        if (len(PROMPT) + len(self.line)) % WIDTH == 0 and len(self.line) > 0:
            self.emit(b"\r\n")

    def insert(self, byte: int) -> None:
        self.line[self.pos:self.pos] = bytes([byte])
        self.pos += 1
        self.emit(bytes([byte]))
        if len(self.line) == self.pos:
            self.wrap()

    def backspace(self) -> None:
        if not self.line or self.pos == 0:
            return
        del self.line[self.pos - 1]
        self.pos -= 1
        self.emit(b"\x1b[1D\x1b[J")

    def delete(self) -> None:
        if self.pos >= len(self.line):
            return
        del self.line[self.pos]
        self.emit(b"\x1b[J")

    def clear(self) -> None:
        if self.pos:
            self.emit(f"\x1b[{self.pos}D".encode())
        self.line.clear()
        self.pos = 0
        self.emit(b"\x1b[J")

    def word_remove(self) -> None:
        if not self.line or self.pos == 0:
            return
        at = self.pos - 1
        while at >= 0 and self.line[at] == 0x20:
            at -= 1
        while at >= 0 and self.line[at] != 0x20:
            at -= 1
        count = self.pos - (at + 1)
        del self.line[at + 1:self.pos]
        self.pos = at + 1
        self.emit(f"\x1b[{count}D\x1b7\x1b[J\x1b8".encode())

    def recall(self, up: bool) -> None:
        if not self.history:
            return
        if self.history_at < 0:
            if not up:
                return
            self.history_at = len(self.history)
        self.history_at = max(0, min(len(self.history), self.history_at + (-1 if up else 1)))
        if self.history_at >= len(self.history):
            self.history_at = -1
            return
        self.line = bytearray(self.history[self.history_at].encode())
        self.pos = len(self.line)
        self.emit(f"\x1b[{len(self.line)}D\x1b[J".encode())
        self.emit(bytes(self.line))

    def write(self, data: bytes) -> int:
        for byte in data:
            if byte > 127:
                continue
            if self.esc:
                if self.esc == 1 and byte == ord("["):
                    self.esc = 2
                elif self.esc == 1 and byte in (ord("b"), ord("f")):
                    direction = -1 if byte == ord("b") else 1
                    at, found, count = self.pos, False, 0
                    while True:
                        index = at + count * direction
                        if index < 0 or index >= len(self.line):
                            break
                        char = chr(self.line[index])
                        if char.isalnum():
                            found = True
                        elif found:
                            break
                        count += 1
                    self.pos = max(0, min(len(self.line), at + direction * count))
                    self.esc = 0
                elif self.esc == 2:
                    if byte in (ord("D"), ord("C")):
                        self.pos = max(0, min(len(self.line), self.pos + (-1 if byte == ord("D") else 1)))
                    elif byte == ord("A"):
                        self.recall(True)
                    self.esc = 0
                else:
                    self.esc = 0
                continue
            if byte in (10, 13):
                if self.last_nl == 0 or byte == self.last_nl:
                    self.last_nl = byte
                    self.rx += b"\r\n"
                    self.execute()
                    self.rx += PROMPT.encode()
                continue
            self.last_nl = 0
            if byte == 0:
                continue
            if byte == 27:
                self.esc = 1
                continue
            if byte == 9:
                self.line, self.pos = tab_complete(self.line, self.pos)
                self.emit(bytes(self.line))
                continue
            if byte == 8 or byte == 127:
                self.backspace()
                continue
            if byte == 21:  # Ctrl+U
                self.clear()
                continue
            if byte == 23:  # Ctrl+W
                self.word_remove()
                continue
            if byte == 1:  # Ctrl+A
                self.emit(f"\x1b[{self.pos}D".encode())
                self.pos = 0
                continue
            if byte == 5:  # Ctrl+E
                self.emit(f"\x1b[{len(self.line) - self.pos}C".encode())
                self.pos = len(self.line)
                continue
            if byte == 6:  # Ctrl+F
                if self.pos < len(self.line):
                    self.pos += 1
                    self.emit(b"\x1b[1C")
                continue
            if byte == 2:  # Ctrl+B
                if self.pos > 0:
                    self.pos -= 1
                    self.emit(b"\x1b[1D")
                continue
            if byte == 4:  # Ctrl+D
                self.delete()
                continue
            if byte == 11:  # Ctrl+K
                del self.line[self.pos:]
                self.emit(b"\x1b[J")
                continue
            if byte == 3:  # Ctrl+C
                self.clear()
                continue
            if byte == 12:  # Ctrl+L
                self.emit(b"\x1b[H\x1b[2J")
                continue
            if byte == 20:  # Ctrl+T
                self.logs = not self.logs
                continue
            if byte == 16:  # Ctrl+P
                self.recall(True)
                continue
            if byte == 14:  # Ctrl+N
                self.recall(False)
                continue
            if 32 <= byte <= 126:
                self.insert(byte)
        return len(data)

    def execute(self) -> None:
        raw = bytes(self.line).decode("latin-1")
        self.line.clear()
        self.pos = 0
        self.history_at = -1
        text = raw.strip()
        if text and (not self.history or self.history[-1] != text):
            self.history.append(text)
        parsed, quote = tokens_of(raw)
        if quote:
            self.rx += b'not terminated: "\r\n'
            return
        if not parsed:
            return
        self.executed.append(parsed)
        # shell echo on/off are commands of the shell itself, not of the firmware table here
        if parsed[:3] == ["shell", "echo", "on"]:
            self.echo = True
            return
        if parsed[:3] == ["shell", "echo", "off"]:
            self.echo = False
            return
        if text == 'zzz"':
            self.rx += b'not terminated: "\r\n'
            return
        handler, args = None, []
        for path, count in HANDLERS.items():
            if tuple(parsed[: len(path)]) == path and len(parsed) >= len(path):
                handler, args = path, parsed[len(path):]
                break
        if handler is None:
            self.rx += f"{parsed[0]}: command not found\r\n".encode()
            return
        mand, opt = HANDLERS[handler]
        argc = 1 + len(args)
        if mand and not (mand <= argc <= mand + opt):
            self.rx += f"{handler[-1]}: wrong parameter count\r\n".encode()
            return
        action = self.action(handler, args)
        if action is None:
            self.rx += b"ERROR: bad argument\r\n"
            return
        self.actions.append(action)
        self.rx += b"OK: ran\r\n"

    @staticmethod
    def number(text: str, base: int = 0) -> int | None:
        if text == "":
            return 0
        sign = 1
        digits = text
        if digits[0] in "+-":
            sign = -1 if digits[0] == "-" else 1
            digits = digits[1:]
        if base == 0:
            if digits.lower().startswith("0x"):
                base, digits = 16, digits[2:]
            elif digits.startswith("0") and len(digits) > 1:
                base, digits = 8, digits[1:]
            else:
                base = 10
        if not digits:
            return 0
        try:
            value = int(digits, base)
        except (TypeError, ValueError):
            return None
        return sign * value

    def action(self, handler: tuple, args: list[str]) -> tuple | None:
        if handler == ("zplc", "dbg", "force", "set") and len(args) == 2:
            addr = self.number(args[0], 0)
            try:
                bytes.fromhex(args[1])
            except ValueError:
                return None
            if addr is None or not 0 <= addr <= 0xFFFF or not args[1] or len(args[1]) % 2:
                return None
            return ("force_set", addr, args[1].lower())
        if handler == ("zplc", "dbg", "force", "clear") and len(args) == 1:
            addr = self.number(args[0], 0)
            return ("force_clear", addr) if addr is not None and 0 <= addr <= 0xFFFF else None
        if handler == ("zplc", "dbg", "poke") and len(args) == 2:
            addr, value = self.number(args[0], 0), self.number(args[1], 0)
            if addr is None or value is None or not 0 <= value <= 255 or not 0 <= addr < 0x5000:
                return None
            return ("poke", addr, value)
        if handler == ("zplc", "dbg", "peek") and 1 <= len(args) <= 2:
            addr = self.number(args[0], 0)
            length = self.number(args[1], 0) if len(args) == 2 else 16
            if addr is None or length is None or not 1 <= length <= 256 or addr < 0 or addr + length > 0x5000:
                return None
            return ("peek", addr, length)
        if handler == ("zplc", "config", "set") and len(args) == 2:
            return ("config_set", args[0], args[1])
        if handler == ("zplc", "load") and len(args) == 1:
            size = self.number(args[0], 0)
            return ("load", size) if size is not None and size >= 0 else None
        if handler == ("zplc", "data") and len(args) == 1:
            return ("data", args[0].lower())
        if handler == ("zplc", "cert", "chunk") and len(args) == 1:
            return ("cert_chunk", args[0].lower())
        if handler == ("zplc", "dbg", "force", "clear_all") and not args:
            return ("force_clear_all",)
        if handler == ("wifi", "connect"):
            return ("wifi_connect",)
        return None


def allowed(action: tuple, expected: tuple) -> bool:
    if action == expected:
        return True
    # The optional length of peek: an early Enter before it reads the same address with the default length.
    return action[0] == "peek" and expected[0] == "peek" and action[1] == expected[1]


LOGS = ("[SCHED] Scheduler stopped", "[00:00:01.100,000] <inf> zplc: a log")


def _with_log(shell: SimShell, data: bytes, at: int, log: str) -> None:
    shell.write(data[:at])
    shell.log_line(log)
    shell.write(data[at:])


class PacedShell(SimShell):
    """The shell behind a transport that delivers input bytes over time, so log lines can arrive while a line is typed."""

    def __init__(self, delay=0.0003):
        super().__init__()
        self.delay, self.lock, self.queue = delay, threading.RLock(), queue.Queue()
        self._stopping = False
        self.worker = threading.Thread(target=self._feed, daemon=True)
        self.worker.start()

    @property
    def in_waiting(self) -> int:
        with self.lock:
            return len(self.rx)

    def read(self, size: int = 1) -> bytes:
        with self.lock:
            chunk = bytes(self.rx[:size])
            del self.rx[:size]
            return chunk

    def reset_input_buffer(self) -> None:
        with self.lock:
            self.rx.clear()

    def write(self, data: bytes) -> int:
        for byte in data:
            self.queue.put(byte)
        return len(data)

    def _feed(self) -> None:
        while True:
            byte = self.queue.get()
            if byte is None:
                return
            time.sleep(self.delay)
            with self.lock:
                SimShell.write(self, bytes([byte]))

    def inject(self, text: str) -> None:
        with self.lock:
            SimShell.log_line(self, text)

    def close(self) -> None:
        if not self._stopping:
            self._stopping = True
            self.queue.put(None)
            self.worker.join(timeout=2)


class OneByteDamage(unittest.TestCase):
    """One lost, changed or added byte of the typed line or of its Enter never acts on another address or value."""

    def sended(self, command: str) -> tuple[str, tuple]:
        guarded = checked_line.guarded(command)
        shell = SimShell()
        shell.history = ["zplc dbg force set 0x1000 01", 'zz9"']
        shell.write((checked_line.CLEAR + guarded).encode())
        self.assertEqual(len(shell.actions), 0)
        shell.write(b"\r")
        self.assertEqual(len(shell.actions), 1, f"the clean line {command!r} did not run once: {shell.actions}")
        return guarded, shell.actions[0]

    def test_the_clean_line_runs_the_same_command(self):
        for command in COMMANDS:
            with self.subTest(command=command):
                guarded, action = self.sended(command)
                expected = SimShell()
                expected.write(guarded.encode())
                expected.execute()
                self.assertEqual(expected.actions, [action])
                self.assertEqual(tokens_of(command)[0][:1], expected.executed[0][:1])
                self.assertEqual(tokens_of(command)[0], expected.executed[0])

    def test_one_damaged_byte_of_the_typed_line_never_acts_on_another_address_or_value(self):
        for command in COMMANDS:
            guarded, expected = self.sended(command)
            clean = SimShell()
            clean.echo = True
            clean.write((checked_line.CLEAR + guarded).encode())
            clean_echo = bytes(clean.rx)
            self.assertEqual(clean.line.decode(), guarded)
            stream = (checked_line.CLEAR + guarded).encode()
            mutations = []
            for at in range(len(stream)):
                mutations.append((f"lost@{at}", stream[:at] + stream[at + 1:]))
                for value in range(256):
                    mutations.append((f"changed@{at}={value}", stream[:at] + bytes([value]) + stream[at + 1:]))
            for at in range(len(stream) + 1):
                for value in range(256):
                    mutations.append((f"added@{at}={value}", stream[:at] + bytes([value]) + stream[at:]))
            rng = __import__("random").Random(20261226)
            for what, damaged in mutations:
                with self.subTest(command=command, what=what):
                    shell = SimShell()
                    shell.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                    shell.write(damaged)
                    # A clean echo means type_line sends its Enter: the board line must still be the whole command.
                    echo = bytes(shell.rx)
                    if echo in (clean_echo, clean_echo.removeprefix(b"\x1b[J")):
                        self.assertEqual(shell.line.decode("latin-1"), guarded, "the same echo but another line on the board")
                        self.assertEqual(shell.actions, [])
                    else:
                        # type_line sends no Enter: only an early Enter made by this byte could have run anything.
                        for action in shell.actions:
                            self.assertTrue(allowed(action, expected), f"{action} ran instead of {expected}")
                    chatty = SimShell()
                    chatty.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                    _with_log(chatty, damaged, rng.randrange(len(damaged) + 1), rng.choice(LOGS))
                    if checked_line._echo_state(bytes(chatty.rx), guarded) == "match":
                        self.assertEqual(chatty.line.decode("latin-1"), guarded, f"log: same echo, another line ({what})")
                        self.assertEqual(chatty.actions, [], f"log: an action ran on a matching echo ({what})")
                    else:
                        for action in chatty.actions:
                            self.assertTrue(allowed(action, expected), f"log: {action} ran instead of {expected} ({what})")

    def test_one_damaged_byte_of_enter_never_acts_on_another_address_or_value(self):
        for command in COMMANDS:
            guarded, expected = self.sended(command)
            enter_mutations = [("lost", b"")]
            for value in range(256):
                byte = bytes([value])
                enter_mutations.append((f"changed={value}", byte))
                enter_mutations.append((f"added-before={value}", byte + b"\r"))
                enter_mutations.append((f"added-after={value}", b"\r" + byte))
            enter_mutations.append(("added-at-end", b"\r" + b"x" + b"y"))
            rng = __import__("random").Random(20261226)
            for what, enter in enter_mutations:
                with self.subTest(command=command, what=what):
                    shell = SimShell()
                    shell.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                    shell.write((checked_line.CLEAR + guarded).encode())
                    shell.rx.clear()
                    shell.write(enter)
                    for action in shell.actions:
                        self.assertTrue(allowed(action, expected), f"{action} ran instead of {expected} after Enter {what}")
                    chatty = SimShell()
                    chatty.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                    chatty.write((checked_line.CLEAR + guarded).encode())
                    chatty.rx.clear()
                    _with_log(chatty, enter, rng.randrange(len(enter) + 1), rng.choice(LOGS))
                    for action in chatty.actions:
                        self.assertTrue(allowed(action, expected), f"log: {action} ran instead of {expected} after Enter {what}")

    def test_a_control_character_added_to_the_typed_line_is_not_accepted(self):
        for command in ("zplc dbg force clear 0x1000", "zplc dbg poke 0x28 12", "zplc dbg force set 0x1000 01"):
            guarded, _ = self.sended(command)
            for control in (0x08, 0x7F, 0x15, 0x17):
                with self.subTest(command=command, control=hex(control)):
                    class Damages(SimShell):
                        def write(self, data: bytes) -> int:
                            if guarded.encode() in data:
                                return super().write(data + bytes([control]))
                            return super().write(data)

                    wiring = Damages()
                    wiring.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                    with mock.patch.multiple(checked_line, ECHO_S=0.01, SYNC_S=0.01):
                        with self.assertRaises(checked_line.LineError):
                            checked_line.send_line(wiring, command)
                    self.assertEqual(wiring.actions, [])

    def test_a_changed_enter_does_not_run_another_value(self):
        for raw_enter in (b"\r", b"\r\n"):
            with self.subTest(enter=raw_enter):
                class DamagesEnter(SimShell):
                    def write(self, data: bytes) -> int:
                        if data == raw_enter:
                            return super().write(b"0" + data[1:])
                        return super().write(data)

                wiring = DamagesEnter()
                wiring.history = ["zplc dbg force set 0x1000 01", 'zz9"']
                with mock.patch.multiple(checked_line, ECHO_S=0.01, SYNC_S=0.01):
                    try:
                        checked_line.send_line(wiring, "zplc dbg poke 0x28 12")
                    except checked_line.LineError:
                        pass
                self.assertNotIn(("poke", 0x28, 120), wiring.actions)
                for action in wiring.actions:
                    self.assertEqual(action, ("poke", 0x28, 12))

    def test_echo_damage_waits_for_50_ms_of_quiet_and_a_late_log_can_make_it_whole(self):
        line = checked_line.guarded("zplc dbg poke 0x28 12")
        damaged = b"\x1b[J" + line.replace("0x28", "0x29").encode()

        class Timed:
            def __init__(self, chunks):
                self.chunks = [[time.monotonic() + delay, bytearray(data)] for delay, data in chunks]

            @property
            def in_waiting(self):
                now = time.monotonic()
                return sum(len(data) for due, data in self.chunks if due <= now)

            def read(self, size=1):
                now = time.monotonic()
                for chunk in self.chunks:
                    if chunk[0] <= now and chunk[1]:
                        out = bytes(chunk[1][:size])
                        del chunk[1][:size]
                        return out
                return b""

        broken = Timed([(0.005, damaged)])
        reader = checked_line._Reader(broken)
        started = time.monotonic()
        self.assertFalse(reader.wait_echo(1.0, line))
        elapsed = time.monotonic() - started
        self.assertGreaterEqual(elapsed, 0.045)
        self.assertLess(elapsed, 0.5)
        late = Timed([(0.005, damaged), (0.020, b"\x1b[1;32mzplc:~$ \x1b[m" + line.encode())])
        reader = checked_line._Reader(late)
        self.assertTrue(reader.wait_echo(1.0, line))

    def test_log_lines_with_and_without_time_during_typing_and_start_over_do_no_damage(self):
        log = "[SCHED] Scheduler stopped"

        class Chatty(SimShell):
            def __init__(self, positions):
                super().__init__()
                self.positions, self.at = set(positions), 0

            def write(self, data: bytes) -> int:
                for byte in data:
                    if self.at in self.positions:
                        super().log_line(log)
                    super().write(bytes([byte]))
                    self.at += 1
                return len(data)

        for text in (log, "[00:00:01.100,000] <inf> fs_nvs: 8 Sectors"):
            command = "zplc dbg force set 0x1000 01"
            for at in (0, 1, 6, 20, len(checked_line.guarded(command)) + 1):
                shell = Chatty([at])
                shell.history = ['zz9"']
                checked_line.send_line(shell, command, synced=True)
                self.assertEqual(shell.actions, [("force_set", 0x1000, "01")], f"{text} at {at}")
            long_command = "zplc config set wifi_ssid " + "plant_" + "x" * 70
            for at in (0, 10, 72, 90, 150):
                shell = Chatty([at])
                shell.history = ['zz9"']
                checked_line.send_line(shell, long_command, synced=True)
                self.assertEqual(shell.actions, [("config_set", "wifi_ssid", "plant_" + "x" * 70)], f"long {text} at {at}")
            for at in (0, 5, 15, 30):
                shell = Chatty([at])
                self.assertTrue(checked_line.start_over(shell), f"start over {text} at {at}")

    def test_50_commands_with_log_lines_at_intervals_and_without_run_once(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        short = "zplc dbg force set 0x1000 01"
        long = "zplc config set wifi_ssid " + "plant_" + "x" * 70
        expected = [("force_set", 0x1000, "01"), ("config_set", "wifi_ssid", "plant_" + "x" * 70)]
        for interval in (0.005, 0.020, 0.050, None):
            shell = PacedShell()
            stop = threading.Event()

            def logs(interval=interval, shell=shell, stop=stop):
                n = 0
                while not stop.wait(interval or 0.001):
                    if interval is None:
                        continue
                    shell.inject("[SCHED] Scheduler stopped" if n % 2 else "[00:00:01.100,000] <inf> zplc: a log")
                    n += 1

            thread = threading.Thread(target=logs, daemon=True)
            thread.start()
            started = time.monotonic()
            try:
                tester = ZPLCTester(transport=shell)
                for index in range(50):
                    answer = tester.send(short if index % 2 == 0 else long, wait_for="OK:")
                    self.assertIn("OK: ran", answer, f"interval {interval} command {index}")
            finally:
                stop.set()
                thread.join(timeout=1)
                shell.close()
            elapsed = time.monotonic() - started
            self.assertEqual(shell.actions, [expected[i % 2] for i in range(50)], f"interval {interval}")
            print(f"\n50 commands, log every {interval}: {elapsed:.2f} s")

    def test_the_double_keeps_history_without_repeats_and_models_tab_ctrl_t_and_esc(self):
        shell = SimShell()
        shell.write(b"zplc dbg poke 0x28 12\r")
        shell.write(b"zplc dbg force clear 0x1000\r")
        shell.write(b"zplc dbg force clear 0x1000\r")
        shell.actions.clear()
        shell.write(b"\x15\x10\x10\r")
        self.assertEqual(shell.actions[0], ("poke", 0x28, 12))
        tab = SimShell()
        tab.write(b"zplc ver\t\r")
        self.assertEqual(tab.executed[0], ["zplc", "version"])
        ctrl_t = SimShell()
        ctrl_t.write(b"\x15zplc dbg poke 0x28 12\x14\r")
        self.assertEqual(ctrl_t.actions[0], ("poke", 0x28, 12))
        self.assertFalse(ctrl_t.logs)
        escaped = SimShell()
        escaped.write((checked_line.CLEAR + checked_line.guarded("zplc dbg poke 0x28 12")).encode() + b"\x1b\r")
        self.assertEqual(escaped.actions, [])

    def test_a_confirmed_closing_mark_is_left_last_and_not_repeated_before_the_next_command(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        class Counted(SimShell):
            def __init__(self):
                super().__init__()
                self.overwrites = 0

            def write(self, data: bytes) -> int:
                if b"zzz" in data:
                    self.overwrites += 1
                return super().write(data)

        shell = Counted()
        shell.history = ['zz9"']
        tester = ZPLCTester(transport=shell)
        tester.send("zplc dbg force set 0x1000 01", wait_for="OK:")
        after_first = shell.overwrites
        tester.send("zplc dbg force clear 0x1000", wait_for="OK:")
        self.assertEqual(after_first, 2, "start over before the first command and its closing mark")
        self.assertEqual(shell.overwrites, 3, "the next command only has its closing mark, not another start over before")

    def test_a_long_line_that_reaches_the_terminal_width_is_accepted(self):
        command = "zplc config set wifi_ssid " + "plant_" + "x" * 60
        self.assertGreater(len(checked_line.guarded(command)) + len(PROMPT), 80)
        shell = SimShell()
        shell.history = ['zz9"']
        with mock.patch.multiple(checked_line, ECHO_S=0.05, SYNC_S=0.05):
            checked_line.send_line(shell, command)
        self.assertEqual(shell.actions, [("config_set", "wifi_ssid", "plant_" + "x" * 60)])


    def test_one_damaged_byte_of_the_start_over_lines_after_start_or_force_repeats_neither(self):
        stream = (checked_line.SPOIL + 'shell echo on\r\nzz9"\r\n').encode()
        mutations = []
        for at in range(len(stream)):
            mutations.append(stream[:at] + stream[at + 1:])
            for value in range(256):
                mutations.append(stream[:at] + bytes([value]) + stream[at + 1:])
        for at in range(len(stream) + 1):
            for value in range(256):
                mutations.append(stream[:at] + bytes([value]) + stream[at:])
        for previous in ("zplc start", "zplc dbg force set 0x1000 01"):
            for damaged in mutations:
                shell = SimShell()
                shell.write(b"zplc dbg force set 0x2000 02\r")
                shell.actions.clear()
                if previous == "zplc start":
                    checked_line.send_line(shell, previous, synced=False)
                else:
                    checked_line.send_line(shell, previous, synced=False)
                    checked_line.close_line(shell)
                shell.actions.clear()
                shell.history = shell.history  # the previous line left its refused mark last
                shell.write(damaged)
                self.assertEqual(shell.actions, [], f"{previous}: {damaged!r}")

    @needs_firmware_sim
    def test_300_random_damaged_lines_run_the_same_on_the_double_and_the_firmware(self):
        rng = __import__("random").Random(20261226)
        bases = [
            "zplc dbg poke 0x2000 12",
            "zplc dbg poke 0x2001 7",
            "zplc dbg peek 0x2000 1",
            "zplc dbg peek 0x2001 2",
        ]
        firmware = FirmwareShell("test_a_long_line_keeps_the_width_breaks_of_the_shell")
        firmware.setUp()
        self.addCleanup(firmware.doCleanups)
        double = SimShell()
        from native_sim import NativeSim  # noqa: PLC0415
        # drive the firmware pty directly: damaged bytes in, cleanup with Ctrl+U + CR, count the actions each ran
        port = FirmwareShell.Port(firmware.sim)

        def firmware_actions(chunk: str) -> list[tuple]:
            found = []
            clean_text = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", chunk)
            for match in re.finditer(r"OK: Wrote 0x([0-9A-F]{2}) to 0x([0-9A-F]{4})|Memory at 0x([0-9A-F]{4}) \((\d+) bytes\)", clean_text):
                if match.group(1):
                    found.append(("poke", int(match.group(2), 16), int(match.group(1), 16)))
                else:
                    found.append(("peek", int(match.group(3), 16), int(match.group(4))))
            return found

        for _ in range(300):
            base = rng.choice(bases)
            stream = (checked_line.CLEAR + checked_line.guarded(base) + "\r").encode()
            kind = rng.randrange(3)
            at = rng.randrange(len(stream) + 1)
            value = rng.randrange(256)
            if kind == 0 and at < len(stream):
                damaged = stream[:at] + stream[at + 1:]
            elif kind == 1 and at < len(stream):
                damaged = stream[:at] + bytes([value]) + stream[at + 1:]
            else:
                damaged = stream[:at] + bytes([value]) + stream[at:]
            double.actions.clear()
            double.write(damaged)
            expected = list(double.actions)
            double.write(b"\x15\r")
            port.write(damaged)
            time.sleep(0.02)
            text = ""
            end = time.monotonic() + 0.5
            while time.monotonic() < end:
                got = port.read(4096)
                if got:
                    text += got.decode("utf-8", "replace")
                else:
                    time.sleep(0.005)
                    if time.monotonic() > end - 0.46:
                        break
            port.write(b"\x15\r")
            time.sleep(0.01)
            port.read(1 << 20)
            self.assertEqual(firmware_actions(text), expected, f"{base} {kind}@{at}={value}: {damaged!r}")

@needs_firmware_sim
class FirmwareShell(unittest.TestCase):
    """The same rules on the real shell of firmware/app built for native_sim, started in a temporary directory."""

    class Port:
        """A pyserial-like port over the pty of NativeSim."""

        def __init__(self, sim) -> None:
            self.sim = sim

        @property
        def in_waiting(self) -> int:
            import select  # noqa: PLC0415

            return 4096 if select.select([self.sim.fd], [], [], 0)[0] else 0

        def read(self, size: int = 1) -> bytes:
            import select  # noqa: PLC0415

            if not select.select([self.sim.fd], [], [], 0)[0]:
                return b""
            return os.read(self.sim.fd, min(size, 4096))

        def write(self, data: bytes) -> int:
            return os.write(self.sim.fd, data)

        def reset_input_buffer(self) -> None:
            self.read(1 << 20)

        def close(self) -> None:
            pass

    def setUp(self):
        sys.path.insert(0, str(HERE / "emulator"))
        from native_sim import NativeSim  # noqa: PLC0415

        self.tmp = tempfile.TemporaryDirectory()
        self.sim = NativeSim(FIRMWARE_SIM, Path(self.tmp.name) / "flash.bin")
        self.sim.start()
        self.port = self.Port(self.sim)
        self.port.reset_input_buffer()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(self.sim.stop)

    def raw(self, line: str) -> str:
        self.port.reset_input_buffer()
        self.port.write((line + "\r").encode())
        text, end = "", time.monotonic() + 3.0
        while "zplc:~$" not in text and time.monotonic() < end:
            text += self.port.read(4096).decode("utf-8", "replace")
            time.sleep(0.01)
        return text

    def forces(self) -> str:
        return self.raw("zplc dbg force list --json")

    def test_control_characters_added_to_a_force_line_run_nothing_wrong(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        for control in (0x08, 0x7F, 0x15, 0x17):
            with self.subTest(control=hex(control)):
                self.raw("zplc dbg force clear_all")

                class Port(self.Port):
                    def write(self, data: bytes) -> int:
                        if b'"0x2000"' in data:
                            return super().write(data + bytes([control]))
                        return super().write(data)

                tester = ZPLCTester(transport=Port(self.sim))
                said_ok = False
                with mock.patch.multiple(checked_line, ECHO_S=0.5, SYNC_S=0.5):
                    try:
                        tester.send("zplc dbg force set 0x2000 01", wait_for="OK:", timeout=1.0)
                        said_ok = True
                    except checked_line.LineError:
                        pass
                forces = self.forces()
                count = int(re.search(r'"count":(\d+)', forces)[1])
                self.assertLessEqual(count, 1, forces)
                if count:
                    self.assertIn('"addr":8192', forces)
                    self.assertIn('"bytes":"01"', forces)
                if said_ok:
                    self.assertEqual(count, 1, "the tool said OK but the board did not run the force")

    def test_a_changed_enter_runs_no_force(self):
        class Port(self.Port):
            def write(self, data: bytes) -> int:
                if data in (b"\r", b"\r\n"):
                    return super().write(b"0" + data[1:])
                return super().write(data)

        port = Port(self.sim)
        with mock.patch.multiple(checked_line, ECHO_S=0.5, SYNC_S=0.5):
            try:
                checked_line.send_line(port, "zplc dbg force set 0x2000 01")
            except checked_line.LineError:
                pass
        self.assertNotIn("0x2000", self.forces())

    def test_start_and_stop_log_lines_while_commands_go(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415
        from zplc_contract import SEGMENT_TYPE, TASK_TYPE, ZPLC_DRAFT_COUNTER, ZPLC_MAGIC, ZPLC_VERSION_MAJOR, ZPLC_VERSION_MINOR  # noqa: PLC0415

        code = bytes([0x00, 0x01])
        task = struct.pack("<HBBIHHi", 0, TASK_TYPE["CYCLIC"], 0, 10_000, 0, 16, 0)
        segments = [(SEGMENT_TYPE["CODE"], code), (SEGMENT_TYPE["TASK"], task)]
        header = struct.pack(
            "<IHHIIIIHHI", ZPLC_MAGIC, ZPLC_VERSION_MAJOR, ZPLC_VERSION_MINOR, 0, 0, len(code), len(task), 0, len(segments),
            ZPLC_DRAFT_COUNTER,
        )
        table = b"".join(struct.pack("<HHI", kind, 0, len(payload)) for kind, payload in segments)
        artifact = header + table + code + task
        crc = binascii.crc32(artifact[:12])
        crc = binascii.crc32(artifact[16:], crc)
        program = artifact[:12] + struct.pack("<I", crc & 0xFFFFFFFF) + artifact[16:]

        tester = ZPLCTester(transport=self.port)
        tester.send("zplc stop")
        tester.send_program(program, "zplc sched")
        for _ in range(5):
            answer = tester.send("zplc start", wait_for="OK:")
            self.assertIn("OK: Scheduler started", answer)
            self.assertNotIn("[SCHED]", answer)
            self.assertIn("[SCHED]", tester.log[-1][1])
            peek = tester.send("zplc dbg peek 0x1000 1", wait_for="Memory")
            self.assertIn("Memory at 0x1000", peek)
            self.assertNotIn("[SCHED]", peek)
            answer = tester.send("zplc stop", wait_for="OK:")
            self.assertIn("OK: Scheduler stopped", answer)
            self.assertNotIn("[SCHED]", answer)
            self.assertNotIn("[HAL]", answer)
            self.assertIn("[SCHED]", tester.log[-1][1])

    def test_start_over_after_start_or_force_repeats_neither_on_damage(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        tester = ZPLCTester(transport=self.port)
        tester.send("zplc dbg force clear_all")
        tester.send("zplc start")
        tester.send("zplc dbg force set 0x1000 01", wait_for="OK:")
        self.port.reset_input_buffer()
        self.port.write(b'\x15\x15zzz"\x10\r\nshell echo on\r\nzz99"\r\n')
        out, end = "", time.monotonic() + 3.0
        while time.monotonic() < end:
            out += self.port.read(4096).decode("utf-8", "replace")
            if "zz99\"" in out and out.rstrip().endswith("zplc:~$"):
                break
            time.sleep(0.01)
        self.assertNotIn("Scheduler started", out)
        self.assertNotIn("0x2000", out)
        forces = self.raw("zplc dbg force list --json")
        self.assertIn('"count":1', forces)
        self.assertIn('"addr":4096', forces)

    def test_mark_text_does_not_reach_the_parser_with_a_log_line_in_each_place(self):
        from zplc_tester import shell_answer  # noqa: PLC0415

        self.port.reset_input_buffer()
        self.port.write(b'\x15\x15zplc version\r\n\x15\x15zzz"\r\n')
        raw, end = "", time.monotonic() + 3.0
        while time.monotonic() < end:
            raw += self.port.read(4096).decode("utf-8", "replace")
            if 'zzz"' in raw and "not terminated" in raw and raw.rstrip().endswith("zplc:~$"):
                break
            time.sleep(0.01)
        self.assertIn('zzz"', raw)
        lines = raw.splitlines(keepends=True)
        log = "[00:00:01.100,000] <inf> zplc: injected\r\n"
        for at in range(len(lines) + 1):
            with self.subTest(at=at):
                before = "".join(lines[:at])
                if before and not before.endswith(("\n", "\r")):
                    before += "\r\n"
                damaged = before + log + "".join(lines[at:])
                cleaned = checked_line.strip_mark(damaged)
                answer = shell_answer(cleaned, "zplc version")
                self.assertIn("ZPLC Runtime", answer or "")
                self.assertNotIn('zzz"', answer or "")
                self.assertNotIn("not terminated", answer or "")

    def test_200_healthy_checked_commands_take_under_200_ms_and_none_is_refused(self):
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        tester = ZPLCTester(transport=self.port)
        times = []
        for _ in range(200):
            started = time.monotonic()
            answer = tester.send("zplc dbg peek 0x1000 1", timeout=2.0)
            times.append(time.monotonic() - started)
            self.assertIn("Memory at 0x1000", answer)
        self.assertLess(max(times), 0.2, f"slowest healthy command {max(times):.3f} s")

    def test_config_get_never_shows_a_secret_value(self):
        for key in checked_line.SECRET_KEYS:
            value = f"hunter_{key}"
            self.raw(f"zplc config set {key} {value}")
            out = self.raw("zplc config get")
            self.assertNotIn(value, out)
            self.assertIn("(set)", out)

    def test_a_long_line_keeps_the_width_breaks_of_the_shell(self):
        command = "zplc config set hostname " + "plant_" + "x" * 60
        with mock.patch.multiple(checked_line, ECHO_S=0.5, SYNC_S=0.5):
            checked_line.send_line(self.port, command)
        out = self.raw("zplc config get")
        self.assertIn("OK: Config updated", out)
        self.assertIn("Hostname:     plant_xxxx", out)
        self.raw('zplc config set hostname ""')


if __name__ == "__main__":
    unittest.main()
