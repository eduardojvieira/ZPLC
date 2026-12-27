"""A line of the shell that names an address or a value runs only when the board has it whole.

The text shell has no checksum: a lost or changed digit of `zplc dbg force set 0x1000 01` is another force, and the answer is OK too.
But the shell echoes what it takes, before Enter. So the line is typed without Enter, its raw echo is compared with the echo of the
line typed without damage (including the breaks of a long line at the width of the terminal), and only then is Enter sent; a line
that arrived damaged is cleared and typed again. It needs nothing of the firmware. packages/zplc-hil/src/checkedLine.ts is the same
rule in TypeScript.

Every token is quoted and the line ends with a space: an early Enter before the last token leaves a missing argument or an open
quote, and a character added before Enter is one more argument that the firmware refuses by count. After a checked command, a
closing mark is left at the end of the shell history: one damaged byte of that closing mark can repeat the command that has just
run, at once, with the same address and value; commands that are not the same when repeated show a count that does not match.
Every unchecked line carries the same refused mark in the same write, so no line leaves a real command last in history.

Every tool of this directory sends through `send_line`. Two kinds of lines go out at once: the ones with no address, value or name, such
as `zplc stop`, which must not wait for anything, and the frames of `zplc link`, which carry a CRC of their own.
"""
from __future__ import annotations

import re
import time
from contextlib import suppress

from hil_devices import SPOIL_LINE as SPOIL_LINE_BYTES, DeviceError

TRIES = 3
ECHO_S = 1.0  # for the echo of a line; a longer one has more time
ECHO_S_PER_CHARACTER = 0.002
ECHO_QUIET_S = 0.25
SYNC_S = 2.0
CLEAR = "\x15"  # Ctrl+U: what somebody left on the line is not part of the command
# What stands on the line never runs. With its echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse the line.
# Two Ctrl+U: if the last byte arrived as ESC, the shell's ESC state swallows the first one.
SPOIL = SPOIL_LINE_BYTES.decode()
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
NAMES_SOMETHING = re.compile(r"[^a-z_ -]|\b(?:set|connect|load|data|chunk)\b")
PROMPT_WIDTH = len("zplc:~$ ")
TERMINAL_WIDTH = 80
CLEAR_ECHO = b"\x1b[J"
PROMPT_ECHO = b"zplc:~$ "
HIDDEN = "(text hidden because the command carries a secret)"
PROMPT_TEXT = "zplc:~$"
MARK_BREAKS = "\r\n"
REFUSAL_TEXT = 'not terminated: "'
# Commands whose answer is not a verdict: they only read the board.
READ_ONLY = re.compile(
    r"^(?:zplc (?:dbg (?:peek|mpeek|mem|watch|timer|task|info|force list|bp list|trace)|status|sys (?:info|build|io|reset)|"
    r"version|sched (?:status|tasks)|mqtt status|comm map|net status|config get|ntp status|cert status)|wifi connect\b)"
)


class LineError(DeviceError):
    """A line that did not reach the board whole, or whose outcome the board did not confirm."""


# The keys that `zplc config get` never shows (secret_state of firmware/app/src/shell_cmds.c); a test compares the two lists.
SECRET_KEYS = ("wifi_pass", "mqtt_username", "mqtt_password", "azure_sas_key")
SECRET = re.compile(rf"^(zplc config set (?:{'|'.join(SECRET_KEYS)}) |zplc cert chunk |wifi connect\b.*?\s(?:-p|--passphrase|--psk)[ =]?)(.+)$")


def told(command: str) -> str:
    """The command as an error, a log or a record may show it: without its secret."""
    return SECRET.sub(r"\1***", command)


def _shell_tokens(line: str) -> tuple[list[str], str]:
    """The tokens and open quote that z_shell_make_argv and make_argv see."""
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
                        value = ((value << 3) | int(line[end])) & 0xFF
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                if nxt == "x":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 2 and line[end] in "0123456789abcdefABCDEF":
                        value = ((value << 4) | int(line[end], 16)) & 0xFF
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


def _quote_token(token: str) -> str:
    out = ['"']
    for char in token:
        if char == '"':
            out.append("\\x22")
        elif char == "\\":
            out.append("\\x5c")
        elif ord(char) < 0x20 or ord(char) == 0x7F:
            out.append(f"\\x{ord(char):02x}")
        else:
            out.append(char)
    out.append('"')
    return "".join(out)


def guarded(command: str) -> str:
    """The line as it is typed: every token quoted and a space at the end, so a byte added before Enter is one more argument.

    `zplc dbg peek` accepts one optional length and only reads memory, and `wifi connect` ignores its arguments, so the extra
    argument there changes no write; every command that writes refuses it by count."""
    tokens, quote = _shell_tokens(command)
    if quote:
        raise ValueError(f"the command has an open quote: {told(command)!r}")
    if not tokens:
        return ""
    return " ".join(_quote_token(token) for token in tokens) + " "


def _verdict(text: str) -> str | None:
    for line in ANSI.sub("", text).splitlines():
        match = re.search(r"\b(OK|WARN|ERROR):", line)
        if match:
            return match.group(1)
    return None


def carries_secret(command: str) -> bool:
    return SECRET.match(command) is not None


def secret_window(ser) -> bool:
    # A KeyboardInterrupt or other end while the window is open leaves it open until the next command that is not Stop.
    return bool(getattr(ser, "_zplc_secret_window", False))


def _set_secret_window(ser, open_window: bool) -> None:
    try:
        setattr(ser, "_zplc_secret_window", open_window)
    except Exception:  # a port that does not take attributes: the caller still hides a secret command
        pass


def told_answer(text: str, command: str, ser=None, window: bool | None = None) -> str:
    """What may be returned and logged: inside a secret window, or for a secret command, only verdict and a fixed sentence."""
    hidden = carries_secret(command) or (secret_window(ser) if ser is not None else False) if window is None else (window or carries_secret(command))
    if not hidden:
        return text
    verdict = _verdict(text)
    return f"{verdict}: {HIDDEN}" if verdict else HIDDEN


def strip_mark(text: str) -> str:
    """Remove the refused mark line (with or without the prompt before it) and its refusal line, line by line."""
    kept = []
    for line in text.splitlines(keepends=True):
        plain = ANSI.sub("", line).strip()
        if re.fullmatch(r'(?:zplc:~\$\s*)?zzz"', plain) or re.fullmatch(r'not terminated:\s*"', plain):
            continue
        kept.append(line)
    return "".join(kept)


def _wrapped_echo(line: str) -> bytes:
    data = line.encode("utf-8")
    out = bytearray()
    for index, byte in enumerate(data):
        out.append(byte)
        if (PROMPT_WIDTH + index + 1) % TERMINAL_WIDTH == 0:
            out += b"\r\n"
    return bytes(out)


def expected_echo(line: str) -> bytes:
    """What the shell echoes for `line` typed without damage: its bytes and the breaks at the width of the terminal."""
    return CLEAR_ECHO + _wrapped_echo(line)


_SGR = re.compile(rb"^\x1b\[[0-9;]*m")


def _tail_state(tail: bytes, wrapped: bytes) -> str:
    if tail == wrapped:
        return "match"
    if wrapped.startswith(tail):
        return "possible"
    return "mismatch"


def _echo_state(raw: bytes, line: str) -> str:
    wrapped = _wrapped_echo(line)
    states = []
    at = raw.rfind(CLEAR_ECHO)
    if at >= 0:
        states.append(_tail_state(raw[at + len(CLEAR_ECHO):], wrapped))
    prompt_at = raw.rfind(PROMPT_ECHO)
    if prompt_at >= 0:
        tail = raw[prompt_at + len(PROMPT_ECHO):]
        colour = _SGR.match(tail)
        if colour:
            tail = tail[colour.end():]
        states.append(_tail_state(tail, wrapped))
    if "match" in states:
        return "match"
    if "possible" in states or not states:
        return "possible"
    return "mismatch"


def is_checked(command: str) -> bool:
    return not command.startswith("zplc link ") and NAMES_SOMETHING.search(command) is not None


def is_read_only(command: str) -> bool:
    return READ_ONLY.match(command) is not None


class _Reader:
    """What the board sends from now on, without colours and cursor moves."""

    def __init__(self, ser):
        self.ser, self.raw = ser, b""
        while ser.in_waiting:
            ser.read(ser.in_waiting)

    def text(self) -> str:
        return ANSI.sub("", self.raw.decode("utf-8", errors="ignore"))

    def until(self, seconds: float, seen) -> bool:
        end = time.monotonic() + seconds
        while True:
            while self.ser.in_waiting:
                self.raw += self.ser.read(self.ser.in_waiting)
            if seen():
                return True
            if time.monotonic() > end:
                return False
            time.sleep(0.001)

    def wait_echo(self, seconds: float, line: str) -> bool:
        end = time.monotonic() + seconds
        last, changed = len(self.raw), time.monotonic()
        while True:
            while self.ser.in_waiting:
                self.raw += self.ser.read(self.ser.in_waiting)
            now = time.monotonic()
            if len(self.raw) != last:
                last, changed = len(self.raw), now
            state = _echo_state(self.raw, line)
            if state == "match":
                return True
            if state == "mismatch" and now - changed >= ECHO_QUIET_S:
                return False
            if now >= end:
                return False
            time.sleep(0.001)


_marks = 0


def _refuse_non_ascii(command: str) -> None:
    if any(ord(char) > 0x7F for char in command):
        raise LineError("the shell drops every byte over 0x7F: the command was refused, nothing was sent")


def _mark_state(plain: str, mark: str) -> str:
    at = plain.rfind(mark)
    if at < 0:
        return "waiting"
    rest = plain[at + len(mark):]

    def breaks(index: int) -> int:
        start = index
        while index < len(rest) and rest[index] in MARK_BREAKS:
            index += 1
        return index if index > start else -1

    def literal(index: int, text: str) -> tuple[int, str]:
        for char in text:
            if index >= len(rest):
                return index, "waiting"
            if rest[index] != char:
                return index, "mismatch"
            index += 1
        return index, "ok"

    index = breaks(0)
    if index < 0:
        return "waiting" if not rest else "mismatch"
    index, state = literal(index, REFUSAL_TEXT)
    if state != "ok":
        return state
    at = index
    index = breaks(index)
    if index < 0:
        return "waiting" if at >= len(rest) else "mismatch"
    index, state = literal(index, PROMPT_TEXT)
    return "settled" if state == "ok" else state


def start_over(ser) -> bool:
    """Leave an empty line, the echo on and a refused mark as the last history entry, and wait until the prompt is back.

    On a new connection the history can hold a command of somebody else, and one byte 0x10 in one position of this first line
    could repeat it. After every line sent by these tools the refused mark is already last, so a later start_over repeats only
    that refused mark."""
    global _marks
    _marks += 1
    mark = f'zz{_marks}"'  # an open quote: the shell never runs it, and it is the last history entry
    reader = _Reader(ser)
    ser.write(f"{SPOIL}shell echo on\r\n{mark}\r\n".encode())
    end = time.monotonic() + SYNC_S
    last, changed = len(reader.raw), time.monotonic()
    while True:
        while ser.in_waiting:
            reader.raw += ser.read(ser.in_waiting)
        now = time.monotonic()
        if len(reader.raw) != last:
            last, changed = len(reader.raw), now
        state = _mark_state(reader.text(), mark)
        if state == "settled":
            _set_secret_window(ser, False)
            return True
        if state == "mismatch" and now - changed >= ECHO_QUIET_S:
            return False
        if now >= end:
            return False
        time.sleep(0.001)


def type_line(ser, command: str, synced: bool = True) -> None:
    """Put `command` on the line of the shell, whole and without its Enter, or raise LineError."""
    _refuse_non_ascii(command)
    line = guarded(command)
    try:
        for attempt in range(TRIES):
            if (attempt > 0 or not synced) and not start_over(ser):
                continue
            reader = _Reader(ser)
            if carries_secret(command):  # its echo comes before Enter, and start_over closed the window of an earlier try
                _set_secret_window(ser, True)
            ser.write((CLEAR + line).encode())
            if reader.wait_echo(ECHO_S + len(line) * ECHO_S_PER_CHARACTER, line):
                return
            if re.search(r"(?:^|[\r\n])(?:OK|WARN|ERROR):", reader.text()):
                raise LineError(f"{told(command)!r} arrived damaged, and a part of it ran: what it did is not known")
        raise LineError(f"the board did not echo {told(command)!r} whole in {TRIES} tries: nothing was run")
    except BaseException:  # Ctrl+C too: what is on the line now must not wait for the Enter of the next command
        with suppress(Exception):
            ser.write(SPOIL.encode())
        raise


def send_line(ser, command: str, synced: bool = True) -> None:
    """Send `command` and its Enter. Every unchecked line carries its refused mark in the same write, so nothing waits."""
    _refuse_non_ascii(command)
    if is_checked(command):
        type_line(ser, command, synced)
        ser.write(b"\r")
    else:
        if carries_secret(command):
            _set_secret_window(ser, True)
        clear = "" if command.startswith("zplc link ") else CLEAR + CLEAR
        ser.write(f"{clear}{command}\r\n{SPOIL}".encode())


def close_line(ser) -> bool:
    """After the answer of a checked command, leave the refused mark last in the history; True when the prompt confirmed it."""
    return start_over(ser)
